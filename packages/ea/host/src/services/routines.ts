/**
 * Real Bot routines: a BotRoutine is backed by one TriggerService trigger.
 *
 * Legacy rows without triggerId remain prompt-only; new rows are created by
 * RoutineService and can wake a personal Session, create a project task or
 * post a project notification.
 * @module @deepseek-ai/dsh-ea-host/routines
 */
import { readdirSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { BotRoutineSchema, TriggerSchema, type Bot, type BotRoutine, type Trigger } from '@ea/shared'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'
import type { AgentOrchestrator } from './agents.ts'
import type { ProjectConversationService } from './conversation.ts'
import type { TaskService } from './tasks.ts'
import type { TriggerService } from './triggers.ts'

/** Routine operation failure with a stable code. */
export class RoutineError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'RoutineError'
  }
}

/** Input accepted when a Bot creates a routine. */
export interface RoutineCreate {
  botId: string
  title: string
  type?: 'cron' | 'event'
  cron?: string
  event?: string
  timezone?: string
  action?: BotRoutine['action']
  delivery?: BotRoutine['delivery']
  confirmBeforeMinutes?: number
  captureArtifacts?: boolean
}

function shiftCron(expression: string, minutes: number): string | undefined {
  const parts = expression.trim().split(/\s+/)
  if (parts.length !== 5) return undefined
  const minute = Number(parts[0])
  const hour = Number(parts[1])
  if (!Number.isInteger(minute) || !Number.isInteger(hour)) return undefined
  const total = (hour * 60 + minute - minutes + 1440) % 1440
  return `${total % 60} ${Math.floor(total / 60)} ${parts.slice(2).join(' ')}`
}

/** Own routine lifecycle and execution. */
export class RoutineService {
  private readonly deps: {
    store: EnterpriseStore
    triggers: TriggerService
    orchestrator: AgentOrchestrator
    tasks: TaskService
    conversation: ProjectConversationService
    imDelivery?: {
      deliverRoutine: (sessionId: string, text: string, channel?: string) => Promise<boolean>
      deliverArtifacts: (sessionId: string, title: string, summary: string, artifacts: readonly { path?: string; name?: string }[], channel?: string) => Promise<{ delivered: boolean; sentFiles: number }>
    }
    attention?: { create: (input: { routineId: string; kind: 'decision'; question: string; context: string; parentSessionId?: string }) => { id: string; status: string; answer?: string } }
    log?: (...args: unknown[]) => void
  }

  constructor(options: {
    store: EnterpriseStore
    triggers: TriggerService
    orchestrator: AgentOrchestrator
    tasks: TaskService
    conversation: ProjectConversationService
    imDelivery?: {
      deliverRoutine: (sessionId: string, text: string, channel?: string) => Promise<boolean>
      deliverArtifacts: (sessionId: string, title: string, summary: string, artifacts: readonly { path?: string; name?: string }[], channel?: string) => Promise<{ delivered: boolean; sentFiles: number }>
    }
    attention?: { create: (input: { routineId: string; kind: 'decision'; question: string; context: string; parentSessionId?: string }) => { id: string; status: string; answer?: string } }
    log?: (...args: unknown[]) => void
  }) {
    this.deps = options
  }

  private saveRoutine(bot: Bot, routine: BotRoutine): BotRoutine {
    const parsed = BotRoutineSchema.parse(routine)
    const routines = [...bot.routines]
    const index = routines.findIndex(item => item.id === parsed.id)
    if (index < 0) routines.push(parsed)
    else routines[index] = parsed
    this.deps.store.updateBot(bot.id, { routines })
    return parsed
  }

  private recentArtifacts(botId: string, sinceMs: number): Array<{ path: string; name: string }> {
    const root = join(this.deps.store.paths.botWorkspacesDir, botId)
    const allowed = new Set(['.pdf', '.docx', '.xlsx', '.pptx', '.md', '.txt', '.csv'])
    const found: Array<{ path: string; name: string }> = []
    const walk = (dir: string, depth: number): void => {
      if (depth > 5 || found.length >= 20) return
      let entries
      try {
        entries = readdirSync(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        if (found.length >= 20) return
        const path = join(dir, entry.name)
        if (entry.isDirectory()) {
          if (entry.name !== 'node_modules' && entry.name !== '.git') walk(path, depth + 1)
          continue
        }
        if (!entry.isFile()) continue
        const ext = entry.name.slice(entry.name.lastIndexOf('.')).toLowerCase()
        if (!allowed.has(ext)) continue
        try {
          if (statSync(path).mtimeMs < sinceMs) continue
        } catch {
          continue
        }
        found.push({ path, name: basename(path) })
      }
    }
    walk(root, 0)
    return found
  }

  private findRoutine(routineId: string): { bot: Bot; routine: BotRoutine } | undefined {
    for (const bot of this.deps.store.allBots()) {
      const routine = bot.routines.find(item => item.id === routineId)
      if (routine !== undefined) return { bot, routine }
    }
    return undefined
  }

  /**
   * Create a real routine and its backing trigger.
   * @param input - Bot, schedule and action.
   * @returns the stored routine.
   */
  async create(input: RoutineCreate): Promise<BotRoutine> {
    const bot = this.deps.store.getBot(input.botId)
    if (bot === undefined) throw new RoutineError('E_BOT_NOT_FOUND', 'Unknown Bot')
    const type = input.type ?? 'cron'
    const expression = type === 'cron' ? (input.cron ?? '').trim() : (input.event ?? '').trim()
    if (expression === '') throw new RoutineError('E_ROUTINE_SCHEDULE', 'Routine needs a cron expression or event name')
    if (type === 'cron' && expression.split(/\s+/).length !== 5) throw new RoutineError('E_ROUTINE_CRON', 'Cron must have five fields')
    const action = input.action ?? { kind: 'wake_session' as const, prompt: input.title }
    let sessionId = action.sessionId
    if (sessionId === undefined) {
      const live = await this.deps.orchestrator.ensurePersonalSession(bot)
      sessionId = live.sessionId
    }
    const link = this.deps.store.getSessionLink(sessionId)
    if (link === undefined || link.botId !== bot.id || link.kind !== 'personal') {
      throw new RoutineError('E_ROUTINE_SESSION', 'Routine action needs this Bot personal Session')
    }
    const routineId = makeId('routine')
    const triggerId = makeId('trigger')
    const now = nowIso()
    const prepareExpression = input.confirmBeforeMinutes === undefined || type !== 'cron'
      ? undefined
      : shiftCron(expression, input.confirmBeforeMinutes)
    if (input.confirmBeforeMinutes !== undefined && type === 'cron' && prepareExpression === undefined) {
      throw new RoutineError('E_ROUTINE_CRON', 'Confirmation needs a fixed-minute cron expression')
    }
    const prepareTriggerId = prepareExpression === undefined ? undefined : makeId('trigger')
    const routine = BotRoutineSchema.parse({
      id: routineId,
      title: input.title,
      schedule: type === 'cron' ? input.cron : `事件触发 · ${input.event}`,
      type,
      cron: type === 'cron' ? input.cron : '',
      event: type === 'event' ? input.event : '',
      timezone: input.timezone ?? 'Asia/Shanghai',
      action: { ...action, sessionId, prompt: action.prompt === '' ? input.title : action.prompt },
      ...(input.delivery === undefined ? {} : { delivery: input.delivery }),
      ...(input.confirmBeforeMinutes === undefined ? {} : { confirmBeforeMinutes: input.confirmBeforeMinutes }),
      captureArtifacts: input.captureArtifacts ?? false,
      ...(prepareTriggerId === undefined ? {} : { prepareTriggerId }),
      triggerId,
      source: 'bot',
      enabled: true,
      createdAt: now,
      updatedAt: now,
    })
    const trigger = TriggerSchema.parse({
      id: triggerId,
      name: `routine:${routine.title}`,
      scope: 'bot',
      botId: bot.id,
      type,
      expression,
      timezone: routine.timezone,
      action: { kind: 'run_routine', routineId },
      enabled: true,
      createdAt: now,
      updatedAt: now,
    })
    const prepareTrigger = prepareExpression === undefined || prepareTriggerId === undefined ? undefined : TriggerSchema.parse({
      id: prepareTriggerId,
      name: `routine:prepare:${routine.title}`,
      scope: 'bot',
      botId: bot.id,
      type: 'cron',
      expression: prepareExpression,
      timezone: routine.timezone,
      action: { kind: 'run_routine', routineId, phase: 'prepare' },
      enabled: true,
      createdAt: now,
      updatedAt: now,
    })
    if (prepareTrigger !== undefined) this.deps.store.createTrigger(prepareTrigger)
    this.deps.store.createTrigger(trigger)
    try {
      this.saveRoutine(bot, routine)
    } catch (error) {
      this.deps.store.deleteTrigger(triggerId)
      if (prepareTriggerId !== undefined) this.deps.store.deleteTrigger(prepareTriggerId)
      throw error
    }
    return routine
  }

  /**
   * List routines for one Bot.
   * @param botId - EA Bot id.
   * @returns routines in display order.
   */
  list(botId: string): BotRoutine[] {
    return this.deps.store.getBot(botId)?.routines ?? []
  }

  /**
   * Enable or disable a routine and its trigger.
   * @param botId - EA Bot id.
   * @param routineId - routine id.
   * @param enabled - desired state.
   * @returns the updated routine.
   */
  toggle(botId: string, routineId: string, enabled: boolean): BotRoutine {
    const bot = this.deps.store.getBot(botId)
    if (bot === undefined) throw new RoutineError('E_BOT_NOT_FOUND', 'Unknown Bot')
    const routine = bot.routines.find(item => item.id === routineId)
    if (routine === undefined) throw new RoutineError('E_ROUTINE_NOT_FOUND', 'Unknown routine')
    if (routine.triggerId !== undefined) this.deps.store.updateTrigger(routine.triggerId, { enabled })
    if (routine.prepareTriggerId !== undefined) this.deps.store.updateTrigger(routine.prepareTriggerId, { enabled })
    return this.saveRoutine(bot, { ...routine, enabled })
  }

  /**
   * Delete a routine and its trigger.
   * @param botId - EA Bot id.
   * @param routineId - routine id.
   * @returns whether a routine was removed.
   */
  delete(botId: string, routineId: string): boolean {
    const bot = this.deps.store.getBot(botId)
    if (bot === undefined) return false
    const routine = bot.routines.find(item => item.id === routineId)
    if (routine === undefined) return false
    if (routine.triggerId !== undefined) this.deps.store.deleteTrigger(routine.triggerId)
    if (routine.prepareTriggerId !== undefined) this.deps.store.deleteTrigger(routine.prepareTriggerId)
    this.deps.store.updateBot(bot.id, { routines: bot.routines.filter(item => item.id !== routineId) })
    return true
  }

  /**
   * Execute a routine fired by TriggerService.
   * @param trigger - trigger carrying run_routine.
   * @param _phase - reserved for the two-phase confirmation flow.
   * @returns execution result.
   */
  async execute(trigger: Trigger, _phase: 'prepare' | 'dispatch' = 'dispatch', payload?: { projectId?: string; taskId?: string; summary?: string }): Promise<unknown> {
    const routineId = trigger.action.routineId
    if (routineId === undefined) throw new RoutineError('E_ROUTINE_ACTION', 'Trigger has no routineId')
    const found = this.findRoutine(routineId)
    if (found === undefined) throw new RoutineError('E_ROUTINE_NOT_FOUND', 'Routine no longer exists')
    const { bot, routine } = found
    if (!routine.enabled) return { skipped: true }
    if (_phase === 'prepare') {
      const attention = this.deps.attention?.create({
        routineId: routine.id,
        kind: 'decision',
        question: `例行任务《${routine.title}》待确认`,
        context: routine.action?.prompt ?? routine.title,
        ...(routine.action?.sessionId === undefined ? {} : { parentSessionId: routine.action.sessionId }),
      })
      return { prepared: true, attentionId: attention?.id }
    }
    if (routine.confirmBeforeMinutes !== undefined) {
      const attention = this.deps.store.listAttention({ status: 'open' }).find(item => item.routineId === routine.id)
      if (attention !== undefined) {
        return { skipped: true, reason: 'awaiting-confirmation', attentionId: attention.id }
      }
    }
    const action = routine.action ?? { kind: 'wake_session' as const, prompt: routine.title }
    let result: unknown
    if (action.kind === 'wake_session') {
      const live = await this.deps.orchestrator.ensurePersonalSession(bot)
      const startedAt = Date.now()
      const eventContext = payload?.summary === undefined ? '' : `\n事件摘要：${payload.summary}`
      const delivered = this.deps.orchestrator.deliverSessionMessage(live.sessionId, `${action.prompt || routine.title}${eventContext}`, 'routine', { routineId })
      if (!delivered) throw new RoutineError('E_ROUTINE_WAKE', 'Routine Session could not be woken')
      result = { woke: true, sessionId: live.sessionId }
      if (routine.captureArtifacts) {
        await Promise.race([
          this.deps.orchestrator.whenSessionIdle(live.sessionId),
          new Promise(resolve => setTimeout(resolve, 5 * 60 * 1000)),
        ])
        const artifacts = this.recentArtifacts(bot.id, startedAt - 2_000)
        if (artifacts.length > 0) {
          const delivery = await this.deps.imDelivery?.deliverArtifacts(live.sessionId, `例行任务产物：${routine.title}`, `共 ${artifacts.length} 个文件`, artifacts, routine.delivery?.channel)
          result = { ...(result as Record<string, unknown>), artifacts, delivered: delivery?.delivered ?? false }
        }
      }
    } else if (action.kind === 'create_task') {
      if (action.projectId === undefined) throw new RoutineError('E_ROUTINE_PROJECT', 'create_task needs a project')
      const project = this.deps.store.getProject(action.projectId)
      if (project === undefined) throw new RoutineError('E_PROJECT_NOT_FOUND', 'Unknown project')
      const task = this.deps.tasks.create(project, {
        title: action.title ?? routine.title,
        brief: action.brief ?? action.prompt ?? routine.title,
        createdBy: 'lead',
      }, 'lead')
      result = { taskId: task.id }
    } else {
      if (action.projectId === undefined) throw new RoutineError('E_ROUTINE_PROJECT', 'notify needs a project')
      const project = this.deps.store.getProject(action.projectId)
      if (project === undefined) throw new RoutineError('E_PROJECT_NOT_FOUND', 'Unknown project')
      const message = this.deps.conversation.systemEvent(project, action.prompt || routine.title)
      result = { messageId: message.id }
    }
    if (routine.delivery !== undefined) {
      const text = `例行任务「${routine.title}」已执行：${JSON.stringify(result).slice(0, 500)}`
      await this.deps.imDelivery?.deliverRoutine(routine.action?.sessionId ?? '', text, routine.delivery.channel)
    }
    this.saveRoutine(bot, { ...routine, lastRunAt: nowIso(), lastResult: JSON.stringify(result).slice(0, 500) })
    return result
  }
}
