/**
 * Project calendar events and the node-date acquisition requests that feed them.
 *
 * Events are project-scoped. All Bot sessions may write; the service only
 * validates project, dates and optimistic versions.
 * @module @deepseek-ai/dsh-ea-host/services/calendar
 */
import {
  CalendarEventCreateSchema,
  CalendarEventPatchSchema,
  CalendarNodeRequestCreateSchema,
  CalendarNodeRequestSchema,
  CalendarEventSchema,
  type CalendarEvent,
  type CalendarEventCreate,
  type CalendarEventPatch,
  type CalendarNodeRequest,
  type CalendarNodeRequestCreate,
} from '@ea/shared'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'
import type { AuditService } from './memory.ts'

export interface CalendarActor {
  readonly botId?: string
  readonly sessionId?: string
  readonly type: 'bot' | 'user'
}

export class CalendarError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'CalendarError'
  }
}

export class CalendarService {
  constructor(
    private readonly store: EnterpriseStore,
    private readonly audit?: AuditService,
  ) {}

  listEvents(filter: Parameters<EnterpriseStore['listCalendarEvents']>[0] = {}): CalendarEvent[] {
    return this.store.listCalendarEvents(filter)
  }

  create(input: CalendarEventCreate, actor: CalendarActor): CalendarEvent {
    const parsed = CalendarEventCreateSchema.parse(input)
    if (this.store.getProject(parsed.projectId) === undefined) throw new CalendarError('PROJECT_NOT_FOUND', '项目不存在。')
    const at = nowIso()
    const event = CalendarEventSchema.parse({
      ...parsed,
      id: makeId('cal'),
      version: 1,
      status: parsed.status ?? 'planned',
      kind: parsed.kind ?? 'milestone',
      ...(actor.botId === undefined ? {} : { createdByBotId: actor.botId, updatedByBotId: actor.botId }),
      ...(actor.sessionId === undefined ? {} : { createdBySessionId: actor.sessionId, updatedBySessionId: actor.sessionId }),
      createdByType: actor.type,
      createdAt: at,
      updatedAt: at,
    })
    const saved = this.store.setCalendarEvent(event)
    this.audit?.append({
      actorType: actor.type === 'user' ? 'user' : 'bot',
      actorId: actor.botId,
      projectId: saved.projectId,
      action: 'calendar.create',
      decision: 'executed',
      result: saved.title,
    })
    return saved
  }

  update(id: string, patch: CalendarEventPatch, actor: CalendarActor): CalendarEvent {
    const current = this.store.getCalendarEvent(id)
    if (current === undefined) throw new CalendarError('EVENT_NOT_FOUND', '日历事项不存在。')
    const parsed = CalendarEventPatchSchema.parse(patch)
    if (parsed.expectedVersion !== undefined && parsed.expectedVersion !== current.version) {
      throw new CalendarError('VERSION_CONFLICT', '日历事项已被修改，请重新读取。')
    }
    if (parsed.date !== undefined && parsed.date < '2000-01-01') throw new CalendarError('INVALID_DATE', '日期不合法。')
    const next = CalendarEventSchema.parse({
      ...current,
      ...parsed,
      id: current.id,
      projectId: current.projectId,
      version: current.version + 1,
      updatedAt: nowIso(),
      ...(parsed.status === 'cancelled' ? { cancelledAt: nowIso() } : {}),
      ...(actor.botId === undefined ? {} : { updatedByBotId: actor.botId }),
      ...(actor.sessionId === undefined ? {} : { updatedBySessionId: actor.sessionId }),
    })
    const saved = this.store.setCalendarEvent(next)
    this.audit?.append({
      actorType: actor.type === 'user' ? 'user' : 'bot',
      actorId: actor.botId,
      projectId: saved.projectId,
      action: 'calendar.update',
      decision: 'executed',
      result: `${saved.title} v${saved.version}`,
    })
    return saved
  }

  cancel(id: string, reason: string, actor: CalendarActor): CalendarEvent {
    return this.update(id, { status: 'cancelled', reason }, actor)
  }

  pending(projectId?: string): CalendarNodeRequest[] {
    return this.store.listCalendarNodeRequests({
      ...(projectId === undefined ? {} : { projectId }),
    }).filter(item => item.status === 'pending' || item.status === 'relayed' || item.status === 'answered')
  }

  requestNode(input: CalendarNodeRequestCreate, actor: CalendarActor): CalendarNodeRequest {
    const parsed = CalendarNodeRequestCreateSchema.parse(input)
    if (this.store.getProject(parsed.projectId) === undefined) throw new CalendarError('PROJECT_NOT_FOUND', '项目不存在。')
    const existing = this.pending(parsed.projectId).find(item => item.nodeKey === parsed.nodeKey)
    if (existing !== undefined) return existing
    const at = nowIso()
    const request = CalendarNodeRequestSchema.parse({
      ...parsed,
      id: makeId('calreq'),
      status: 'pending',
      ...(actor.sessionId === undefined ? {} : { originSessionId: actor.sessionId }),
      ...(actor.botId === undefined ? {} : { requestedByBotId: actor.botId }),
      version: 1,
      createdAt: at,
      updatedAt: at,
    })
    const saved = this.store.setCalendarNodeRequest(request)
    this.audit?.append({
      actorType: actor.type === 'user' ? 'user' : 'bot',
      actorId: actor.botId,
      projectId: saved.projectId,
      action: 'calendar.request',
      decision: 'executed',
      result: saved.title,
    })
    return saved
  }

  relayNodeRequest(id: string, relaySessionId: string, relayedByBotId: string): CalendarNodeRequest {
    const current = this.store.getCalendarNodeRequest(id)
    if (current === undefined) throw new CalendarError('REQUEST_NOT_FOUND', '节点获取项不存在。')
    if (current.status === 'confirmed' || current.status === 'skipped') return current
    return this.store.setCalendarNodeRequest(CalendarNodeRequestSchema.parse({
      ...current,
      status: current.status === 'pending' ? 'relayed' : current.status,
      relaySessionId,
      relayedByBotId,
      updatedAt: nowIso(),
      version: current.version + 1,
    }))
  }

  answerNode(id: string, answerText: string, actor: CalendarActor): CalendarNodeRequest {
    const current = this.store.getCalendarNodeRequest(id)
    if (current === undefined) throw new CalendarError('REQUEST_NOT_FOUND', '节点获取项不存在。')
    if (current.status === 'confirmed' || current.status === 'skipped') throw new CalendarError('REQUEST_CLOSED', '节点获取项已关闭。')
    const next = CalendarNodeRequestSchema.parse({
      ...current,
      status: 'answered',
      answerText,
      relaySessionId: actor.sessionId ?? current.relaySessionId,
      relayedByBotId: actor.botId ?? current.relayedByBotId,
      updatedAt: nowIso(),
      version: current.version + 1,
    })
    return this.store.setCalendarNodeRequest(next)
  }

  confirmNode(id: string, input: { date: string; time?: string; actor: CalendarActor; expectedVersion?: number }): { request: CalendarNodeRequest; event: CalendarEvent } {
    const current = this.store.getCalendarNodeRequest(id)
    if (current === undefined) throw new CalendarError('REQUEST_NOT_FOUND', '节点获取项不存在。')
    if (input.expectedVersion !== undefined && input.expectedVersion !== current.version) {
      throw new CalendarError('VERSION_CONFLICT', '节点获取项已被修改，请重新读取。')
    }
    if (current.confirmedEventId !== undefined) {
      const event = this.store.getCalendarEvent(current.confirmedEventId)
      if (event !== undefined) return { request: current, event }
    }
    const event = this.create({
      projectId: current.projectId,
      title: current.title,
      date: input.date,
      ...(input.time === undefined ? {} : { time: input.time }),
      kind: current.kind,
      status: 'planned',
      nodeKey: current.nodeKey,
    }, input.actor)
    const next = this.store.setCalendarNodeRequest(CalendarNodeRequestSchema.parse({
      ...current,
      status: 'confirmed',
      confirmedDate: input.date,
      ...(input.time === undefined ? {} : { confirmedTime: input.time }),
      confirmedEventId: event.id,
      updatedAt: nowIso(),
      version: current.version + 1,
    }))
    return { request: next, event }
  }
}
