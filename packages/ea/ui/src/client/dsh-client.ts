/**
 * DSH web-client seams used by the EA product, typed narrowly against
 * 0.2.2-rc.2 so upstream churn touches this file only.
 */
import type { ReactNode } from 'react'

export type Disposer = () => void

export interface SlotRegistrationOptions {
  name: string
  id?: string
  key?: string
  order?: number
  priority?: number
  label?: string | (() => string)
  [key: string]: unknown
}

export interface SlotService {
  inject: (name: string, callback: () => Disposer) => Disposer
  register: (options: SlotRegistrationOptions, component: (props: any) => ReactNode) => Disposer
}

export interface ClientContext {
  slots: SlotService
  effect: (fn: () => Disposer | void, label?: string) => void
  get?: (name: string) => any
  locale?: { register: (namespace: string, dictionaries: Record<string, Record<string, string>>) => Disposer; bind: (namespace: string) => (key: string, params?: Record<string, unknown>) => string }
  [key: string]: unknown
}

export interface UiWorkspaceLike {
  openSession?: (sessionId: string) => unknown
  open?: (sessionId: string) => unknown
}

export interface SessionsLike {
  open?: (sessionId: string) => unknown
}

/**
 * Open a DSH session: `uiWorkspace.openSession` owns Session selection, the
 * Workspace reveal and the main-panel reset, so it is the only path this plugin
 * uses. `sessions.open` is deliberately not a fallback — it selects a Session
 * without navigating the Workspace, which leaves the conversation off-screen.
 */
export function openSession(ctx: unknown, sessionId: string): void {
  const source = ctx as { uiWorkspace?: UiWorkspaceLike; get?: (name: string) => unknown }
  const uiWorkspace = source.uiWorkspace ?? (source.get?.('uiWorkspace') as UiWorkspaceLike | undefined)
  uiWorkspace?.openSession?.(sessionId)
}
