/** Browser-style tabs for the task sessions opened from the task view. */
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export interface SessionTab {
  readonly sessionId: string
  readonly label: string
  readonly closable: boolean
}

interface TabState {
  readonly tabs: readonly SessionTab[]
  readonly mainSessionId: string
}

const listeners = new Set<() => void>()
let state: TabState = { tabs: [], mainSessionId: '' }

function emit(): void {
  for (const listener of listeners) listener()
}

const store = {
  get: (): TabState => state,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  ensureMain(sessionId: string): void {
    if (state.mainSessionId === sessionId && state.tabs.some(tab => tab.sessionId === sessionId)) return
    const tabs = state.tabs.some(tab => tab.sessionId === sessionId)
      ? state.tabs
      : [{ sessionId, label: '当前对话', closable: false }, ...state.tabs]
    state = { tabs, mainSessionId: sessionId }
    emit()
  },
  openChild(input: { mainSessionId: string; sessionId: string; label: string }): void {
    store.ensureMain(input.mainSessionId)
    const tabs = state.tabs.some(tab => tab.sessionId === input.sessionId)
      ? state.tabs
      : [...state.tabs, { sessionId: input.sessionId, label: input.label, closable: true }]
    state = { ...state, tabs }
    emit()
  },
  close(sessionId: string): string | undefined {
    const at = state.tabs.findIndex(tab => tab.sessionId === sessionId)
    if (at < 0) return undefined
    const tab = state.tabs[at]
    if (tab === undefined || !tab.closable) return undefined
    const next = state.tabs.filter(item => item.sessionId !== sessionId)
    state = { ...state, tabs: next }
    emit()
    return next[Math.max(0, at - 1)]?.sessionId ?? next[0]?.sessionId
  },
}

export const sessionTabs = store

/**
 * Render the task Session tabs in the conversation view row.
 * @param props - Current Session and a navigation callback.
 * @returns the tab strip, or null before a task tab exists.
 */
export function SessionTabs({ sessionId, onOpen }: { sessionId: string; onOpen: (sessionId: string) => void }): ReactNode {
  const snapshot = useSyncExternalStore(store.subscribe, store.get, store.get)
  useEffect(() => {
    if (sessionId === '') return
    if (snapshot.tabs.length === 0) return
    store.ensureMain(sessionId)
  }, [sessionId, snapshot.tabs.length])
  const [target, setTarget] = useState<Element | null>(null)
  const childActive = snapshot.tabs.some(tab => tab.sessionId === sessionId && tab.closable)
  useEffect(() => {
    const find = (): Element | null => document.querySelector('[class*="viewTabs"]')
    setTarget(find())
    document.body.classList.toggle('ea-child-session', childActive)
    const observer = new MutationObserver(() => setTarget(find()))
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      document.body.classList.remove('ea-child-session')
    }
  }, [childActive])
  const content = useMemo(() => (
    <div className="ea-session-tabs" role="tablist" aria-label="任务会话">
      {snapshot.tabs.map(tab => (
        <div key={tab.sessionId} className={`ea-session-tab${tab.sessionId === sessionId ? ' is-active' : ''}`}>
          <button
            type="button"
            role="tab"
            aria-selected={tab.sessionId === sessionId}
            className="ea-session-tab-label"
            onClick={() => onOpen(tab.sessionId)}
          >
            {tab.label}
          </button>
          {tab.closable ? (
            <button
              type="button"
              className="ea-session-tab-close"
              aria-label={`关闭 ${tab.label}`}
              onClick={() => {
                const fallback = store.close(tab.sessionId)
                if (fallback !== undefined && tab.sessionId === sessionId) onOpen(fallback)
              }}
            >×</button>
          ) : null}
        </div>
      ))}
    </div>
  ), [onOpen, sessionId, snapshot.tabs])
  if (snapshot.tabs.length <= 1 || target === null) return null
  if (childActive && typeof document !== 'undefined') {
    return (
      <>
        {createPortal(content, target)}
        {createPortal(
          <div className="ea-child-lock">此会话已由主 Bot 接管，用户输入已禁用</div>,
          document.body,
        )}
      </>
    )
  }
  return createPortal(content, target)
}
