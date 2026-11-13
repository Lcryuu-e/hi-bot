/**
 * EA sidebar: the Bot hub.
 *
 * The shell still owns the column, its collapse, the brand row and the primary
 * action row; this occupant owns only the browsing region below them. The first
 * tile is the lead Bot and the tiles after it are the first two work Bots in
 * list order, so the shortcuts always name Bots that exist lower in the list.
 * @module @deepseek-ai/dsh-ea-ui/client/sidebar/EaSidebar
 */

import { useMemo, type ReactNode } from 'react'
import type { Bot } from '@ea/shared'
import { useApiData } from '../data.ts'
import { botsApi } from '../api.ts'
import { BotGlyph } from '../components/BotGlyph.tsx'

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
      <BotGlyph color={bot.avatarColor ?? DEFAULT_COLOR} size={22} />
      <span className="ea-side-row-body">
        <span className="ea-side-row-title">{bot.name}</span>
        <span className="ea-side-row-sub">{bot.activity !== undefined && bot.activity !== '' ? bot.activity : bot.role}</span>
      </span>
    </button>
  )
}

/** One shortcut tile. */
function botTile(bot: Bot, active: boolean, onOpen: () => void): ReactNode {
  return (
    <button
      type="button"
      key={bot.id}
      className={active ? 'ea-tile ea-tile-active' : 'ea-tile'}
      onClick={onOpen}
      title={bot.role}
    >
      <span className="ea-tile-face">
        <BotGlyph color={bot.avatarColor ?? DEFAULT_COLOR} size={34} />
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
  const lead = useMemo(() => list.find(bot => bot.kind === 'lead'), [list])
  const workers = useMemo(() => list.filter(bot => bot.kind === 'worker'), [list])
  const shortcuts = useMemo(() => {
    const rest = workers.slice(0, lead === undefined ? 3 : 2)
    return lead === undefined ? rest : [lead, ...rest]
  }, [lead, workers])

  if (!wide) {
    return (
      <div className="ea-side-rail">
        {shortcuts.map(bot => (
          <button
            key={bot.id}
            type="button"
            className={props.activeBotId === bot.id ? 'ea-rail-dot ea-rail-dot-active' : 'ea-rail-dot'}
            title={bot.name}
            aria-label={bot.name}
            onClick={() => { props.openBot(bot.id) }}
          >
            <BotGlyph color={bot.avatarColor ?? DEFAULT_COLOR} size={22} />
          </button>
        ))}
      </div>
    )
  }

  return (
    <div className="ea-side">
      <div className="ea-tiles">
        {shortcuts.map(bot => botTile(bot, props.activeBotId === bot.id, () => { props.openBot(bot.id) }))}
      </div>
      <div className="ea-side-list">
        {workers.map(bot => botRow(bot, props.activeBotId === bot.id, () => { props.openBot(bot.id) }))}
        {list.length === 0 ? <div className="ea-side-empty">暂无机器人</div> : null}
      </div>
      <div className="ea-side-foot">
        <span className="ea-side-foot-avatar" aria-hidden="true">U</span>
        <span className="ea-side-foot-name">Unicorn</span>
      </div>
    </div>
  )
}
