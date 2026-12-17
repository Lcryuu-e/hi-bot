/**
 * Single-page cross-project board.
 *
 * Left column: project overview, seven-day Token usage and a calendar with
 * expandable events. Right column: active project timelines on one date scale.
 * @module @deepseek-ai/dsh-ea-ui/client/pages/board
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { CalendarEvent } from '@ea/shared'
import { RefreshIcon } from '../icons.tsx'
import { invalidate, useApiData, useDsh } from '../data.tsx'
import { boardApi, calendarApi, type BoardOverview } from '../api.ts'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'] as const
const TODAY = new Date()
const COLORS = ['#d7f36b', '#a78bfa', '#8ed8f8', '#f3a68e', '#2ec4b6'] as const
const EMPTY: BoardOverview = {
  from: '',
  to: '',
  projects: { total: 0, active: 0 },
  tasks: { current: 0, completed7d: 0 },
  tokenTrend: [],
  tokenTotal: 0,
  timeline: [],
  updatedAt: '',
}

function dateOnly(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function parseDay(value: string): Date {
  return new Date(`${value}T12:00:00`)
}

function dayDiff(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86_400_000)
}

function shortDate(value: string): string {
  const [, month = '', day = ''] = value.split('-')
  return `${Number(month)}/${Number(day)}`
}

function tokenLabel(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`
  return String(value)
}

function OverviewBlock({ total, active, completedProjects, current, completed }: { readonly total: number; readonly active: number; readonly completedProjects: number; readonly current: number; readonly completed: number }): ReactNode {
  const percent = total === 0 ? 0 : Math.round((active / total) * 100)
  return (
    <section className="ea-b7-panel ea-b7-ink ea-b7-overview">
      <header><h2>项目概览</h2><span>{total} 个项目</span></header>
      <div className="ea-b7-overview-main">
        <div><strong>{active}</strong><span>活跃项目</span></div>
        <div><strong>{completedProjects}</strong><span>已交付</span></div>
        <div className="ea-b7-share-label"><strong>{percent}%</strong><span>活跃占比</span></div>
      </div>
      <div className="ea-b7-share" aria-label={`${active} 个活跃项目，${completedProjects} 个已交付，共 ${total} 个`}>
        <span className="ea-b7-share-track" />
        <span className="ea-b7-share-pointer" style={{ left: `${percent}%` }} />
      </div>
      <div className="ea-b7-overview-tasks"><span>当前任务 <strong>{current}</strong></span><span>近 7 天完成 <strong>{completed}</strong></span></div>
    </section>
  )
}

function TokenBlock({ trend, total, scope }: { readonly trend: BoardOverview['tokenTrend']; readonly total: number; readonly scope?: string }): ReactNode {
  const max = Math.max(...trend.map(item => item.tokens), 1)
  return (
    <section className="ea-b7-panel ea-b7-ink ea-b7-token">
      <header><h2>用量趋势</h2><span title={scope}>近 7 天 · {tokenLabel(total)} Token</span></header>
      {trend.length === 0 ? <span className="ea-b7-empty">暂无 Token 记录</span> : (
        <div className="ea-b7-bars">
          {trend.map((item, index) => (
            <div className="ea-b7-bar" key={item.date}>
              <strong>{tokenLabel(item.tokens)}</strong>
              <i style={{ height: `${item.tokens === 0 ? 0 : Math.max(4, (item.tokens / max) * 100)}%`, background: COLORS[index % COLORS.length] }} />
              <span>{shortDate(item.date)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function CalendarBlock(): ReactNode {
  const [view, setView] = useState({ year: TODAY.getFullYear(), month: TODAY.getMonth() })
  const [selected, setSelected] = useState(TODAY.getDate())
  const [open, setOpen] = useState(false)
  const closeRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (!open) return undefined
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [open])
  const monthStart = `${view.year}-${String(view.month + 1).padStart(2, '0')}-01`
  const monthEnd = dateOnly(new Date(view.year, view.month + 1, 0))
  const calendar = useApiData(`ea-calendar-${view.year}-${view.month}`, () => calendarApi.list({ from: monthStart, to: monthEnd }), { cacheMs: 0 })
  const events = calendar.data ?? []
  const byDate = new Map<string, CalendarEvent[]>()
  for (const event of events) byDate.set(event.date, [...(byDate.get(event.date) ?? []), event])
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate()
  const firstWeekday = new Date(view.year, view.month, 1).getDay()
  const todayDate = new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate()).getTime()
  const selectedKey = `${view.year}-${String(view.month + 1).padStart(2, '0')}-${String(selected).padStart(2, '0')}`
  const selectedEvents = byDate.get(selectedKey) ?? []
  const currentMonth = view.year === TODAY.getFullYear() && view.month === TODAY.getMonth()
  const moveMonth = (delta: number): void => {
    const next = new Date(view.year, view.month + delta, 1)
    setView({ year: next.getFullYear(), month: next.getMonth() })
    setSelected(next.getFullYear() === TODAY.getFullYear() && next.getMonth() === TODAY.getMonth() ? TODAY.getDate() : 1)
    setOpen(false)
  }
  return (
    <section className="ea-b7-panel ea-b7-ink ea-b7-calendar">
      <header>
        <h2>日历</h2>
        <div className="ea-b7-calendar-nav">
          <button type="button" aria-label="上个月" onClick={() => moveMonth(-1)}>‹</button>
          <span>{view.year} 年 {view.month + 1} 月</span>
          <button type="button" aria-label="下个月" onClick={() => moveMonth(1)}>›</button>
        </div>
      </header>
      <div className="ea-b7-weekdays">{WEEKDAYS.map(day => <span key={day}>{day}</span>)}</div>
      <div className="ea-b7-days">
        {Array.from({ length: firstWeekday }, (_, index) => <span key={`blank-${index}`} className="is-blank" />)}
        {Array.from({ length: daysInMonth }, (_, index) => index + 1).map(day => {
          const date = new Date(view.year, view.month, day)
          const key = `${view.year}-${String(view.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
          const dayEvents = byDate.get(key) ?? []
          const classes = ['ea-b7-day']
          if (date.getTime() < todayDate) classes.push('is-past')
          if (currentMonth && day === TODAY.getDate()) classes.push('is-today')
          if (day === selected) classes.push('is-selected')
          return (
            <button key={day} type="button" className={classes.join(' ')} onClick={() => { setSelected(day); setOpen(true) }}>
              <span>{day}</span>
              {dayEvents.length > 0 ? (
                <span className="ea-b7-day-events" aria-label={`${dayEvents.length} 个事项`}>
                  {dayEvents.slice(0, 3).map(event => <i key={event.id} style={{ background: event.status === 'done' ? '#d7f36b' : event.status === 'cancelled' ? '#5f6972' : '#8ed8f8' }} />)}
                  {dayEvents.length > 3 ? <b>+{dayEvents.length - 3}</b> : null}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
      {calendar.loading ? <span className="ea-b7-empty">加载日历…</span> : null}
      {open ? (
        <div className="ea-b7-event-popover" role="dialog" aria-modal="false" aria-label={`${view.month + 1} 月 ${selected} 日事项`}>
          <header>
            <div><strong>{view.month + 1} 月 {selected} 日</strong><span>{selectedEvents.length} 个事项</span></div>
            <button ref={closeRef} type="button" aria-label="关闭事项" onClick={() => setOpen(false)}>×</button>
          </header>
          <div className="ea-b7-event-list">
            {selectedEvents.length === 0
              ? <span className="ea-b7-empty">当天无事项</span>
              : selectedEvents.map(event => (
                <div key={event.id} className="ea-b7-event">
                  <time>{event.time ?? '全天'}</time><i style={{ background: event.status === 'done' ? '#d7f36b' : '#8ed8f8' }} />
                  <strong>{event.title}</strong><span>{event.status === 'done' ? '已完成' : event.status === 'cancelled' ? '已取消' : event.note ?? '计划中'}</span>
                </div>
              ))}
          </div>
        </div>
      ) : null}
    </section>
  )
}

function TimelineBlock({ projects }: { readonly projects: BoardOverview['timeline'] }): ReactNode {
  const [hover, setHover] = useState<{ project: BoardOverview['timeline'][number]; x: number; y: number } | null>(null)
  if (projects.length === 0) {
    return <section className="ea-b7-panel ea-b7-ink ea-b7-timeline"><header><h2>项目时间轴</h2><span>暂无项目</span></header></section>
  }
  const start = projects.map(project => project.startDate).sort()[0] ?? dateOnly(TODAY)
  const end = projects.map(project => project.endDate).sort().at(-1) ?? start
  const span = Math.max(1, dayDiff(start, end) + 1)
  const labelStep = Math.max(1, Math.ceil(span / 7))
  const barWidth = (project: BoardOverview['timeline'][number]): number => {
    const left = Math.max(0, dayDiff(start, project.startDate))
    const length = Math.max(1, dayDiff(project.startDate, project.endDate) + 1)
    return Math.min(100 - (left / span) * 100, (length / span) * 100)
  }
  return (
    <section className="ea-b7-panel ea-b7-ink ea-b7-timeline">
      <header><h2>项目时间轴</h2><span>{projects.length} 个项目 · {shortDate(start)} – {shortDate(end)}</span></header>
      <div className="ea-b7-timeline-axis" style={{ gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` }}>
        {Array.from({ length: span }, (_, index) => {
          const date = parseDay(start)
          date.setDate(date.getDate() + index)
          const label = dateOnly(date)
          return <span key={label}>{index % labelStep === 0 || index === span - 1 ? shortDate(label) : ''}</span>
        })}
      </div>
      <div className="ea-b7-timeline-body">
        <div className="ea-b7-timeline-grid" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` }}>
          {Array.from({ length: span }, (_, index) => <i key={index} />)}
        </div>
        <div className="ea-b7-lanes">
          {projects.map((project, index) => (
            <div className="ea-b7-lane" key={project.id}>
              <span className="ea-b7-lane-name" title={project.name}>{project.name}</span>
              <div className="ea-b7-timeline-bar" style={{ left: `${(Math.max(0, dayDiff(start, project.startDate)) / span) * 100}%`, width: `${barWidth(project)}%`, background: COLORS[index % COLORS.length] }}
                onMouseEnter={(event) => setHover({ project, x: event.clientX, y: event.clientY })}
                onMouseMove={(event) => setHover({ project, x: event.clientX, y: event.clientY })}
                onMouseLeave={() => setHover(null)}
                title={`${project.name} · ${shortDate(project.startDate)}–${shortDate(project.endDate)} · ${project.progress}%`}>
                <span>{project.progress}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>
      {hover === null || typeof document === 'undefined' ? null : createPortal(
        <div
          className="ea-b7-tooltip"
          style={{
            left: `clamp(90px, ${hover.x + 14}px, calc(100vw - 100px))`,
            top: `clamp(70px, ${hover.y + 16}px, calc(100vh - 90px))`,
          }}
        >
          <strong>{hover.project.name}</strong>
          <span>{shortDate(hover.project.startDate)} – {shortDate(hover.project.endDate)} · 进度 {hover.project.progress}%</span>
        </div>,
        document.body,
      )}
    </section>
  )
}

/** Single-page cross-project board. */
export function BoardPanel({ onExit }: { readonly onExit: () => void }): ReactNode {
  const ctx = useDsh()
  const overview = useApiData<BoardOverview>('ea-board-overview', () => boardApi.overview(), { cacheMs: 0, pollMs: 30_000 })
  const data = overview.data ?? EMPTY

  useEffect(() => {
    const layout = ctx?.layout as { toggleSidebar?: () => void; setSidebarRail?: (px: number) => void } | null | undefined
    if (layout?.toggleSidebar === undefined) return
    const collapsed = document.querySelector('[data-sidebar-collapsed]') !== null
    const rail = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dsh-sidebar-nav-width')) || 64
    document.body.dataset.eaBoardFocus = '1'
    if (!collapsed) layout.toggleSidebar()
    layout.setSidebarRail?.(0)
    return () => {
      delete document.body.dataset.eaBoardFocus
      layout.setSidebarRail?.(rail)
      if (!collapsed) layout.toggleSidebar?.()
    }
  }, [ctx])

  const refresh = (): void => {
    invalidate('ea-board-overview')
    invalidate(/^ea-calendar-/)
  }

  return (
    <main className="ea-b7">
      <header className="ea-b7-top">
        <button type="button" className="ea-b7-back" onClick={onExit}><span className="ea-b7-back-icon" aria-hidden="true">←</span><span>返回</span></button>
        <button type="button" className="ea-b7-refresh" onClick={refresh}><RefreshIcon size={15} /> 刷新</button>
      </header>
      <div className="ea-b7-layout">
        <div className="ea-b7-left">
          <OverviewBlock total={data.projects.total} active={data.projects.active} completedProjects={data.projects.completed ?? 0} current={data.tasks.current} completed={data.tasks.completed7d} />
          <TokenBlock trend={data.tokenTrend} total={data.tokenTotal} {...(data.tokenScope === undefined ? {} : { scope: data.tokenScope })} />
          <CalendarBlock />
        </div>
        <TimelineBlock projects={data.timeline} />
      </div>
    </main>
  )
}
