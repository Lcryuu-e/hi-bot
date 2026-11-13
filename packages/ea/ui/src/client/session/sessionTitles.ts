/**
 * Live Session titles for the project tree.
 *
 * The shell's Session list already carries the durable display title (project
 * name, task title, or Bot name). Reading it keeps the side rows aligned with
 * the conversation header and with renames done in the shell.
 * @module @deepseek-ai/dsh-ea-ui/client/session/sessionTitles
 */
import { useMemo, useSyncExternalStore } from 'react'

interface SessionListRow {
  readonly displayTitle?: string
}

interface SessionListState {
  readonly byId: Record<string, SessionListRow>
}

interface SessionsLike {
  readonly list: {
    readonly getSnapshot: () => SessionListState
    readonly subscribe: (listener: () => void) => () => void
  }
}

const EMPTY: SessionListState = { byId: {} }

/** Read display titles for every listed Session, live. */
export function useSessionTitles(ctx: unknown): Readonly<Record<string, string>> {
  const source = ctx as { sessions?: SessionsLike; get?: (name: string) => unknown }
  const sessions = source.sessions ?? (source.get?.('sessions') as SessionsLike | undefined)
  const subscribe = sessions?.list.subscribe ?? (() => () => {})
  const getSnapshot = (): SessionListState => sessions?.list.getSnapshot() ?? EMPTY
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return useMemo(() => {
    const titles: Record<string, string> = {}
    for (const [sessionId, row] of Object.entries(state.byId)) {
      if (typeof row.displayTitle === 'string' && row.displayTitle !== '') titles[sessionId] = row.displayTitle
    }
    return titles
  }, [state])
}
