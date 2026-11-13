/**
 * Session→Bot/Project links shared by every product surface.
 *
 * The Host owns the mapping; the client keeps one refreshed copy so the
 * sidebar, the right panel seat and the session-header menu all answer from the
 * same facts. The copy is an observable source: components subscribe to it and
 * the context-menu registry observes it.
 * @module @deepseek-ai/dsh-ea-ui/client/session/links
 */

import { botsApi } from '../api.ts'

/** One Host-owned link row. */
export interface SessionLinkRow {
  readonly sessionId: string
  readonly botId: string
  readonly kind: string
  readonly projectId?: string | null
}

/** Refreshed link table. */
export interface LinkIndex {
  /** Current rows; the reference changes only when a refresh lands. */
  getSnapshot(): readonly SessionLinkRow[]
  /**
   * Subscribe to refreshes.
   * @param listener - invalidation callback.
   * @returns unsubscribe.
   */
  subscribe(listener: () => void): () => void
  /** Fetch the table again, unless a request is already in flight. */
  refresh(): void
  /**
   * Link of one Session.
   * @param sessionId - Session to look up.
   * @returns the row, or undefined when the Session has no EA link.
   */
  find(sessionId: string): SessionLinkRow | undefined
}

/**
 * Create the link table.
 * @returns an empty table that fills on the first refresh.
 */
export function createLinkIndex(): LinkIndex {
  let rows: readonly SessionLinkRow[] = []
  let loading = false
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => rows,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    refresh: () => {
      if (loading) return
      loading = true
      void botsApi.sessionLinks().then((next) => {
        rows = next
        for (const listener of listeners) listener()
      }).catch(() => {
        // A failed refresh keeps the previous table; the next tick retries.
      }).finally(() => { loading = false })
    },
    find: sessionId => rows.find(row => row.sessionId === sessionId),
  }
}
