/**
 * Product shell state the left column and the panel navigation share.
 *
 * The store is created once per client plugin instance and handed to every
 * consumer, so the sidebar and the project navigation read the same selection
 * instead of each holding its own copy.
 * @module @deepseek-ai/dsh-ea-ui/client/state
 */

/** Which level of the product navigation is on screen. */
export interface ShellState {
  /** Level two: a project is open, so the sidebar shows the project tree. */
  readonly projectId: string | undefined
  /** Session currently opened by the project tree, for the active row. */
  readonly sessionId: string | undefined
}

const INITIAL: ShellState = { projectId: undefined, sessionId: undefined }

/** Minimal external store the plugin owns and components subscribe to. */
export interface ShellStore {
  /** Read the current snapshot; the reference changes on every update. */
  getSnapshot(): ShellState
  /**
   * Subscribe to snapshot changes.
   * @param listener - invalidation callback.
   * @returns unsubscribe.
   */
  subscribe(listener: () => void): () => void
  /**
   * Enter a project: switch the sidebar to the project tree.
   * @param projectId - project to show.
   */
  enterProject(projectId: string): void
  /** Leave the project: back to the Bot-shaped sidebar. */
  leaveProject(): void
  /**
   * Record the Session the project tree opened.
   * @param sessionId - on-screen Session.
   */
  setSession(sessionId: string | undefined): void
}

/**
 * Create the shell store.
 * @returns store whose snapshot is stable until an action changes it.
 */
export function createShellStore(): ShellStore {
  let state = INITIAL
  const listeners = new Set<() => void>()
  const commit = (next: ShellState): void => {
    if (next.projectId === state.projectId && next.sessionId === state.sessionId) return
    state = next
    for (const listener of listeners) listener()
  }
  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    enterProject: (projectId) => { commit({ projectId, sessionId: undefined }) },
    leaveProject: () => { commit(INITIAL) },
    setSession: (sessionId) => { commit({ ...state, sessionId }) },
  }
}
