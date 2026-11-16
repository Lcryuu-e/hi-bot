/**
 * The Bot avatar in the right panel's chrome.
 *
 * The native right Sidebar keeps its own tabs and behavior; the Bot detail is
 * reachable from this strip, one click away, without ever taking the panel over
 * on its own. Clicking the avatar shows the Bot detail tab (or hides it again
 * when it is already the visible tab).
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
  /** Show or hide the Bot detail tab for that Session. */
  readonly onToggle: (botId: string) => void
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
  const botId = links.data?.find(link => link.sessionId === sessionId)?.botId
  if (botId === undefined) return null
  const bot = bots.data?.find(candidate => candidate.id === botId)
  const name = bot?.name ?? 'Bot'
  return (
    <button
      type="button"
      className="ea-chrome-bot"
      aria-label={`${name} 详情`}
      title={bot === undefined ? name : `${name} · ${bot.role}`}
      onClick={() => { onToggle(botId) }}
    >
      <BotGlyph color={bot?.avatarColor ?? DEFAULT_COLOR} size={22} />
    </button>
  )
}
