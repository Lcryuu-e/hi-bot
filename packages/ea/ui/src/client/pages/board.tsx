/**
 * Single-page cross-project board.
 *
 * Left column: project overview, seven-day Token usage and a calendar with
 * expandable events. Right column: active project timelines on one date scale.
 * Fixtures only; calendar editing is intentionally not wired yet.
 * @module @deepseek-ai/dsh-ea-ui/client/pages/board
 */
import { useEffect, useState, type ReactNode } from 'react'
import { RefreshIcon } from '../icons.tsx'
import { useDsh } from '../data.tsx'

const TOTAL_PROJECTS = 12
const ACTIVE_PROJECTS = 3
const TOKEN_DAYS = ['11/24', '11/25', '11/26', '11/27', '11/28', '11/29', '11/30'] as const
const TOKEN_VALUES = [42, 58, 53, 72, 64, 80, 93] as const
const TOKEN_TOTAL = TOKEN_VALUES.reduce((sum, value) => sum + value, 0)
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'] as const
const TODAY = new Date()
const EVENT_SPECS = [
  { day: 3, time: '10:00', title: '方案交付', project: '建投培训', color: '#d7f36b' },
  { day: 6, time: '15:00', title: '封标完成', project: '收口验收', color: '#a78bfa' },
  { day: 12, time: '09:30', title: '客户确认', project: '集成端到端', color: '#8ed8f8' },
  { day: 18, time: '14:00', title: '阶段评审', project: '行业研究', color: '#f3a68e' },
  { day: 24, time: '11:00', title: '版本封版', project: '收口验收', color: '#d7f36b' },
  { day: 30, time: '09:30', title: '项目复盘', project: '建投培训', color: '#a78bfa' },
  { day: 30, time: '11:00', title: '阶段汇报', project: '行业研究', color: '#d7f36b' },
  { day: 30, time: '14:00', title: '版本封版', project: '收口验收', color: '#8ed8f8' },
  { day: 30, time: '17:00', title: '客户同步', project: '集成端到端', color: '#f3a68e' },
] as const
const TOKEN_COLORS = ['#8ed8f8', '#7dd3fc', '#b9a7ff', '#d7f36b', '#f3a68e', '#a78bfa', '#2ec4b6'] as const

function monthKey(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

const EVENTS_BY_DATE: Readonly<Record<string, readonly { time: string; title: string; project: string; color: string }[]>> = EVENT_SPECS.reduce<Record<string, { time: string; title: string; project: string; color: string }[]>>((days, event) => {
  const key = monthKey(TODAY.getFullYear(), TODAY.getMonth(), event.day)
  days[key] = [...(days[key] ?? []), { time: event.time, title: event.title, project: event.project, color: event.color }]
  return days
}, {})
const TIMELINE = [
  { name: '建投培训', start: 3, end: 5, progress: 15, color: '#d7f36b' },
  { name: '收口验收', start: 1, end: 8, progress: 80, color: '#a78bfa' },
  { name: '集成端到端', start: 6, end: 12, progress: 64, color: '#8ed8f8' },
  { name: '行业研究', start: 2, end: 10, progress: 56, color: '#f3a68e' },
] as const
const TIMELINE_DAYS = 15
const TIMELINE_LABELS = [1, 3, 5, 7, 9, 11, 13, 15]

function token(value: number): string {
  return `${value}K`
}

function OverviewBlock(): ReactNode {
  return (
    <section className="ea-b7-panel ea-b7-ink ea-b7-overview">
      <header><h2>项目概览</h2><span>{TOTAL_PROJECTS} 个项目</span></header>
      <div className="ea-b7-overview-main">
        <div><strong>{ACTIVE_PROJECTS}</strong><span>活跃项目</span></div>
        <div className="ea-b7-share-label"><strong>{Math.round(ACTIVE_PROJECTS / TOTAL_PROJECTS * 100)}%</strong><span>占全部项目</span></div>
      </div>
      <div className="ea-b7-share" aria-label={`${ACTIVE_PROJECTS} 个活跃项目，共 ${TOTAL_PROJECTS} 个`}>
        <span className="ea-b7-share-track" />
        <span className="ea-b7-share-pointer" style={{ left: `${(ACTIVE_PROJECTS / TOTAL_PROJECTS) * 100}%` }} />
      </div>
    </section>
  )
}

function TokenBlock(): ReactNode {
  const max = Math.max(...TOKEN_VALUES)
  return (
    <section className="ea-b7-panel ea-b7-ink ea-b7-token">
      <header><h2>用量趋势</h2><span>近 7 天 · {token(TOKEN_TOTAL)} Token</span></header>
      <div className="ea-b7-bars">
        {TOKEN_VALUES.map((value, index) => (
          <div className="ea-b7-bar" key={TOKEN_DAYS[index]}>
            <strong>{token(value)}</strong>
            <i style={{ height: `${(value / max) * 100}%`, background: TOKEN_COLORS[index] }} />
            <span>{TOKEN_DAYS[index]}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

function CalendarBlock(): ReactNode {
  const [view, setView] = useState({ year: TODAY.getFullYear(), month: TODAY.getMonth() })
  const [selected, setSelected] = useState(TODAY.getDate())
  const [open, setOpen] = useState(false)
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate()
  const firstWeekday = new Date(view.year, view.month, 1).getDay()
  const monthLabel = `${view.year} 年 ${view.month + 1} 月`
  const selectedKey = monthKey(view.year, view.month, selected)
  const events = EVENTS_BY_DATE[selectedKey] ?? []
  const currentMonth = view.year === TODAY.getFullYear() && view.month === TODAY.getMonth()
  const todayDate = new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate()).getTime()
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
          <span>{monthLabel}</span>
          <button type="button" aria-label="下个月" onClick={() => moveMonth(1)}>›</button>
        </div>
      </header>
      <div className="ea-b7-weekdays">{WEEKDAYS.map(day => <span key={day}>{day}</span>)}</div>
      <div className="ea-b7-days">
        {Array.from({ length: firstWeekday }, (_, index) => <span key={`blank-${index}`} className="is-blank" />)}
        {Array.from({ length: daysInMonth }, (_, index) => index + 1).map(day => {
          const date = new Date(view.year, view.month, day)
          const dateEvents = EVENTS_BY_DATE[monthKey(view.year, view.month, day)] ?? []
          const classes = ['ea-b7-day']
          if (date.getTime() < todayDate) classes.push('is-past')
          if (currentMonth && day === TODAY.getDate()) classes.push('is-today')
          if (day === selected) classes.push('is-selected')
          return (
            <button key={day} type="button" className={classes.join(' ')} onClick={() => { setSelected(day); setOpen(true) }}>
              <span>{day}</span>
              {dateEvents.length > 0 ? (
                <span className="ea-b7-day-events" aria-label={`${dateEvents.length} 个事项`}>
                  {dateEvents.slice(0, 3).map(event => <i key={`${event.time}-${event.title}`} style={{ background: event.color }} />)}
                  {dateEvents.length > 3 ? <b>+{dateEvents.length - 3}</b> : null}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
      {open ? (
        <div className="ea-b7-event-popover" role="dialog" aria-label={`${view.month + 1} 月 ${selected} 日事项`}>
          <header>
            <div><strong>{view.month + 1} 月 {selected} 日</strong><span>{events.length} 个事项</span></div>
            <button type="button" aria-label="关闭事项" onClick={() => setOpen(false)}>×</button>
          </header>
          <div className="ea-b7-event-list">
            {events.length === 0
              ? <span className="ea-b7-empty">当天无事项</span>
              : events.map(event => <div key={`${event.time}-${event.title}`} className="ea-b7-event"><time>{event.time}</time><i style={{ background: event.color }} /><strong>{event.title}</strong><span>{event.project}</span></div>)}
          </div>
        </div>
      ) : null}
    </section>
  )
}

function TimelineBlock(): ReactNode {
  const [hover, setHover] = useState<string | null>(null)
  const hovered = TIMELINE.find(project => project.name === hover)
  const hoveredIndex = TIMELINE.findIndex(project => project.name === hover)
  return (
    <section className="ea-b7-panel ea-b7-ink ea-b7-timeline">
      <header><h2>项目时间轴</h2><span>{TIMELINE.length} 个活跃项目 · 4 月 1 日 – 4 月 15 日</span></header>
      <div className="ea-b7-timeline-axis">
        {Array.from({ length: TIMELINE_DAYS }, (_, index) => {
          const day = index + 1
          return <span key={day}>{TIMELINE_LABELS.includes(day) ? `4/${day}` : ''}</span>
        })}
      </div>
      <div className="ea-b7-timeline-body">
        <div className="ea-b7-timeline-grid" aria-hidden="true">
          {Array.from({ length: TIMELINE_DAYS }, (_, index) => <i key={index} />)}
        </div>
        {hovered === undefined ? null : (
          <div
            className="ea-b7-tooltip"
            style={{
              left: `${((hovered.start - 1 + (hovered.end - hovered.start + 1) / 2) / TIMELINE_DAYS) * 100}%`,
              top: `${((hoveredIndex + 0.5) / TIMELINE.length) * 100}%`,
            }}
          >
            <strong>{hovered.name}</strong>
            <span>4/{hovered.start} – 4/{hovered.end} · 进度 {hovered.progress}%</span>
          </div>
        )}
        <div className="ea-b7-lanes">
          {TIMELINE.map(project => (
            <div className="ea-b7-lane" key={project.name}>
              <div
                className="ea-b7-timeline-bar"
                style={{
                  left: `${((project.start - 1) / TIMELINE_DAYS) * 100}%`,
                  width: `${((project.end - project.start + 1) / TIMELINE_DAYS) * 100}%`,
                  background: project.color,
                }}
                onMouseEnter={() => setHover(project.name)}
                onMouseLeave={() => setHover(null)}
                title={`${project.name} · 4/${project.start}–4/${project.end} · ${project.progress}%`}
              >
                <span>{project.progress}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

/** Single-page cross-project board. */
export function BoardPanel({ onExit }: { readonly onExit: () => void }): ReactNode {
  const ctx = useDsh()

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

  return (
    <main className="ea-b7">
      <header className="ea-b7-top">
        <button type="button" className="ea-b7-back" onClick={onExit}><span className="ea-b7-back-icon" aria-hidden="true">←</span><span>返回</span></button>
        <button type="button" className="ea-b7-refresh"><RefreshIcon size={15} /> 刷新</button>
      </header>
      <div className="ea-b7-layout">
        <div className="ea-b7-left">
          <OverviewBlock />
          <TokenBlock />
          <CalendarBlock />
        </div>
        <TimelineBlock />
      </div>
    </main>
  )
}
