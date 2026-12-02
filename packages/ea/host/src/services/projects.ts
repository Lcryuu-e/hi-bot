import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  ProjectSchema,
  type Bot,
  type BusinessFlow,
  type Project,
  type ProjectCreate,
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

    if (flow !== undefined) await this.applyFlow(this.store.getProject(project.id) ?? project, flow)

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
   * Turn a flow into tasks and let the lead Bot drive the first step.
   * @param project - already-created project.
   * @param flow - flow selected at creation.
   */
  private async applyFlow(project: Project, flow: BusinessFlow): Promise<void> {
    const tasks = this.getTasks?.()
    if (tasks === undefined) {
      this.log('flow skipped: task service is unavailable', project.id)
      return
    }
    try {
      const created = tasks.instantiateFlow(project, flow)
      buildFlowPlan(this.store, project, flow, created)
      refreshProjectPlan(this.store, project.id)
      const workCount = created.filter(task => task.kind !== 'gate').length
      const now = nowIso()
      this.store.appendMessage({
        id: makeId('msg'),
        projectId: project.id,
        authorType: 'system',
        content: [
          `项目已套用业务流「${flow.name}」（${workCount} 个节点任务 + 终态 Gate）：`,
          ...flow.graph.nodes.map((node, index) => `- ${index + 1}. ${node.title}${node.outputs.length > 0 ? `（文档：${node.outputs.map(item => item.title).join('、')}）` : ''}`),
        ].join('\n'),
        createdAt: now,
        updatedAt: now,
      })
      await this.orchestrator.wakeLeadWithInstruction(project, [
        `项目已按业务流「${flow.name}」创建，共 ${workCount} 个节点，并生成终态 Gate。`,
        '项目已生成执行计划草稿。必须先请用户在项目「执行计划」中确认计划，确认前不要 task_assign。',
        '计划确认后再按节点顺序派活：每个节点交付前必须产出指定文档并满足验收标准；缺文档或标准不满足就退回返工。执行者由你根据 Bot 能力选择。',
        ...flow.graph.nodes.map((node, index) => `${index + 1}. ${node.title}${node.outputs.length > 0 ? ` — 必须交付：${node.outputs.map(item => item.title).join('、')}` : ''}`),
      ].join('\n'))
    } catch (error) {
      this.log('flow instantiation failed', project.id, error)
      const now = nowIso()
      this.store.appendMessage({
        id: makeId('msg'),
        projectId: project.id,
        authorType: 'system',
        content: `业务流「${flow.name}」套用失败：${error instanceof Error ? error.message : String(error)}。任务可稍后手动创建。`,
        createdAt: now,
        updatedAt: now,
      })
    }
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
    const next = this.store.updateProject(project.id, {
      ...patch,
      ...(flow === undefined ? {} : { flowId: flow.id, flow: snapshot, ontologyDomain: flow.ontologyDomain }),
    })
    if (!next) throw new Error('Project not found')
    if (flow !== undefined && project.flowId !== flow.id) await this.applyFlow(next, flow)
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
