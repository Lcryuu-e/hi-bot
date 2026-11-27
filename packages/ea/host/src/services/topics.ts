/**
 * Topic handoff for a Bot's long personal conversation.
 *
 * A long-running Bot conversation mixes unrelated tasks. Starting a new topic
 * creates a fresh Session in the same Bot workspace, records a dated handoff in
 * the Bot's memory, and leaves the previous Session intact for history. The new
 * Session receives the handoff as context (not a model turn), so its first user
 * message continues with a small prompt and the Bot's durable memory.
 * @module @deepseek-ai/dsh-ea-host/topics
 */
import type { Bot } from '@ea/shared'
import { makeId, nowIso, type EnterpriseStore, type TopicSegment } from '../store.ts'
import type { BotMemoryService } from './bot-memory.ts'

/** Failure with a stable code the API can return. */
export class TopicError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'TopicError'
  }
}

/** Orchestrator operations a topic handoff needs. */
export interface TopicOrchestrator {
  lastAssistantText: (sessionId: string) => Promise<string | undefined>
  createTopicSession: (bot: Bot, title: string) => Promise<{ sessionId: string }>
  deliverSessionMessage: (sessionId: string, text: string, sourceKind: string, extra?: Record<string, unknown>, wake?: boolean) => boolean
}

/** Service options. */
export interface TopicsOptions {
  store: EnterpriseStore
  orchestrator: TopicOrchestrator
  botMemory: BotMemoryService
  log?: (...args: unknown[]) => void
}

/** Result of starting a new topic. */
export interface TopicStartResult {
  readonly sessionId: string
  readonly summary?: string
  readonly title: string
}

/** Longest handoff excerpt carried into the new Session. */
const SUMMARY_MAX = 600
const CONTEXT_MAX = 360
const INACTIVITY_MS = 7 * 24 * 60 * 60 * 1000
const BOUNDARY_CUES = /换个话题|换一个话题|新话题|另一件事|另一个问题|另外问一下/
const CONTINUATION_CUES = /^(继续|然后|接着|刚才|上面|这个|那个|它|再|还有|改成|调整|补充)/

/** Short human title for a new segment, without a model call. */
function topicTitle(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > 28 ? `${flat.slice(0, 28)}…` : flat || '新话题'
}

/** Rough semantic distance from the current topic title. */
function novelty(title: string, text: string): number {
  const tokens = (value: string): Set<string> => {
    const matches = value.toLowerCase().match(/[a-z0-9]+|[\u4e00-\u9fff]{2}/g) ?? []
    return new Set(matches)
  }
  const old = tokens(title)
  const next = tokens(text)
  if (old.size === 0 || next.size === 0) return 1
  let shared = 0
  for (const token of next) if (old.has(token)) shared += 1
  return 1 - shared / Math.min(old.size, next.size)
}

/**
 * Start a new topic Session for one Bot and hand over the previous outcome.
 */
export class TopicService {
  private readonly store: EnterpriseStore
  private readonly orchestrator: TopicOrchestrator
  private readonly botMemory: BotMemoryService
  private readonly log: (...args: unknown[]) => void

  constructor(options: TopicsOptions) {
    this.store = options.store
    this.orchestrator = options.orchestrator
    this.botMemory = options.botMemory
    this.log = options.log ?? (() => {})
  }

  /**
   * Create the new topic Session and carry the previous conclusion over.
   * @param input - Bot, current Session, and optional title.
   * @returns the new Session, its title, and the carried summary.
   */
  async start(input: { botId: string; fromSessionId: string; title?: string }): Promise<TopicStartResult> {
    const bot = this.store.getBot(input.botId)
    if (bot === undefined || !bot.enabled) {
      throw new TopicError('E_BOT_NOT_FOUND', `找不到可用的 Bot：${input.botId}`)
    }
    const from = this.store.getSessionLink(input.fromSessionId)
    if (from === undefined || from.botId !== bot.id) {
      throw new TopicError('E_SCOPE', '当前会话不属于这个 Bot。')
    }
    if (from.kind !== 'personal') {
      throw new TopicError('E_SCOPE', '只有 Bot 的个人会话可以开启新话题。')
    }
    const summary = await this.summarize(input.fromSessionId)
    const title = (input.title ?? '').trim() || `${bot.name} · 新话题 ${new Date().toISOString().slice(5, 10)}`
    const { sessionId } = await this.orchestrator.createTopicSession(bot, title)

    try {
      await this.botMemory.write(bot.id, {
        layer: 'logs',
        content: `${nowIso().slice(0, 16).replace('T', ' ')} · 新话题：从会话 ${input.fromSessionId} 切换。上一段摘要：${summary === undefined ? '（未生成）' : summary.slice(0, 240)}`,
      })
    } catch (error) {
      this.log('topic handoff memory write failed', bot.id, error)
    }

    const note = [
      '[新话题] 这是从上一段对话切换来的新会话。',
      summary === undefined
        ? '上一段没有可用的结论摘要；需要背景时用 bot_memory_search 检索你的长期记忆和日志。'
        : `上一段最后的结论：${summary}`,
      '需要更早的细节时用 bot_memory_search 检索你的记忆/日志，不要要求用户重复背景。',
    ].join('\n')
    const delivered = this.orchestrator.deliverSessionMessage(sessionId, note, 'ea-new-topic', {
      fromSessionId: input.fromSessionId,
      botId: bot.id,
    }, false)
    if (!delivered) this.log('topic handoff note not delivered', sessionId)

    return { sessionId, title, ...(summary === undefined ? {} : { summary }) }
  }

  /**
   * Observe one inbound user message and keep the invisible topic segment
   * metadata current. A long gap, an explicit topic cue, or a strong semantic
   * shift opens a new segment without changing the Session id.
   * @param input - Session, user text, and message source.
   * @returns the active segment after observation.
   */
  observe(input: { sessionId: string; text: string; sourceKind: string }): TopicSegment | undefined {
    const text = input.text.replace(/\s+/g, ' ').trim()
    if (text === '') return this.store.activeTopicSegment(input.sessionId)
    if (input.sourceKind !== 'user' && input.sourceKind !== 'plugin:dsh-im') return this.store.activeTopicSegment(input.sessionId)
    const link = this.store.getSessionLink(input.sessionId)
    if (link === undefined || (link.kind !== 'personal' && link.kind !== 'lead')) return undefined
    const bot = this.store.getBot(link.botId)
    if (bot === undefined) return undefined
    const current = this.store.activeTopicSegment(input.sessionId)
    const at = nowIso()
    if (current === undefined) {
      return this.store.setTopicSegment({
        id: makeId('topic'), sessionId: input.sessionId, botId: bot.id,
        title: topicTitle(text), startedAt: at, lastAt: at, turnCount: 1, status: 'active', lastMessage: topicTitle(text),
      })
    }
    const gap = Date.parse(at) - Date.parse(current.lastAt)
    const cue = BOUNDARY_CUES.test(text)
    const continuation = CONTINUATION_CUES.test(text) || text.length < 6
    const semanticShift = !continuation && current.turnCount >= 2 && novelty(current.title, text) >= 0.82
    if (gap > INACTIVITY_MS || cue || semanticShift) {
      const closed = this.store.setTopicSegment({ ...current, status: 'closed', lastAt: at })
      const next = this.store.setTopicSegment({
        id: makeId('topic'), sessionId: input.sessionId, botId: bot.id,
        title: topicTitle(text), startedAt: at, lastAt: at, turnCount: 1, status: 'active', lastMessage: topicTitle(text),
      })
      void this.closeTopic(bot, closed, next, input.sessionId)
      return next
    }
    return this.store.setTopicSegment({
      ...current, lastAt: at, turnCount: current.turnCount + 1, lastMessage: topicTitle(text),
    })
  }

  /**
   * Summarize the closed topic from its last answer, persist a compact log,
   * then give the model one bounded context note for the new topic.
   * @param bot - Bot that owns the conversation.
   * @param closed - Segment being closed.
   * @param next - Segment just opened.
   * @param sessionId - Continuous Session receiving the note.
   */
  private async closeTopic(bot: Bot, closed: TopicSegment, next: TopicSegment, sessionId: string): Promise<void> {
    try {
      const answer = await this.orchestrator.lastAssistantText(sessionId)
      const source = answer?.trim() || closed.summary || closed.title
      const flat = source.replace(/\s+/g, ' ').trim()
      const summary = flat.length > SUMMARY_MAX ? `${flat.slice(0, SUMMARY_MAX)}…` : flat
      this.store.setTopicSegment({ ...closed, summary })
      await this.botMemory.write(bot.id, {
        layer: 'logs',
        content: `${nowIso().slice(0, 16).replace('T', ' ')} · 话题摘要「${closed.title}」：${summary.slice(0, 240)}`,
      })
      const note = [
        `[话题上下文] 当前话题：${next.title}`,
        `上一话题摘要：${summary.slice(0, CONTEXT_MAX)}`,
        '旧话题只作背景；需要细节时用 bot_memory_search 检索，不要要求用户重述。',
      ].join('\n')
      this.orchestrator.deliverSessionMessage(sessionId, note, 'ea-topic-context', {
        topicId: next.id,
        previousTopicId: closed.id,
      }, false)
    } catch (error) {
      this.log('topic summary failed', bot.id, error)
    }
  }

  private async summarize(sessionId: string): Promise<string | undefined> {
    const text = await this.orchestrator.lastAssistantText(sessionId)
    if (text === undefined || text.trim() === '') return undefined
    const flat = text.replace(/\s+/g, ' ').trim()
    return flat.length > SUMMARY_MAX ? `${flat.slice(0, SUMMARY_MAX)}…` : flat
  }
}
