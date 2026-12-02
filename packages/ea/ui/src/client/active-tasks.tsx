/** Live worker handoff state above the main Bot composer. */
import { useState, type ReactNode } from 'react'
import type { Bot, Delegation } from '@ea/shared'
import { botsApi, delegationsApi } from './api.ts'
import { BotGlyph } from './components/BotGlyph.tsx'
import { useApiData } from './data.tsx'

/**
 * Show the compact background-work ownership line.
 * @param props - Current parent Session.
 * @returns one-line handoff strip, or null when nothing runs or it was dismissed.
 */
export function ActiveTaskBar({ sessionId }: { sessionId: string }): ReactNode {
  const rows = useApiData<Delegation[]>('ea:active-tasks', () => delegationsApi.list({ parentSessionId: sessionId }), { cacheMs: 1_000, pollMs: 2_000 })
  const bots = useApiData<Bot[]>('ea:active-bots', () => botsApi.list(), { cacheMs: 30_000, pollMs: 30_000 })
  const [dismissed, setDismissed] = useState('')
  const active = (rows.data ?? []).filter(item => item.status === 'planning' || item.status === 'running' || item.status === 'review')
  if (active.length === 0) return null
  const signature = active.map(item => item.id).sort().join('|')
  if (signature === dismissed) return null
  const names = [...new Set(active.map(item => (item as Delegation & { botName?: string }).botName ?? item.botId))]
  const shown = names.slice(0, 2)
  const extra = names.length - shown.length
  const count = active.length
  const botFor = (name: string): Bot | undefined => (bots.data ?? []).find(bot => bot.name === name || bot.id === name)
  const openTasks = (): void => {
    const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"]')]
      .find(element => element.textContent?.trim() === '任务视图')
    tab?.click()
  }
  return (
    <div
      className="ea-active-tasks"
      role="button"
      tabIndex={0}
      aria-label="打开任务视图"
      onClick={openTasks}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          openTasks()
        }
      }}
    >
      <span className="ea-active-pulse" aria-hidden="true" />
      <span className="ea-active-bots">
        {shown.map(name => {
          const bot = botFor(name)
          return (
            <span className="ea-active-bot" key={name}>
              <BotGlyph color={bot?.avatarColor ?? '#7b61ff'} size={16} />
              <strong>{name}</strong>
            </span>
          )
        })}
        {extra > 0 ? <span className="ea-active-extra">+{extra}</span> : null}
      </span>
      <span className="ea-active-copy">
        已接棒，<strong>{count}</strong>个任务{count === 1 ? '进行中' : '并行中'}，主bot全程接管
      </span>
      <button
        type="button"
        className="ea-active-close"
        aria-label="关闭后台任务状态条"
        onClick={(event) => {
          event.stopPropagation()
          setDismissed(signature)
        }}
      >×</button>
    </div>
  )
}
