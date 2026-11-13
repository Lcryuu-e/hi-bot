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
import { nowIso, type EnterpriseStore } from '../store.ts'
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

  private async summarize(sessionId: string): Promise<string | undefined> {
    const text = await this.orchestrator.lastAssistantText(sessionId)
    if (text === undefined || text.trim() === '') return undefined
    const flat = text.replace(/\s+/g, ' ').trim()
    return flat.length > SUMMARY_MAX ? `${flat.slice(0, SUMMARY_MAX)}…` : flat
  }
}
