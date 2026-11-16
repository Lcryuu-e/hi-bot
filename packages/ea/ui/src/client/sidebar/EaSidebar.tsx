/**
 * EA sidebar: the Bot hub.
 *
 * The shell owns the column, its navigation rail, the collapse control and the
 * primary action row; this occupant owns only the browsing region below them.
 * The first tile is the lead Bot and the tiles after it are the first two work
 * Bots in list order, so the shortcuts always name Bots that exist lower in
 * the list. The account entry lives at the foot of the navigation rail.
 * @module @deepseek-ai/dsh-ea-ui/client/sidebar/EaSidebar
 */

import { useMemo, useState, type ReactNode } from 'react'
import type { Bot, WorkspaceDefaults } from '@ea/shared'
import { useApiData } from '../data.ts'
import { botsApi, settingsApi } from '../api.ts'
import { BotGlyph } from '../components/BotGlyph.tsx'
import { BotCreateDialog } from '../bots/BotCreateDialog.tsx'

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
  const [createOpen, setCreateOpen] = useState(false)
  const bots = useApiData<Bot[]>('ea:bots', botsApi.list, { cacheMs: 8_000, pollMs: 20_000 })
  const defaults = useApiData<WorkspaceDefaults>('ea:settings:defaults', settingsApi.defaults, { cacheMs: 30_000 })
  const list = bots.data ?? []
  const lead = useMemo(() => list.find(bot => bot.kind === 'lead'), [list])
  const workers = useMemo(() => list.filter(bot => bot.kind === 'worker'), [list])
  const shortcuts = useMemo(() => {
    const rest = workers.slice(0, lead === undefined ? 3 : 2)
    return lead === undefined ? rest : [lead, ...rest]
  }, [lead, workers])

  if (!wide) {
    // The navigation rail takes over the collapsed column, so this pane only
    // ever renders wide; keep an empty body instead of a second, unreachable rail.
    return null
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
      <button type="button" className="ea-side-add" onClick={() => setCreateOpen(true)}>
        <span aria-hidden="true">＋</span> 新建 Bot
      </button>
      <BotCreateDialog
        open={createOpen}
        bots={list}
        defaults={defaults.data}
        onClose={() => setCreateOpen(false)}
        onCreated={(bot) => { bots.refresh(); props.openBot(bot.id) }}
      />
    </div>
  )
}
