/** 审批页：待审批 / 已处理，批准 / 拒绝并展示风险、动作、项目与任务。 */
import { useMemo, useState, type ReactNode } from 'react'
import type { Approval, Bot, Project, Task } from '@ea/shared'
import { approvalsApi, botsApi, projectsApi } from '../api.ts'
import { useApiData, useMutate } from '../data.ts'
import { mockApprovals, mockBots, mockProjects, mockTasks } from '../mock.ts'
import { useToast } from '../toast.ts'
import {
  ApprovalStatusBadge,
  Badge,
  CodeBlock,
  DegradedBanner,
  EmptyState,
  ErrorBanner,
  Field,
  HealthPill,
  LoadingBlock,
  Modal,
  Page,
  PageHeader,
  RiskBadge,
  Select,
  Tabs,
  TextArea,
  TimeAgo,
} from '../components.ts'
import { ApprovalsIcon, CheckIcon, RefreshIcon, ShieldIcon, XIcon } from '../icons.ts'

export function ApprovalsPanel(): ReactNode {
  const toast = useToast()
  const [tab, setTab] = useState<'pending' | 'decided'>('pending')
  const [projectFilter, setProjectFilter] = useState('all')
  const [deciding, setDeciding] = useState<Approval | null>(null)

  const approvals = useApiData<Approval[]>('approvals:pending', () => approvalsApi.list({ status: 'pending' }), {
    mock: mockApprovals.filter(approval => approval.status === 'pending'),
    cacheMs: 4_000,
    pollMs: 15_000,
  })
  const decided = useApiData<Approval[]>('approvals:decided', async () => {
    const [approved, rejected, expired] = await Promise.all([
      approvalsApi.list({ status: 'approved' }),
      approvalsApi.list({ status: 'rejected' }),
      approvalsApi.list({ status: 'expired' }),
    ])
    return [...approved, ...rejected, ...expired].sort((left, right) => Date.parse(right.decidedAt ?? right.updatedAt) - Date.parse(left.decidedAt ?? left.updatedAt))
  }, {
    mock: mockApprovals.filter(approval => approval.status !== 'pending').sort((left, right) => Date.parse(right.decidedAt ?? right.updatedAt) - Date.parse(left.decidedAt ?? left.updatedAt)),
    cacheMs: 5_000,
    pollMs: 15_000,
  })
  const projects = useApiData<Project[]>('projects', projectsApi.list, { mock: mockProjects, cacheMs: 20_000 })
  const bots = useApiData<Bot[]>('bots', botsApi.list, { mock: mockBots, cacheMs: 20_000 })
  const allTasks = useApiData<Task[]>('approvals:tasks', async () => {
    const list = await projectsApi.list()
    const groups = await Promise.all(list.map(async project => projectsApi.tasks(project.id)))
    return groups.flat()
  }, {
    mock: Object.values(mockTasks).flat(),
    cacheMs: 15_000,
    pollMs: 30_000,
  })

  const taskLookup = useMemo(() => {
    const map = new Map<string, string>()
    for (const task of allTasks.data ?? []) map.set(task.id, task.title)
    return map
  }, [allTasks.data])

  const projectName = (id?: string) => projects.data?.find(project => project.id === id)?.name ?? id ?? '—'
  const botName = (id?: string) => bots.data?.find(bot => bot.id === id)?.name ?? id ?? '—'

  const filtered = useMemo(() => {
    const source = tab === 'pending' ? approvals.data ?? [] : decided.data ?? []
    return source.filter(approval => projectFilter === 'all' || approval.projectId === projectFilter)
  }, [tab, approvals.data, decided.data, projectFilter])

  const degraded = approvals.degraded || decided.degraded
  const refreshAll = () => {
    approvals.refresh()
    decided.refresh()
  }

  return (
    <Page className="ea-page-scroll">
      <PageHeader
        title="待我审批"
        subtitle="本体动作与高风险操作进入审批队列。中高风险动作必须人工批准后才会执行；拒绝会终止动作并留下审计记录。"
        actions={
          <>
            <HealthPill />
            <button className="ea-btn" onClick={refreshAll}><RefreshIcon size={14} /> 刷新</button>
          </>
        }
      />

      {degraded ? <DegradedBanner error={approvals.error ?? decided.error} what="审批" /> : null}
      {approvals.error && !approvals.degraded ? <ErrorBanner message={approvals.error} onRetry={approvals.refresh} /> : null}

      <div className="ea-approval-summary">
        <div className="ea-stat">
          <div className="ea-stat-label">待审批</div>
          <div className="ea-stat-value">{approvals.data?.length ?? 0}</div>
          <div className="ea-stat-sub">含中高风险动作请求</div>
        </div>
        <div className="ea-stat">
          <div className="ea-stat-label">已批准</div>
          <div className="ea-stat-value">{(decided.data ?? []).filter(item => item.status === 'approved').length}</div>
          <div className="ea-stat-sub">批准后可带 approvalGranted 重试执行</div>
        </div>
        <div className="ea-stat">
          <div className="ea-stat-label">已拒绝</div>
          <div className="ea-stat-value">{(decided.data ?? []).filter(item => item.status === 'rejected').length}</div>
          <div className="ea-stat-sub">拒绝动作不会被连接器执行</div>
        </div>
        <div className="ea-stat">
          <div className="ea-stat-label">策略</div>
          <div className="ea-stat-value ea-stat-value-sm">risk ≥ medium</div>
          <div className="ea-stat-sub">低风险只读动作自动通过</div>
        </div>
      </div>

      <div className="ea-toolbar">
        <div className="ea-toolbar-left">
          <Tabs
            tabs={[
              { key: 'pending', label: '待审批', badge: approvals.data?.length || undefined },
              { key: 'decided', label: '已处理' },
            ]}
            active={tab}
            panelId="ea-approvals"
            onChange={key => setTab(key as 'pending' | 'decided')}
          />
        </div>
        <div className="ea-toolbar-right">
          <Select
            value={projectFilter}
            onChange={setProjectFilter}
            options={[{ value: 'all', label: '全部项目' }, ...(projects.data ?? []).map(project => ({ value: project.id, label: project.name }))]}
          />
        </div>
      </div>

      <div role="tabpanel" id={`ea-approvals-panel-${tab}`} aria-labelledby={`ea-approvals-tab-${tab}`}>
        {(tab === 'pending' ? approvals.loading : decided.loading) && filtered.length === 0 ? (
          <LoadingBlock label="加载审批…" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<ApprovalsIcon size={28} />}
            title={tab === 'pending' ? '没有待审批事项' : '还没有已处理审批'}
            description={
              tab === 'pending'
                ? '当 Bot 请求本体高风险动作（如外发交付物）时会出现在这里。审批通过后动作会被重新执行。'
                : '批准或拒绝后的审批记录会保留在这里，供审计复查。'
            }
          />
        ) : (
          <div className="ea-approval-list">
            {filtered.map(approval => (
              <ApprovalCard
                key={approval.id}
                approval={approval}
                projectName={projectName(approval.projectId)}
                botName={botName(approval.botId)}
                taskTitle={approval.taskId ? taskLookup.get(approval.taskId) ?? approval.taskId : undefined}
                onDecide={tab === 'pending' ? () => setDeciding(approval) : undefined}
                degraded={degraded}
              />
            ))}
          </div>
        )}
      </div>

      <DecideModal
        approval={deciding}
        onClose={() => setDeciding(null)}
        onDone={(message) => {
          setDeciding(null)
          toast.push('ok', message)
          refreshAll()
        }}
        onError={message => toast.push('err', message)}
      />
    </Page>
  )
}

function ApprovalCard({
  approval,
  projectName,
  botName,
  taskTitle,
  onDecide,
  degraded,
}: {
  approval: Approval
  projectName: string
  botName: string
  taskTitle?: string
  onDecide?: () => void
  degraded: boolean
}): ReactNode {
  const [showPayload, setShowPayload] = useState(false)
  const risky = approval.risk === 'high' || approval.risk === 'critical'
  return (
    <article className={`ea-card ea-approval-card${risky ? ' ea-approval-risky' : ''}`}>
      <header className="ea-approval-head">
        <div className="ea-approval-head-main">
          <div className="ea-approval-title-row">
            <RiskBadge risk={approval.risk} />
            <ApprovalStatusBadge status={approval.status} />
            <span className="ea-mono ea-approval-action">{approval.action}</span>
          </div>
          <div className="ea-approval-sub">
            项目：{projectName}
            {taskTitle ? <> · 任务：{taskTitle}</> : null}
            {approval.botId ? <> · 请求 Bot：{botName}</> : null}
            {' · '}<TimeAgo iso={approval.createdAt} />
          </div>
        </div>
        {onDecide ? (
          <div className="ea-actions">
            <button className="ea-btn ea-btn-primary ea-btn-sm" onClick={onDecide} disabled={degraded} title={degraded ? 'Host 审批接口尚未接入' : undefined}>
              <ShieldIcon size={13} /> 审批
            </button>
          </div>
        ) : null}
      </header>

      {approval.reason ? <p className="ea-approval-reason">{approval.reason}</p> : null}

      <div className="ea-approval-payload-head">
        <button className="ea-linklike" onClick={() => setShowPayload(value => !value)}>
          {showPayload ? '收起动作参数' : '查看动作参数'}
        </button>
        <span className="ea-mono ea-muted">{approval.id}</span>
      </div>
      {showPayload ? <CodeBlock value={approval.payload} maxHeight={220} /> : null}

      {approval.status !== 'pending' ? (
        <div className="ea-approval-decision">
          <div>
            决策人：<strong>{approval.decidedBy ?? '—'}</strong>
            {' · '}
            <TimeAgo iso={approval.decidedAt} />
          </div>
          {approval.comment ? <div className="ea-approval-comment">意见：{approval.comment}</div> : null}
        </div>
      ) : null}
    </article>
  )
}

function DecideModal({
  approval,
  onClose,
  onDone,
  onError,
}: {
  approval: Approval | null
  onClose: () => void
  onDone: (message: string) => void
  onError: (message: string) => void
}): ReactNode {
  const { pending, run } = useMutate()
  const [comment, setComment] = useState('')
  const [ack, setAck] = useState(false)

  if (!approval) return null
  const risky = approval.risk === 'high' || approval.risk === 'critical'

  const decide = (decision: 'approved' | 'rejected') =>
    run(decision, () => approvalsApi.decide(approval.id, {
      decision,
      comment: comment.trim() || undefined,
      decidedBy: 'local-user',
    }), {
      onSuccess: () => {
        const message = decision === 'approved' ? '已批准，动作会被重新执行' : '已拒绝，动作不会执行'
        setComment('')
        setAck(false)
        onDone(message)
      },
      onError: message => onError(message),
    })

  return (
    <Modal
      open
      title="审批动作"
      subtitle={`${approval.action} · ${approval.id}`}
      onClose={onClose}
      width={600}
      footer={
        <>
          <button className="ea-btn" onClick={onClose}>取消</button>
          <button
            className="ea-btn ea-btn-danger"
            onClick={() => void decide('rejected')}
            disabled={pending !== null || (risky && !ack)}
          >
            <XIcon size={13} /> {pending === 'rejected' ? '拒绝中…' : '拒绝'}
          </button>
          <button
            className="ea-btn ea-btn-primary"
            onClick={() => void decide('approved')}
            disabled={pending !== null || (risky && !ack)}
          >
            <CheckIcon size={13} /> {pending === 'approved' ? '批准中…' : '批准并执行'}
          </button>
        </>
      }
    >
      <div className="ea-form">
        <div className="ea-approval-detail">
          <div><span className="ea-muted">动作</span> <span className="ea-mono">{approval.action}</span></div>
          <div><span className="ea-muted">风险</span> <RiskBadge risk={approval.risk} /></div>
          <div><span className="ea-muted">状态</span> <ApprovalStatusBadge status={approval.status} /></div>
          <div><span className="ea-muted">理由</span> {approval.reason || '—'}</div>
        </div>
        <Field label="审批意见（可选）">
          <TextArea value={comment} onChange={setComment} rows={3} placeholder="例如：同意，注意外发范围只到试点客户。" />
        </Field>
        {risky ? (
          <label className="ea-checkbox">
            <input type="checkbox" checked={ack} onChange={event => setAck(event.target.checked)} />
            <span>这是{approval.risk === 'critical' ? '极高' : '高'}风险动作，我已确认风险并承担审批责任。</span>
          </label>
        ) : null}
        <CodeBlock value={approval.payload} maxHeight={200} />
      </div>
    </Modal>
  )
}
