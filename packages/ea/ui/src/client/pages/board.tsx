/**
 * Cross-project board UI scaffold.
 *
 * Big colour-block dashboard: data, projects and Bots. The layout is a fixture
 * until the host aggregation is connected; no small explanatory copy.
 * @module @deepseek-ai/dsh-ea-ui/client/pages/board
 */
import { useEffect, useState, type ReactNode } from 'react'
import { BotAvatar } from '../components/BotAvatar.tsx'
import { RefreshIcon } from '../icons.tsx'
import { useDsh } from '../data.tsx'

type BoardTab = 'data' | 'projects' | 'bots'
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
  readonly members: readonly PreviewBot[]
  readonly kinds: readonly [number, number, number]
  readonly risk?: string
  readonly tone: 'coral' | 'purple' | 'blue'
}
interface PreviewBotRow extends PreviewBot {
  readonly role: string
  readonly running: number
  readonly review: number
  readonly delegations: number
  readonly latest: string
}

const TABS: readonly { id: BoardTab; label: string }[] = [
  { id: 'data', label: '数据' },
  { id: 'projects', label: '项目' },
  { id: 'bots', label: 'Bot' },
]
const BOTS = {
  lead: { name: '项目主管', color: '#2ee59d', shape: 'circle' as const },
  research: { name: '研究员', color: '#7b61ff', shape: 'square' as const },
  engineer: { name: '执行工程师', color: '#3d8bff', shape: 'circle' as const },
}
const PROJECTS: readonly PreviewProject[] = [
  { name: '收口验收', done: 12, total: 15, gateDone: 2, gateTotal: 3, active: 4, members: [BOTS.lead, BOTS.research, BOTS.engineer], kinds: [9, 2, 4], risk: '1 失败', tone: 'coral' },
  { name: '集成端到端', done: 8, total: 10, gateDone: 1, gateTotal: 2, active: 2, members: [BOTS.lead, BOTS.engineer], kinds: [7, 2, 1], tone: 'purple' },
  { name: '行业研究', done: 5, total: 9, gateDone: 0, gateTotal: 1, active: 3, members: [BOTS.lead, BOTS.research], kinds: [8, 0, 1], risk: '待验收', tone: 'blue' },
]
const TASK_KIND = [
  { label: '工作', value: 10, color: '#3d8bff' },
  { label: '集成', value: 2, color: '#7b61ff' },
  { label: 'Gate', value: 2, color: '#f2a63b' },
]
const BOT_ROWS: readonly PreviewBotRow[] = [
  { ...BOTS.lead, role: '主 Bot', running: 1, review: 0, delegations: 0, latest: '规划验收节奏' },
  { ...BOTS.research, role: '工作 Bot', running: 2, review: 1, delegations: 1, latest: '竞品定价对比' },
  { ...BOTS.engineer, role: '工作 Bot', running: 1, review: 1, delegations: 1, latest: '检查安装包' },
]
const DELEGATIONS = [
  { title: '整理竞品定价对比', bot: BOTS.research, age: '8 分钟前' },
  { title: '检查新构建的安装包', bot: BOTS.engineer, age: '21 分钟前' },
]

const CORAL = '#f26a5f'
const PURPLE = '#8878f4'
const BLUE = '#a8e3f2'
const SAGE = '#c6d6b8'
const AMBER = '#f2a63b'

function ShortHead({ title, value, dark }: { title: string; value: string; dark?: boolean }): ReactNode {
  return (
    <header className="ea-v4-card-head">
      <h2>{title}</h2>
      <span className={dark ? 'is-dark' : ''}>{value}</span>
    </header>
  )
}

function AttentionBlock(): ReactNode {
  return (
    <article className="ea-v4-card ea-v4-coral ea-v4-span-7">
      <ShortHead title="需要你处理" value="4" dark />
      <div className="ea-v4-attention-grid">
        <div><strong>2</strong><span>待你决定</span></div>
        <div><strong>1</strong><span>待我审批</span></div>
        <div><strong>1</strong><span>失败任务</span></div>
      </div>
      <div className="ea-v4-mini-bars" aria-hidden="true">
        <i style={{ height: '58%' }} /><i style={{ height: '82%' }} /><i style={{ height: '44%' }} /><i style={{ height: '97%' }} /><i style={{ height: '70%' }} /><i style={{ height: '88%' }} /><i style={{ height: '52%' }} />
      </div>
    </article>
  )
}

function ProjectStatusBlock(): ReactNode {
  return (
    <article className="ea-v4-card ea-v4-purple ea-v4-span-5">
      <ShortHead title="项目状态" value="3" />
      <div className="ea-v4-status-body">
        <div className="ea-v4-donut" style={{ background: 'conic-gradient(#2ee59d 0 100%, rgba(255,255,255,.18) 100%)' }}>
          <span><strong>3</strong><small>进行中</small></span>
        </div>
        <div className="ea-v4-status-list">
          <span><i style={{ background: '#2ee59d' }} />进行中 <b>3</b></span>
          <span><i style={{ background: '#a8e3f2' }} />规划中 <b>0</b></span>
          <span><i style={{ background: '#d8d2ff' }} />已完成 <b>0</b></span>
        </div>
      </div>
    </article>
  )
}

function TaskMixBlock(): ReactNode {
  const max = Math.max(...TASK_KIND.map(item => item.value), 1)
  return (
    <article className="ea-v4-card ea-v4-blue ea-v4-span-6">
      <ShortHead title="任务构成" value="14" dark />
      <div className="ea-v4-column-chart">
        {TASK_KIND.map(item => (
          <div className="ea-v4-column" key={item.label}>
            <strong>{item.value}</strong>
            <i style={{ height: `${(item.value / max) * 100}%`, background: item.color }} />
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </article>
  )
}

function GateBlock(): ReactNode {
  return (
    <article className="ea-v4-card ea-v4-sage ea-v4-span-6">
      <ShortHead title="Gate 健康" value="3 个" dark />
      <div className="ea-v4-gate-list">
        {PROJECTS.map(project => (
          <div className="ea-v4-gate-row" key={project.name}>
            <span>{project.name}</span>
            <span className="ea-v4-gate-track">{Array.from({ length: project.gateTotal }, (_, index) => <i key={index} className={index < project.gateDone ? 'is-done' : ''} />)}</span>
            <strong>{project.gateDone}/{project.gateTotal}</strong>
          </div>
        ))}
      </div>
    </article>
  )
}

function DataTab(): ReactNode {
  return (
    <div className="ea-v4-grid">
      <AttentionBlock />
      <ProjectStatusBlock />
      <TaskMixBlock />
      <GateBlock />
    </div>
  )
}

function GateTrack({ done, total }: { done: number; total: number }): ReactNode {
  return <span className="ea-v4-gate-track ea-v4-gate-track-light">{Array.from({ length: total }, (_, index) => <i key={index} className={index < done ? 'is-done' : ''} />)}</span>
}

function ProjectRow({ project }: { project: PreviewProject }): ReactNode {
  const percent = Math.round((project.done / project.total) * 100)
  return (
    <div className="ea-v4-project-row">
      <div className="ea-v4-project-title"><strong>{project.name}</strong><span>{project.active} 进行中</span></div>
      <div className="ea-v4-project-percent"><strong>{percent}</strong><small>%</small><i><b style={{ width: `${percent}%` }} /></i></div>
      <div className="ea-v4-project-gate"><span>Gate</span><GateTrack done={project.gateDone} total={project.gateTotal} /></div>
      <span className="ea-v4-avatar-stack">{project.members.map(member => <BotAvatar key={member.name} color={member.color} size={20} shape={member.shape} />)}</span>
      <span className={project.risk === undefined ? 'ea-v4-safe' : 'ea-v4-risk'}>{project.risk ?? '正常'}</span>
    </div>
  )
}

function ProjectsTab(): ReactNode {
  return (
    <div className="ea-v4-sections">
      <section className="ea-v4-section ea-v4-purple ea-v4-span-8">
        <header><h2>项目进度</h2><span>3 个</span></header>
        <div className="ea-v4-section-hero"><strong>74<small>%</small></strong><span>整体完成</span></div>
        <div className="ea-v4-project-list">{PROJECTS.map(project => <ProjectRow key={project.name} project={project} />)}</div>
      </section>
      <section className="ea-v4-section ea-v4-coral ea-v4-span-4">
        <header><h2>需要关注</h2><span>3</span></header>
        <div className="ea-v4-section-hero"><strong>3</strong><span>项风险</span></div>
        <div className="ea-v4-risk-list">
          <div><strong>收口验收</strong><span>1 失败</span></div>
          <div><strong>行业研究</strong><span>待验收</span></div>
          <div><strong>集成端到端</strong><span>Gate 1 / 2</span></div>
        </div>
      </section>
    </div>
  )
}

function BotRow({ bot }: { bot: PreviewBotRow }): ReactNode {
  const max = Math.max(bot.running, bot.review, bot.delegations, 1)
  return (
    <div className="ea-v4-bot-row">
      <span className="ea-v4-bot-name"><BotAvatar color={bot.color} size={32} shape={bot.shape} /><span><strong>{bot.name}</strong><small>{bot.role}</small></span></span>
      <span className="ea-v4-bot-count"><b>{bot.running}</b><small>进行中</small></span>
      <span className="ea-v4-bot-count"><b>{bot.review}</b><small>待验收</small></span>
      <span className="ea-v4-bot-count"><b>{bot.delegations}</b><small>委派</small></span>
      <span className="ea-v4-bot-mini"><i><b style={{ width: `${(bot.running / max) * 100}%`, background: bot.color }} /></i><small>{bot.latest}</small></span>
    </div>
  )
}

function BotsTab(): ReactNode {
  return (
    <div className="ea-v4-sections">
      <section className="ea-v4-section ea-v4-purple ea-v4-span-7">
        <header><h2>Bot 团队</h2><span>3 个</span></header>
        <div className="ea-v4-section-hero"><strong>6</strong><span>活跃任务</span></div>
        <div className="ea-v4-bot-list">{BOT_ROWS.map(bot => <BotRow key={bot.name} bot={bot} />)}</div>
      </section>
      <section className="ea-v4-section ea-v4-coral ea-v4-span-5">
        <header><h2>活跃任务</h2><span>按任务数</span></header>
        <div className="ea-v4-section-hero"><strong>6</strong><span>进行中 + 待验收</span></div>
        <div className="ea-v4-workload">
          {[...BOT_ROWS].sort((a, b) => (b.running + b.review) - (a.running + a.review)).map(bot => (
            <div className="ea-v4-workload-row" key={bot.name}>
              <span><BotAvatar color={bot.color} size={20} shape={bot.shape} />{bot.name}</span>
              <i><b style={{ width: `${((bot.running + bot.review) / 3) * 100}%`, background: bot.color }} /></i>
              <strong>{bot.running + bot.review}</strong>
            </div>
          ))}
        </div>
        <div className="ea-v4-delegation-block">
          <header><span>个人委派</span><strong>{DELEGATIONS.length} 进行中</strong></header>
          <div className="ea-v4-delegation-list">
            {DELEGATIONS.map(item => (
              <div key={item.title} className="ea-v4-delegation-row">
                <BotAvatar color={item.bot.color} size={18} shape={item.bot.shape} />
                <span>{item.title}</span><small>{item.bot.name} · {item.age}</small>
              </div>
            ))}
          </div>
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
    <main className="ea-board-v4">
      <header className="ea-v4-top">
        <button type="button" className="ea-v4-back" onClick={onExit}><span className="ea-v4-back-icon" aria-hidden="true">←</span><span>返回</span></button>
        <nav className="ea-v4-tabs" role="tablist" aria-label="看板">
          {TABS.map(item => (
            <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? 'is-active' : ''} onClick={() => setTab(item.id)}>{item.label}</button>
          ))}
        </nav>
        <button type="button" className="ea-v4-refresh" onClick={() => {}}><RefreshIcon size={15} /> 刷新</button>
      </header>
      <div className="ea-v4-body">
        {tab === 'data' ? <DataTab /> : null}
        {tab === 'projects' ? <ProjectsTab /> : null}
        {tab === 'bots' ? <BotsTab /> : null}
      </div>
    </main>
  )
}
