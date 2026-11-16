/**
 * Product shell state the left column and every product surface share.
 *
 * The store is created once per client plugin instance and handed to every
 * consumer, so the navigation rail, the project header and the panels read the
 * same selection instead of each holding its own copy.
 * @module @deepseek-ai/dsh-ea-ui/client/state
 */

/** Which browsing surface the left column shows. */
export type ShellMode =
  /** The Bot hub: shortcut tiles and the Bot list. */
  | 'home'
  /** Projects: the native Workspace/Session browser, with a project New Project action. */
  | 'projects'
  /** The board: the same project browsing surface, with the board in the main column. */
  | 'board'

/** What the product shell is showing. */
export interface ShellState {
  /** Left-column surface. */
  readonly mode: ShellMode
  /** Project the open Session belongs to, when one is known. */
  readonly projectId: string | undefined
  /** Session the product opened last, for row highlighting. */
  readonly sessionId: string | undefined
}

const INITIAL: ShellState = { mode: 'home', projectId: undefined, sessionId: undefined }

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
   * Show the project surface, optionally focusing one project.
   * @param projectId - project the surface should treat as current.
   */
  enterProjects(projectId?: string): void
  /** Show the board over the same project browsing surface. */
  enterBoard(): void
  /** Return to the Bot hub. */
  enterHome(): void
  /**
   * Record the Session the product opened.
   * @param sessionId - on-screen Session.
   */
  setSession(sessionId: string | undefined): void
  /**
   * Record which project the open Session belongs to.
   * @param projectId - owning project, or undefined outside a project.
   */
  setProject(projectId: string | undefined): void
}

/**
 * Create the shell store.
 * @returns store whose snapshot is stable until an action changes it.
 */
export function createShellStore(): ShellStore {
  let state = INITIAL
  const listeners = new Set<() => void>()
  const commit = (next: ShellState): void => {
    if (next.mode === state.mode && next.projectId === state.projectId && next.sessionId === state.sessionId) return
    state = next
    for (const listener of listeners) listener()
  }
  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    enterProjects: (projectId) => { commit({ ...state, mode: 'projects', projectId }) },
    enterBoard: () => { commit({ ...state, mode: 'board' }) },
    enterHome: () => { commit({ ...state, mode: 'home', projectId: undefined }) },
    setSession: (sessionId) => { commit({ ...state, sessionId }) },
    setProject: (projectId) => { commit({ ...state, projectId }) },
  }
}
