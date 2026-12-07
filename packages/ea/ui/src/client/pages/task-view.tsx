/** Conversation View for live task state, not a result inbox. */
import { useEffect, useState, type ReactNode } from 'react'
import type { Delegation, DelegationDecision, DelegationIntent, DelegationPlan, ResultEnvelope, Task } from '@ea/shared'
import { botsApi, delegationsApi, openArtifactFile, projectsApi, resultsApi } from '../api.ts'
import { invalidate, useApiData } from '../data.tsx'
import { Badge, Drawer, EmptyState, Field, Page, PageHeader, TextArea } from '../components.ts'
import { BotGlyph } from '../components/BotGlyph.tsx'
import { ProjectPlanPanel } from './project-plan.tsx'

type Filter = 'active' | 'planning' | 'review' | 'attention' | 'done' | 'failed' | 'all'

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'active', label: '进行中' },
  { id: 'planning', label: '待计划' },
  { id: 'review', label: '待验收' },
  { id: 'attention', label: '待处理' },
  { id: 'failed', label: '失败' },
  { id: 'done', label: '已完成' },
  { id: 'all', label: '全部' },
]

function statusLabel(status: ResultEnvelope['status']): string {
  switch (status) {
    case 'running': return '进行中'
    case 'review': return '待验收'
    case 'done': return '已完成'
    case 'failed': return '失败'
    default: return '已取消'
  }
}

function statusTone(status: ResultEnvelope['status']): 'ok' | 'warn' | 'muted' | 'danger' {
  if (status === 'done') return 'ok'
  if (status === 'review') return 'warn'
  if (status === 'failed') return 'danger'
  return 'muted'
}

function matches(item: ResultEnvelope, filter: Filter): boolean {
  if (filter === 'planning') return item.stage === '等待任务计划审核'
  if (filter === 'active') return item.status === 'running' && item.stage !== '等待任务计划审核'
  if (filter === 'review') return item.status === 'review'
  if (filter === 'failed') return item.status === 'failed'
  if (filter === 'attention') return item.status === 'review' || item.status === 'failed'
  if (filter === 'done') return item.status === 'done'
  return true
}

/** Task state for one conversation; detail remains in the execution Session. */
export function TaskView({ mainSessionId, onOpenChild }: {
  mainSessionId: string
  onOpenChild: (sessionId: string, label: string, mainSessionId: string) => void
}): ReactNode {
  const [filter, setFilter] = useState<Filter>('active')
  const [planId, setPlanId] = useState<string | null>(null)
  const [reviewId, setReviewId] = useState<string | null>(null)
  const [projectPlanOpen, setProjectPlanOpen] = useState(false)
  const links = useApiData('ea:task-view:session-link', botsApi.sessionLinks, { cacheMs: 10_000, pollMs: 30_000 })
  const projectId = links.data?.find(link => link.sessionId === mainSessionId)?.projectId ?? undefined
  const results = useApiData<ResultEnvelope[]>('ea:task-view', () => resultsApi.list(), { cacheMs: 2_000, pollMs: 5_000 })
  const live = useApiData<Delegation[]>('ea:task-view:live', () => delegationsApi.list({ parentSessionId: mainSessionId }), { cacheMs: 2_000, pollMs: 3_000 })
  const projectTasks = useApiData<Task[]>(`ea:task-view:project-tasks:${projectId ?? 'none'}`, () => projectId === undefined ? Promise.resolve([]) : projectsApi.tasks(projectId), { enabled: projectId !== undefined, cacheMs: 2_000, pollMs: 5_000 })
  const timeline = useApiData<Array<{ at: string; delegationId: string; title: string; kind: string; label: string }>>('ea:delegation-timeline', () => delegationsApi.timeline(mainSessionId), { cacheMs: 1_000, pollMs: 5_000 })
  const liveRows = (live.data ?? []).filter(item => item.audience !== 'internal' && !item.title.startsWith('验证：'))
  const parallel = {
    planning: liveRows.filter(item => item.status === 'planning').length,
    running: liveRows.filter(item => item.status === 'running').length,
    review: liveRows.filter(item => item.status === 'review').length,
    done: liveRows.filter(item => item.status === 'done').length,
    failed: liveRows.filter(item => item.status === 'failed').length,
  }
  const artifacts = liveRows.flatMap(item => item.artifacts.map(artifact => ({ ...artifact, delegation: item }))).slice(0, 6)
  const visibleResults = (results.data ?? []).filter(item => projectId === undefined
    ? item.projectId === undefined && item.parentSessionId === mainSessionId
    : item.projectId === projectId)
  const completed = new Map(visibleResults.map(item => [item.sourceId, item]))
  const active: ResultEnvelope[] = (live.data ?? [])
    .filter(item => item.audience !== 'internal' && (item.status === 'planning' || item.status === 'running') && !completed.has(item.id))
    .map(item => ({
      id: item.id,
      source: 'delegation' as const,
      sourceId: item.id,
      ...(item.audience === undefined ? {} : { audience: item.audience }),
      ...(item.parentSessionId === undefined ? {} : { parentSessionId: item.parentSessionId }),
      executionSessionId: item.childSessionId,
      botId: item.botId,
      title: item.title,
      status: 'running' as const,
      stage: item.status === 'planning' ? '等待任务计划审核' : (item.reworkCount ?? 0) > 0 ? '返工中' : '执行中',
      ...(item.reworkCount === undefined ? {} : { reworkCount: item.reworkCount }),
      summary: item.summary ?? '',
      artifacts: [],
      evidence: [],
      memoryCandidates: [],
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    }))
  const items = [...active, ...visibleResults]
    .filter(item => item.audience !== 'internal' && !item.title.startsWith('验证：'))
    .filter(item => matches(item, filter))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 20)

  return (
    <Page>
      <PageHeader
        title="任务视图"
        subtitle="并行任务的运行状态；点开任务可查看执行过程。"
        actions={projectId === undefined ? undefined : <button type="button" className="ea-btn ea-btn-sm" onClick={() => setProjectPlanOpen(true)}>执行计划</button>}
      />
      {liveRows.length > 0 ? (
        <section className="ea-parallel-summary">
          <div className="ea-parallel-summary-head"><strong>并行任务</strong><span>{liveRows.length} 个委派</span></div>
          <div className="ea-parallel-summary-counts">
            <button type="button" onClick={() => setFilter('planning')}>待计划 <strong>{parallel.planning}</strong></button>
            <button type="button" onClick={() => setFilter('active')}>执行中 <strong>{parallel.running}</strong></button>
            <button type="button" onClick={() => setFilter('review')}>待验收 <strong>{parallel.review}</strong></button>
            <button type="button" onClick={() => setFilter('done')}>已完成 <strong>{parallel.done}</strong></button>
            {parallel.failed > 0 ? <button type="button" className="is-danger" onClick={() => setFilter('failed')}>失败 <strong>{parallel.failed}</strong></button> : null}
          </div>
          {artifacts.length > 0 ? <div className="ea-parallel-artifacts"><span>产物</span>{artifacts.map((artifact, index) => <button type="button" key={index} className="ea-parallel-artifact" title={(artifact.path ?? artifact.name) + (artifact.sizeLabel === undefined ? '' : ' · ' + artifact.sizeLabel) + ' · ' + new Date(artifact.delegation.updatedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} onClick={() => artifact.path === undefined ? onOpenChild(artifact.delegation.childSessionId, artifact.delegation.title + '任务会话', mainSessionId) : void openArtifactFile(artifact.path)}>{artifact.name}{artifact.sizeLabel === undefined ? '' : ' · ' + artifact.sizeLabel}</button>)}</div> : null}
        </section>
      ) : null}
      {(timeline.data ?? []).length > 0 ? (
        <section className="ea-parallel-timeline">
          <div className="ea-parallel-summary-head"><strong>并行时间线</strong><span>最近 {Math.min(timeline.data!.length, 8)} 条</span></div>
          {timeline.data!.slice(-8).reverse().map((entry, index) => {
            const row = liveRows.find(item => item.id === entry.delegationId)
            return (
              <button type="button" className="ea-parallel-timeline-row" key={index} onClick={() => {
                if (row === undefined) return
                if (row.status === 'planning') { setPlanId(row.id); return }
                if (row.status === 'review') { setReviewId(row.id); return }
                if (row.childSessionId !== '') onOpenChild(row.childSessionId, row.title + '任务会话', mainSessionId)
              }}>
                <span className="ea-parallel-timeline-label"><strong>{entry.title}</strong> · {entry.label}</span>
                <small>{new Date(entry.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small>
              </button>
            )
          })}
        </section>
      ) : null}
      <div className="ea-task-filters" role="tablist" aria-label="任务筛选">
        {FILTERS.map(item => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={filter === item.id}
            className={`ea-task-filter${filter === item.id ? ' is-active' : ''}`}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {results.loading && items.length === 0 ? <div className="ea-muted">加载任务…</div> : items.length === 0 ? (
        <EmptyState icon={null} title="当前没有任务" description={filter === 'active' ? '新的委派或项目任务会出现在这里。' : '这个筛选下没有任务。'} />
      ) : (
        <div className="ea-task-list">
          {items.map(item => (
            <button type="button" className="ea-task-row" key={item.id} onClick={() => {
              if (item.source === 'delegation' && item.stage === '等待任务计划审核') { setPlanId(item.id); return }
              if (item.source === 'delegation' && item.status === 'review') { setReviewId(item.id); return }
              if (item.executionSessionId === undefined) return
              onOpenChild(item.executionSessionId, `${item.botName ?? item.botId}任务会话`, mainSessionId)
            }}>
              <span className="ea-task-mark" aria-hidden="true"><BotGlyph color={item.botId === 'bot_lead' ? '#2ee59d' : '#7b61ff'} size={30} /></span>
              <span className="ea-task-main">
                <span className="ea-task-title">{item.title}</span>
                <span className="ea-task-sub">{item.botName ?? item.botId}{item.stage === undefined || item.stage === statusLabel(item.status) ? '' : ` · ${item.stage}`}{item.projectId === undefined ? '' : ' · 项目任务'}</span>
              </span>
              <span className="ea-task-side">
                <Badge tone={statusTone(item.status)}>{statusLabel(item.status)}</Badge>
                <span className="ea-task-time">{new Date(item.updatedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <Drawer open={projectPlanOpen} title="执行计划" subtitle="查看计划文档、阶段日期与验收人" onClose={() => setProjectPlanOpen(false)} width={900}>
        {projectId === undefined ? <p className="ea-muted">当前不是项目会话。</p> : <ProjectPlanPanel projectId={projectId} tasks={projectTasks.data ?? []} />}
      </Drawer>
      <DelegationPlanDrawer delegationId={planId} onClose={() => setPlanId(null)} />
      <DelegationReviewDrawer delegationId={reviewId} onClose={() => setReviewId(null)} />
    </Page>
  )
}

/** Accept, rework, or escalate a delivered delegation from the parent task list. */
function DelegationReviewDrawer({ delegationId, onClose }: { delegationId: string | null; onClose: () => void }): ReactNode {
  const delegation = useApiData<Delegation | null>(
    delegationId === null ? 'ea:delegation-review:none' : `ea:delegation-review:${delegationId}`,
    () => (delegationId === null ? Promise.resolve(null) : delegationsApi.get(delegationId)),
    { enabled: delegationId !== null, cacheMs: 0 },
  )
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const data = delegation.data
  const act = (decision: 'accepted' | 'rework' | 'escalated'): void => {
    if (delegationId === null || busy) return
    setBusy(true); setError(undefined)
    void delegationsApi.review(delegationId, { decision, summary: feedback.trim() }).then(() => {
      invalidate('ea:task-view:live')
      invalidate('ea:task-view')
      onClose()
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(false))
  }
  return (
    <Drawer open={delegationId !== null} title="委派验收" subtitle="对照验收标准决定通过、返工或升级" onClose={onClose} width={560}>
      {data === null ? <p className="ea-muted">委派不存在。</p> : data === undefined ? <p className="ea-muted">加载委派…</p> : (
        <div className="ea-delegation-review">
          <div className="ea-delegation-review-head"><Badge tone="warn">待验收</Badge><span>{data.botId}</span></div>
          <h3>{data.title}</h3>
          <p className="ea-delegation-review-summary">{data.summary || data.brief}</p>
          {data.artifacts.length > 0 ? <div className="ea-delegation-review-artifacts"><strong>产物</strong>{data.artifacts.map((artifact, index) => <button type="button" key={index} className="ea-parallel-artifact" title={artifact.path ?? artifact.name} onClick={() => { if (artifact.path !== undefined) void openArtifactFile(artifact.path) }}>{artifact.name}{artifact.sizeLabel === undefined ? '' : ' · ' + artifact.sizeLabel}</button>)}</div> : null}
          {data.acceptance !== undefined && data.acceptance.length > 0 ? <div className="ea-delegation-review-checks"><strong>验收标准</strong>{data.acceptance.map((item, index) => <p key={index}>{item}</p>)}</div> : null}
          {error === undefined ? null : <p className="ea-error">{error}</p>}
          <Field label="验收意见 / 返工原因"><TextArea value={feedback} onChange={setFeedback} rows={2} placeholder="例如：结构没问题，但缺少来源说明，请补上。" /></Field>
          <div className="ea-control-actions">
            <button type="button" className="ea-btn ea-btn-primary" disabled={busy} onClick={() => act('accepted')}>通过</button>
            <button type="button" className="ea-btn" disabled={busy} onClick={() => act('rework')}>退回返工</button>
            <button type="button" className="ea-btn ea-btn-danger" disabled={busy} onClick={() => act('escalated')}>升级人工</button>
          </div>
        </div>
      )}
    </Drawer>
  )
}

/** Review a delegated child's plan without opening its execution transcript. */
function DelegationPlanDrawer({ delegationId, onClose }: { delegationId: string | null; onClose: () => void }): ReactNode {
  const plan = useApiData<DelegationPlan | null>(
    delegationId === null ? 'ea:delegation-plan:none' : `ea:delegation-plan:${delegationId}`,
    () => (delegationId === null ? Promise.resolve(null) : delegationsApi.plan(delegationId)),
    { enabled: delegationId !== null, cacheMs: 0 },
  )
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [intentEdit, setIntentEdit] = useState(false)
  const [goal, setGoal] = useState('')
  const [deliverable, setDeliverable] = useState('')
  const [scope, setScope] = useState('')
  const [nonGoals, setNonGoals] = useState('')
  const [assumptions, setAssumptions] = useState('')
  const [constraints, setConstraints] = useState('')
  const delegation = useApiData<Delegation | null>(
    delegationId === null ? 'ea:delegation:none' : `ea:delegation:${delegationId}`,
    () => (delegationId === null ? Promise.resolve(null) : delegationsApi.get(delegationId)),
    { enabled: delegationId !== null, cacheMs: 0 },
  )
  const decisions = useApiData<DelegationDecision[]>(
    delegationId === null ? 'ea:delegation-decisions:none' : `ea:delegation-decisions:${delegationId}`,
    () => (delegationId === null ? Promise.resolve([]) : delegationsApi.decisions(delegationId)),
    { enabled: delegationId !== null, cacheMs: 0 },
  )
  useEffect(() => {
    const intent = delegation.data?.intent
    if (intent === undefined) return
    setGoal(intent.goal); setDeliverable(intent.deliverable); setScope(intent.scope)
    setNonGoals(intent.nonGoals.join('\n')); setAssumptions(intent.assumptions.join('\n')); setConstraints(intent.constraints.join('\n'))
  }, [delegation.data?.id, delegation.data?.updatedAt])
  const [error, setError] = useState<string | undefined>()
  const data = plan.data
  const timeline = [
    ...(delegation.data === undefined || delegation.data === null ? [] : [{ at: delegation.data.createdAt, label: '已派出' }]),
    ...(data === undefined || data === null ? [] : [{ at: data.createdAt, label: '提交任务计划' }]),
    ...(decisions.data ?? []).filter(item => item.status === 'answered' && item.answeredAt !== undefined).map(item => ({ at: item.answeredAt!, label: '用户裁决：' + (item.selected.join('、') || item.custom || '已回答') })),
    ...(data?.approvedAt === undefined ? [] : [{ at: data.approvedAt, label: '计划已批准' }]),
    ...(delegation.data?.status === 'done' ? [{ at: delegation.data.updatedAt, label: '已交付' }] : []),
  ].sort((left, right) => left.at.localeCompare(right.at))

  const review = (decision: 'approved' | 'rejected'): void => {
    if (delegationId === null || busy) return
    setBusy(true); setError(undefined)
    void delegationsApi.planReview(delegationId, { decision, feedback: feedback.trim() }).then(() => {
      invalidate(`ea:delegation-plan:${delegationId}`)
      invalidate('ea:task-view:live')
      onClose()
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(false))
  }
  return (
    <Drawer open={delegationId !== null} title="任务计划审核" subtitle="子 Bot 未获批准前不会进入执行" onClose={onClose} width={560}>
      {data === null ? <p className="ea-muted">子 Bot 还没有提交任务计划。</p> : data === undefined ? <p className="ea-muted">加载任务计划…</p> : (
        <div className="ea-delegation-plan">
          <div className="ea-delegation-intent">
            <div className="ea-delegation-intent-head"><strong>Delegation Intent</strong>{delegation.data?.status === 'planning' ? <button type="button" className="ea-btn ea-btn-sm" onClick={() => setIntentEdit(!intentEdit)}>{intentEdit ? '取消' : '编辑'}</button> : null}</div>
            {intentEdit ? (
              <div className="ea-plan-form">
                <label>目标<TextArea value={goal} onChange={setGoal} rows={2} /></label>
                <label>交付物<TextArea value={deliverable} onChange={setDeliverable} rows={2} /></label>
                <label>范围<TextArea value={scope} onChange={setScope} rows={2} /></label>
                <label>不做（每行一项）<TextArea value={nonGoals} onChange={setNonGoals} rows={2} /></label>
                <label>假设（每行一项）<TextArea value={assumptions} onChange={setAssumptions} rows={2} /></label>
                <label>约束（每行一项）<TextArea value={constraints} onChange={setConstraints} rows={2} /></label>
                <button type="button" className="ea-btn ea-btn-primary ea-btn-sm" disabled={busy} onClick={() => {
                  if (delegationId === null) return
                  setBusy(true)
                  void delegationsApi.updateIntent(delegationId, {
                    goal, deliverable, scope,
                    nonGoals: nonGoals.split('\n').map(item => item.trim()).filter(Boolean),
                    assumptions: assumptions.split('\n').map(item => item.trim()).filter(Boolean),
                    constraints: constraints.split('\n').map(item => item.trim()).filter(Boolean),
                  }).then(() => { invalidate(`ea:delegation:${delegationId}`); setIntentEdit(false) })
                    .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
                    .finally(() => setBusy(false))
                }}>保存 Intent</button>
              </div>
            ) : (
              <div className="ea-delegation-intent-body">
                <p><strong>目标：</strong>{delegation.data?.intent?.goal || '未填写'}</p>
                <p><strong>交付：</strong>{delegation.data?.intent?.deliverable || '未填写'}</p>
                <p><strong>范围：</strong>{delegation.data?.intent?.scope || '未填写'}</p>
                {delegation.data?.intent?.nonGoals.length ? <p><strong>不做：</strong>{delegation.data.intent.nonGoals.join('；')}</p> : null}
                {delegation.data?.intent?.constraints.length ? <p><strong>约束：</strong>{delegation.data.intent.constraints.join('；')}</p> : null}
              </div>
            )}
          </div>
          <div className="ea-delegation-plan-head"><Badge tone={data.status === 'approved' ? 'ok' : data.status === 'pending' ? 'warn' : 'muted'}>{data.status === 'pending' ? '待审核' : data.status === 'approved' ? '已批准' : data.status === 'rejected' ? '已退回' : data.status}</Badge></div>
          <p className="ea-delegation-plan-understanding">{data.understanding}</p>
          {data.steps.length > 0 ? <div><strong>步骤</strong><ol>{data.steps.map((step, index) => <li key={index}>{step}</li>)}</ol></div> : null}
          {data.driftFlags.length > 0 ? <div className="ea-task-plan-drift"><strong>需求偏移</strong>{data.driftFlags.map((item, index) => <p key={index}>{item}</p>)}</div> : null}
          {data.questions.length > 0 ? <div className="ea-task-plan-drift"><strong>待澄清</strong>{data.questions.map((item, index) => <p key={index}>{item}</p>)}</div> : null}
          {(decisions.data ?? []).length > 0 ? (
            <div className="ea-delegation-decisions">
              <strong>决策记录</strong>
              {decisions.data!.map(decision => (
                <div className="ea-delegation-decision" key={decision.id}>
                  <div>{decision.question}</div>
                  <small>{decision.status === 'answered' ? (decision.selected.join('、') || decision.custom || '已回答') : decision.status === 'cancelled' ? '已取消' : '待回答'}{decision.applyTo === 'none' ? '' : ' · 写回 ' + decision.applyTo}</small>
                </div>
              ))}
            </div>
          ) : null}
          {timeline.length > 0 ? (
            <div className="ea-delegation-timeline">
              <strong>时间线</strong>
              {timeline.map((item, index) => (
                <div className="ea-delegation-timeline-row" key={index}>
                  <span>{item.label}</span>
                  <small>{new Date(item.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small>
                </div>
              ))}
            </div>
          ) : null}
          {error === undefined ? null : <p className="ea-error">{error}</p>}
          {data.status === 'pending' ? (
            <>
              <Field label="审核意见 / 退回原因"><TextArea value={feedback} onChange={setFeedback} rows={2} placeholder="例如：计划扩大了范围，请按 Intent 收回到 3 个竞品。" /></Field>
              <div className="ea-control-actions">
                <button type="button" className="ea-btn ea-btn-primary" disabled={busy} onClick={() => review('approved')}>批准计划</button>
                <button type="button" className="ea-btn" disabled={busy} onClick={() => review('rejected')}>退回修改</button>
              </div>
            </>
          ) : null}
        </div>
      )}
    </Drawer>
  )
}
