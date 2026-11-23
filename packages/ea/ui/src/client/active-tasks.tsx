/** Live worker handoff state above the main Bot composer. */
import { useState, type ReactNode } from 'react'
import type { Delegation } from '@ea/shared'
import { delegationsApi } from './api.ts'
import { useApiData } from './data.tsx'

/**
 * Show the compact background-work ownership line.
 * @param props - Current parent Session.
 * @returns one-line handoff strip, or null when nothing runs or it was dismissed.
 */
export function ActiveTaskBar({ sessionId }: { sessionId: string }): ReactNode {
  const rows = useApiData<Delegation[]>('ea:active-tasks', () => delegationsApi.list({ parentSessionId: sessionId }), { cacheMs: 1_000, pollMs: 2_000 })
  const [dismissed, setDismissed] = useState('')
  const active = (rows.data ?? []).filter(item => item.status === 'running' || item.status === 'review')
  if (active.length === 0) return null
  const signature = active.map(item => item.id).sort().join('|')
  if (signature === dismissed) return null
  const names = [...new Set(active.map(item => (item as Delegation & { botName?: string }).botName ?? item.botId))]
  const joined = names.join('、')
  const count = active.length
  return (
    <div className="ea-active-tasks" role="status" aria-live="polite">
      <span className="ea-active-pulse" aria-hidden="true" />
      <span className="ea-active-copy">
        {count === 1 ? (
          <>
            <strong>{joined}</strong>已接棒，<strong>1</strong>个任务执行中，主bot全程接管
          </>
        ) : (
          <>
            <strong>{joined}</strong>已接棒，<strong>{count}</strong>个任务并行中，主bot全程接管
          </>
        )}
      </span>
      <button
        type="button"
        className="ea-active-close"
        aria-label="关闭后台任务状态条"
        onClick={() => setDismissed(signature)}
      >×</button>
    </div>
  )
}
