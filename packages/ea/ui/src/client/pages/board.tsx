/**
 * Cross-project board UI scaffold.
 *
 * One question: what needs my attention across projects right now?
 * Data is intentionally a fixed fixture until the host aggregation lands.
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
  readonly problem?: boolean
}

interface PreviewColumn {
  readonly id: string
  readonly label: string
  readonly caption: string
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

const KPI = [
  { label: '活跃项目', value: '3', note: '全部推进中' },
  { label: '进行中', value: '4', note: '2 个紧急' },
  { label: '待验收', value: '2', note: '等待验收' },
  { label: '最近 7 天完成', value: '3', note: '完成率 68%' },
]

const PROJECT_HEALTH = [
  { name: '收口验收', done: 12, total: 15, gates: '2 / 3', members: [BOTS.lead, BOTS.research, BOTS.engineer], updated: '16 分钟前' },
  { name: '集成端到端', done: 8, total: 10, gates: '1 / 2', members: [BOTS.lead, BOTS.engineer], updated: '1 小时前' },
  { name: '行业研究', done: 5, total: 9, gates: '0 / 1', members: [BOTS.lead, BOTS.research], updated: '2 小时前' },
]

const DELEGATIONS = [
  { title: '整理竞品定价对比', bot: BOTS.research, started: '8 分钟前' },
  { title: '检查新构建的安装包', bot: BOTS.engineer, started: '21 分钟前' },
]

const COLUMNS: readonly PreviewColumn[] = [
  {
    id: 'todo', label: '待开始', caption: 'todo + ready',
    tasks: [
      { kind: 'work', title: '补齐竞品数据来源', project: '行业研究', assignee: BOTS.research, priority: 'high', artifacts: 0, updated: '12 分钟前' },
      { kind: 'work', title: '整理验收清单', project: '收口验收', assignee: BOTS.lead, priority: 'normal', artifacts: 0, updated: '28 分钟前' },
      { kind: 'gate', title: '项目最终验收门', project: '收口验收', assignee: BOTS.lead, priority: 'high', artifacts: 0, updated: '1 小时前', note: '等待上游完成' },
    ],
  },
  {
    id: 'running', label: '进行中', caption: 'running + waiting_input',
    tasks: [
      { kind: 'work', title: '汇总行业研究结论', project: '行业研究', assignee: BOTS.research, priority: 'urgent', artifacts: 2, updated: '3 分钟前' },
      { kind: 'integration', title: '合并三份集成产物', project: '集成端到端', assignee: BOTS.engineer, priority: 'high', artifacts: 3, updated: '8 分钟前' },
      { kind: 'work', title: '修复导出失败问题', project: '收口验收', assignee: BOTS.engineer, priority: 'urgent', artifacts: 1, updated: '16 分钟前', rework: 1, problem: true },
      { kind: 'work', title: '补充客户案例引用', project: '行业研究', assignee: BOTS.research, priority: 'normal', artifacts: 0, updated: '34 分钟前' },
    ],
  },
  {
    id: 'review', label: '待验收', caption: 'review',
    tasks: [
      { kind: 'work', title: '竞品分析初稿', project: '行业研究', assignee: BOTS.research, priority: 'high', artifacts: 1, updated: '6 分钟前', problem: true },
      { kind: 'integration', title: '端到端集成报告', project: '集成端到端', assignee: BOTS.engineer, priority: 'normal', artifacts: 4, updated: '22 分钟前' },
    ],
  },
  {
    id: 'done', label: '已完成', caption: '最近 7 天',
    tasks: [
      { kind: 'work', title: '整理项目背景资料', project: '收口验收', assignee: BOTS.research, priority: 'normal', artifacts: 2, updated: '今天 09:40' },
      { kind: 'gate', title: '数据口径验收', project: '行业研究', assignee: BOTS.lead, priority: 'high', artifacts: 3, updated: '昨天 17:10' },
      { kind: 'work', title: '部署脚本检查', project: '集成端到端', assignee: BOTS.engineer, priority: 'normal', artifacts: 1, updated: '2 天前' },
    ],
  },
  {
    id: 'exception', label: '异常', caption: 'failed + cancelled',
    tasks: [
      { kind: 'work', title: '旧版导出兼容', project: '收口验收', assignee: BOTS.engineer, priority: 'high', artifacts: 0, updated: '昨天 14:22', note: '失败 · 已升级人工', problem: true },
      { kind: 'work', title: '过期市场数据抓取', project: '行业研究', assignee: BOTS.research, priority: 'low', artifacts: 0, updated: '3 天前', note: '已取消' },
    ],
  },
]

const KIND_LABEL = { work: '工作', integration: '集成', gate: 'Gate' } as const
const PRIORITY_LABEL = { low: '低', normal: '普通', high: '高', urgent: '紧急' } as const
function TaskCard({ task }: { task: PreviewTask }): ReactNode {
  return (
    <article className={`ea-board-task ea-board-task-${task.kind}${task.problem ? ' is-problem' : ''}`}>
      <div className="ea-board-task-line">
        <span className="ea-board-task-title">{task.title}</span>
        {task.priority === 'urgent' || task.priority === 'high'
          ? <span className={`ea-board-priority ea-board-priority-${task.priority}`}>{PRIORITY_LABEL[task.priority]}</span>
          : null}
      </div>
      <div className="ea-board-task-meta">
        <span>{task.project}</span>
        <span className="ea-board-meta-sep">·</span>
        <BotAvatar color={task.assignee.color} size={16} shape={task.assignee.shape} />
        <span>{task.assignee.name}</span>
        {task.artifacts > 0 ? <><span className="ea-board-meta-sep">·</span><span>▤ {task.artifacts}</span></> : null}
        {task.rework ? <><span className="ea-board-meta-sep">·</span><span>返工 {task.rework}</span></> : null}
        <span className="ea-board-task-age">{task.updated}</span>
      </div>
      {task.kind !== 'work' ? <div className="ea-board-task-kind">{KIND_LABEL[task.kind]}</div> : null}
      {task.note === undefined ? null : <div className={`ea-board-task-note${task.note.startsWith('已取消') ? ' is-muted' : ''}`}>{task.note}</div>}
    </article>
  )
}

/** Cross-project board style scaffold. */
export function BoardPanel(): ReactNode {
  const [project, setProject] = useState('all')
  const [owner, setOwner] = useState('all')
  const [range, setRange] = useState('all')
  const [refreshed, setRefreshed] = useState('刚刚')

  return (
    <Page className="ea-page-scroll ea-board-page">
      <PageHeader
        title="看板"
        subtitle="现在哪些项目和任务需要你处理。"
        actions={(
          <>
            <span className="ea-board-updated">更新于 {refreshed}</span>
            <button className="ea-btn ea-board-refresh" type="button" onClick={() => setRefreshed('刚刚')}><RefreshIcon size={14} /> 刷新</button>
          </>
        )}
      />

      <div className="ea-board-toolbar">
        <div className="ea-board-filters">
          <Select value={project} onChange={setProject} options={PROJECTS} />
          <Select value={owner} onChange={setOwner} options={OWNERS} />
          <Select value={range} onChange={setRange} options={TIME_RANGES} />
        </div>
        <span className="ea-board-sample">样式预览 · 数据待接入</span>
      </div>

      <div className="ea-board-attention">
        <div className="ea-board-attention-lead"><span>需要你处理</span><strong>4</strong></div>
        <div className="ea-board-attention-items">
          <span><strong>2</strong> 待你决定</span>
          <span><strong>1</strong> 待我审批</span>
          <span><strong>1</strong> 失败任务</span>
        </div>
        <button type="button" className="ea-board-link">查看</button>
      </div>

      <div className="ea-board-kpi">
        {KPI.map((item, index) => (
          <div className="ea-board-kpi-cell" key={item.label}>
            <span>{item.label}</span>
            <strong>{item.value}</strong>
            <small>{item.note}</small>
            {index === KPI.length - 1 ? null : <i />}
          </div>
        ))}
      </div>

      <section className="ea-board-section ea-board-projects">
        <div className="ea-board-section-head">
          <div><h2>项目状态</h2></div>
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
                <span className="ea-board-members">{item.members.map(member => <BotAvatar key={member.name} color={member.color} size={18} shape={member.shape} />)}</span>
                <span className="ea-board-muted">{item.updated}</span>
                <Badge tone="ok">进行中</Badge>
              </div>
            )
          })}
        </div>
      </section>

      <div className="ea-board-delegations">
        <span className="ea-board-delegations-label">个人委派 · 2 进行中</span>
        {DELEGATIONS.map(item => (
          <span className="ea-board-delegation" key={item.title}>
            <BotAvatar color={item.bot.color} size={18} shape={item.bot.shape} />
            <strong>{item.title}</strong>
            <span>{item.bot.name} · {item.started}</span>
          </span>
        ))}
      </div>

      <section className="ea-board-section ea-board-tasks-section">
        <div className="ea-board-section-head">
          <div><h2>任务</h2></div>
          <span className="ea-board-muted">每列最多 3 张</span>
        </div>
        <div className="ea-board-columns">
          {COLUMNS.map(column => (
            <section className={`ea-board-column ea-board-column-${column.id}`} key={column.id}>
              <header className="ea-board-column-head">
                <div><strong>{column.label}</strong><span className="ea-board-count">{column.tasks.length}</span></div>
                <span>{column.caption}</span>
              </header>
              <div className="ea-board-column-body">
                {column.tasks.slice(0, 3).map(task => <TaskCard key={`${task.project}-${task.title}`} task={task} />)}
                {column.tasks.length > 3 ? <button type="button" className="ea-board-more">查看全部 {column.tasks.length} 个</button> : null}
              </div>
            </section>
          ))}
        </div>
      </section>
    </Page>
  )
}
