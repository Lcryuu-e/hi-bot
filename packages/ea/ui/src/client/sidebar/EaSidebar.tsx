/**
 * EA sidebar: the Bot hub.
 *
 * The shell owns the column, its navigation rail, the collapse control and the
 * primary action row; this occupant owns only the browsing region below them.
 * The first three Bots are shortcut cards (the lead first), and the list below
 * carries only the Bots that do not already have a card, so no Bot appears
 * twice. The account entry lives at the foot of the navigation rail.
 * @module @deepseek-ai/dsh-ea-ui/client/sidebar/EaSidebar
 */

import { useMemo, type ReactNode } from 'react'
import type { Bot } from '@ea/shared'
import { useApiData } from '../data.ts'
import { botsApi } from '../api.ts'
import { BotGlyph } from '../components/BotGlyph.tsx'
import { BotAvatar } from '../components/BotAvatar.tsx'

/** Owner share passed by the sidebar shell. */
export interface EaSidebarOwnerProps {
  readonly wide: boolean
  readonly expandSidebar: () => void
}

/** What the hub needs from the plugin body. */
export interface EaSidebarInjected {
  /** Bot whose personal conversation is on screen, for the active row. */
  readonly activeBotId: string | undefined
  /** Open one Bot's personal conversation. */
  readonly openBot: (botId: string) => void
}

/** Fallback fill for a Bot without its own color. */
const DEFAULT_COLOR = '#2ee59d'

/** One Bot list row. */
function botRow(bot: Bot, active: boolean, onOpen: () => void): ReactNode {
  return (
    <button
      type="button"
      key={bot.id}
      className={active ? 'ea-side-row ea-side-row-active' : 'ea-side-row'}
      onClick={onOpen}
      title={bot.role}
    >
      <BotGlyph color={bot.avatarColor ?? DEFAULT_COLOR} size={24} />
      <span className="ea-side-row-body">
        <span className="ea-side-row-title">{bot.name}</span>
        <span className="ea-side-row-sub">{bot.activity !== undefined && bot.activity !== '' ? bot.activity : bot.role}</span>
      </span>
    </button>
  )
}

/** One large shortcut card. */
function botTile(bot: Bot, active: boolean, shape: 'circle' | 'square', onOpen: () => void): ReactNode {
  return (
    <button
      type="button"
      key={bot.id}
      className={active ? 'ea-tile ea-tile-active' : 'ea-tile'}
      onClick={onOpen}
      title={bot.role}
    >
      <span className="ea-tile-face">
        <BotAvatar color={bot.avatarColor ?? DEFAULT_COLOR} size={60} shape={shape} />
      </span>
      <span className="ea-tile-label">{bot.name}</span>
    </button>
  )
}

/** Left-column occupant for the Bot hub. */
export function EaSidebar(props: EaSidebarOwnerProps & EaSidebarInjected): ReactNode {
  const { wide } = props
  const bots = useApiData<Bot[]>('ea:bots', botsApi.list, { cacheMs: 8_000, pollMs: 20_000 })
  const list = bots.data ?? []
  const ordered = useMemo(() => {
    const lead = list.find(bot => bot.kind === 'lead')
    const workers = list.filter(bot => bot.kind === 'worker')
    return lead === undefined ? workers : [lead, ...workers]
  }, [list])
  const big = useMemo(() => ordered.slice(0, 3), [ordered])
  const small = useMemo(() => ordered.slice(3), [ordered])

  if (!wide) {
    // The navigation rail takes over the collapsed column, so this pane only
    // ever renders wide; keep an empty body instead of a second, unreachable rail.
    return null
  }

  return (
    <div className="ea-side">
      <div className="ea-tiles">
        {big.map((bot, index) => botTile(bot, props.activeBotId === bot.id, index === 1 ? 'square' : 'circle', () => { props.openBot(bot.id) }))}
      </div>
      {small.length > 0 ? (
        <>
          <div className="ea-side-list-head">
            <span>机器人</span>
            <span className="ea-side-list-count">{small.length} 个</span>
          </div>
          <div className="ea-side-list">
            {small.map(bot => botRow(bot, props.activeBotId === bot.id, () => { props.openBot(bot.id) }))}
          </div>
        </>
      ) : null}
      {list.length === 0 ? <div className="ea-side-empty">暂无机器人</div> : null}
    </div>
  )
}
