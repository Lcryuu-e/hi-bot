/**
 * Product shell navigation reachable from any panel.
 *
 * The plugin renders panels and the sidebar through different slot seats, which
 * do not share a React context, so the shell face lives on this module: the
 * plugin body installs it once and panels call {@link useEaNavigation}. A panel
 * rendered outside the plugin gets `undefined` and keeps its local behavior.
 * @module @deepseek-ai/dsh-ea-ui/client/navigation
 */

import { useSyncExternalStore } from 'react'

/** Shell navigation a panel may call. */
export interface EaNavigation {
  /** Open one project at the second level and show its lead conversation. */
  openProjectConversation: (projectId: string) => void
  /** Open one project's page (conversation/tasks/memory tabs). */
  openProjectPage: (projectId: string) => void
  /** Open the dedicated project configuration page. */
  openProjectConfig: (projectId: string) => void
  /** Return to the first level. */
  closeProject: () => void
  /** Open a Session in the conversation column. */
  openSession: (sessionId: string) => void
  /** Current second-level project id, when one is open. */
  projectId: string | undefined
}

let current: EaNavigation | undefined
const listeners = new Set<() => void>()

/**
 * Install the shell face.
 * @param navigation - actions bound to the client context and shell store.
 * @returns uninstall, restoring the previous face.
 */
export function installNavigation(navigation: EaNavigation): () => void {
  const previous = current
  current = navigation
  for (const listener of listeners) listener()
  return () => {
    current = previous
    for (const listener of listeners) listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const snapshot = (): EaNavigation | undefined => current

/**
 * Read the shell navigation, re-rendering when it changes.
 * @returns the navigation, or undefined when nothing installed it.
 */
export function useEaNavigation(): EaNavigation | undefined {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}
