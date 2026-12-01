/** Project calendar events and node-date acquisition stay versioned and deduplicated. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ProjectSchema } from '@ea/shared'
import { CalendarService } from '../src/services/calendar.ts'
import { createStore } from '../src/store.ts'

const roots: string[] = []

function setup(): { store: ReturnType<typeof createStore>; calendar: CalendarService } {
  const root = mkdtempSync(join(tmpdir(), 'ea-calendar-'))
  roots.push(root)
  const store = createStore(root)
  store.createProject(ProjectSchema.parse({
    id: 'proj_calendar',
    name: '日历测试',
    goal: '验证日历',
    leadBotId: 'bot_lead',
    workspacePath: join(root, 'project'),
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }))
  return { store, calendar: new CalendarService(store) }
}

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('project calendar', () => {
  it('creates, lists, updates and soft-cancels one event', () => {
    const { calendar } = setup()
    const created = calendar.create({ projectId: 'proj_calendar', title: '方案交付', date: '2026-09-03' }, { type: 'bot', botId: 'bot_researcher' })
    expect(calendar.listEvents({ from: '2026-09-01', to: '2026-09-30' })).toHaveLength(1)
    const updated = calendar.update(created.id, { expectedVersion: 1, status: 'done' }, { type: 'bot', botId: 'bot_lead' })
    expect(updated.version).toBe(2)
    expect(updated.status).toBe('done')
    const cancelled = calendar.cancel(created.id, '客户延期', { type: 'bot', botId: 'bot_lead' })
    expect(cancelled.status).toBe('cancelled')
    expect(cancelled.cancelledAt).toBeDefined()
    expect(calendar.listEvents({ projectId: 'proj_calendar' })).toHaveLength(1)
  })

  it('rejects a stale expected version', () => {
    const { calendar } = setup()
    const created = calendar.create({ projectId: 'proj_calendar', title: '封标完成', date: '2026-09-06' }, { type: 'bot' })
    calendar.update(created.id, { expectedVersion: 1, title: '封标' }, { type: 'bot' })
    expect(() => calendar.update(created.id, { expectedVersion: 1, title: '过期' }, { type: 'bot' }))
      .toThrow('重新读取')
  })

  it('deduplicates a pending node request and confirms it into one event', () => {
    const { calendar, store } = setup()
    const first = calendar.requestNode({
      projectId: 'proj_calendar', nodeKey: 'delivery', title: '方案交付', question: '方案交付日期？',
    }, { type: 'bot', botId: 'bot_researcher' })
    const second = calendar.requestNode({
      projectId: 'proj_calendar', nodeKey: 'delivery', title: '重复', question: '重复？',
    }, { type: 'bot', botId: 'bot_engineer' })
    expect(second.id).toBe(first.id)
    expect(calendar.pending('proj_calendar')).toHaveLength(1)
    const answered = calendar.answerNode(first.id, '9 月 3 日', { type: 'bot', botId: 'bot_lead', sessionId: 'sess_lead' })
    expect(answered.status).toBe('answered')
    const confirmed = calendar.confirmNode(first.id, { date: '2026-09-03', actor: { type: 'bot', botId: 'bot_researcher' } })
    expect(confirmed.request.status).toBe('confirmed')
    expect(confirmed.event.title).toBe('方案交付')
    expect(store.listCalendarEvents()).toHaveLength(1)
    expect(calendar.pending('proj_calendar')).toHaveLength(0)
  })
})
