/**
 * Topic handoff: Session creation, carried summary, memory log, and the
 * context-only delivery of the handoff note.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createStore, nowIso, type EnterpriseStore } from '../src/store.ts'
import { BotMemoryService } from '../src/services/bot-memory.ts'
import { TopicError, TopicService, type TopicOrchestrator } from '../src/services/topics.ts'
import { lastAssistantTextOf } from '../src/services/session-text.ts'

const roots: string[] = []

function tempStore(): EnterpriseStore {
  const root = mkdtempSync(join(tmpdir(), 'ea-topic-'))
  roots.push(root)
  return createStore(root)
}

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

interface Recorder {
  delivered: Array<{ sessionId: string; text: string; sourceKind: string; wake: boolean }>
  created: Array<{ botId: string; title: string }>
}

function fakeOrchestrator(summary: string | undefined): { orchestrator: TopicOrchestrator; rec: Recorder } {
  const rec: Recorder = { delivered: [], created: [] }
  return {
    rec,
    orchestrator: {
      lastAssistantText: async () => summary,
      createTopicSession: async (bot, title) => {
        rec.created.push({ botId: bot.id, title })
        return { sessionId: 'session-new-topic' }
      },
      deliverSessionMessage: (sessionId, text, sourceKind, _extra, wake = true) => {
        rec.delivered.push({ sessionId, text, sourceKind, wake })
        return true
      },
    },
  }
}

function personalLink(store: EnterpriseStore, botId = 'bot_lead', kind: 'personal' | 'worker' = 'personal'): string {
  const sessionId = 'session-current'
  store.setSessionLink({ sessionId, botId, kind, createdAt: nowIso() })
  return sessionId
}

describe('lastAssistantTextOf', () => {
  it('returns the newest assistant text and ignores reasoning-only messages', () => {
    const events = [
      { type: 'user/message', data: { message: { content: [{ type: 'text', text: 'hi' }] } } },
      { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'first' }] } } },
      { type: 'assistant/message', data: { message: { content: [{ type: 'reasoning', text: 'thinking' }] } } },
      { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'final answer' }] } } },
    ]
    expect(lastAssistantTextOf(events)).toBe('final answer')
    expect(lastAssistantTextOf([])).toBeUndefined()
  })
})

describe('topic service', () => {
  it('creates a new Session, carries the summary, and records the handoff', async () => {
    const store = tempStore()
    const memory = new BotMemoryService({ botsDir: join(store.paths.root, 'bots') })
    const { orchestrator, rec } = fakeOrchestrator('上一段的结论是 X。')
    const service = new TopicService({ store, orchestrator, botMemory: memory })
    const fromSessionId = personalLink(store)

    const result = await service.start({ botId: 'bot_lead', fromSessionId })

    expect(result.sessionId).toBe('session-new-topic')
    expect(result.title).toContain('新话题')
    expect(result.summary).toBe('上一段的结论是 X。')
    expect(rec.created).toHaveLength(1)
    expect(rec.delivered[0]?.sourceKind).toBe('ea-new-topic')
    expect(rec.delivered[0]?.wake).toBe(false)
    expect(rec.delivered[0]?.text).toContain('上一段的结论是 X。')
    const log = memory.readLog('bot_lead').content
    expect(log).toContain(fromSessionId)
    expect(log).toContain('上一段的结论是 X。')
  })

  it('works without a summary and refuses non-personal Sessions', async () => {
    const store = tempStore()
    const memory = new BotMemoryService({ botsDir: join(store.paths.root, 'bots') })
    const empty = fakeOrchestrator(undefined)
    const service = new TopicService({ store, orchestrator: empty.orchestrator, botMemory: memory })
    const fromSessionId = personalLink(store)
    const result = await service.start({ botId: 'bot_lead', fromSessionId })
    expect(result.summary).toBeUndefined()
    expect(empty.rec.delivered[0]?.text).toContain('bot_memory_search')

    const worker = personalLink(store, 'bot_researcher', 'worker')
    await expect(service.start({ botId: 'bot_researcher', fromSessionId: worker }))
      .rejects.toBeInstanceOf(TopicError)
  })
})
