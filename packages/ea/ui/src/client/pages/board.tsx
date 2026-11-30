/**
 * Cross-project board UI scaffold.
 *
 * Three levels: global data, projects, and Bots. Data is a fixed fixture until
 * the host aggregation is connected. The page takes over the full main column
 * and only keeps a top tab bar.
 * @module @deepseek-ai/dsh-ea-ui/client/pages/board
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Badge, Page, PageHeader, Select } from '../components.tsx'
import { BotAvatar } from '../components/BotAvatar.tsx'
import { RefreshIcon } from '../icons.tsx'
import { useDsh } from '../data.tsx'

interface LevelTab {
  readonly id: 'data' | 'projects' | 'bots'
  readonly label: string
}
interface PreviewBot {
  readonly name: string
  readonly color: string
  readonly shape: 'circle' | 'square'
}
interface PreviewProject {
  readonly name: string
  readonly done: number
  readonly total: number
  readonly gateDone: number
  readonly gateTotal: number
  readonly active: number
  readonly failed: number
  readonly members: readonly PreviewBot[]
  readonly updated: string
  readonly risk?: string
}
interface PreviewBotRow extends PreviewBot {
  readonly role: string
  readonly running: number
  readonly review: number
  readonly delegations: number
  readonly latest: string
  readonly updated: string
  readonly enabled: boolean
}

const TABS: readonly LevelTab[] = [
  { id: 'data', label: '数据' },
  { id: 'projects', label: '项目' },
  { id: 'bots', label: 'Bot' },
]
const DATA_RANGES = [
  { value: '7d', label: '最近 7 天' },
  { value: '30d', label: '最近 30 天' },
  { value: 'all', label: '全部时间' },
]
const PROJECT_FILTERS = [
  { value: 'all', label: '全部项目' },
  { value: 'risk', label: '有风险' },
  { value: 'running', label: '进行中' },
]
const BOT_FILTERS = [
  { value: 'all', label: '全部 Bot' },
  { value: 'lead', label: '主 Bot' },
  { value: 'worker', label: '工作 Bot' },
]

const BOTS = {
  lead: { name: '项目主管', color: '#2ee59d', shape: 'circle' as const },
  research: { name: '研究员', color: '#7b61ff', shape: 'square' as const },
  engineer: { name: '执行工程师', color: '#3d8bff', shape: 'circle' as const },
}

const KPI = [
  { label: '活跃项目', value: '3', note: '全部推进中' },
  { label: '进行中', value: '4', note: '2 个紧急' },
  { label: '待验收', value: '2', note: '等待验收' },
  { label: '最近 7 天完成', value: '3', note: '完成率 68%' },
]

const PROJECTS: readonly PreviewProject[] = [
  { name: '收口验收', done: 12, total: 15, gateDone: 2, gateTotal: 3, active: 4, failed: 1, members: [BOTS.lead, BOTS.research, BOTS.engineer], updated: '16 分钟前', risk: '1 失败' },
  { name: '集成端到端', done: 8, total: 10, gateDone: 1, gateTotal: 2, active: 2, failed: 0, members: [BOTS.lead, BOTS.engineer], updated: '1 小时前' },
  { name: '行业研究', done: 5, total: 9, gateDone: 0, gateTotal: 1, active: 3, failed: 0, members: [BOTS.lead, BOTS.research], updated: '2 小时前', risk: '待验收' },
]
const TASK_KIND = [
  { label: '工作', value: 10, color: '#3d8bff' },
  { label: '集成', value: 2, color: '#7b61ff' },
  { label: 'Gate', value: 2, color: '#f2a63b' },
]
const BOT_ROWS: readonly PreviewBotRow[] = [
  { ...BOTS.lead, role: '主 Bot', running: 1, review: 0, delegations: 0, latest: '规划验收节奏', updated: '8 分钟前', enabled: true },
  { ...BOTS.research, role: '工作 Bot', running: 2, review: 1, delegations: 1, latest: '竞品定价对比', updated: '3 分钟前', enabled: true },
  { ...BOTS.engineer, role: '工作 Bot', running: 1, review: 1, delegations: 1, latest: '检查安装包', updated: '21 分钟前', enabled: true },
]
const PROJECT_STATUS = [
  { label: '进行中', value: 3, color: '#2ee59d' },
  { label: '规划中', value: 0, color: '#3d8bff' },
  { label: '已完成', value: 0, color: '#9aa3ad' },
]

function Donut({ segments, total }: { segments: readonly { label: string; value: number; color: string }[]; total: number }): ReactNode {
  let cursor = 0
  const stops = segments.map((segment) => {
    const start = cursor
    cursor += total === 0 ? 0 : (segment.value / total) * 360
    return `${segment.color} ${start}deg ${cursor}deg`
  }).join(', ')
  return (
    <div className="ea-board-donut-wrap">
      <div className="ea-board-donut" style={{ background: `conic-gradient(${stops || '#3a4048 0deg 360deg'})` }}>
        <div className="ea-board-donut-hole"><strong>{total}</strong><span>项目</span></div>
      </div>
      <div className="ea-board-legend">
        {segments.map(segment => (
          <div className="ea-board-legend-row" key={segment.label}>
            <i style={{ background: segment.color }} /><span>{segment.label}</span><strong>{segment.value}</strong>
          </div>
        ))}
      </div>
    </div>
  )
}

function StackedBar(): ReactNode {
  const total = TASK_KIND.reduce((sum, item) => sum + item.value, 0)
  return (
    <div className="ea-board-stack-wrap">
      <div className="ea-board-stack">
        {TASK_KIND.map(item => <span key={item.label} style={{ width: `${(item.value / total) * 100}%`, background: item.color }} title={`${item.label} ${item.value}`} />)}
      </div>
      <div className="ea-board-stack-legend">
        {TASK_KIND.map(item => <span key={item.label}><i style={{ background: item.color }} />{item.label}<strong>{item.value}</strong></span>)}
      </div>
    </div>
  )
}

function BubbleChart(): ReactNode {
  return (
    <div className="ea-board-bubble">
      <svg viewBox="0 0 600 220" role="img" aria-label="项目进度、进行中任务和成员数气泡图">
        <line x1="50" y1="185" x2="570" y2="185" className="ea-board-axis" />
        <line x1="50" y1="28" x2="50" y2="185" className="ea-board-axis" />
        {[0, 25, 50, 75, 100].map(value => <text key={value} x={50 + value * 5.2} y="205" className="ea-board-axis-label" textAnchor="middle">{value}%</text>)}
        {PROJECTS.map((project, index) => {
          const x = 50 + (project.done / project.total) * 520
          const y = 175 - (project.active / 4) * 120
          const r = 13 + project.members.length * 3
          const color = index === 0 ? '#e05c7a' : index === 1 ? '#3d8bff' : '#7b61ff'
          return (
            <g key={project.name}>
              <circle cx={x} cy={y} r={r} fill={color} fillOpacity=".78" />
              <text x={x} y={y - r - 6} textAnchor="middle" className="ea-board-bubble-label">{project.name}</text>
              <text x={x} y={y + 3} textAnchor="middle" className="ea-board-bubble-value">{project.active}</text>
            </g>
          )
        })}
      </svg>
      <p className="ea-board-chart-note">横轴工作项完成率 · 纵轴进行中任务 · 气泡大小成员数</p>
    </div>
  )
}

function KpiStrip(): ReactNode {
  return (
    <div className="ea-board-kpi">
      {KPI.map((item, index) => (
        <div className="ea-board-kpi-cell" key={item.label}>
          <span>{item.label}</span><strong>{item.value}</strong><small>{item.note}</small>
          {index === KPI.length - 1 ? null : <i />}
        </div>
      ))}
    </div>
  )
}

function AttentionBar(): ReactNode {
  return (
    <div className="ea-board-attention">
      <div className="ea-board-attention-lead"><span>需要你处理</span><strong>4</strong></div>
      <div className="ea-board-attention-items">
        <span><strong>2</strong> 待你决定</span>
        <span><strong>1</strong> 待我审批</span>
        <span><strong>1</strong> 失败任务</span>
      </div>
      <button type="button" className="ea-board-link">查看</button>
    </div>
  )
}

function ProgressRing({ done, total, size = 44 }: { done: number; total: number; size?: number }): ReactNode {
  const percent = Math.round((done / total) * 100)
  return (
    <span className="ea-board-ring" style={{ width: size, height: size, background: `conic-gradient(#2ee59d 0 ${percent}%, var(--ea-subtle) ${percent}% 100%)` }}>
      <span>{percent}%</span>
    </span>
  )
}

function GateBar({ done, total }: { done: number; total: number }): ReactNode {
  return (
    <span className="ea-board-gatebar">
      {Array.from({ length: total }, (_, index) => <i key={index} className={index < done ? 'is-done' : ''} />)}
      <span>{done}/{total}</span>
    </span>
  )
}

function DataTab(): ReactNode {
  return (
    <div className="ea-board-tab-body">
      <AttentionBar />
      <KpiStrip />
      <div className="ea-board-chart-grid">
        <section className="ea-board-chart-card">
          <header><div><h2>项目状态</h2><span>按项目当前状态</span></div><Badge tone="muted">3 个</Badge></header>
          <Donut segments={PROJECT_STATUS} total={PROJECTS.length} />
        </section>
        <section className="ea-board-chart-card">
          <header><div><h2>任务构成</h2><span>工作、集成与验收门</span></div><Badge tone="muted">14 个</Badge></header>
          <StackedBar />
        </section>
      </div>
      <section className="ea-board-chart-card ea-board-chart-wide">
        <header><div><h2>项目脉搏</h2><span>完成度、进行中任务与团队规模</span></div><span className="ea-board-chart-legend">● 进行中 · 红色为风险</span></header>
        <BubbleChart />
      </section>
    </div>
  )
}

function ProjectsTab(): ReactNode {
  return (
    <div className="ea-board-tab-body">
      <div className="ea-board-tab-heading"><div><h2>项目状态</h2><span>进度、Gate 和风险在一行内看完</span></div><Select value="all" onChange={() => {}} options={PROJECT_FILTERS} /></div>
      <div className="ea-board-project-table">
        <div className="ea-board-project-row ea-board-project-header"><span>项目</span><span>工作项</span><span>Gate</span><span>风险</span><span>成员</span><span>最近活动</span></div>
        {PROJECTS.map(project => (
          <div className="ea-board-project-row" key={project.name}>
            <div className="ea-board-project-name"><ProgressRing done={project.done} total={project.total} /><div><strong>{project.name}</strong><span>{project.active} 个进行中</span></div></div>
            <div className="ea-board-project-work"><div><span>{project.done}/{project.total}</span><span>{Math.round(project.done / project.total * 100)}%</span></div><div className="ea-progress"><div className="ea-progress-bar" style={{ width: `${Math.round(project.done / project.total * 100)}%` }} /></div></div>
            <GateBar done={project.gateDone} total={project.gateTotal} />
            <span className={project.risk === undefined ? 'ea-board-risk-none' : 'ea-board-risk'}>{project.risk ?? '—'}</span>
            <span className="ea-board-members">{project.members.map(member => <BotAvatar key={member.name} color={member.color} size={18} shape={member.shape} />)}</span>
            <span className="ea-board-muted">{project.updated}</span>
          </div>
        ))}
      </div>
      <div className="ea-board-project-footer"><span>项目行点击后打开现有项目页</span><button type="button" className="ea-board-link">打开项目页 →</button></div>
    </div>
  )
}

function BotBars(): ReactNode {
  const max = Math.max(...BOT_ROWS.map(bot => bot.running + bot.review), 1)
  return (
    <section className="ea-board-chart-card ea-board-bot-chart">
      <header><div><h2>Bot 活跃任务</h2><span>进行中 + 待验收</span></div><Badge tone="muted">按任务数排序</Badge></header>
      <div className="ea-board-bars">
        {[...BOT_ROWS].sort((a, b) => (b.running + b.review) - (a.running + a.review)).map(bot => (
          <div className="ea-board-bar-row" key={bot.name}>
            <span className="ea-board-bar-person"><BotAvatar color={bot.color} size={22} shape={bot.shape} />{bot.name}</span>
            <span className="ea-board-bar-track"><i style={{ width: `${((bot.running + bot.review) / max) * 100}%`, background: bot.color }} /></span>
            <strong>{bot.running + bot.review}</strong>
          </div>
        ))}
      </div>
    </section>
  )
}

function BotsTab(): ReactNode {
  return (
    <div className="ea-board-tab-body">
      <div className="ea-board-tab-heading"><div><h2>Bot 层</h2><span>谁在忙，谁需要交接</span></div><Select value="all" onChange={() => {}} options={BOT_FILTERS} /></div>
      <BotBars />
      <div className="ea-board-bot-table">
        <div className="ea-board-bot-row ea-board-bot-header"><span>Bot</span><span>状态</span><span>进行中</span><span>待验收</span><span>个人委派</span><span>最近对话</span><span>最近活动</span></div>
        {BOT_ROWS.map(bot => (
          <div className="ea-board-bot-row" key={bot.name}>
            <span className="ea-board-bot-name"><BotAvatar color={bot.color} size={26} shape={bot.shape} /><span><strong>{bot.name}</strong><small>{bot.role}</small></span></span>
            <Badge tone={bot.enabled ? 'ok' : 'muted'}>{bot.enabled ? '运行中' : '停用'}</Badge>
            <strong className="ea-board-bot-count">{bot.running}</strong>
            <strong className="ea-board-bot-count">{bot.review}</strong>
            <span className={bot.delegations > 0 ? 'ea-board-delegation-count' : 'ea-board-muted'}>{bot.delegations > 0 ? `${bot.delegations} 个进行中` : '—'}</span>
            <span className="ea-board-bot-latest">{bot.latest}</span>
            <span className="ea-board-muted">{bot.updated}</span>
          </div>
        ))}
      </div>
      <div className="ea-board-delegation-note">个人委派只保留数量与最近标题，不跳转、不展开。</div>
    </div>
  )
}

/** Cross-project board style scaffold. */
export function BoardPanel({ onExit }: { readonly onExit: () => void }): ReactNode {
  const ctx = useDsh()
  const [tab, setTab] = useState<LevelTab['id']>('data')
  const [refreshed, setRefreshed] = useState('刚刚')

  useEffect(() => {
    const layout = ctx?.layout as {
      toggleSidebar?: () => void
      setSidebarRail?: (px: number) => void
    } | null | undefined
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
    <Page className="ea-page-scroll ea-board-page">
      <PageHeader
        back={{ label: '返回 Bot 页', onClick: onExit }}
        title="看板"
        subtitle="数据、项目与 Bot 的一屏总览。"
        actions={(
          <>
            <span className="ea-board-updated">更新于 {refreshed}</span>
            <button className="ea-btn ea-board-refresh" type="button" onClick={() => setRefreshed('刚刚')}><RefreshIcon size={14} /> 刷新</button>
          </>
        )}
      />
      <div className="ea-board-tabs" role="tablist" aria-label="看板层级">
        {TABS.map(item => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? 'is-active' : ''} onClick={() => setTab(item.id)}>{item.label}</button>
        ))}
        <span className="ea-board-sample">样式预览 · 数据待接入</span>
      </div>
      {tab === 'data' ? <DataTab /> : null}
      {tab === 'projects' ? <ProjectsTab /> : null}
      {tab === 'bots' ? <BotsTab /> : null}
    </Page>
  )
}
