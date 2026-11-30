/**
 * Cross-project board UI scaffold.
 *
 * Three levels: data, projects and Bots. Colour blocks are section backgrounds;
 * the content inside each block uses a form that matches the data. Fixtures
 * only until the host aggregates Token usage by day.
 * @module @deepseek-ai/dsh-ea-ui/client/pages/board
 */
import { useEffect, useState, type ReactNode } from 'react'
import { BotAvatar } from '../components/BotAvatar.tsx'
import { RefreshIcon } from '../icons.tsx'
import { useDsh } from '../data.tsx'

type BoardTab = 'data' | 'projects' | 'bots'
type Tone = 'ink' | 'teal' | 'coral' | 'purple' | 'sage'
type ChartSeries = { readonly name: string; readonly color: string; readonly values: readonly number[] }

const TABS: readonly { id: BoardTab; label: string }[] = [
  { id: 'data', label: '数据' },
  { id: 'projects', label: '项目' },
  { id: 'bots', label: 'Bot' },
]
const DAYS = ['11/24', '11/25', '11/26', '11/27', '11/28', '11/29', '11/30'] as const
const PROJECT_TOKEN = [42, 58, 53, 72, 64, 80, 93] as const
const PROJECT_COUNT = 12
const ACTIVE_PROJECTS = 3
const CURRENT_TASKS = 4
const COMPLETED_TASKS_7D = 18
const BOT_SERIES: readonly ChartSeries[] = [
  { name: '研究员', color: '#4d3ec4', values: [18, 22, 24, 28, 31, 36, 42] },
  { name: '执行工程师', color: '#146b98', values: [12, 16, 15, 20, 22, 26, 30] },
  { name: '项目主管', color: '#1d6d4d', values: [8, 10, 9, 14, 12, 16, 18] },
]
const BOT_WORKLOAD: readonly ChartSeries[] = [
  { name: '研究员', color: '#4d3ec4', values: [3, 3, 2, 4, 4, 5, 5] },
  { name: '执行工程师', color: '#ffffff', values: [2, 2, 3, 3, 4, 4, 5] },
  { name: '项目主管', color: '#271614', values: [1, 2, 1, 2, 2, 3, 3] },
]
const BOT_DETAIL = [
  { name: '研究员', role: '工作 Bot', color: '#7b61ff', shape: 'square' as const, tasks: 24, projects: 2 },
  { name: '执行工程师', role: '工作 Bot', color: '#3d8bff', shape: 'circle' as const, tasks: 18, projects: 1 },
  { name: '项目主管', role: '主 Bot', color: '#2ee59d', shape: 'circle' as const, tasks: 12, projects: 2 },
]
const PROJECTS = [
  {
    name: '收口验收', status: '进行中', updated: '16 分钟前',
    nodes: [
      { name: '需求收口', date: '11/26' }, { name: '数据校验', date: '11/28' },
      { name: '验收清单', date: '11/29' }, { name: '交付确认', date: '11/30' },
    ],
  },
  {
    name: '集成端到端', status: '进行中', updated: '1 小时前',
    nodes: [
      { name: '联调通过', date: '11/27' }, { name: '集成测试', date: '11/29' },
      { name: '端到端验收', date: '11/30' },
    ],
  },
  {
    name: '行业研究', status: '进行中', updated: '2 小时前',
    nodes: [
      { name: '竞品访谈', date: '11/25' }, { name: '样本整理', date: '11/27' },
      { name: '结论评审', date: '11/29' },
    ],
  },
] as const
const RECENT_NODES = [
  { project: '收口验收', node: '交付确认', date: '16 分钟前' },
  { project: '行业研究', node: '结论评审', date: '2 小时前' },
  { project: '集成端到端', node: '端到端验收', date: '今天 09:40' },
  { project: '收口验收', node: '验收清单', date: '昨天 17:10' },
]

function tokenFmt(value: number): string {
  return `${value}K`
}

function LineChart({ series, labels, format, selected, onSelect, area = false }: {
  readonly series: readonly ChartSeries[]
  readonly labels: readonly string[]
  readonly format: (value: number) => string
  readonly selected?: string
  readonly onSelect?: (name: string) => void
  readonly area?: boolean
}): ReactNode {
  const width = 680
  const height = 218
  const left = 36
  const right = 12
  const top = 14
  const bottom = 26
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const rawMax = Math.max(...series.flatMap(item => item.values), 1)
  const max = rawMax <= 10 ? 5 : Math.ceil(rawMax / 10) * 10
  const x = (index: number): number => left + (index / Math.max(labels.length - 1, 1)) * plotWidth
  const y = (value: number): number => top + plotHeight - (value / max) * plotHeight
  const grid = [0, .2, .4, .6, .8, 1]
  return (
    <div className="ea-b6-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="近 7 天折线图">
        {grid.map(step => (
          <g key={step}>
            <line x1={left} y1={top + plotHeight * (1 - step)} x2={width - right} y2={top + plotHeight * (1 - step)} className="ea-b6-grid" />
            <text x={left - 7} y={top + plotHeight * (1 - step) + 3} textAnchor="end" className="ea-b6-axis">{format(Math.round(max * step))}</text>
          </g>
        ))}
        {labels.map((label, index) => <text key={label} x={x(index)} y={height - 7} textAnchor="middle" className="ea-b6-axis">{label}</text>)}
        {area && series[0] !== undefined ? (
          <path d={`M ${x(0)} ${y(series[0].values[0] ?? 0)} ${series[0].values.map((value, index) => `L ${x(index)} ${y(value)}`).join(' ')} L ${x(series[0].values.length - 1)} ${y(0)} L ${x(0)} ${y(0)} Z`} fill="rgba(15,95,107,.16)" />
        ) : null}
        {series.map(item => {
          const points = item.values.map((value, index) => ({ x: x(index), y: y(value), value }))
          const line = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
          const active = selected === item.name
          return (
            <g key={item.name} className={selected === undefined ? '' : active ? 'is-selected' : 'is-dimmed'} onClick={() => onSelect?.(item.name)} role={onSelect === undefined ? undefined : 'button'} aria-label={item.name}>
              <path d={line} fill="none" stroke={item.color} strokeWidth={active ? 3 : 2} strokeLinecap="round" strokeLinejoin="round" />
              {points.map((point, index) => <circle key={index} cx={point.x} cy={point.y} r={active ? 4 : 3} fill={item.color}><title>{`${item.name} · ${labels[index]} · ${format(point.value)}`}</title></circle>)}
            </g>
          )
        })}
      </svg>
      <div className="ea-b6-legend">
        {series.map(item => {
          const latest = item.values[item.values.length - 1] ?? 0
          return (
            <button key={item.name} type="button" className={selected === undefined || selected === item.name ? 'is-active' : ''} onClick={() => onSelect?.(item.name)}>
              <i style={{ background: item.color }} /><span>{item.name}</span><strong>{format(latest)}</strong>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function KpiBlock(): ReactNode {
  return (
    <section className="ea-b6-panel ea-b6-ink ea-b6-kpi">
      <div><span>项目数</span><strong>{PROJECT_COUNT}</strong></div>
      <div><span>活跃项目</span><strong>{ACTIVE_PROJECTS}</strong></div>
    </section>
  )
}

function TaskBlock(): ReactNode {
  return (
    <section className="ea-b6-panel ea-b6-coral ea-b6-task">
      <header><h2>任务</h2></header>
      <div className="ea-b6-task-numbers">
        <div><strong>{CURRENT_TASKS}</strong><span>当前任务</span></div>
        <div><strong>{COMPLETED_TASKS_7D}</strong><span>近 7 天完成</span></div>
      </div>
    </section>
  )
}

function DataTab(): ReactNode {
  return (
    <div className="ea-b6-data">
      <KpiBlock />
      <div className="ea-b6-data-row">
        <section className="ea-b6-panel ea-b6-teal ea-b6-trend">
          <header><h2>项目用量趋势</h2><span>近 7 天 · {tokenFmt(PROJECT_TOKEN.reduce((sum, value) => sum + value, 0))} Token</span></header>
          <LineChart series={[{ name: '项目用量', color: '#0f5f6b', values: PROJECT_TOKEN }]} labels={DAYS} format={tokenFmt} area />
        </section>
        <TaskBlock />
      </div>
    </div>
  )
}

function ProjectsTab(): ReactNode {
  return (
    <div className="ea-b6-project-layout">
      <section className="ea-b6-panel ea-b6-purple ea-b6-projects">
        <header><h2>活跃项目</h2><span>{PROJECTS.length} 个</span></header>
        <div className="ea-b6-project-list">
          {PROJECTS.map(project => (
            <article className="ea-b6-project" key={project.name}>
              <div className="ea-b6-project-head"><strong>{project.name}</strong><span>{project.status}</span><small>{project.updated}</small></div>
              <div className="ea-b6-project-count"><strong>{project.nodes.length}</strong><span>已完成节点</span></div>
              <div className="ea-b6-node-rail">
                {project.nodes.map(node => (
                  <span className="ea-b6-node" key={node.name}><i>✓</i><span>{node.name}<small>{node.date}</small></span></span>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="ea-b6-panel ea-b6-sage ea-b6-recent">
        <header><h2>最近完成</h2><span>节点</span></header>
        <div className="ea-b6-recent-list">
          {RECENT_NODES.map((item, index) => (
            <div className="ea-b6-recent-row" key={`${item.project}-${item.node}-${index}`}><span>{item.project}</span><strong>✓ {item.node}</strong><small>{item.date}</small></div>
          ))}
        </div>
      </section>
    </div>
  )
}

function BotTab(): ReactNode {
  const [selected, setSelected] = useState<string | undefined>(undefined)
  return (
    <div className="ea-b6-bot-layout">
      <div className="ea-b6-bot-overview">
        <section className="ea-b6-panel ea-b6-teal ea-b6-bot-usage">
          <header><h2>Bot Token 使用</h2><span>近 7 天</span></header>
          <LineChart series={BOT_SERIES} labels={DAYS} format={tokenFmt} selected={selected} onSelect={setSelected} />
        </section>
        <section className="ea-b6-panel ea-b6-coral ea-b6-bot-load">
          <header><h2>工作负载</h2><span>近 7 天</span></header>
          <LineChart series={BOT_WORKLOAD} labels={DAYS} format={value => String(value)} selected={selected} onSelect={setSelected} />
        </section>
      </div>
      <section className="ea-b6-panel ea-b6-purple ea-b6-bot-detail">
        <header><h2>Bot 分览</h2><span>近 7 天</span></header>
        <div className="ea-b6-bot-cards">
          {BOT_DETAIL.map(bot => (
            <article className="ea-b6-bot-card" key={bot.name}>
              <div className="ea-b6-bot-card-head"><BotAvatar color={bot.color} size={30} shape={bot.shape} /><div><strong>{bot.name}</strong><span>{bot.role}</span></div></div>
              <div className="ea-b6-bot-card-numbers"><div><strong>{bot.tasks}</strong><span>任务数</span></div><div><strong>{bot.projects}</strong><span>项目数</span></div></div>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}

/** Cross-project board style scaffold. */
export function BoardPanel({ onExit }: { readonly onExit: () => void }): ReactNode {
  const ctx = useDsh()
  const [tab, setTab] = useState<BoardTab>('data')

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
    <main className="ea-b6">
      <header className="ea-b6-top">
        <button type="button" className="ea-b6-back" onClick={onExit}><span className="ea-b6-back-icon" aria-hidden="true">←</span><span>返回</span></button>
        <nav className="ea-b6-tabs" role="tablist" aria-label="看板">
          {TABS.map(item => (
            <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? 'is-active' : ''} onClick={() => setTab(item.id)}>{item.label}</button>
          ))}
        </nav>
        <button type="button" className="ea-b6-refresh" onClick={() => {}}><RefreshIcon size={15} /> 刷新</button>
      </header>
      {tab === 'data' ? <DataTab /> : null}
      {tab === 'projects' ? <ProjectsTab /> : null}
      {tab === 'bots' ? <BotTab /> : null}
    </main>
  )
}
