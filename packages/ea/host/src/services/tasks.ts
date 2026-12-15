import {
  TaskExecutionPlanSchema,
  TaskPlanSubmitSchema,
  TaskSchema,
  analyzeFlowGraph,
  buildFlowTaskBrief,
  type Bot,
  type BusinessFlow,
  type Feedback,
  type Project,
  type Task,
  type TaskCreate,
  type TaskInterrupt,
  type TaskPatch,
  type TaskResult,
  type TaskReview,
  type TaskReviewDecision,
  type TaskRevise,
  type TaskStatus,
  type TaskSteer,
  type TaskPlanSubmit,
  type TaskPlanReview,
} from '@ea/shared'
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, extname, isAbsolute, join, resolve, sep } from 'node:path'
import { makeId, nowIso, type EnterpriseStore, type TaskEvent } from '../store.ts'
import type { AgentOrchestrator } from './agents.ts'
import type { FeedbackService } from './feedback.ts'
import type { AuditService } from './memory.ts'
import type { DefaultsService } from './defaults.ts'
import type { AttentionService } from './attention.ts'
import type { WorkspaceService } from './workspaces.ts'
import type { ImDeliveryService } from './im-delivery.ts'
import { refreshProjectPlan, taskAssignmentBlocker } from './project-plan.ts'

/** Rejected steer input: the request is valid but its content is not. */
export class SteerInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SteerInputError'
  }
}

/** A task control request conflicts with the task's current state. */
export class TaskStateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TaskStateError'
  }
}

export interface TaskServiceOptions {
  store: EnterpriseStore
  orchestrator: AgentOrchestrator
  feedback: FeedbackService
  audit: AuditService
  defaults?: DefaultsService
  attention?: AttentionService
  workspace?: WorkspaceService
  /** Optional asynchronous IM mirror for accepted gate artifacts. */
  imDelivery?: ImDeliveryService
  maxActiveTasks?: () => number
  onEvent?: (event: string, project: Project, task: Task) => void | Promise<void>
  log?: (...args: unknown[]) => void
}

const TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  todo: ['ready', 'running', 'cancelled'],
  ready: ['todo', 'planning', 'running', 'cancelled'],
  planning: ['running', 'review', 'failed', 'cancelled'],
  running: ['waiting_input', 'review', 'done', 'failed', 'cancelled'],
  waiting_input: ['running', 'review', 'cancelled'],
  review: ['running', 'done', 'failed', 'cancelled'],
  done: [],
  failed: ['ready', 'cancelled'],
  cancelled: ['ready'],
}

function assertTransition(from: TaskStatus, to: TaskStatus): void {
  if (from === to) return
  if (!TRANSITIONS[from].includes(to)) {
    throw new Error(`Invalid task transition: ${from} -> ${to}`)
  }
}

export class TaskService {
  private readonly store: EnterpriseStore
  private readonly orchestrator: AgentOrchestrator
  private readonly feedback: FeedbackService
  private readonly audit: AuditService
  private readonly defaults?: DefaultsService
  private readonly attention?: AttentionService
  private readonly workspaceService?: WorkspaceService
  private readonly imDelivery?: ImDeliveryService
  private readonly maxActiveTasks?: () => number
  private readonly onEvent?: (event: string, project: Project, task: Task) => void | Promise<void>
  private readonly log: (...args: unknown[]) => void
  private readonly batchWakeSignatures = new Map<string, string>()
  private readonly batchWakeAt = new Map<string, number>()

  constructor(options: TaskServiceOptions) {
    this.store = options.store
    this.orchestrator = options.orchestrator
    this.feedback = options.feedback
    this.audit = options.audit
    this.defaults = options.defaults
    this.attention = options.attention
    this.workspaceService = options.workspace
    this.imDelivery = options.imDelivery
    this.maxActiveTasks = options.maxActiveTasks
    this.onEvent = options.onEvent
    this.log = options.log ?? (() => {})
  }

  /**
   * Heal legacy rows that recorded artifacts only on the delivery envelope.
   * @param project - owning project.
   * @returns the project's tasks with a populated top-level list.
   */
  list(project: Project): Task[] {
    const tasks = this.store.listTasks(project.id)
    for (const task of tasks) {
      const resultArtifacts = task.result?.artifacts ?? []
      if (task.artifacts.length === 0 && resultArtifacts.length > 0) {
        const healed = this.store.updateTask(project.id, task.id, { artifacts: [...resultArtifacts] })
        if (healed !== undefined) Object.assign(task, healed)
      }
    }
    return tasks.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  get(project: Project, taskId: string): Task | undefined {
    return this.store.getTask(project.id, taskId)
  }

  private require(project: Project, taskId: string): Task {
    const task = this.store.getTask(project.id, taskId)
    if (!task) throw new Error(`Unknown task: ${taskId}`)
    return task
  }

  private event(project: Project, task: Task, type: string, actor: string, payload?: Record<string, unknown>): TaskEvent {
    const event: TaskEvent = {
      id: makeId('tevt'),
      taskId: task.id,
      at: nowIso(),
      type,
      actor,
      payload,
    }
    this.store.appendTaskEvent(project.id, event)
    return event
  }

  create(project: Project, input: TaskCreate, actor: 'user' | 'lead' = 'lead'): Task {
    if (project.status === 'archived') throw new TaskStateError('项目已归档，不能新建任务。')
    if (project.status === 'completed') throw new TaskStateError('项目已完成，不能再新建任务；如需补交请先重新开启项目。')
    const kind = input.kind ?? 'work'
    const plan = this.store.getProjectPlan(project.id)
    const acceptedStage = input.flowNodeId === undefined
      ? undefined
      : plan?.stages.find(stage => stage.flowNodeId === input.flowNodeId && stage.acceptedAt !== undefined)
    if (acceptedStage !== undefined) {
      throw new TaskStateError('阶段「' + acceptedStage.title + '」已验收，不能自动补交任务；请先让用户确认并重新开启阶段。')
    }
    const dependsOn = input.dependsOn ?? []
    if (kind === 'gate') {
      if (dependsOn.length === 0) throw new Error('Gate 必须依赖至少一个上游任务')
      if (input.assigneeBotId !== undefined) throw new Error('Gate 不能指定执行 Bot')
    } else if (input.gateRules !== undefined) {
      throw new Error('gateRules 只能用于 Gate 任务')
    }
    if (kind === 'integration') {
      if (dependsOn.length === 0) throw new Error('Integration 任务必须依赖至少一个上游任务')
      if (input.assigneeBotId === undefined) throw new Error('Integration 任务必须指定执行 Bot')
    }
    for (const dependency of dependsOn) {
      const existing = this.store.getTask(project.id, dependency)
      if (!existing) throw new Error(`Unknown dependency: ${dependency}`)
      if (existing.kind === 'gate' && kind === 'work') throw new Error('普通任务不能依赖 Gate')
    }
    if (input.assigneeBotId) {
      const bot = this.store.getBot(input.assigneeBotId)
      if (!bot) throw new Error(`Unknown assignee bot: ${input.assigneeBotId}`)
      if (bot.kind !== 'worker') throw new Error('Tasks can only be assigned to worker bots')
    }
    const now = nowIso()
    const task = TaskSchema.parse({
      id: makeId('task'),
      projectId: project.id,
      kind,
      title: input.title,
      brief: input.brief,
      acceptance: input.acceptance ?? [],
      expectedOutputs: input.expectedOutputs ?? [],
      ...(input.gateRules === undefined ? {} : { gateRules: input.gateRules }),
      assigneeBotId: input.assigneeBotId,
      status: kind === 'gate'
        ? (dependsOn.every(dependency => this.store.getTask(project.id, dependency)?.status === 'done') ? 'ready' : 'todo')
        : (dependsOn.length > 0 ? 'todo' : 'ready'),
      priority: input.priority ?? 'normal',
      dependsOn,
      ...(input.flowNodeId === undefined ? {} : { flowNodeId: input.flowNodeId }),
      artifacts: [],
      approvals: [],
      revisions: [],
      maxRework: this.defaults?.get().tasks.maxRework ?? 3,
      reworkCount: 0,
      createdBy: input.createdBy ?? actor,
      createdAt: now,
      updatedAt: now,
    })
    this.store.createTask(project.id, task)
    this.event(project, task, 'task.create', actor, { title: task.title })
    this.audit.append({
      actorType: actor === 'user' ? 'user' : 'bot',
      projectId: project.id,
      taskId: task.id,
      action: 'task.create',
      decision: 'executed',
      result: task.title,
    })
    return task
  }

  async update(project: Project, taskId: string, patch: TaskPatch, actor: 'user' | 'lead' | 'worker' = 'lead'): Promise<Task> {
    const task = this.require(project, taskId)
    if (task.kind === 'gate' && patch.assigneeBotId !== undefined) throw new Error('Gate 不能指定执行 Bot')
    if (patch.status === 'done') {
      throw new Error('任务必须通过 task_review 验收后才能完成。')
    }
    if (patch.status && patch.status !== task.status) assertTransition(task.status, patch.status)
    if (patch.dependsOn !== undefined) this.assertNoCycle(project, taskId, patch.dependsOn)
    if (patch.assigneeBotId) {
      const bot = this.store.getBot(patch.assigneeBotId)
      if (!bot || bot.kind !== 'worker') throw new Error('Tasks can only be assigned to worker bots')
    }
    const next = this.store.updateTask(project.id, taskId, patch)
    if (!next) throw new Error('Task update failed')
    this.event(project, next, 'task.update', actor, { patch: Object.keys(patch) })
    return next
  }

  /**
   * Reassign a failed or stalled task within the configured retry budget.
   * The Router calls this before opening an Attention item.
   * @param project - project owning the task.
   * @param task - failed or stalled task.
   * @param reason - audit reason for the automatic reassignment.
   * @returns whether a new Worker was assigned.
   */
  async autoReplan(project: Project, task: Task, reason: string): Promise<boolean> {
    if (task.kind === 'gate') return false
    // A worker that explicitly reported a blocker needs its own context/decision;
    // silently moving the same task to another Worker duplicates the blocker.
    if (task.result?.status === 'blocked') return false
    const max = this.defaults?.get().router.maxAutoReassign ?? 0
    if ((task.autoReassignCount ?? 0) >= max) return false
    const workers = this.store.listBots().filter(bot => bot.kind === 'worker' && bot.enabled && bot.id !== task.assigneeBotId)
    if (workers.length === 0) return false
    const active = new Map<string, number>()
    for (const item of this.list(project)) {
      if (item.assigneeBotId !== undefined && (item.status === 'running' || item.status === 'waiting_input')) {
        active.set(item.assigneeBotId, (active.get(item.assigneeBotId) ?? 0) + 1)
      }
    }
    const text = `${task.title} ${task.brief}`.toLowerCase()
    const terms = [...new Set(text.split(/[\s,，、/·:：()（）]+/u).filter(term => term.length >= 2))]
    const score = (bot: Bot): number => {
      const haystack = [bot.name, bot.role, bot.profile, ...(bot.library ?? []).map(file => file.title)].join(' ').toLowerCase()
      return terms.reduce((total, term) => total + (haystack.includes(term) ? 1 : 0), 0)
    }
    const ranked = workers.map(bot => ({ bot, score: score(bot), load: active.get(bot.id) ?? 0 }))
      .sort((left, right) => right.score - left.score || left.load - right.load)
    const target = ranked.find(item => item.score > 0)?.bot
    // No capability evidence means an automatic reassignment is a guess; let
    // the main Bot choose instead of silently misassigning the work.
    if (target === undefined) return false
    try {
      await this.assign(project, task.id, target.id, 'lead')
      this.store.updateTask(project.id, task.id, { autoReassignCount: (task.autoReassignCount ?? 0) + 1 })
      this.audit.append({
        actorType: 'bot',
        actorId: project.leadBotId,
        projectId: project.id,
        taskId: task.id,
        action: 'task.auto_replan',
        decision: 'executed',
        result: `${task.assigneeBotId ?? 'unassigned'} -> ${target.id}: ${reason}`,
      })
      return true
    } catch (error) {
      this.log('task auto replan failed', task.id, error)
      return false
    }
  }

  /**
   * Reject a dependency edit that would make the task graph cyclic.
   * @param project - project owning the task.
   * @param taskId - task whose dependencies are being changed.
   * @param next - proposed direct dependencies.
   */
  private assertNoCycle(project: Project, taskId: string, next: readonly string[]): void {
    for (const dependency of next) {
      if (this.store.getTask(project.id, dependency) === undefined) throw new Error(`Unknown dependency: ${dependency}`)
    }
    const visit = (id: string, seen: Set<string>): boolean => {
      if (id === taskId) return true
      if (seen.has(id)) return false
      seen.add(id)
      const task = this.store.getTask(project.id, id)
      if (task === undefined) return false
      return task.dependsOn.some(child => visit(child, seen))
    }
    if (next.some(id => visit(id, new Set()))) throw new Error('Task dependency cycle detected')
  }

  async assign(project: Project, taskId: string, botId: string, actor: 'user' | 'lead' = 'lead'): Promise<Task> {
    const original = this.require(project, taskId)
    const planBlocker = taskAssignmentBlocker(this.store, project.id, taskId)
    if (planBlocker !== undefined) throw new Error(planBlocker)
    if (original.kind === 'gate') throw new Error('Gate 由主 Bot 验收，不能派给工作 Bot')
    if (original.status === 'done' || original.status === 'cancelled') throw new Error(`Cannot assign a ${original.status} task`)
    // Re-dispatching a task that is already in flight starts a second worker run
    // on the same task; a late duplicate completion then reopens accepted work.
    if (original.assigneeBotId === botId
      && (original.status === 'planning' || original.status === 'running' || original.status === 'waiting_input')) {
      return original
    }
    const maxActive = this.maxActiveTasks?.()
    if (maxActive !== undefined) {
      const active = this.list(project).filter(item => item.status === 'planning' || item.status === 'running' || item.status === 'waiting_input').length
      if (active >= maxActive) throw new Error(`项目已有 ${active} 个运行中任务，达到上限 ${maxActive}；请等待或先处理现有任务。`)
    }
    const workspacePath = original.workspacePath ?? this.workspaceService?.prepare(project.workspacePath, original.id).path
    const task = workspacePath === undefined || workspacePath === original.workspacePath
      ? original
      : this.store.updateTask(project.id, original.id, { workspacePath }) ?? original
    const bot = this.store.getBot(botId)
    if (!bot || bot.kind !== 'worker' || !bot.enabled) throw new Error(`Unknown or disabled worker bot: ${botId}`)
    if (project.memberBotIds.length > 0 && !project.memberBotIds.includes(botId)) {
      throw new Error(`Worker ${bot.name} is not a member of this project; invite it before assignment`)
    }
    const blocking = task.dependsOn.filter(dependency => this.store.getTask(project.id, dependency)?.status !== 'done')
    if (blocking.length > 0) throw new Error(`Task is blocked by: ${blocking.join(', ')}`)
    if (task.sessionId && task.assigneeBotId !== botId) {
      await this.orchestrator.interruptTask(project, task)
    }
    const planRequired = this.store.getProjectPlan(project.id) !== undefined
    const updated = this.store.updateTask(project.id, taskId, {
      assigneeBotId: botId,
      status: planRequired ? 'planning' : 'running',
      ...(task.assigneeBotId !== botId ? { sessionId: undefined } : {}),
    })
    if (!updated) throw new Error('Task assign failed')
    const { sessionId } = await this.orchestrator.sendTask(project, updated)
    const withSession = this.store.updateTask(project.id, taskId, { sessionId }) ?? updated
    this.event(project, withSession, 'task.assign', actor, { botId, sessionId })
    // The two handoff stages the project timeline shows: the lead's dispatch, then
    // the worker's takeover. Both are informational records on the lead Session.
    const running = this.list(project).filter(item => item.status === 'planning' || item.status === 'running').length
    const lead = this.store.getBot(project.leadBotId)
    const stepCount = this.list(project).length
    await this.orchestrator.recordHandoff(project, {
      id: `handoff-${task.id}`,
      kind: 'dispatch',
      fromBotId: project.leadBotId,
      fromBotName: lead?.name,
      toBotId: bot.id,
      agentName: bot.name,
      agentRole: bot.role,
      title: task.title,
      summary: task.brief.split('\n')[0]?.slice(0, 160) ?? '',
      status: 'running',
      taskId: task.id,
      childSessionId: sessionId,
      dispatchedCount: Math.max(running, 1),
      ...(stepCount > 1 ? { stepCount } : {}),
    })
    await this.orchestrator.recordHandoff(project, {
      id: `handoff-${task.id}`,
      kind: 'accepted',
      fromBotId: project.leadBotId,
      fromBotName: lead?.name,
      toBotId: bot.id,
      agentName: bot.name,
      agentRole: bot.role,
      title: task.title,
      summary: `${bot.name} 已接棒「${task.title}」`,
      status: 'running',
      taskId: task.id,
      childSessionId: sessionId,
    })
    this.audit.append({
      actorType: actor === 'user' ? 'user' : 'bot',
      projectId: project.id,
      taskId: task.id,
      action: 'task.assign',
      decision: 'executed',
      result: `${bot.name} / ${sessionId}`,
    })
    return withSession
  }

  async interrupt(project: Project, taskId: string, input: TaskInterrupt, actor: 'user' | 'lead' = 'user'): Promise<Task> {
    const task = this.require(project, taskId)
    const interrupted = await this.orchestrator.interruptTask(project, task)
    const next = this.store.updateTask(project.id, taskId, {
      status: input.clearInbox ? 'cancelled' : 'waiting_input',
    })
    if (!next) throw new Error('Task interrupt failed')
    this.event(project, next, 'task.interrupt', actor, { reason: input.reason, interrupted })
    const text = `用户${actor === 'lead' ? '（经主 Bot）' : ''}停止了任务「${next.title}」（${next.id}）：${input.reason}。任务状态：${next.status}。`
    this.store.appendMessage({
      id: makeId('msg'),
      projectId: project.id,
      authorType: 'system',
      content: text,
      taskId: task.id,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    })
    await this.orchestrator.notifyLead(project, `[系统事件] ${text}`, { wake: false, source: 'ea-control' })
    this.audit.append({
      actorType: actor === 'user' ? 'user' : 'bot',
      projectId: project.id,
      taskId: task.id,
      action: 'task.interrupt',
      decision: 'executed',
      result: input.reason,
    })
    try {
      await this.onEvent?.('task.interrupted', project, next)
    } catch (error) {
      this.log('task event dispatch failed', error)
    }
    if (next.status === 'cancelled' && this.workspaceService !== undefined) {
      try {
        this.workspaceService.remove(project.workspacePath, next.id)
      } catch (error) {
        this.log('task workspace cleanup failed', next.id, error)
      }
    }
    return next
  }

  async steer(project: Project, taskId: string, input: TaskSteer): Promise<Task> {
    const task = this.require(project, taskId)
    const message = input.message.trim()
    if (message === '') throw new SteerInputError('补充/纠偏内容不能为空。')
    if (/(改法|修改意见|改法建议|修改建议)\s*(见下|如下)\s*[:：]?\s*$/u.test(message)) {
      throw new SteerInputError('补充/纠偏内容以“见下/如下”结尾但缺少正文；请把具体改法一起写入。')
    }
    const sent = await this.orchestrator.steerTask(project, task, message, input.actor)
    if (!sent) throw new TaskStateError('任务尚未派发或工作会话已结束，暂时不能追加指令。')
    const next = this.store.updateTask(project.id, taskId, { status: task.status === 'planning' ? 'planning' : 'running' }) ?? task
    this.event(project, next, 'task.steer', input.actor, { message: input.message.slice(0, 500) })
    this.store.appendMessage({
      id: makeId('msg'),
      projectId: project.id,
      authorType: 'system',
      content: `${input.actor === 'lead' ? '主 Bot' : '用户'}给任务「${task.title}」补充指令：${input.message}`,
      taskId: task.id,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    })
    await this.orchestrator.notifyLead(project, `[系统事件] 用户/主 Bot 已给任务 ${task.id} 补充指令。`, { wake: false, source: 'ea-control' })
    return next
  }

  async revise(project: Project, taskId: string, input: TaskRevise): Promise<Task> {
    const task = this.require(project, taskId)
    const revision = {
      id: makeId('rev'),
      brief: input.brief ?? task.brief,
      acceptance: input.acceptance ?? task.acceptance,
      actor: input.actor,
      createdAt: nowIso(),
    }
    const next = this.store.updateTask(project.id, taskId, {
      brief: revision.brief,
      acceptance: revision.acceptance,
      revisions: [...task.revisions, revision],
      status: task.status === 'review' || task.status === 'waiting_input' ? 'running' : task.status,
    })
    if (!next) throw new Error('Task revise failed')
    this.event(project, next, 'task.revise', input.actor, { revisionId: revision.id })
    if (next.sessionId) {
      await this.orchestrator.steerTask(
        project,
        next,
        input.message ?? `任务书已更新：\n${revision.brief}`,
        input.actor,
      )
    }
    this.store.appendMessage({
      id: makeId('msg'),
      projectId: project.id,
      authorType: 'system',
      content: `任务「${task.title}」的任务书已更新（${revision.id}）。`,
      taskId: task.id,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    })
    return next
  }

  async reassign(project: Project, taskId: string, botId: string, actor: 'user' | 'lead' = 'lead'): Promise<Task> {
    const task = this.require(project, taskId)
    if (task.reworkCount >= task.maxRework) throw new Error('Task reached its maximum rework count')
    await this.orchestrator.interruptTask(project, task)
    const bot = this.store.getBot(botId)
    if (!bot || bot.kind !== 'worker') throw new Error(`Unknown worker bot: ${botId}`)
    const next = this.store.updateTask(project.id, taskId, {
      assigneeBotId: botId,
      sessionId: undefined,
      status: 'ready',
      reworkCount: task.reworkCount + 1,
      result: undefined,
    })
    if (!next) throw new Error('Task reassign failed')
    this.event(project, next, 'task.reassign', actor, { botId, reworkCount: next.reworkCount })
    return this.assign(project, taskId, botId, actor)
  }

  async claim(project: Project, taskId: string, botId: string): Promise<Task> {
    const task = this.require(project, taskId)
    if (task.assigneeBotId && task.assigneeBotId !== botId) throw new Error('Task is assigned to another bot')
    const next = this.store.updateTask(project.id, taskId, { assigneeBotId: botId, status: 'running' })
    if (!next) throw new Error('Task claim failed')
    this.event(project, next, 'task.claim', 'worker', { botId })
    return next
  }

  async report(project: Project, taskId: string, input: {
    kind: 'progress' | 'blocker' | 'delivery' | 'review_request' | 'handoff' | 'peer_review'
    content: string
    evidence?: string[]
    targetBotId?: string
    targetTaskId?: string
    requiresAttention?: boolean
  }, botId: string): Promise<Feedback> {
    return this.feedback.create(
      project,
      {
        taskId,
        kind: input.kind,
        content: input.content,
        evidence: input.evidence,
        targetBotId: input.targetBotId,
        targetTaskId: input.targetTaskId,
        requiresAttention: input.requiresAttention,
      },
      botId,
    )
  }

  /**
   * Accept a gate once every direct upstream task is done and all upstream
   * artifacts exist. The gate result is the manifest that becomes the report.
   * @param project - project owning the gate.
   * @param task - gate task in ready/review.
   * @param input - lead decision and summary.
   * @returns the updated gate.
   */
  private async reviewGate(
    project: Project,
    task: Task,
    input: { decision: TaskReviewDecision; summary?: string; criteria?: readonly { index: number; met: boolean; note?: string }[]; reviewer?: 'user' | 'lead' },
  ): Promise<Task> {
    if (task.status !== 'ready' && task.status !== 'review') throw new Error('Gate 尚未满足输入，不能验收')
    const plan = this.store.getProjectPlan(project.id)
    const planStage = plan?.stages.find(stage => stage.taskIds.includes(task.id))
    if (planStage?.acceptanceBy === 'user' && planStage.acceptedAt === undefined && (input.reviewer ?? 'lead') !== 'user') {
      throw new Error('该阶段需要用户验收；主 Bot 不能提前完成 Gate。')
    }
    const upstream = task.dependsOn.map(id => this.store.getTask(project.id, id)).filter((item): item is Task => item !== undefined)
    const blocked = upstream.filter(item => item.status !== 'done')
    if (blocked.length > 0) throw new Error(`Gate 上游未完成：${blocked.map(item => item.title).join('、')}`)
    const now = nowIso()
    const review: TaskReview = {
      decision: input.decision,
      summary: input.summary ?? '',
      criteria: (input.criteria ?? []).map(item => ({ index: item.index, met: item.met, note: item.note ?? '' })),
      reviewer: input.reviewer ?? 'lead',
      createdAt: now,
    }
    if (input.decision !== 'accepted') {
      const next = this.store.updateTask(project.id, task.id, {
        status: 'ready',
        review,
        reviewState: input.decision === 'rework' ? 'rework' : 'escalated',
      })
      if (!next) throw new Error('Gate review failed')
      this.event(project, next, 'task.review', review.reviewer, { decision: input.decision })
      return next
    }
    const artifacts = [...new Set(upstream.flatMap(item => [
      ...(item.result?.artifacts ?? []),
      ...item.artifacts,
    ].map(path => isAbsolute(path) ? path : resolve(item.workspacePath ?? project.workspacePath, path))))]
    const missing = artifacts.filter(path => !existsSync(path))
    if (missing.length > 0) throw new Error(`Gate 产物缺失：${missing.join('、')}`)
    const rules = task.gateRules
    if (rules !== undefined) {
      const required = rules.requiredArtifacts.filter(requiredPath => !artifacts.some(path => path === requiredPath || basename(path) === requiredPath))
      if (required.length > 0) throw new Error(`Gate 必需产物缺失：${required.join('、')}`)
      const allowed = rules.allowedExtensions.map(extension => extension.toLowerCase().replace(/^\./, ''))
      if (allowed.length > 0) {
        const invalid = artifacts.filter(path => !allowed.includes(extname(path).slice(1).toLowerCase()))
        if (invalid.length > 0) throw new Error(`Gate 产物类型不允许：${invalid.join('、')}`)
      }
      if (rules.minBytes > 0) {
        const tooSmall = artifacts.filter(path => statSync(path).size < rules.minBytes)
        if (tooSmall.length > 0) throw new Error(`Gate 产物过小：${tooSmall.join('、')}`)
      }
    }
    const next = this.store.updateTask(project.id, task.id, {
      status: 'done',
      review,
      reviewState: 'accepted',
      result: {
        summary: input.summary ?? `Gate 通过：${task.title}`,
        output: artifacts.join('\n'),
        evidence: [],
        artifacts,
        status: 'completed',
        completedAt: now,
      },
    })
    if (!next) throw new Error('Gate review failed')
    this.event(project, next, 'task.review', review.reviewer, { decision: 'accepted', artifacts: artifacts.length })
    const leadLink = this.store.findSessionLink(link => link.projectId === project.id && link.kind === 'lead')
    if (leadLink !== undefined && artifacts.length > 0) {
      try {
        await this.orchestrator.presentArtifacts(leadLink.sessionId, artifacts.map(path => ({ path, name: path.split('/').pop() ?? path })))
      } catch (error) {
        this.log('gate deliverable bridge failed', error)
      }
      if (this.imDelivery !== undefined) {
        try {
          await this.imDelivery.deliverArtifacts(
            leadLink.sessionId,
            `项目交付：${project.name}`,
            `Gate 通过：${task.title}`,
            artifacts.map(path => ({ path, name: path.split('/').pop() ?? path })),
          )
        } catch (error) {
          this.log('gate IM mirror failed', error)
        }
      }
    }
    for (const item of upstream) {
      this.store.markResultReported(`task:${item.id}`, 'chat', `covered by Gate ${task.title}`)
    }
    this.audit.append({
      actorType: review.reviewer === 'user' ? 'user' : 'bot',
      projectId: project.id,
      taskId: task.id,
      action: 'task.review',
      decision: 'executed',
      result: `gate accepted: ${artifacts.length} artifacts`,
    })
    await this.promoteDependentGates(project)
    return next
  }

  /**
   * Promote gates as soon as all direct inputs are done, without waiting for
   * the Router's next polling interval.
   * @param project - project whose gates are re-evaluated.
   */
  private async promoteDependentGates(project: Project): Promise<void> {
    for (const gate of this.list(project)) {
      if (gate.kind !== 'gate' || gate.status !== 'todo') continue
      if (gate.dependsOn.every(id => this.store.getTask(project.id, id)?.status === 'done')) {
        try {
          await this.update(project, gate.id, { status: 'ready' }, 'lead')
        } catch (error) {
          this.log('gate promotion failed', gate.id, error)
        }
      }
    }
  }

  /**
   * Accept, rework, or escalate a delivered task.
   *
   * The worker's completion only reaches review. A Router decision is the
   * commit point that marks the task done, sends it back, or asks the user.
   * @param project - project owning the task.
   * @param taskId - delivered task.
   * @param input - decision, summary, and acceptance checks.
   * @returns the updated task.
   */
  async review(
    project: Project,
    taskId: string,
    input: {
      decision: TaskReviewDecision
      summary?: string
      criteria?: readonly { index: number; met: boolean; note?: string }[]
      reviewer?: 'user' | 'lead'
    },
  ): Promise<Task> {
    const task = this.require(project, taskId)
    if (task.kind === 'gate') {
      const next = await this.reviewGate(project, task, input)
      refreshProjectPlan(this.store, project.id)
      return next
    }
    if (task.status !== 'review') throw new Error('Only a task in review can be reviewed')
    const now = nowIso()
    const review: TaskReview = {
      decision: input.decision,
      summary: input.summary ?? '',
      criteria: (input.criteria ?? []).map(item => ({ index: item.index, met: item.met, note: item.note ?? '' })),
      reviewer: input.reviewer ?? 'lead',
      createdAt: now,
    }
    if (input.decision === 'accepted') {
      const next = this.store.updateTask(project.id, taskId, {
        status: 'done',
        review,
        reviewState: 'accepted',
      })
      if (!next) throw new Error('Task review failed')
      this.event(project, next, 'task.review', review.reviewer, { decision: 'accepted' })
      this.audit.append({
        actorType: review.reviewer === 'user' ? 'user' : 'bot',
        projectId: project.id,
        taskId,
        action: 'task.review',
        decision: 'executed',
        result: 'accepted',
      })
      await this.promoteDependentGates(project)
      refreshProjectPlan(this.store, project.id)
      const plan = this.store.getProjectPlan(project.id)
      const stage = plan?.stages.find(item => item.taskIds.includes(taskId))
      if (plan !== undefined && stage?.status === 'awaiting_acceptance' && stage.reportRequired && stage.reportSentAt === undefined) {
        const at = nowIso()
        this.store.setProjectPlan({
          ...plan,
          stages: plan.stages.map(item => item.id === stage.id ? { ...item, reportSentAt: at } : item),
          updatedAt: at,
        })
        await this.orchestrator.notifyLead(project, '[阶段汇报] ' + stage.title + ' 已完成，请结合任务结果向用户做一次阶段汇报，并说明当前验收状态。', { wake: true, source: 'ea-stage-report' })
      }
      if (typeof this.orchestrator.foldWorkerTask === 'function') {
        void this.orchestrator.foldWorkerTask(project, next).catch((error: unknown) => {
          console.error('[ea] completed worker fold failed', error)
        })
      }
      return next
    }
    if (input.decision === 'escalated') {
      const next = this.store.updateTask(project.id, taskId, { review, reviewState: 'escalated' })
      if (!next) throw new Error('Task review failed')
      this.event(project, next, 'task.review', review.reviewer, { decision: 'escalated' })
      const bot = task.assigneeBotId ? this.store.getBot(task.assigneeBotId) : undefined
      if (bot) {
        await this.feedback.create(project, {
          taskId,
          kind: 'blocker',
          content: review.summary || '任务验收需要人工决定。',
          requiresAttention: true,
        }, bot.id)
      }
      this.attention?.create({
        projectId: project.id,
        taskId,
        authorBotId: bot?.id,
        kind: 'acceptance',
        question: review.summary || `任务「${task.title}」需要人工决定是否通过。`,
        context: task.result?.output ?? task.brief,
        evidence: task.result?.evidence ?? [],
        options: [
          { id: 'accept', label: '通过', description: '接受当前交付' },
          { id: 'rework', label: '返工', description: '退回 Worker 继续修改' },
        ],
      })
      this.audit.append({
        actorType: review.reviewer === 'user' ? 'user' : 'bot',
        projectId: project.id,
        taskId,
        action: 'task.review',
        decision: 'executed',
        result: `escalated: ${review.summary}`,
      })
      return next
    }
    if (task.reworkCount >= task.maxRework) {
      return this.review(project, taskId, {
        decision: 'escalated',
        summary: `已达到最大返工次数 ${task.maxRework}，需要人工决定。`,
        criteria: input.criteria,
        reviewer: input.reviewer,
      })
    }
    const next = this.store.updateTask(project.id, taskId, {
      status: 'running',
      review,
      reviewState: 'rework',
      reworkCount: task.reworkCount + 1,
    })
    if (!next) throw new Error('Task review failed')
    this.event(project, next, 'task.review', review.reviewer, {
      decision: 'rework',
      reworkCount: next.reworkCount,
    })
    const bot = task.assigneeBotId ? this.store.getBot(task.assigneeBotId) : undefined
    if (bot) {
      await this.feedback.create(project, {
        taskId,
        kind: 'progress',
        content: review.summary || '验收未通过，请按验收意见返工。',
        requiresAttention: false,
      }, bot.id)
      await this.steer(project, taskId, {
        message: review.summary || '请按验收意见返工。',
        actor: review.reviewer,
      })
      // The previous attempt is complete; fold it after this turn so the next
      // rework turn does not resend the whole worker history.
      if (typeof this.orchestrator.foldWorkerTask === 'function') {
        void this.orchestrator.foldWorkerTask(project, next).catch((error: unknown) => {
          console.error('[ea] worker fold failed', error)
        })
      }
    }
    this.audit.append({
      actorType: review.reviewer === 'user' ? 'user' : 'bot',
      projectId: project.id,
      taskId,
      action: 'task.review',
      decision: 'executed',
      result: `rework ${next.reworkCount}/${next.maxRework}`,
    })
    return next
  }

  /** Latest task plan, if the worker has submitted one. */
  taskPlan(taskId: string) {
    return this.store.getTaskPlan(taskId)
  }

  /**
   * Record a worker's pre-execution plan and wake the lead to review it.
   * @param project - owning project.
   * @param task - task being planned.
   * @param input - worker's structured plan.
   * @param botId - submitting worker.
   * @returns the pending task plan.
   */
  async submitTaskPlan(project: Project, task: Task, input: TaskPlanSubmit, botId: string) {
    if (task.kind === 'gate') throw new Error('Gate 不需要任务计划。')
    if (task.assigneeBotId !== undefined && task.assigneeBotId !== botId) throw new Error('只能提交自己的工作计划。')
    const current = this.store.getTaskPlan(task.id)
    if (current?.status === 'approved') throw new Error('任务计划已经批准。')
    if (current?.status === 'pending') throw new Error('任务计划已在待审核，请等待主 Bot 审核，不要重复提交。')
    const parsed = TaskPlanSubmitSchema.parse(input)
    const projectPlan = this.store.getProjectPlan(project.id)
    const stage = projectPlan?.stages.find(item => item.taskIds.includes(task.id))
    const at = nowIso()
    const plan = TaskExecutionPlanSchema.parse({
      id: current?.id ?? makeId('tplan'),
      projectId: project.id,
      taskId: task.id,
      ...(projectPlan === undefined ? {} : { projectPlanId: projectPlan.id, projectPlanVersion: projectPlan.version }),
      ...(stage === undefined ? {} : { stageId: stage.id }),
      status: 'pending',
      ...parsed,
      submittedByBotId: botId,
      feedback: '',
      createdAt: current?.createdAt ?? at,
      updatedAt: at,
    })
    const saved = this.store.setTaskPlan(plan)
    this.store.updateTask(project.id, task.id, { status: 'planning' })
    this.store.appendMessage({
      id: makeId('msg'),
      projectId: project.id,
      authorType: 'system',
      content: '任务「' + task.title + '」的任务计划已提交，等待主 Bot 审核。',
      taskId: task.id,
      createdAt: at,
      updatedAt: at,
    })
    this.event(project, task, 'task.plan_submit', 'worker', { planId: saved.id })
    await this.orchestrator.notifyLead(project, '[任务计划待审核] ' + task.title + '（' + task.id + '） 理解：' + saved.understanding + ' 偏移：' + (saved.driftFlags.length === 0 ? '无' : saved.driftFlags.join('；')), { wake: true, source: 'ea-task-plan' })
    return saved
  }

  /**
   * Approve or reject a submitted task plan.
   * @param project - owning project.
   * @param task - task whose plan is under review.
   * @param review - decision and feedback.
   * @param reviewerBotId - lead Bot reviewing.
   * @returns the updated task plan.
   */
  async reviewTaskPlan(project: Project, task: Task, review: TaskPlanReview, reviewerBotId: string) {
    const current = this.store.getTaskPlan(task.id)
    if (current === undefined) throw new Error('任务还没有提交计划。')
    if (current.status !== 'pending') throw new Error('任务计划不在待审核状态。')
    const at = nowIso()
    const saved = this.store.setTaskPlan({
      ...current,
      status: review.decision,
      feedback: review.feedback,
      reviewedByBotId: reviewerBotId,
      updatedAt: at,
      ...(review.decision === 'approved' ? { approvedAt: at } : {}),
    })
    if (review.decision === 'approved') {
      this.store.updateTask(project.id, task.id, { status: 'running' })
      await this.orchestrator.steerTask(project, task, '任务计划已获主 Bot 批准。现在按计划执行，完成时调用 task_complete。', 'lead')
      this.event(project, task, 'task.plan_approved', 'lead', { planId: saved.id })
    } else {
      this.store.updateTask(project.id, task.id, { status: 'planning' })
      await this.orchestrator.steerTask(project, task, '任务计划未通过：' + (review.feedback || '请按任务书修正计划后重新提交。'), 'lead')
      this.event(project, task, 'task.plan_rejected', 'lead', { planId: saved.id })
    }
    return saved
  }

  /** Require every recorded artifact to exist inside the project workspace. */
  private normalizeArtifacts(project: Project, task: Task, artifacts: readonly string[] | undefined): string[] {
    const root = realpathSync(resolve(project.workspacePath))
    const artifactsRoot = join(root, 'artifacts')
    mkdirSync(artifactsRoot, { recursive: true })
    return (artifacts ?? []).map(raw => {
      const base = task.workspacePath === undefined ? root : resolve(task.workspacePath)
      const candidate = resolve(isAbsolute(raw) ? raw : base, raw)
      if (!existsSync(candidate)) throw new Error('产物文件不存在：' + raw)
      // A symlink is not an artifact: checking it only by string prefix would
      // let a link inside the workspace copy an outside file into artifacts.
      if (lstatSync(candidate).isSymbolicLink()) throw new Error('产物不能是符号链接：' + raw)
      const path = realpathSync(candidate)
      if (path !== root && !path.startsWith(root + sep)) {
        throw new Error('产物必须位于项目工作区内：' + raw)
      }
      if (!statSync(path).isFile()) throw new Error('产物不是文件：' + raw)
      if (path.startsWith(artifactsRoot + sep)) return path
      const target = join(artifactsRoot, basename(path))
      copyFileSync(path, target)
      return target
    })
  }

  async complete(
    project: Project,
    taskId: string,
    result: TaskResult,
    botId: string | undefined,
  ): Promise<Task> {
    const task = this.require(project, taskId)
    if (task.kind === 'gate') throw new Error('Gate 只能由主 Bot 通过 task_review 验收')
    // A late duplicate delivery must not reopen an accepted task: doing so drops
    // it out of done, and stage acceptance then sees an unfinished task.
    if (task.status === 'done') throw new Error('任务已通过验收，不能再次提交完成。')
    if (task.status === 'cancelled') throw new Error('任务已取消，不能提交完成。')
    if (this.store.getProjectPlan(project.id) !== undefined && this.store.getTaskPlan(taskId)?.status !== 'approved') {
      throw new Error('任务计划尚未获主 Bot 批准，不能提交完成。')
    }
    if (botId && task.assigneeBotId && task.assigneeBotId !== botId) {
      throw new Error('Only the assigned worker can complete this task')
    }
    const artifacts = this.normalizeArtifacts(project, task, result.artifacts)
    const requiredOutputs = task.expectedOutputs.filter(output => output.required)
    if (requiredOutputs.length > 0 && artifacts.length === 0) {
      throw new Error('任务声明了必须交付的文档，但 artifacts 为空：' + requiredOutputs.map(output => output.title).join('、'))
    }
    const formatAlias = (value: string): string => ({
      markdown: 'md', text: 'txt', word: 'docx', excel: 'xlsx', powerpoint: 'pptx', image: 'png',
    } as Record<string, string>)[value.toLowerCase()] ?? value.toLowerCase()
    const emptyRequired = requiredOutputs.length === 0 ? undefined : artifacts.find(path => statSync(path).size === 0)
    if (emptyRequired !== undefined) throw new Error('必须交付的文档不能为空文件：' + emptyRequired)
    const actualFormats = new Set(artifacts.map(path => extname(path).slice(1).toLowerCase()))
    const missingFormats = [...new Set(requiredOutputs.map(output => formatAlias(output.format || 'md')))]
      .filter(format => format !== '' && !actualFormats.has(format))
    if (missingFormats.length > 0) {
      throw new Error('必须交付文档缺少格式：' + missingFormats.join('、') + '；实际产物：' + artifacts.join('、'))
    }
    for (const output of requiredOutputs) {
      if (output.rules === undefined) continue
      const format = formatAlias(output.format || 'md')
      const candidate = artifacts.find(path => extname(path).slice(1).toLowerCase() === format) ?? artifacts[0]
      if (candidate === undefined) continue
      const bytes = statSync(candidate).size
      if (output.rules.minBytes !== undefined && bytes < output.rules.minBytes) {
        throw new Error('产物「' + output.title + '」小于最小字节数 ' + output.rules.minBytes)
      }
      if (output.rules.maxBytes !== undefined && bytes > output.rules.maxBytes) {
        throw new Error('产物「' + output.title + '」超过最大字节数 ' + output.rules.maxBytes)
      }
      if (output.rules.minLines !== undefined || output.rules.maxLines !== undefined || output.rules.sha256 !== undefined) {
        const content = readFileSync(candidate)
        const lines = content.toString('utf8').split('\n').length
        if (output.rules.minLines !== undefined && lines < output.rules.minLines) {
          throw new Error('产物「' + output.title + '」少于最小行数 ' + output.rules.minLines)
        }
        if (output.rules.maxLines !== undefined && lines > output.rules.maxLines) {
          throw new Error('产物「' + output.title + '」超过最大行数 ' + output.rules.maxLines)
        }
        if (output.rules.sha256 !== undefined) {
          const digest = createHash('sha256').update(content).digest('hex')
          if (digest.toLowerCase() !== output.rules.sha256.toLowerCase()) {
            throw new Error('产物「' + output.title + '」SHA-256 不匹配')
          }
        }
      }
    }
    const next = this.store.updateTask(project.id, taskId, {
      status: result.status === 'failed' ? 'failed' : 'review',
      ...(result.status === 'failed' ? {} : { reviewState: 'pending' }),
      // Keep the task-level artifact registry authoritative for the UI and
      // Gate review; result.artifacts remains the delivery envelope.
      artifacts,
      result: { ...result, artifacts, completedAt: nowIso() },
    })
    if (!next) throw new Error('Task completion failed')
    this.event(project, next, 'task.complete', botId ? 'worker' : 'lead', {
      status: result.status,
      summary: result.summary,
    })
    const bot = task.assigneeBotId ? this.store.getBot(task.assigneeBotId) : undefined
    // Commit the worker's delivery card before waking the lead, so the native
    // transcript reads worker output followed by the lead's review.
    if (bot) {
      await this.orchestrator.recordHandoff(project, {
        id: `handoff-${task.id}`,
        kind: 'delivered',
        fromBotId: project.leadBotId,
        fromBotName: this.store.getBot(project.leadBotId)?.name,
        toBotId: bot.id,
        agentName: bot.name,
        agentRole: bot.role,
        title: task.title,
        summary: result.summary || result.output.slice(0, 200),
        status: result.status === 'failed' ? 'failed' : 'done',
        taskId,
        childSessionId: task.sessionId,
        artifacts: artifacts.map(artifactPath => {
          const size = statSync(artifactPath).size
          return {
            name: artifactPath.split('/').pop() ?? artifactPath,
            path: artifactPath,
            sizeLabel: size < 1024 ? size + ' B' : size < 1024 * 1024 ? (size / 1024).toFixed(1) + ' KB' : (size / 1024 / 1024).toFixed(1) + ' MB',
          }
        }),
      })
    }
    if (bot) {
      await this.feedback.create(
        project,
        {
          taskId,
          kind: result.status === 'blocked' ? 'blocker' : 'delivery',
          content: result.summary || result.output || '任务已完成，等待验收。',
          evidence: result.evidence,
          // Batch wake below; waking per task makes the lead review and report
          // each delivery separately.
          requiresAttention: false,
        },
        bot.id,
      )
    } else {
      await this.orchestrator.notifyLead(project, `[任务完成] ${task.title}：${result.summary}`, { wake: true, source: 'ea-task-result' })
    }
    await this.wakeLeadForSettledBatch(project)
    this.audit.append({
      actorType: 'bot',
      actorId: botId,
      projectId: project.id,
      taskId,
      action: 'task.complete',
      decision: 'executed',
      result: `${result.status}: ${result.summary.slice(0, 200)}`,
    })
    try {
      await this.onEvent?.('task.completed', project, next)
    } catch (error) {
      this.log('task event dispatch failed', error)
    }
    return next
  }

  /**
   * Wake the lead once when every worker in the project has settled, with all
   * pending reviews in one message, so it can verify and deliver as a batch.
   * @param project - project whose task batch just changed.
   */
  private async wakeLeadForSettledBatch(project: Project): Promise<void> {
    const tasks = this.list(project)
    const signature = tasks
      .filter(task => task.status === 'review' || task.status === 'failed')
      .map(task => `${task.id}:${task.status}:${task.updatedAt}`)
      .sort()
      .join('|')
    if (signature === '' || this.batchWakeSignatures.get(project.id) === signature) return
    const lastWake = this.batchWakeAt.get(project.id) ?? 0
    if (Date.now() - lastWake < 5_000) return
    // todo/ready is queued or dependency-blocked, not actively working. Only a
    // live Worker should hold back the batch review wake.
    const stillWorking = tasks.some(task => task.kind !== 'gate'
      && (task.status === 'running' || task.status === 'waiting_input'))
    if (stillWorking) return
    const pending = tasks.filter(task => task.status === 'review' || task.status === 'failed')
    if (pending.length === 0) return
    const lines = [
      `[批次完成] 本项目本轮共有 ${pending.length} 个任务等待你的集中验收。`,
      '请一次完成所有任务的验收，再用一条汇总消息向用户集中交付；不要逐任务汇报，也不要漏掉任何产物。',
      '',
      ...pending.map((task, index) => {
        const artifacts = task.result?.artifacts ?? []
        return [
          `${index + 1}. ${task.title}（${task.status}）`,
          `   摘要：${task.result?.summary ?? '无'}`,
          artifacts.length > 0 ? `   产物：${artifacts.join('、')}` : '   产物：无',
        ].join('\n')
      }),
    ]
    this.batchWakeSignatures.set(project.id, signature)
    this.batchWakeAt.set(project.id, Date.now())
    await this.orchestrator.notifyLead(project, lines.join('\n'), { wake: true, source: 'ea-batch' })
  }

  /** Called when a worker settles without task_complete; never lose the turn. */
  /**
   * Instantiate a flow into tasks, dependencies included.
   * @param project - project created from the flow.
   * @param flow - stored flow; its graph must be a DAG.
   * @returns the created tasks in execution order.
   */
  instantiateFlow(project: Project, flow: BusinessFlow): Task[] {
    const analysis = analyzeFlowGraph(flow.graph)
    if (analysis.cycle) throw new Error(`业务流存在循环依赖：${flow.name}`)
    const created = new Map<string, string>()
    const tasks: Task[] = []
    for (const node of analysis.order) {
      const dependsOn = flow.graph.edges
        .filter(edge => edge.to === node.id)
        .map(edge => created.get(edge.from))
        .filter((id): id is string => id !== undefined)
      const task = this.create(project, {
        title: node.title,
        brief: buildFlowTaskBrief(flow, node),
        acceptance: node.acceptance,
        expectedOutputs: node.outputs.map(output => ({
          title: output.title,
          format: output.format,
          required: output.required,
          ...(output.rules === undefined ? {} : { rules: output.rules }),
        })),
        dependsOn,
        flowNodeId: node.id,
        createdBy: 'lead',
      }, 'lead')
      created.set(node.id, task.id)
      tasks.push(task)
    }
    const terminalNodes = flow.graph.nodes.filter(node => !flow.graph.edges.some(edge => edge.from === node.id))
    const terminalIds = (terminalNodes.length > 0 ? terminalNodes : flow.graph.nodes)
      .map(node => created.get(node.id))
      .filter((id): id is string => id !== undefined)
    if (terminalIds.length > 0) {
      const gate = this.create(project, {
        kind: 'gate',
        title: `${flow.name} · 交付验收`,
        brief: `业务流「${flow.name}」已完成全部节点，汇总验收并交付。`,
        acceptance: ['所有流程节点已完成并验收', '所有节点产物齐全'],
        dependsOn: terminalIds,
        createdBy: 'lead',
      }, 'lead')
      tasks.push(gate)
    }
    return tasks
  }

  async onWorkerIdle(project: Project, task: Task): Promise<void> {
    if (task.status === 'planning') {
      const currentPlan = this.store.getTaskPlan(task.id)
      if (currentPlan?.status === 'pending') return
      const bot = task.assigneeBotId ? this.store.getBot(task.assigneeBotId) : undefined
      if (bot) {
        try {
          await this.feedback.create(project, {
            taskId: task.id,
            kind: 'review_request',
            content: '任务已在计划阶段闲置；请先提交 task_plan_submit，未批准前不要执行。',
            requiresAttention: true,
          }, bot.id)
        } catch (error) {
          this.log('plan idle feedback failed', error)
        }
      }
      return
    }
    const next = this.store.updateTask(project.id, task.id, { status: 'review' })
    if (!next) return
    this.event(project, next, 'task.idle_without_report', 'system')
    const bot = task.assigneeBotId ? this.store.getBot(task.assigneeBotId) : undefined
    if (bot) {
      try {
        await this.feedback.create(
          project,
          {
            taskId: task.id,
            kind: 'review_request',
            content: '执行会话已闲置，但没有调用 task_complete。请检查产出并决定验收/返工/重派。',
            requiresAttention: true,
          },
          bot.id,
        )
      } catch (error) {
        this.log('idle feedback failed', error)
      }
    }
  }
}
