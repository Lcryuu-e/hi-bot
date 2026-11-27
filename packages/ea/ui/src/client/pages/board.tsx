/**
 * General cross-project board UI scaffold.
 *
 * This page is intentionally data-free: it establishes the visual hierarchy,
 * filters, personal-delegation overview, project health and five task columns
 * before the host aggregation is wired in.
 * @module @deepseek-ai/dsh-ea-ui/client/pages/board
 */
import { useState, type ReactNode } from 'react'
import { Badge, Page, PageHeader, Select } from '../components.tsx'
import { BotAvatar } from '../components/BotAvatar.tsx'
import { RefreshIcon } from '../icons.tsx'

interface PreviewBot {
  readonly name: string
  readonly color: string
  readonly shape: 'circle' | 'square'
}

interface PreviewTask {
  readonly kind: 'work' | 'integration' | 'gate'
  readonly title: string
  readonly project: string
  readonly assignee: PreviewBot
  readonly priority: 'low' | 'normal' | 'high' | 'urgent'
  readonly artifacts: number
  readonly updated: string
  readonly rework?: number
  readonly note?: string
}

interface PreviewColumn {
  readonly id: string
  readonly label: string
  readonly caption: string
  readonly tone: 'default' | 'info' | 'purple' | 'ok' | 'danger'
  readonly tasks: readonly PreviewTask[]
}

const PROJECTS = [
  { value: 'all', label: '全部项目' },
  { value: 'delivery', label: '收口验收' },
  { value: 'integration', label: '集成端到端' },
  { value: 'research', label: '行业研究' },
]

const OWNERS = [
  { value: 'all', label: '全部负责人' },
  { value: 'lead', label: '项目主管' },
  { value: 'research', label: '研究员' },
  { value: 'engineer', label: '执行工程师' },
]

const PRIORITIES = [
  { value: 'all', label: '全部优先级' },
  { value: 'high', label: '高优先级以上' },
]

const TIME_RANGES = [
  { value: 'all', label: '全部时间' },
  { value: '7d', label: '最近 7 天' },
  { value: '30d', label: '最近 30 天' },
]

const BOTS = {
  lead: { name: '项目主管', color: '#2ee59d', shape: 'circle' as const },
  research: { name: '研究员', color: '#7b61ff', shape: 'square' as const },
  engineer: { name: '执行工程师', color: '#3d8bff', shape: 'circle' as const },
}

const COLUMNS: readonly PreviewColumn[] = [
  {
    id: 'todo', label: '待开始', caption: 'todo + ready', tone: 'default',
    tasks: [
      { kind: 'work', title: '补齐竞品数据来源', project: '行业研究', assignee: BOTS.research, priority: 'high', artifacts: 0, updated: '12 分钟前' },
      { kind: 'work', title: '整理验收清单', project: '收口验收', assignee: BOTS.lead, priority: 'normal', artifacts: 0, updated: '28 分钟前' },
      { kind: 'gate', title: '项目最终验收门', project: '收口验收', assignee: BOTS.lead, priority: 'high', artifacts: 0, updated: '1 小时前', note: '等待上游完成' },
    ],
  },
  {
    id: 'running', label: '进行中', caption: 'running + waiting_input', tone: 'info',
    tasks: [
      { kind: 'work', title: '汇总行业研究结论', project: '行业研究', assignee: BOTS.research, priority: 'urgent', artifacts: 2, updated: '3 分钟前' },
      { kind: 'integration', title: '合并三份集成产物', project: '集成端到端', assignee: BOTS.engineer, priority: 'high', artifacts: 3, updated: '8 分钟前' },
      { kind: 'work', title: '修复导出失败问题', project: '收口验收', assignee: BOTS.engineer, priority: 'urgent', artifacts: 1, updated: '16 分钟前', rework: 1 },
      { kind: 'work', title: '补充客户案例引用', project: '行业研究', assignee: BOTS.research, priority: 'normal', artifacts: 0, updated: '34 分钟前' },
    ],
  },
  {
    id: 'review', label: '待验收', caption: 'review', tone: 'purple',
    tasks: [
      { kind: 'work', title: '竞品分析初稿', project: '行业研究', assignee: BOTS.research, priority: 'high', artifacts: 1, updated: '6 分钟前' },
      { kind: 'integration', title: '端到端集成报告', project: '集成端到端', assignee: BOTS.engineer, priority: 'normal', artifacts: 4, updated: '22 分钟前' },
    ],
  },
  {
    id: 'done', label: '已完成', caption: '最近 7 天', tone: 'ok',
    tasks: [
      { kind: 'work', title: '整理项目背景资料', project: '收口验收', assignee: BOTS.research, priority: 'normal', artifacts: 2, updated: '今天 09:40' },
      { kind: 'gate', title: '数据口径验收', project: '行业研究', assignee: BOTS.lead, priority: 'high', artifacts: 3, updated: '昨天 17:10' },
      { kind: 'work', title: '部署脚本检查', project: '集成端到端', assignee: BOTS.engineer, priority: 'normal', artifacts: 1, updated: '2 天前' },
    ],
  },
  {
    id: 'exception', label: '异常', caption: 'failed + cancelled', tone: 'danger',
    tasks: [
      { kind: 'work', title: '旧版导出兼容', project: '收口验收', assignee: BOTS.engineer, priority: 'high', artifacts: 0, updated: '昨天 14:22', note: '失败 · 已升级人工' },
      { kind: 'work', title: '过期市场数据抓取', project: '行业研究', assignee: BOTS.research, priority: 'low', artifacts: 0, updated: '3 天前', note: '已取消' },
    ],
  },
]

const PROJECT_HEALTH = [
  { name: '收口验收', status: '进行中', done: 12, total: 15, gates: '2 / 3', members: [BOTS.lead, BOTS.research, BOTS.engineer], updated: '16 分钟前' },
  { name: '集成端到端', status: '进行中', done: 8, total: 10, gates: '1 / 2', members: [BOTS.lead, BOTS.engineer], updated: '1 小时前' },
  { name: '行业研究', status: '进行中', done: 5, total: 9, gates: '0 / 1', members: [BOTS.lead, BOTS.research], updated: '2 小时前' },
]

const DELEGATIONS = [
  { title: '整理竞品定价对比', bot: BOTS.research, started: '8 分钟前', stage: '执行中' },
  { title: '检查新构建的安装包', bot: BOTS.engineer, started: '21 分钟前', stage: '执行中' },
]

const KIND_LABEL = { work: '工作', integration: '集成', gate: 'Gate' } as const
const PRIORITY_LABEL = { low: '低', normal: '普通', high: '高', urgent: '紧急' } as const
const PRIORITY_TONE = { low: 'muted', normal: 'default', high: 'warn', urgent: 'danger' } as const

function PreviewTaskCard({ task }: { task: PreviewTask }): ReactNode {
  return (
    <article className={`ea-board-task ea-board-task-${task.kind}`}>
      <div className="ea-board-task-top">
        <Badge tone={task.kind === 'gate' ? 'purple' : task.kind === 'integration' ? 'info' : 'muted'}>{KIND_LABEL[task.kind]}</Badge>
        <Badge tone={PRIORITY_TONE[task.priority]}>{PRIORITY_LABEL[task.priority]}</Badge>
      </div>
      <h3 className="ea-board-task-title">{task.title}</h3>
      <div className="ea-board-task-project">{task.project}</div>
      <div className="ea-board-task-footer">
        <span className="ea-board-person">
          <BotAvatar color={task.assignee.color} size={20} shape={task.assignee.shape} />
          <span>{task.assignee.name}</span>
        </span>
        <span className="ea-board-task-meta">
          {task.artifacts > 0 ? `▤ ${task.artifacts}` : null}
          {task.rework ? ` · 返工 ${task.rework}` : null}
          {' · '}{task.updated}
        </span>
      </div>
      {task.note === undefined ? null : <div className={`ea-board-task-note${task.note.startsWith('已取消') ? ' is-muted' : ''}`}>{task.note}</div>}
    </article>
  )
}

/** Cross-project board style scaffold. */
export function BoardPanel(): ReactNode {
  const [project, setProject] = useState('all')
  const [owner, setOwner] = useState('all')
  const [priority, setPriority] = useState('all')
  const [range, setRange] = useState('all')
  const [refreshed, setRefreshed] = useState('刚刚')
  const total = COLUMNS.reduce((sum, column) => sum + column.tasks.length, 0)

  const refresh = (): void => {
    setRefreshed('刚刚')
  }

  return (
    <Page className="ea-page-scroll ea-board-page">
      <PageHeader
        title="看板"
        subtitle="跨项目汇总执行状态、验收门和需要你处理的事项。"
        actions={(
          <>
            <Badge tone="muted">样式预览 · 数据待接入</Badge>
            <button className="ea-btn" type="button" onClick={refresh}><RefreshIcon size={14} /> 刷新</button>
          </>
        )}
      />

      <div className="ea-board-toolbar">
        <div className="ea-board-filters">
          <Select value={project} onChange={setProject} options={PROJECTS} />
          <Select value={owner} onChange={setOwner} options={OWNERS} />
          <Select value={priority} onChange={setPriority} options={PRIORITIES} />
          <Select value={range} onChange={setRange} options={TIME_RANGES} />
        </div>
        <span className="ea-board-updated">最后更新：{refreshed} · 共 {total} 个任务</span>
      </div>

      <div className="ea-board-alerts">
        <div className="ea-board-alert ea-board-alert-amber"><span>待你决定</span><strong>3</strong><small>阻塞、验收异常、风险</small></div>
        <div className="ea-board-alert ea-board-alert-purple"><span>待我审批</span><strong>1</strong><small>高风险动作等待批准</small></div>
        <div className="ea-board-alert ea-board-alert-red"><span>失败任务</span><strong>1</strong><small>需要主 Bot 检查或重派</small></div>
        <div className="ea-board-alert ea-board-alert-muted"><span>已取消</span><strong>1</strong><small>保留记录，不进入完成率</small></div>
      </div>

      <div className="ea-board-metrics">
        <div className="ea-stat"><div className="ea-stat-label">活跃项目</div><div className="ea-stat-value">3</div><div className="ea-stat-sub">2 个项目正在推进</div></div>
        <div className="ea-stat"><div className="ea-stat-label">执行中任务</div><div className="ea-stat-value">8</div><div className="ea-stat-sub">含 1 个等待输入</div></div>
        <div className="ea-stat"><div className="ea-stat-label">待验收</div><div className="ea-stat-value">4</div><div className="ea-stat-sub">需要主 Bot 或人工确认</div></div>
        <div className="ea-stat"><div className="ea-stat-label">需要处理</div><div className="ea-stat-value">5</div><div className="ea-stat-sub">待决 + 审批 + 异常</div></div>
        <div className="ea-stat"><div className="ea-stat-label">最近 7 天完成</div><div className="ea-stat-value">12</div><div className="ea-stat-sub">完成率 68%</div></div>
      </div>

      <section className="ea-board-section">
        <div className="ea-board-section-head">
          <div><h2>个人委派 · 进行中</h2><p>只做概览，不跳转，也不展示任务细节。</p></div>
          <Badge tone="info">{DELEGATIONS.length} 个进行中</Badge>
        </div>
        <div className="ea-board-delegations">
          {DELEGATIONS.map(item => (
            <div className="ea-board-delegation" key={item.title}>
              <BotAvatar color={item.bot.color} size={32} shape={item.bot.shape} />
              <div className="ea-board-delegation-body">
                <strong>{item.title}</strong>
                <span>{item.bot.name} · {item.started}开始</span>
              </div>
              <Badge tone="info">{item.stage}</Badge>
            </div>
          ))}
        </div>
      </section>

      <section className="ea-board-section">
        <div className="ea-board-section-head">
          <div><h2>项目健康</h2><p>工作项进度和验收门分开统计。</p></div>
          <span className="ea-board-muted">按最近活动排序</span>
        </div>
        <div className="ea-board-health">
          <div className="ea-board-health-row ea-board-health-header">
            <span>项目</span><span>工作项</span><span>Gate</span><span>成员</span><span>最近活动</span><span>状态</span>
          </div>
          {PROJECT_HEALTH.map(item => {
            const percent = Math.round((item.done / item.total) * 100)
            return (
              <div className="ea-board-health-row" key={item.name}>
                <strong>{item.name}</strong>
                <div className="ea-board-progress"><div className="ea-board-progress-head"><span>{item.done}/{item.total}</span><span>{percent}%</span></div><div className="ea-progress"><div className="ea-progress-bar" style={{ width: `${percent}%` }} /></div></div>
                <span className="ea-board-gate">{item.gates}</span>
                <span className="ea-board-members">{item.members.map(member => <BotAvatar key={member.name} color={member.color} size={20} shape={member.shape} />)}</span>
                <span className="ea-board-muted">{item.updated}</span>
                <Badge tone="ok">{item.status}</Badge>
              </div>
            )
          })}
        </div>
      </section>

      <section className="ea-board-section ea-board-section-tasks">
        <div className="ea-board-section-head">
          <div><h2>任务看板</h2><p>点击卡片后的详情将在数据接入阶段接到项目任务视图。</p></div>
          <span className="ea-board-muted">已完成仅展示最近 7 天</span>
        </div>
        <div className="ea-board-columns">
          {COLUMNS.map(column => (
            <section className={`ea-board-column ea-board-column-${column.id}`} key={column.id}>
              <header className="ea-board-column-head">
                <div><strong>{column.label}</strong><Badge tone={column.tone}>{column.tasks.length}</Badge></div>
                <span>{column.caption}</span>
              </header>
              <div className="ea-board-column-body">
                {column.tasks.map(task => <PreviewTaskCard key={`${task.project}-${task.title}`} task={task} />)}
              </div>
            </section>
          ))}
        </div>
      </section>
    </Page>
  )
}
