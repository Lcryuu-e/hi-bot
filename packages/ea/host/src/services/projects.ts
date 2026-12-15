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
  type Task,
} from '@ea/shared'
import type { CordisContextLike, WorkspaceRegistryLike } from '../dsh.ts'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'
import type { AgentOrchestrator } from './agents.ts'
import type { TaskService } from './tasks.ts'
import type { AuditService, ProjectMemoryService } from './memory.ts'
import type { DefaultsService } from './defaults.ts'
import type { WorkspaceService } from './workspaces.ts'
import { buildFlowPlan, buildManualPlan, refreshProjectPlan, type ManualPlanStage } from './project-plan.ts'
import { writeProjectPlanDocument } from './project-plan-document.ts'
import { syncPlanCalendar } from './project-plan-calendar.ts'

/** A project request conflicts with the project's current state. */
export class ProjectStateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProjectStateError'
  }
}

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
    const projects = this.store.listProjects()
    for (const project of projects) {
      if (project.status === 'completed' && project.deliveredAt === undefined) {
        this.store.updateProject(project.id, { deliveredAt: project.updatedAt })
      }
    }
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
    // A project created without an explicit roster starts with every enabled
    // worker: an empty member list would silently skip the membership check at
    // assignment time.
    const requested = input.memberBotIds
    const memberBotIds = (requested === undefined || requested.length === 0
      ? this.store.listBots().filter(bot => bot.kind === 'worker' && bot.enabled).map(bot => bot.id)
      : requested
    ).filter(botId => botId !== lead.id && Boolean(this.store.getBot(botId)))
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
    // Creation is a UI/state action. Injecting the waiting text here starts a
    // model request before the user has said anything; the project conversation
    // already renders the same guidance as a static empty state.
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
  async startPlan(project: Project, manualStages?: readonly ManualPlanStage[]): Promise<ProjectExecutionPlan> {
    const existing = this.store.getProjectPlan(project.id)
    if (existing !== undefined) return existing
    const taskService = this.getTasks?.()
    if (taskService === undefined) throw new Error('任务服务不可用。')
    if (taskService.list(project).length > 0) throw new Error('项目已有任务，不能重复生成执行计划。')
    const flowId = project.flowId
    const flow = flowId === undefined ? undefined : this.store.getFlow(flowId)
    if (flowId !== undefined && flow === undefined) throw new Error('业务流不存在。')
    if (flow !== undefined && manualStages !== undefined && manualStages.length > 0) {
      throw new Error('项目已配置业务流，不能同时提交手工阶段；请只使用其中一种。')
    }
    if (flow === undefined && (manualStages === undefined || manualStages.length === 0)) {
      throw new Error('项目没有业务流，主 Bot 必须先按用户需求拆分阶段和任务，再调用 project_start_plan。')
    }

    let created: Task[]
    let plan: ProjectExecutionPlan
    if (flow !== undefined) {
      created = taskService.instantiateFlow(project, flow)
      plan = buildFlowPlan(this.store, project, flow, created)
    } else {
      const stages = manualStages ?? []
      for (const [index, stage] of stages.entries()) {
        for (const dependency of stage.dependsOn) {
          if (!Number.isInteger(dependency) || dependency < 0 || dependency >= index) {
            throw new Error('手工阶段依赖只能指向前面已定义的阶段。')
          }
        }
      }
      created = stages.map(stage => taskService.create(project, {
        title: stage.title,
        brief: stage.brief + (stage.requiredCapabilities.length === 0 ? '' : '\n\n## 职能要求\n' + stage.requiredCapabilities.map(item => '- ' + item).join('\n')) + (stage.deliverables.length === 0 ? '' : '\n\n## 交付物\n' + stage.deliverables.map(item => '- ' + item).join('\n')),
        acceptance: stage.acceptance,
        createdBy: 'lead',
      }, 'lead'))
      for (const [index, stage] of stages.entries()) {
        if (stage.dependsOn.length === 0) continue
        await taskService.update(project, created[index]!.id, {
          dependsOn: stage.dependsOn.map(item => created[item]!.id),
        }, 'lead')
      }
      plan = buildManualPlan(this.store, project, stages, created)
    }
    const refreshed = refreshProjectPlan(this.store, project.id) ?? plan
    writeProjectPlanDocument(project, refreshed, created)
    syncPlanCalendar(this.store, project, refreshed)
    const at = nowIso()
    this.store.appendMessage({
      id: makeId('msg'),
      projectId: project.id,
      authorType: 'system',
      content: [
        flow === undefined
          ? '已根据用户需求和主 Bot 拆解生成执行计划草稿，共 ' + created.length + ' 个阶段任务。'
          : '已根据用户需求启动业务流「' + flow.name + '」，生成执行计划草稿和 ' + created.length + ' 个任务。',
        '请在项目「执行计划」中补齐需求基线、阶段验收日期与验收人，再请用户确认执行计划。',
      ].join('\n'),
      createdAt: at,
      updatedAt: at,
    })
    return refreshed
  }

  /** Mark a project completed once every stage is accepted. */
  completeIfDone(projectId: string): boolean {
    const project = this.store.getProject(projectId)
    if (project === undefined || project.status === 'archived') return false
    if (project.status === 'completed') {
      // Legacy rows completed before deliveredAt existed keep a usable date.
      if (project.deliveredAt === undefined) this.store.updateProject(projectId, { deliveredAt: project.updatedAt })
      return false
    }
    const plan = this.store.getProjectPlan(projectId)
    if (plan === undefined || plan.stages.length === 0) return false
    if (!plan.stages.every(stage => stage.status === 'accepted')) return false
    this.store.updateProject(projectId, { status: 'completed', deliveredAt: nowIso() })
    return true
  }

  /**
   * Reopen a delivered project so work can continue.
   *
   * The last accepted stage goes back to awaiting acceptance: otherwise the
   * next read of the project would see every stage accepted and immediately
   * mark it completed again.
   * @param projectId - project to reopen.
   * @returns the reopened project.
   */
  reopen(projectId: string): Project {
    const project = this.store.getProject(projectId)
    if (project === undefined) throw new ProjectStateError('未知项目。')
    if (project.status !== 'completed') throw new ProjectStateError('只有已完成的项目需要重新开启。')
    const plan = this.store.getProjectPlan(projectId)
    let reopened: ProjectExecutionPlan | undefined
    if (plan !== undefined) {
      const stages = [...plan.stages]
      for (let index = stages.length - 1; index >= 0; index -= 1) {
        const stage = stages[index]
        if (stage === undefined || stage.acceptedAt === undefined) continue
        stages[index] = { ...stage, status: 'awaiting_acceptance', acceptedAt: undefined, acceptedBy: undefined }
        break
      }
      reopened = this.store.setProjectPlan({ ...plan, stages, version: plan.version + 1, updatedAt: nowIso() })
    }
    const next = this.store.updateProject(projectId, { status: 'active', deliveredAt: undefined })
    if (next === undefined) throw new ProjectStateError('项目无法重新开启。')
    if (reopened !== undefined) {
      try {
        const refreshed = refreshProjectPlan(this.store, projectId) ?? reopened
        writeProjectPlanDocument(next, refreshed, this.store.listTasks(projectId))
        syncPlanCalendar(this.store, next, refreshed)
      } catch (error) {
        // The project is already active; a projection failure must not undo or
        // mask that. The next plan read re-materialises the projections.
        this.log('reopen projections failed', projectId, error)
      }
    }
    this.audit.append({
      actorType: 'user',
      projectId,
      action: 'project.reopen',
      decision: 'executed',
      result: next.name,
    })
    return next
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
