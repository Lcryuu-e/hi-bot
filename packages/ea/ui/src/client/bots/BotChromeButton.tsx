/**
 * The Bot avatar in the Session header's utilities.
 *
 * It sits beside the native right-panel toggle and stays visible while that
 * panel is closed. Clicking the avatar shows the Bot detail tab (or hides the
 * panel again when the Bot tab is already visible).
 * @module @deepseek-ai/dsh-ea-ui/client/bots/BotChromeButton
 */

import type { ReactNode } from 'react'
import type { Bot } from '@ea/shared'
import { botsApi } from '../api.ts'
import { BotGlyph } from '../components/BotGlyph.tsx'
import { useApiData } from '../data.ts'

/** One Session→Bot row, as the Host reports it. */
interface SessionLink {
  readonly sessionId: string
  readonly botId: string
  readonly kind: string
  readonly projectId?: string | null
}

/** Props of the chrome entry. */
export interface BotChromeButtonProps {
  /** On-screen Session whose Bot the avatar names. */
  readonly sessionId: string
  /** Show/hide the Bot detail tab for the Session on screen. */
  readonly onToggle: (botId: string, sessionId: string) => void
}

/** Fallback fill for a Bot without its own color. */
const DEFAULT_COLOR = '#2ee59d'

/**
 * Render the chrome entry.
 * @param props - on-screen Session and the toggle callback.
 * @returns the avatar button, or nothing when the Session belongs to no Bot.
 */
export function BotChromeButton({ sessionId, onToggle }: BotChromeButtonProps): ReactNode {
  const links = useApiData<SessionLink[]>('ea:session-links', botsApi.sessionLinks, {
    cacheMs: 10_000,
    pollMs: 20_000,
  })
  const bots = useApiData<Bot[]>('ea:bots', botsApi.list, { cacheMs: 10_000, pollMs: 30_000 })
  const row = links.data?.find(link => link.sessionId === sessionId)
  if (row === undefined || row.kind !== 'personal') return null
  const botId = row.botId
  const bot = bots.data?.find(candidate => candidate.id === botId)
  const name = bot?.name ?? 'Bot'
  return (
    <button
      type="button"
      className="ea-header-bot"
      aria-label={`${name} 详情`}
      title={bot === undefined ? name : `${name} · ${bot.role}`}
      onClick={() => { onToggle(botId, sessionId) }}
    >
      <BotGlyph color={bot?.avatarColor ?? DEFAULT_COLOR} size={22} />
    </button>
  )
}
