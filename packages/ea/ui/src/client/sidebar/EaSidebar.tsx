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

import { useMemo, useState, type PointerEvent, type ReactNode } from 'react'
import type { Bot } from '@ea/shared'
import { useApiData } from '../data.ts'
import { botsApi, type BotWithConversation } from '../api.ts'
import { BotAvatar, botAvatarColor, botAvatarListColor, botAvatarListShape, botAvatarShape, type BotAvatarGaze, type BotAvatarShape } from '../components/BotAvatar.tsx'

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

/** Fallback for the three large shortcut marks. */
const DEFAULT_COLOR = '#2ee59d'

/** Latest conversation text for the compact row's second line. */
function conversationPreview(bot: Bot): string {
  const preview = (bot as BotWithConversation).conversation
  const latest = preview?.lastMessage ?? preview?.title ?? preview?.summary
  if (latest !== undefined && latest.trim() !== '') return latest
  return bot.activity !== undefined && bot.activity !== '' ? bot.activity : bot.role
}

/** One Bot list row. */
function botRow(bot: Bot, active: boolean, color: string, shape: BotAvatarShape, onOpen: () => void): ReactNode {
  return (
    <button
      type="button"
      key={bot.id}
      className={active ? 'ea-side-row ea-side-row-active' : 'ea-side-row'}
      onClick={onOpen}
      title={bot.role}
    >
      <span className="ea-side-row-avatar">
        <BotAvatar color={color} size={36} shape={shape} />
      </span>
      <span className="ea-side-row-body">
        <span className="ea-side-row-title">{bot.name}</span>
        <span className="ea-side-row-sub">{conversationPreview(bot)}</span>
      </span>
    </button>
  )
}

/** One large shortcut card whose eye holes follow the pointer. */
function BotTile({ bot, active, shape, onOpen }: {
  bot: Bot
  active: boolean
  shape: 'circle' | 'square'
  onOpen: () => void
}): ReactNode {
  const [gaze, setGaze] = useState<BotAvatarGaze | undefined>(undefined)
  const track = (event: PointerEvent<HTMLButtonElement>): void => {
    const avatar = event.currentTarget.querySelector('.ea-bot-avatar')
    if (avatar === null) return
    const rect = avatar.getBoundingClientRect()
    setGaze({
      x: Math.max(-1, Math.min(1, (event.clientX - (rect.x + rect.width / 2)) / (rect.width / 2))),
      y: Math.max(-1, Math.min(1, (event.clientY - (rect.y + rect.height / 2)) / (rect.height / 2))),
    })
  }
  return (
    <button
      type="button"
      className={active ? 'ea-tile ea-tile-active' : 'ea-tile'}
      onClick={onOpen}
      onPointerEnter={track}
      onPointerMove={track}
      onPointerLeave={() => { setGaze(undefined) }}
      title={bot.role}
    >
      <span className="ea-tile-face">
        <BotAvatar color={bot.avatarColor ?? DEFAULT_COLOR} size={60} shape={shape} gaze={gaze} />
      </span>
      <span className="ea-tile-label">{bot.name}</span>
    </button>
  )
}

/** Left-column occupant for the Bot hub. */
export function EaSidebar(props: EaSidebarOwnerProps & EaSidebarInjected): ReactNode {
  const { wide } = props
  const bots = useApiData<Bot[]>('ea:bots', botsApi.list, { cacheMs: 3_000, pollMs: 5_000 })
  const list = bots.data ?? []
  const ordered = useMemo(() => {
    const lead = list.find(bot => bot.kind === 'lead')
    const workers = list.filter(bot => bot.kind === 'worker')
    return lead === undefined ? workers : [lead, ...workers]
  }, [list])
  const big = useMemo(() => ordered.slice(0, 3), [ordered])
  const small = useMemo(() => ordered.slice(3), [ordered])
  const smallLooks = useMemo(() => {
    const looks: { color: string; shape: BotAvatarShape }[] = []
    let previousColor = ''
    let previousShape: BotAvatarShape | undefined
    for (const bot of small) {
      const color = botAvatarListColor(bot.name, previousColor)
      const shape = botAvatarListShape(bot.name, previousShape)
      looks.push({ color, shape })
      previousColor = color
      previousShape = shape
    }
    return looks
  }, [small])

  if (!wide) {
    // The navigation rail takes over the collapsed column, so this pane only
    // ever renders wide; keep an empty body instead of a second, unreachable rail.
    return null
  }

  return (
    <div className="ea-side">
      <div className="ea-tiles">
        {big.map((bot, index) => (
          <BotTile
            key={bot.id}
            bot={bot}
            active={props.activeBotId === bot.id}
            shape={index === 1 ? 'square' : 'circle'}
            onOpen={() => { props.openBot(bot.id) }}
          />
        ))}
      </div>
      {small.length > 0 ? (
        <div className="ea-side-list">
          {small.map((bot, index) => botRow(bot, props.activeBotId === bot.id, smallLooks[index]?.color ?? botAvatarColor(bot.name), smallLooks[index]?.shape ?? botAvatarShape(bot.name, true), () => { props.openBot(bot.id) }))}
        </div>
      ) : null}
      {list.length === 0 ? <div className="ea-side-empty">暂无机器人</div> : null}
    </div>
  )
}
