/**
 * Real Bot routines: a BotRoutine is backed by one TriggerService trigger.
 *
 * Legacy rows without triggerId remain prompt-only; new rows are created by
 * RoutineService and can wake a personal Session, create a project task or
 * post a project notification.
 * @module @deepseek-ai/dsh-ea-host/routines
 */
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
}

/** Own routine lifecycle and execution. */
export class RoutineService {
  private readonly deps: {
    store: EnterpriseStore
    triggers: TriggerService
    orchestrator: AgentOrchestrator
    tasks: TaskService
    conversation: ProjectConversationService
    log?: (...args: unknown[]) => void
  }

  constructor(options: {
    store: EnterpriseStore
    triggers: TriggerService
    orchestrator: AgentOrchestrator
    tasks: TaskService
    conversation: ProjectConversationService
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
    const routine = BotRoutineSchema.parse({
      id: routineId,
      title: input.title,
      schedule: type === 'cron' ? input.cron : `事件触发 · ${input.event}`,
      type,
      cron: type === 'cron' ? input.cron : '',
      event: type === 'event' ? input.event : '',
      timezone: input.timezone ?? 'Asia/Shanghai',
      action: { ...action, sessionId, prompt: action.prompt === '' ? input.title : action.prompt },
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
    this.deps.store.createTrigger(trigger)
    try {
      this.saveRoutine(bot, routine)
    } catch (error) {
      this.deps.store.deleteTrigger(triggerId)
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
    this.deps.store.updateBot(bot.id, { routines: bot.routines.filter(item => item.id !== routineId) })
    return true
  }

  /**
   * Execute a routine fired by TriggerService.
   * @param trigger - trigger carrying run_routine.
   * @param _phase - reserved for the two-phase confirmation flow.
   * @returns execution result.
   */
  async execute(trigger: Trigger, _phase: 'prepare' | 'dispatch' = 'dispatch'): Promise<unknown> {
    const routineId = trigger.action.routineId
    if (routineId === undefined) throw new RoutineError('E_ROUTINE_ACTION', 'Trigger has no routineId')
    const found = this.findRoutine(routineId)
    if (found === undefined) throw new RoutineError('E_ROUTINE_NOT_FOUND', 'Routine no longer exists')
    const { bot, routine } = found
    if (!routine.enabled) return { skipped: true }
    const action = routine.action ?? { kind: 'wake_session' as const, prompt: routine.title }
    let result: unknown
    if (action.kind === 'wake_session') {
      const live = await this.deps.orchestrator.ensurePersonalSession(bot)
      const delivered = this.deps.orchestrator.deliverSessionMessage(live.sessionId, action.prompt || routine.title, 'routine', { routineId })
      if (!delivered) throw new RoutineError('E_ROUTINE_WAKE', 'Routine Session could not be woken')
      result = { woke: true, sessionId: live.sessionId }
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
    this.saveRoutine(bot, { ...routine, lastRunAt: nowIso(), lastResult: JSON.stringify(result).slice(0, 500) })
    return result
  }
}
