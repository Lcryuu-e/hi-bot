/**
 * Keep stage acceptance dates in the project calendar.
 *
 * The plan is authoritative; calendar rows are a time projection linked by
 * planId/stageId and never drive stage transitions.
 * @module @deepseek-ai/dsh-ea-host/services/project-plan-calendar
 */
import { CalendarEventSchema, type Project, type ProjectExecutionPlan } from '@ea/shared'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'

/** Create or refresh one calendar row for every dated stage. */
export function syncPlanCalendar(store: EnterpriseStore, project: Project, plan: ProjectExecutionPlan): void {
  const existing = store.listCalendarEvents({ projectId: project.id })
    .filter(event => event.planId === plan.id && event.role === 'stage_acceptance')
  for (const stage of plan.stages) {
    const event = existing.find(item => item.stageId === stage.id && item.status !== 'cancelled')
    if (stage.acceptanceDate === undefined) {
      if (event !== undefined) {
        store.setCalendarEvent(CalendarEventSchema.parse({ ...event, status: 'cancelled', version: event.version + 1, cancelledAt: nowIso(), updatedAt: nowIso() }))
      }
      continue
    }
    const title = '阶段验收：' + stage.title
    const status = stage.status === 'accepted' ? 'done' : 'planned'
    if (event === undefined) {
      const at = nowIso()
      store.setCalendarEvent(CalendarEventSchema.parse({
        id: makeId('cal'),
        projectId: project.id,
        planId: plan.id,
        stageId: stage.id,
        role: 'stage_acceptance',
        title,
        date: stage.acceptanceDate,
        kind: 'review',
        status,
        note: stage.acceptance.join('；').slice(0, 1000),
        createdByType: 'bot',
        createdByBotId: project.leadBotId,
        version: 1,
        createdAt: at,
        updatedAt: at,
      }))
      continue
    }
    if (event.date === stage.acceptanceDate && event.title === title && event.status === status) continue
    store.setCalendarEvent(CalendarEventSchema.parse({
      ...event,
      title,
      date: stage.acceptanceDate,
      status,
      note: stage.acceptance.join('；').slice(0, 1000),
      version: event.version + 1,
      updatedAt: nowIso(),
    }))
  }
}
