/** Structured human escalation stays open until answered and is idempotent. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStore } from '../src/store.ts'
import { AttentionService } from '../src/services/attention.ts'

const roots: string[] = []

function setup(): { store: ReturnType<typeof createStore>; attention: AttentionService } {
  const root = mkdtempSync(join(tmpdir(), 'ea-attention-'))
  roots.push(root)
  const store = createStore(root)
  return { store, attention: new AttentionService({ store }) }
}

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('attention', () => {
  it('deduplicates an open item and answers it', () => {
    const { store, attention } = setup()
    const first = attention.create({ projectId: 'p1', taskId: 't1', kind: 'acceptance', question: '通过吗？' })
    const second = attention.create({ projectId: 'p1', taskId: 't1', kind: 'acceptance', question: '重复' })
    expect(second.id).toBe(first.id)
    const answered = attention.answer(first.id, { answer: '通过' })
    expect(answered?.status).toBe('answered')
    expect(store.getAttention(first.id)?.answer).toBe('通过')
  })

  it('delivers an answer to the configured lead channel once', async () => {
    const { store } = setup()
    let delivered = 0
    const attention = new AttentionService({
      store,
      deliver: async () => {
        delivered += 1
        return { delivered: true }
      },
    })
    const item = attention.create({ projectId: 'p1', kind: 'acceptance', question: '通过吗？' })
    attention.answer(item.id, { answer: '通过' })
    const first = await attention.deliver(item.id)
    const second = await attention.deliver(item.id)
    expect(delivered).toBe(1)
    expect(first?.deliveryStatus).toBe('delivered')
    expect(second?.deliveryStatus).toBe('delivered')
  })

  it('does not answer a closed item twice', () => {
    const { attention } = setup()
    const item = attention.create({ projectId: 'p1', kind: 'decision', question: '选哪个？' })
    expect(attention.answer(item.id, { answer: 'A' })?.status).toBe('answered')
    expect(attention.answer(item.id, { answer: 'B' })).toBeUndefined()
  })

  it('keeps a live question and retires a dead one when the inbox is read', () => {
    const { store } = setup()
    let live = true
    const attention = new AttentionService({
      store,
      isQuestionAnswerable: (sessionId, callId) => live && sessionId === 's1' && callId === 'call_1',
    })
    const item = attention.create({ projectId: 'p1', kind: 'decision', sessionId: 's1', callId: 'call_1', question: '选哪个？' })
    expect(attention.list({ status: 'open' }).map(row => row.id)).toContain(item.id)
    live = false
    expect(attention.list({ status: 'open' }).map(row => row.id)).not.toContain(item.id)
    expect(store.getAttention(item.id)?.status).toBe('cancelled')
    expect(store.getAttention(item.id)?.answer).toBe('所属会话已不在等待该提问，本条已失效')
  })

  it('does not retire another task\'s question when no project scope is given', () => {
    const { store } = setup()
    const attention = new AttentionService({ store })
    // A Worker turn passes no project scope: only its own Session may be retired.
    const mine = attention.create({ projectId: 'p1', taskId: 't1', kind: 'decision', sessionId: 'worker-a', callId: 'call_a', question: 'A' })
    const theirs = attention.create({ projectId: 'p1', taskId: 't2', kind: 'decision', sessionId: 'worker-b', callId: 'call_b', question: 'B' })
    attention.retireForNewTurn({ sessionId: 'worker-a', isLive: () => false })
    expect(store.getAttention(mine.id)?.status).toBe('cancelled')
    expect(store.getAttention(theirs.id)?.status).toBe('open')
  })

  it('gives a second personal question its own record', () => {
    const { store } = setup()
    const attention = new AttentionService({ store })
    // Personal questions carry no project, task, or delegation: only the parent
    // Session marks their scope, so an old open record must not be reused.
    const first = attention.create({ kind: 'decision', parentSessionId: 's1', sessionId: 's1', callId: 'call_a', question: '时区？' })
    const second = attention.create({ kind: 'decision', parentSessionId: 's1', sessionId: 's1', callId: 'call_b', question: '语言？' })
    expect(second.id).not.toBe(first.id)
    expect(store.getAttention(first.id)?.status).toBe('open')
    expect(store.getAttention(second.id)?.callId).toBe('call_b')
  })

  it('retires the previous turn\'s question when a new user turn starts', () => {
    const { store } = setup()
    const attention = new AttentionService({ store })
    const old = attention.create({ projectId: 'p1', kind: 'decision', sessionId: 's1', callId: 'call_old', question: '上一轮' })
    const other = attention.create({ projectId: 'p2', kind: 'decision', sessionId: 's2', callId: 'call_other', question: '别的项目' })
    const retired = attention.retireForNewTurn({ sessionId: 's1', projectId: 'p1', isLive: () => false })
    expect(retired).toEqual([old.id])
    expect(store.getAttention(old.id)?.status).toBe('cancelled')
    expect(store.getAttention(other.id)?.status).toBe('open')
  })

  it('keeps a question that still has a foreground wait', () => {
    const { store } = setup()
    const attention = new AttentionService({ store })
    const live = attention.create({ projectId: 'p1', kind: 'decision', sessionId: 's1', callId: 'call_live', question: '等待中' })
    const stale = attention.create({ projectId: 'p2', kind: 'decision', sessionId: 's1', callId: 'call_stale', question: '已超时' })
    attention.retireForNewTurn({ sessionId: 's1', projectId: 'p1', isLive: (_sessionId, callId) => callId === 'call_live' })
    expect(store.getAttention(live.id)?.status).toBe('open')
    expect(store.getAttention(stale.id)?.status).toBe('cancelled')
  })

  it('retires an escalation card once its approval is decided', () => {
    const { store } = setup()
    const attention = new AttentionService({ store })
    const card = attention.create({ projectId: 'p1', kind: 'blocked', question: '审批超过 10 分钟未处理：tool:bash', evidence: ['appr_1'] })
    const other = attention.create({ projectId: 'p2', kind: 'blocked', question: '另一件事', evidence: ['appr_2'] })
    for (const item of store.listAttention({ status: 'open' })) {
      if (!Array.isArray(item.evidence) || !item.evidence.includes('appr_1')) continue
      attention.expire(item.id, '审批已处理（rejected），本条已失效')
    }
    expect(store.getAttention(card.id)?.status).toBe('cancelled')
    expect(store.getAttention(card.id)?.answer).toContain('rejected')
    expect(store.getAttention(other.id)?.status).toBe('open')
  })

  it('expires a question after the 24 hour fallback', () => {
    const { store } = setup()
    const attention = new AttentionService({ store, isQuestionAnswerable: () => true })
    const item = attention.create({ projectId: 'p1', kind: 'decision', sessionId: 's1', callId: 'call_1', question: '选哪个？' })
    const start = Date.now()
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(start + 25 * 60 * 60_000))
      expect(attention.list({ status: 'open' }).map(row => row.id)).not.toContain(item.id)
    } finally {
      vi.useRealTimers()
    }
    expect(store.getAttention(item.id)?.status).toBe('cancelled')
    expect(store.getAttention(item.id)?.answer).toBe('提问已超过 24 小时未回答，所属会话可能已继续，本条已失效')
  })

  it('expires one question by its call and leaves the others open', () => {
    const { store } = setup()
    const attention = new AttentionService({ store, isQuestionAnswerable: () => true })
    const one = attention.create({ projectId: 'p1', kind: 'decision', sessionId: 's1', callId: 'call_a', question: 'A？' })
    const two = attention.create({ projectId: 'p1', kind: 'decision', sessionId: 's1', callId: 'call_b', question: 'B？' })
    const expired = attention.expireQuestion('s1', 'call_a', '提问已超时未回答，本条已失效')
    expect(expired?.id).toBe(one.id)
    expect(store.getAttention(one.id)?.status).toBe('cancelled')
    expect(store.getAttention(two.id)?.status).toBe('open')
    // A second expiry for the same call is a no-op that leaves the cancelled record alone.
    expect(attention.expireQuestion('s1', 'call_a', '重复')).toBeUndefined()
    expect(store.getAttention(one.id)?.status).toBe('cancelled')
  })

  it('keeps a still-waiting question open past the 24 hour fallback', () => {
    const { store } = setup()
    const attention = new AttentionService({
      store,
      isQuestionAnswerable: () => true,
      isQuestionWaiting: () => true,
    })
    const item = attention.create({ projectId: 'p1', kind: 'decision', sessionId: 's1', callId: 'call_wait', question: '选哪个？' })
    const start = Date.now()
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(start + 25 * 60 * 60_000))
      expect(attention.list({ status: 'open' }).map(row => row.id)).toContain(item.id)
    } finally {
      vi.useRealTimers()
    }
    expect(store.getAttention(item.id)?.status).toBe('open')
  })
})
