/**
 * Deterministic Router pass.
 *
 * A lead Session reacts to messages; this service supplies the small,
 * repeatable state transitions that should not depend on a user turn:
 * promote dependency-cleared tasks and wake the Router when work is ready to
 * dispatch. Semantic decisions (who to assign, accept or escalate) stay with
 * the Router model through the EA tools.
 * @module @deepseek-ai/dsh-ea-host/router
 */
import type { EnterpriseStore } from '../store.ts'
import type { Project } from '@ea/shared'
import type { ProjectService } from './projects.ts'
import type { TaskService } from './tasks.ts'
import type { FeedbackService } from './feedback.ts'
import type { AgentOrchestrator } from './agents.ts'
import type { AttentionService } from './attention.ts'
import type { DefaultsService } from './defaults.ts'

/** Router loop options. */
export interface RouterServiceOptions {
  store: EnterpriseStore
  projects: ProjectService
  tasks: TaskService
  feedback: FeedbackService
  attention?: AttentionService
  defaults?: DefaultsService
  orchestrator: AgentOrchestrator
  /** Poll interval; defaults to 20 seconds. */
  intervalMs?: number
  /** A running task with no update for this long becomes a stalled notice. */
  stallMs?: number
  log?: (...args: unknown[]) => void
}

/** One pass result, useful for the HTTP/debug surface and tests. */
export interface RouterPassResult {
  ready: number
  stalled: number
  notified: boolean
}

const DEFAULT_INTERVAL_MS = 20_000
const DEFAULT_STALL_MS = 30 * 60 * 1000
const NOTICE_COOLDOWN_MS = 10 * 60 * 1000

/** Promote dependencies and wake the lead when actionable work exists. */
export class RouterService {
  private timer?: ReturnType<typeof setInterval>
  private readonly lastNotice = new Map<string, number>()
  private readonly lastNoticeSignature = new Map<string, string>()
  private readonly lastGateNotice = new Map<string, number>()
  private readonly options: RouterServiceOptions
  private readonly intervalMs: number
  private readonly stallMs: number

  constructor(options: RouterServiceOptions) {
    this.options = options
    this.intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS
    this.stallMs = options.stallMs ?? DEFAULT_STALL_MS
  }

  private currentIntervalMs(): number {
    return this.options.defaults?.get().router.intervalMs ?? this.intervalMs
  }

  private currentStallMs(): number {
    return this.options.defaults?.get().router.staleMs ?? this.stallMs
  }

  private currentMaxRuntimeMs(): number {
    return this.options.defaults?.get().router.maxTaskRuntimeMs ?? Number.POSITIVE_INFINITY
  }

  private autoReplanEnabled(): boolean {
    return this.options.defaults?.get().router.autoReplan !== false
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => {
      this.tick().catch(error => { this.options.log?.('router tick failed', error) })
    }, this.currentIntervalMs())
    if (typeof this.timer.unref === 'function') this.timer.unref()
    this.tick().catch(error => { this.options.log?.('router tick failed', error) })
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = undefined
  }

  async tick(): Promise<void> {
    for (const project of this.options.projects.list()) {
      if (project.status === 'archived') continue
      try {
        await this.pass(project)
      } catch (error) {
        this.options.log?.('router pass failed', project.id, error)
      }
    }
    for (const delegation of this.options.store.listDelegations({ status: 'running' })) {
      if (Date.now() - Date.parse(delegation.updatedAt) <= this.currentStallMs()) continue
      try {
        this.options.attention?.create({
          parentSessionId: delegation.parentSessionId,
          delegationId: delegation.id,
          authorBotId: delegation.botId,
          kind: 'stalled',
          question: `个人委派「${delegation.title}」超过 ${Math.round(this.currentStallMs() / 60_000)} 分钟没有更新。`,
          context: delegation.summary ?? delegation.brief,
        })
      } catch (error) {
        this.options.log?.('router stalled sweep failed', delegation.id, error)
      }
    }
  }

  /**
   * Run one pass for a project.
   * @param project - project whose tasks are inspected.
   * @returns counts for promoted, stalled and notified work.
   */
  async pass(project: Project): Promise<RouterPassResult> {
    const tasks = this.options.tasks.list(project)
    let ready = 0
    let stalled = 0
    let notified = false
    for (const task of tasks) {
      if (task.kind === 'gate' && task.status === 'ready'
        && task.dependsOn.some(id => this.options.store.getTask(project.id, id)?.status !== 'done')) {
        try {
          await this.options.tasks.update(project, task.id, { status: 'todo' }, 'lead')
        } catch (error) {
          this.options.log?.('router gate invalidation failed', task.id, error)
        }
        continue
      }
      if (task.status === 'failed' && this.autoReplanEnabled()
        && (task.autoReassignCount ?? 0) < (this.options.defaults?.get().router.maxAutoReassign ?? 0)) {
        if (await this.options.tasks.autoReplan(project, task, 'task failed')) {
          notified = true
          continue
        }
      }
      if (task.status === 'failed') {
        this.options.attention?.create({
          projectId: project.id,
          taskId: task.id,
          authorBotId: task.assigneeBotId,
          kind: 'blocked',
          question: `任务「${task.title}」失败，且自动重排预算已用尽，需要你决定返工、换人还是停止。`,
          context: task.brief,
        })
        continue
      }
      if (task.status === 'todo' && task.dependsOn.every((id) => this.options.store.getTask(project.id, id)?.status === 'done')) {
        try {
          await this.options.tasks.update(project, task.id, { status: 'ready' }, 'lead')
          ready += 1
        } catch (error) {
          this.options.log?.('router ready transition failed', task.id, error)
        }
        continue
      }
      if (task.status === 'running' && this.options.feedback.list(project.id).some(item =>
        item.taskId === task.id && item.kind === 'blocker' && item.requiresAttention && item.status === 'new')) {
        continue
      }
      if (task.status === 'running' && Date.now() - Date.parse(task.updatedAt) > this.currentMaxRuntimeMs()) {
        this.options.attention?.create({
          projectId: project.id,
          taskId: task.id,
          authorBotId: task.assigneeBotId,
          kind: 'budget',
          question: `任务「${task.title}」超过最大运行时长，需要决定继续、返工还是停止。`,
          context: task.brief,
        })
        continue
      }
      if (task.status === 'running' && Date.now() - Date.parse(task.updatedAt) > this.currentStallMs()) {
        if (this.autoReplanEnabled()
          && Date.now() - Date.parse(task.updatedAt) <= this.currentMaxRuntimeMs()
          && (task.autoReassignCount ?? 0) < (this.options.defaults?.get().router.maxAutoReassign ?? 0)
          && await this.options.tasks.autoReplan(project, task, 'task stalled')) {
          notified = true
          continue
        }
        const botId = task.assigneeBotId
        if (botId !== undefined) {
          try {
            const content = `任务超过 ${Math.round(this.currentStallMs() / 60_000)} 分钟没有更新，请主 Bot 检查进度、返工或重派。`
            await this.options.feedback.create(project, {
              taskId: task.id,
              kind: 'blocker',
              content,
              requiresAttention: true,
            }, botId)
            this.options.attention?.create({
              projectId: project.id,
              taskId: task.id,
              authorBotId: botId,
              kind: 'stalled',
              question: content,
              context: task.brief,
            })
            stalled += 1
          } catch (error) {
            this.options.log?.('router stall notice failed', task.id, error)
          }
        }
      }
    }
    for (const item of this.options.feedback.list(project.id)) {
      if (!item.requiresAttention || item.status !== 'new' || item.kind !== 'blocker') continue
      this.options.attention?.create({
        projectId: project.id,
        taskId: item.taskId,
        authorBotId: item.authorBotId,
        kind: 'blocked',
        question: item.content,
        evidence: item.evidence,
      })
    }
    const actionable = this.options.tasks.list(project).filter(task =>
      task.status === 'ready' && task.assigneeBotId !== undefined && task.sessionId === undefined)
    if (actionable.length > 0) {
      const signature = actionable.map(task => task.id).sort().join('|')
      const last = this.lastNotice.get(project.id) ?? 0
      if (this.lastNoticeSignature.get(project.id) !== signature && Date.now() - last >= NOTICE_COOLDOWN_MS) {
        this.lastNotice.set(project.id, Date.now())
        this.lastNoticeSignature.set(project.id, signature)
        const names = actionable.slice(0, 6).map(task => `「${task.title}」`).join('、')
        await this.options.orchestrator.notifyLead(project, [
          '[Router tick] 有可派发的任务',
          `${names}${actionable.length > 6 ? ` 等 ${actionable.length} 个` : ''}`,
          '请先检查依赖和负责人，再决定 task_assign 或重派；不需要建新任务时直接忽略本 tick。',
        ].join('\n'), { wake: true, source: 'ea-router-tick' })
        notified = true
      }
    } else {
      this.lastNoticeSignature.delete(project.id)
    }
    const gates = this.options.tasks.list(project).filter(task =>
      task.kind === 'gate'
      && task.status === 'ready'
      && task.reviewState !== 'rework'
      && task.dependsOn.every(id => this.options.store.getTask(project.id, id)?.status === 'done'))
    for (const gate of gates) {
      if (Date.now() - Date.parse(gate.updatedAt) <= this.currentStallMs()) continue
      this.options.attention?.create({
        projectId: project.id,
        taskId: gate.id,
        kind: 'stalled',
        question: `验收门「${gate.title}」已就绪但超过 ${Math.round(this.currentStallMs() / 60_000)} 分钟未验收。`,
        context: gate.brief,
        options: [
          { id: 'accept', label: '继续验收', description: '由主 Bot 完成 Gate 验收' },
          { id: 'rework', label: '退回上游', description: '要求上游返工或补产物' },
        ],
      })
    }
    if (gates.length > 0) {
      const last = this.lastGateNotice.get(project.id) ?? 0
      if (Date.now() - last >= NOTICE_COOLDOWN_MS) {
        this.lastGateNotice.set(project.id, Date.now())
        await this.options.orchestrator.notifyLead(project, [
          '[Gate ready] 以下验收门已满足输入，请集中验收：',
          ...gates.map(task => `- ${task.title}（${task.id}）`),
          '请用 task_review 逐门验收；Gate 通过后统一汇报，不要把上游工作项逐条汇报给用户。',
          '如果收到本条时该 Gate 已经验收完成，请直接忽略，不要重复处理或重复汇报。',
        ].join('\n'), { wake: true, source: 'ea-gate-ready' })
        notified = true
      }
    }
    return { ready, stalled, notified }
  }
}
