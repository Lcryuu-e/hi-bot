import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  ProjectSchema,
  type Bot,
  type Project,
  type ProjectCreate,
  type ProjectPatch,
} from '@ea/shared'
import type { CordisContextLike, WorkspaceRegistryLike } from '../dsh.ts'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'
import type { AgentOrchestrator } from './agents.ts'
import type { AuditService, ProjectMemoryService } from './memory.ts'
import type { DefaultsService } from './defaults.ts'

export interface ProjectServiceOptions {
  ctx: CordisContextLike
  store: EnterpriseStore
  orchestrator: AgentOrchestrator
  memory: ProjectMemoryService
  audit: AuditService
  defaults?: DefaultsService
  log?: (...args: unknown[]) => void
}

export class ProjectService {
  private readonly ctx: CordisContextLike
  private readonly store: EnterpriseStore
  private readonly orchestrator: AgentOrchestrator
  private readonly memory: ProjectMemoryService
  private readonly audit: AuditService
  private readonly defaults?: DefaultsService
  private readonly log: (...args: unknown[]) => void

  constructor(options: ProjectServiceOptions) {
    this.ctx = options.ctx
    this.store = options.store
    this.orchestrator = options.orchestrator
    this.memory = options.memory
    this.audit = options.audit
    this.defaults = options.defaults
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
    const memberBotIds = (input.memberBotIds ?? this.store.listBots().filter(bot => bot.kind === 'worker').map(bot => bot.id)).filter(
      botId => botId !== lead.id && Boolean(this.store.getBot(botId)),
    )
    const now = nowIso()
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
      ontologyDomain: input.ontologyDomain ?? this.defaults?.get().ontology.defaultDomain ?? 'project-delivery',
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

  async update(project: Project, patch: ProjectPatch): Promise<Project> {
    const next = this.store.updateProject(project.id, patch)
    if (!next) throw new Error('Project not found')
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
