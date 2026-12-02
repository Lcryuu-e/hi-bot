import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  ProjectSchema,
  type Bot,
  type Project,
  type ProjectCreate,
  type ProjectExecutionPlan,
  type ProjectFlowSnapshot,
  type ProjectPatch,
} from '@ea/shared'
import type { CordisContextLike, WorkspaceRegistryLike } from '../dsh.ts'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'
import type { AgentOrchestrator } from './agents.ts'
import type { TaskService } from './tasks.ts'
import type { AuditService, ProjectMemoryService } from './memory.ts'
import type { DefaultsService } from './defaults.ts'
import type { WorkspaceService } from './workspaces.ts'
import { buildFlowPlan, refreshProjectPlan } from './project-plan.ts'
import { writeProjectPlanDocument } from './project-plan-document.ts'
import { syncPlanCalendar } from './project-plan-calendar.ts'

export interface ProjectServiceOptions {
  ctx: CordisContextLike
  store: EnterpriseStore
  orchestrator: AgentOrchestrator
  memory: ProjectMemoryService
  audit: AuditService
  defaults?: DefaultsService
  workspace?: WorkspaceService
  /** Late-bound task service: flows are instantiated after the project exists. */
  getTasks?: () => TaskService | undefined
  log?: (...args: unknown[]) => void
}

export class ProjectService {
  private readonly ctx: CordisContextLike
  private readonly store: EnterpriseStore
  private readonly orchestrator: AgentOrchestrator
  private readonly memory: ProjectMemoryService
  private readonly audit: AuditService
  private readonly defaults?: DefaultsService
  private readonly workspaceService?: WorkspaceService
  private readonly getTasks?: () => TaskService | undefined
  private readonly log: (...args: unknown[]) => void

  constructor(options: ProjectServiceOptions) {
    this.ctx = options.ctx
    this.store = options.store
    this.orchestrator = options.orchestrator
    this.memory = options.memory
    this.audit = options.audit
    this.defaults = options.defaults
    this.workspaceService = options.workspace
    this.getTasks = options.getTasks
    this.log = options.log ?? (() => {})
  }

  list(): Project[] {
    return this.store.listProjects().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  get(id: string): Project | undefined {
    return this.store.getProject(id)
  }

  members(project: Project): Bot[] {
    const ids = new Set([project.leadBotId, ...project.memberBotIds])
    return [...ids]
      .map(id => this.store.getBot(id))
      .filter((bot): bot is Bot => Boolean(bot))
  }

  async create(input: ProjectCreate, actor: 'user' | 'lead' = 'lead'): Promise<Project> {
    const lead = this.store.getLeadBot()
    if (!lead) throw new Error('No lead bot configured')
    const id = makeId('proj')
    const workspacePath = join(this.store.paths.projectsDir, id)
    mkdirSync(workspacePath, { recursive: true })
    mkdirSync(join(workspacePath, 'artifacts'), { recursive: true })
    const memberBotIds = (input.memberBotIds ?? []).filter(
      botId => botId !== lead.id && Boolean(this.store.getBot(botId)),
    )
    const now = nowIso()
    const flow = input.flowId === undefined ? undefined : this.store.getFlow(input.flowId)
    if (input.flowId !== undefined && flow === undefined) throw new Error(`Unknown business flow: ${input.flowId}`)
    const snapshot: ProjectFlowSnapshot | undefined = flow === undefined ? undefined : {
      id: flow.id,
      name: flow.name,
      nodes: flow.graph.nodes.map(node => ({
        id: node.id,
        title: node.title,
        position: node.position,
        outputCount: node.outputs.filter(output => output.required).length,
        acceptanceCount: node.acceptance.length,
        approval: node.approval,
      })),
      edges: flow.graph.edges.map(edge => ({ from: edge.from, to: edge.to })),
    }
    const project = ProjectSchema.parse({
      id,
      name: input.name,
      goal: input.goal,
      scope: input.scope ?? '',
      successCriteria: input.successCriteria ?? [],
      status: 'planning',
      leadBotId: lead.id,
      memberBotIds,
      workspacePath,
      ontologyDomain: input.ontologyDomain ?? flow?.ontologyDomain ?? this.defaults?.get().ontology.defaultDomain ?? 'project-delivery',
      ...(flow === undefined ? {} : { flowId: flow.id, flow: snapshot }),
      createdBy: actor,
      createdAt: now,
      updatedAt: now,
    })
    this.store.createProject(project)
    this.memory.ensureProjectFiles(project)

    // Register the project directory as a DSH Workspace so sessions group under it.
    const registry = this.workspaceRegistry()
    if (registry) {
      try {
        await registry.create(workspacePath, project.name)
      } catch (error) {
        this.log('workspace registration failed', workspacePath, error)
      }
    }

    try {
      const { sessionId } = await this.orchestrator.ensureProjectLead(project)
      this.store.updateProject(project.id, { status: 'active' })
      this.store.appendMessage({
        id: makeId('msg'),
        projectId: project.id,
        authorType: 'system',
        content: `项目已创建（主 Bot 会话 ${sessionId}）。项目内用户消息只由主 Bot 承接。`,
        createdAt: now,
        updatedAt: now,
      })
    } catch (error) {
      this.log('project lead session failed', error)
      this.store.appendMessage({
        id: makeId('msg'),
        projectId: project.id,
        authorType: 'system',
        content: `项目已创建，但主 Bot 会话初始化失败：${error instanceof Error ? error.message : String(error)}。请检查模型配置后重试。`,
        createdAt: now,
        updatedAt: now,
      })
    }

    const waitingText = flow === undefined
      ? '项目已创建。请先在项目对话中描述具体需求；主 Bot 收到需求后再拆解任务和生成执行计划。'
      : '业务流「' + flow.name + '」已记录，但尚未启动。请先在项目对话中描述具体需求；主 Bot 收到需求后再生成执行计划和任务。'
    {
      const at = nowIso()
      this.store.appendMessage({
        id: makeId('msg'),
        projectId: project.id,
        authorType: 'system',
        content: waitingText,
        createdAt: at,
        updatedAt: at,
      })
    }
    await this.orchestrator.notifyLead(project, waitingText + ' 不要自动拆解或派任务，等用户先描述需求。', { wake: false, source: 'ea-project' })

    this.audit.append({
      actorType: actor === 'user' ? 'user' : 'bot',
      actorId: actor === 'user' ? undefined : lead.id,
      projectId: project.id,
      action: 'project.create',
      decision: 'executed',
      result: project.name,
    })
    return this.store.getProject(project.id) ?? project
  }

  /**
   * Start the selected business flow only after the user has described the
   * requirement. The lead Bot calls this explicitly; project creation alone
   * never instantiates tasks or wakes the Bot.
   * @param project - project whose configured flow should be started.
   * @returns the pending execution plan.
   */
  async startPlan(project: Project): Promise<ProjectExecutionPlan> {
    const existing = this.store.getProjectPlan(project.id)
    if (existing !== undefined) return existing
    const flowId = project.flowId
    if (flowId === undefined) throw new Error('项目没有配置业务流。')
    const flow = this.store.getFlow(flowId)
    if (flow === undefined) throw new Error('业务流不存在。')
    const taskService = this.getTasks?.()
    if (taskService === undefined) throw new Error('任务服务不可用。')
    if (taskService.list(project).length > 0) throw new Error('项目已有任务，不能再按业务流生成计划。')
    const created = taskService.instantiateFlow(project, flow)
    const plan = buildFlowPlan(this.store, project, flow, created)
    const refreshed = refreshProjectPlan(this.store, project.id) ?? plan
    writeProjectPlanDocument(project, refreshed, created)
    syncPlanCalendar(this.store, project, refreshed)
    const at = nowIso()
    this.store.appendMessage({
      id: makeId('msg'),
      projectId: project.id,
      authorType: 'system',
      content: [
        '已根据用户需求启动业务流「' + flow.name + '」，生成执行计划草稿和 ' + created.length + ' 个任务。',
        '请在项目「执行计划」中补齐需求基线、阶段验收日期与验收人，再请用户确认执行计划。',
      ].join('\n'),
      createdAt: at,
      updatedAt: at,
    })
    return refreshed
  }

  async update(project: Project, patch: ProjectPatch): Promise<Project> {
    const flow = patch.flowId === undefined ? undefined : this.store.getFlow(patch.flowId)
    if (patch.flowId !== undefined && flow === undefined) throw new Error(`Unknown business flow: ${patch.flowId}`)
    const snapshot = flow === undefined ? undefined : {
      id: flow.id,
      name: flow.name,
      nodes: flow.graph.nodes.map(node => ({
        id: node.id, title: node.title, position: node.position,
        outputCount: node.outputs.filter(output => output.required).length,
        acceptanceCount: node.acceptance.length, approval: node.approval,
      })),
      edges: flow.graph.edges.map(edge => ({ from: edge.from, to: edge.to })),
    }
    if (flow !== undefined && project.flowId !== flow.id) {
      if (this.store.getProjectPlan(project.id) !== undefined || (this.getTasks?.()?.list(project).length ?? 0) > 0) {
        throw new Error('项目已有执行计划或任务，不能直接更换业务流。')
      }
    }
    const next = this.store.updateProject(project.id, {
      ...patch,
      ...(flow === undefined ? {} : { flowId: flow.id, flow: snapshot, ontologyDomain: flow.ontologyDomain }),
    })
    if (!next) throw new Error('Project not found')
    if (patch.status === 'archived' && this.workspaceService !== undefined) {
      for (const task of this.getTasks?.()?.list(next) ?? []) {
        if (task.workspacePath === undefined) continue
        try {
          this.workspaceService.remove(next.workspacePath, task.id)
        } catch (error) {
          this.log('project workspace cleanup failed', task.id, error)
        }
      }
    }
    if (patch.name) {
      const registry = this.workspaceRegistry()
      try {
        const workspaces = registry?.list?.() ?? []
        const workspace = workspaces.find(item => item.path === project.workspacePath || item.directory === project.workspacePath)
        await workspace?.setTitle?.(patch.name)
      } catch {
        // Non-fatal: the product title is authoritative.
      }
      this.memory.ensureProjectFiles(next)
    }
    return next
  }

  private workspaceRegistry(): WorkspaceRegistryLike | undefined {
    try {
      return this.ctx.get?.('workspaceRegistry') as WorkspaceRegistryLike | undefined
    } catch {
      return undefined
    }
  }
}
