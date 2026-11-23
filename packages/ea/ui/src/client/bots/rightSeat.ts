/**
 * Right-Sidebar seat for a Bot: registers the `ea-bot` tab type and keeps it open
 * while the on-screen Session belongs to a Bot.
 *
 * The tab is a page kind (no resource patterns), so it opens by kind and carries
 * the Bot identity in its navigation params.
 * @module @deepseek-ai/dsh-ea-ui/client/bots/rightSeat
 */

import type { Disposer } from '../dsh-client.ts'
import { botsApi } from '../api.ts'
import { BotProfilePanel } from './BotProfilePanel.tsx'

/** Tab kind handled by this seat. */
export const BOT_TAB_KIND = 'ea-bot'

/** Tab type identity, also the body/title slot key. */
export const BOT_TAB_ID = '@ea/ui/bot-profile'

/** Navigation params accepted by the tab. */
export interface BotTabParams {
  readonly botId: string
}

declare module '@deepseek-ai/dsh-client-ui-sidebar-right/client' {
  interface SidebarRightTabParamsMap {
    /** The Bot whose profile the tab shows. */
    'ea-bot': BotTabParams
  }
}

/** Services the seat needs from the client context. */
export interface BotSeatHost {
  readonly sidebarRightTabs: { register: (definition: unknown) => Disposer }
  readonly sidebarRight: {
    readonly mounted: {
      readonly getSnapshot: () => string | undefined
      readonly subscribe: (listener: () => void) => () => void
    }
    openTab: (kind: string, options?: { params?: unknown }) => void
    close: (tabId: string) => void
    active: () => { readonly id: string; readonly kind: string } | undefined
    isExpanded: () => boolean
    toggleExpanded: () => void
  }
  readonly slots: {
    inject: (name: string, callback: () => Disposer) => Disposer
    register: (options: Record<string, unknown>, component: (props: never) => unknown) => Disposer
  }
  /** Open a newly created topic in the Conversation column. */
  readonly uiWorkspace?: { openSession?: (sessionId: string) => void }
}

/**
 * Register the Bot profile tab type, its body and its title.
 * @param host - client services the seat binds to.
 * @returns disposer that withdraws the type and the body.
 */
export function installBotRightSeat(
  host: BotSeatHost,
  resolveBotId: (sessionId: string) => string | undefined,
): Disposer {
  const disposers: Disposer[] = []
  disposers.push(host.sidebarRightTabs.register({
    id: BOT_TAB_ID,
    kind: BOT_TAB_KIND,
    keepMounted: true,
    standalone: true,
    priority: 'extension',
    title: () => '机器人',
  }))

  // The body receives the Session it is docked in, so it resolves the Bot from
  // the same Session→Bot map the seat follows. Reading navigation params here
  // would need the tab-info hook and would break for a tab restored by undo.
  disposers.push(host.slots.inject('sidebar.right.pane.tab', () => host.slots.register(
    { name: 'sidebar.right.pane.tab', key: BOT_TAB_ID },
    (props: { sessionId?: string }) => {
      const botId = props.sessionId === undefined ? undefined : resolveBotId(props.sessionId)
      if (botId === undefined) return '当前会话不属于任何机器人'
      const close = (): void => {
        const active = host.sidebarRight.active()
        if (active?.kind === BOT_TAB_KIND) host.sidebarRight.close(active.id)
        // Closing the Bot page returns to the original closed column, never to
        // whatever native tabs happened to share the pane.
        if (host.sidebarRight.isExpanded()) host.sidebarRight.toggleExpanded()
      }
      return BotProfilePanel({
        botId,
        sessionId: props.sessionId,
        onClose: close,
        onNewTopic: props.sessionId === undefined ? undefined : () => {
          void botsApi.newTopic(botId, props.sessionId!).then(result => {
            host.uiWorkspace?.openSession?.(result.sessionId)
          })
        },
      })
    },
  )))

  disposers.push(host.slots.inject('sidebar.right.pane.tab.title', () => host.slots.register(
    { name: 'sidebar.right.pane.tab.title', key: BOT_TAB_ID },
    () => '机器人',
  )))

  return () => {
    for (const dispose of disposers.reverse()) dispose()
  }
}

/** Attempts left before the seat stops waiting for the Session surface. */
const OPEN_ATTEMPTS = 30

/** Attempts left before the seat stops waiting for the Session→Bot mapping. */
const RESOLVE_ATTEMPTS = 40

/**
 * Keep the Bot tab open for the Bot that owns the on-screen Session.
 *
 * The mounted Session source changes before React renders the Session surface,
 * so an open issued immediately after the change can land while the surface is
 * still missing. A bounded retry covers that window without watching render
 * state; the Bot identity caches the last attempt so a redraw never duplicates
 * the tab.
 * @param host - client services the seat binds to.
 * @param resolveBotId - maps an on-screen Session id to the Bot that owns it.
 * @returns disposer that stops following.
 */
export function followMountedBot(
  host: BotSeatHost,
  resolveBotId: (sessionId: string) => string | undefined,
): Disposer {
  let openedFor: string | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const attempt = (botId: string, remaining: number): void => {
    try {
      host.sidebarRight.openTab(BOT_TAB_KIND, { params: { botId } satisfies BotTabParams })
      openedFor = botId
    } catch {
      // No Session surface yet; retry while the window is still open.
      if (remaining <= 1) return
      timer = setTimeout(() => { attempt(botId, remaining - 1) }, 120)
    }
  }

  const sync = (remaining = RESOLVE_ATTEMPTS): void => {
    const sessionId = host.sidebarRight.mounted.getSnapshot()
    if (sessionId === undefined) {
      openedFor = undefined
      return
    }
    const botId = resolveBotId(sessionId)
    if (botId === undefined) {
      // The Session→Bot map arrives asynchronously; keep the on-screen Session
      // under observation instead of dropping the seat until the next switch.
      if (remaining <= 1) return
      timer = setTimeout(() => { sync(remaining - 1) }, 150)
      return
    }
    if (botId === openedFor) return
    if (timer !== undefined) clearTimeout(timer)
    attempt(botId, OPEN_ATTEMPTS)
  }

  const unsubscribe = host.sidebarRight.mounted.subscribe(sync)
  return () => {
    if (timer !== undefined) clearTimeout(timer)
    unsubscribe()
  }
}
