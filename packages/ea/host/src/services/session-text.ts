/**
 * Small text projections over durable Session events used by topic handoffs.
 * @module @deepseek-ai/dsh-ea-host/session-text
 */

/** Flatten a message content block array (or string) to plain text. */
export function textOfContent(content: unknown): string {
  if (!content) return ''
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((block) => {
      if (!block || typeof block !== 'object') return ''
      const typed = block as { type?: string; text?: string }
      return typed.type === 'text' && typeof typed.text === 'string' ? typed.text : ''
    })
    .filter(Boolean)
    .join('\n')
}

/**
 * Last assistant text in a Session log, for a topic handoff summary.
 * @param events - durable Session events in order.
 * @returns flat text, or undefined when no assistant text exists.
 */
export function lastAssistantTextOf(events: readonly unknown[]): string | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index] as { type?: string; data?: { message?: { content?: unknown } } } | undefined
    if (event?.type !== 'assistant/message') continue
    const text = textOfContent(event.data?.message?.content).replace(/\s+/g, ' ').trim()
    if (text !== '') return text
  }
  return undefined
}
