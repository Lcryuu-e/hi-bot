/** Live worker handoff state above the main Bot composer. */
import { useEffect, useState, type ReactNode } from 'react'
import type { Delegation } from '@ea/shared'
import { delegationsApi } from './api.ts'
import { useApiData } from './data.tsx'

function statusLabel(status: Delegation['status']): string {
  if (status === 'running') return '执行中'
  if (status === 'review') return '待验收'
  if (status === 'failed') return '失败'
  if (status === 'cancelled') return '已取消'
  return '已完成'
}

/**
 * Show active child tasks without implying the parent turn is finished.
 * @param props - Current parent Session.
 * @returns active handoff strip, or null when nothing runs.
 */
export function ActiveTaskBar({ sessionId }: { sessionId: string }): ReactNode {
  const rows = useApiData<Delegation[]>('ea:active-tasks', () => delegationsApi.list({ parentSessionId: sessionId }), { cacheMs: 1_000, pollMs: 2_000 })
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick(value => value + 1), 1_000)
    return () => clearInterval(timer)
  }, [])
  const active = (rows.data ?? []).filter(item => item.status === 'running' || item.status === 'review')
  if (active.length === 0) return null
  const shown = active.slice(0, 2)
  return (
    <div className="ea-active-tasks" role="status" aria-live="polite">
      <span className="ea-active-pulse" aria-hidden="true" />
      <div className="ea-active-main">
        {shown.map(item => (
          <div className="ea-active-row" key={item.id}>
            <strong>{(item as Delegation & { botName?: string }).botName ?? item.botId} 已接棒</strong>
            <span>{item.title}</span>
            <span className="ea-active-state">{statusLabel(item.status)}</span>
            <span className="ea-active-elapsed">{elapsed(item.createdAt)}</span>
          </div>
        ))}
        {active.length > shown.length ? <span className="ea-active-more">还有 {active.length - shown.length} 个任务</span> : null}
      </div>
    </div>
  )
}

function elapsed(startedAt: string): string {
  const seconds = Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000))
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}
