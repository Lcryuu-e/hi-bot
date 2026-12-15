/**
 * Lightweight M1 trigger engine.
 *
 * Time triggers use a bounded five-field cron matcher evaluated once a minute;
 * domain events are emitted by the task/feedback services. Delivery is local
 * and runs through the same services as model tools, so approvals and audit
 * still apply to every external action.
 */
import { TriggerSchema, type Trigger } from '@ea/shared'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'
import type { AgentOrchestrator } from './agents.ts'
import type { ApprovalService } from './approvals.ts'
import type { ProjectConversationService } from './conversation.ts'
import type { AuditService } from './memory.ts'
import type { ProjectService } from './projects.ts'
import type { TaskService } from './tasks.ts'
import type { OntologyRuntimeLike } from '../ontology-contract.ts'
import type { DefaultsService } from './defaults.ts'

export interface TriggerServiceOptions {
  store: EnterpriseStore
  projects: ProjectService
  tasks: TaskService
  conversation: ProjectConversationService
  approvals: ApprovalService
  orchestrator: AgentOrchestrator
  audit: AuditService
  ontology?: OntologyRuntimeLike
  defaults?: DefaultsService
  /** RoutineService executes a routine when its Trigger fires. */
  runRoutine?: (trigger: Trigger, phase: 'prepare' | 'dispatch', payload?: { projectId?: string; taskId?: string; summary?: string }) => Promise<unknown>
  log?: (...args: unknown[]) => void
}

function parseField(field: string, min: number, max: number): Set<number> {
  const values = new Set<number>()
  for (const part of field.split(',')) {
    const token = part.trim()
    if (!token) continue
    const stepMatch = token.match(/^\*\/(\d+)$/)
    if (stepMatch) {
      const step = Math.max(1, Number(stepMatch[1]))
      for (let value = min; value <= max; value += step) values.add(value)
      continue
    }
    if (token === '*') {
      for (let value = min; value <= max; value += 1) values.add(value)
      continue
    }
    const rangeMatch = token.match(/^(\d+)-(\d+)$/)
    if (rangeMatch) {
      const start = Math.max(min, Number(rangeMatch[1]))
      const end = Math.min(max, Number(rangeMatch[2]))
      for (let value = start; value <= end; value += 1) values.add(value)
      continue
    }
    const number = Number(token)
    if (Number.isInteger(number) && number >= min && number <= max) values.add(number)
  }
  return values
}

/** Five-field cron: minute hour day-of-month month day-of-week (0/7 = Sunday). */
export function cronMatches(expression: string, date = new Date()): boolean {
  const parts = expression.trim().split(/\s+/)
  if (parts.length !== 5) return false
  const [minute, hour, day, month, weekday] = parts
  const mins = parseField(minute!, 0, 59)
  const hours = parseField(hour!, 0, 23)
  const days = parseField(day!, 1, 31)
  const months = parseField(month!, 1, 12)
  const weekdays = parseField(weekday!, 0, 7)
  if (weekdays.has(7)) weekdays.add(0)
  return (
    mins.has(date.getMinutes()) &&
    hours.has(date.getHours()) &&
    days.has(date.getDate()) &&
    months.has(date.getMonth() + 1) &&
    weekdays.has(date.getDay())
  )
}

export class TriggerService {
  private timer?: ReturnType<typeof setInterval>
  private lastCronMinute = new Map<string, string>()
  private runCounts = new Map<string, number[]>()
  private readonly deps: TriggerServiceOptions

  constructor(options: TriggerServiceOptions) {
    this.deps = options
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => {
      this.tick().catch(error => { this.deps.log?.('trigger tick failed', error) })
    }, 30_000)
    if (typeof this.timer.unref === 'function') this.timer.unref()
    this.tick().catch(error => { this.deps.log?.('trigger tick failed', error) })
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = undefined
  }

  private withinRateLimit(trigger: Trigger): boolean {
    const now = Date.now()
    const recent = (this.runCounts.get(trigger.id) ?? []).filter(at => now - at < 60 * 60 * 1000)
    if (recent.length >= trigger.maxRunsPerHour) {
      this.runCounts.set(trigger.id, recent)
      return false
    }
    recent.push(now)
    this.runCounts.set(trigger.id, recent)
    return true
  }

  async tick(): Promise<void> {
    const now = new Date()
    const minuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}-${now.getMinutes()}`
    for (const trigger of this.deps.store.listTriggers()) {
      if (!trigger.enabled || trigger.type !== 'cron') continue
      if (this.lastCronMinute.get(trigger.id) === minuteKey) continue
      if (!cronMatches(trigger.expression, now)) continue
      this.lastCronMinute.set(trigger.id, minuteKey)
      if (!this.withinRateLimit(trigger)) continue
      await this.run(trigger, 'cron')
    }
  }

  /** Fire event triggers; failures are logged and never block the domain write. */
  async emit(event: string, payload: { projectId?: string; taskId?: string; summary?: string } = {}): Promise<void> {
    for (const trigger of this.deps.store.listTriggers()) {
      if (!trigger.enabled || trigger.type !== 'event' || trigger.expression !== event) continue
      if (trigger.projectId && payload.projectId && trigger.projectId !== payload.projectId) continue
      if (!this.withinRateLimit(trigger)) continue
      await this.run(trigger, `event:${event}`, payload)
    }
  }

  async run(trigger: Trigger, source: string, payload?: { projectId?: string; taskId?: string; summary?: string }): Promise<unknown> {
    try {
      const result = await this.executeAction(trigger, payload)
      this.deps.store.updateTrigger(trigger.id, {
        lastRunAt: nowIso(),
        lastResult: `[${source}] ${JSON.stringify(result).slice(0, 1000)}`,
      })
      this.deps.audit.append({
        actorType: 'system',
        projectId: trigger.projectId,
        action: `trigger.run:${trigger.type}`,
        decision: 'executed',
        result: `${source} ${trigger.name}`,
      })
      return result
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.deps.store.updateTrigger(trigger.id, {
        lastRunAt: nowIso(),
        lastResult: `[${source}] ERROR ${message}`,
      })
      this.deps.log?.('trigger run failed', trigger.id, error)
      this.deps.audit.append({
        actorType: 'system',
        projectId: trigger.projectId,
        action: `trigger.run:${trigger.type}`,
        decision: 'failed',
        result: message,
      })
      return { ok: false, error: message }
    }
  }

  private async executeAction(trigger: Trigger, payload?: { projectId?: string; taskId?: string; summary?: string }): Promise<unknown> {
    const action = trigger.action
    const projectId = action.projectId ?? trigger.projectId
    const project = projectId ? this.deps.store.getProject(projectId) : undefined
    if (action.kind === 'create_task') {
      if (!project) throw new Error('Trigger create_task needs a project')
      const task = this.deps.tasks.create(
        project,
        { title: action.title ?? trigger.name, brief: action.prompt ?? trigger.name, createdBy: 'lead' },
        'lead',
      )
      return { taskId: task.id }
    }
    if (action.kind === 'wake_bot') {
      if (!project) throw new Error('Trigger wake_bot needs a project')
      await this.deps.orchestrator.wakeLeadWithInstruction(project, action.prompt ?? `[自动化] ${trigger.name}`)
      return { woke: true, sessionId: project.id }
    }
    if (action.kind === 'notify') {
      if (!project) throw new Error('Trigger notify needs a project')
      const message = this.deps.conversation.systemEvent(project, action.prompt ?? `[自动化] ${trigger.name}`)
      return { messageId: message.id }
    }
    if (action.kind === 'run_routine') {
      if (this.deps.runRoutine === undefined) throw new Error('Routine runner is not configured')
      if (action.routineId === undefined) throw new Error('run_routine needs a routineId')
      return this.deps.runRoutine(trigger, action.phase ?? 'dispatch', payload)
    }
    if (action.kind === 'run_action') {
      if (!this.deps.ontology) throw new Error('Ontology runtime is not loaded')
      const [domain, ...rest] = (action.ontologyAction ?? '').split(':')
      const defaults = this.deps.defaults?.get()
      const result = await this.deps.ontology.execute({
        domainId: domain || defaults?.ontology.defaultDomain || 'project-delivery',
        action: rest.join(':') || action.ontologyAction || '',
        params: action.params ?? {},
        actor: { botId: action.botId, projectId },
        ...(defaults === undefined ? {} : { approvalFloor: defaults.approval.minRiskForApproval }),
      })
      if (result.approvalRequired) {
        const approval = this.deps.approvals.create({
          projectId,
          botId: action.botId,
          action: action.ontologyAction ?? 'ontology:unknown',
          risk: result.decision.risk,
          payload: action.params ?? {},
          reason: `自动化触发器 ${trigger.name} 需要审批`,
        })
        return { ...result, approvalId: approval.id }
      }
      return result
    }
    return { skipped: true }
  }
}

/** Helper used by the API to run a trigger immediately. */
export async function runTriggerNow(service: TriggerService, trigger: Trigger): Promise<unknown> {
  return service.run(trigger, 'manual')
}

export function newTrigger(input: Partial<Trigger>): Trigger {
  const at = nowIso()
  return TriggerSchema.parse({
    ...input,
    id: input.id ?? makeId('trg'),
    createdAt: input.createdAt ?? at,
    updatedAt: at,
  })
}
