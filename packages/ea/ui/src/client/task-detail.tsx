/** Task detail body shared by the project task drawer and the bots page task drawer. */
import { useMemo, useState, type ReactNode } from 'react'
import type { Feedback, Project, Task, TaskDecision, TaskExecutionPlan, TaskReviewDecision } from '@ea/shared'
import { projectsApi, tasksApi } from './api.ts'
import { errorText } from './api.ts'
import { invalidate, relativeTime, shortId, useApiData, useMutate } from './data.ts'
import { useToast } from './toast.ts'
import {
  ApprovalStatusBadge,
  Badge,
  BotKindBadge,
  Checkbox,
  EmptyState,
  FeedbackKindBadge,
  FeedbackStatusBadge,
  Field,
  InlineError,
  KVList,
  MetaDot,
  Select,
  TaskStatusBadge,
  TextArea,
  TextInput,
  TimeAgo,
} from './components.ts'

type ControlMode = 'interrupt' | 'steer' | 'revise' | 'reassign' | 'followup' | null

const STATUS_OPTIONS = [
  { value: 'todo', label: '待办' },
  { value: 'ready', label: '就绪' },
  { value: 'running', label: '进行中' },
  { value: 'planning', label: '制定计划' },
  { value: 'waiting_input', label: '等待输入' },
  { value: 'review', label: '待验收' },
  { value: 'done', label: '已完成' },
  { value: 'failed', label: '失败' },
  { value: 'cancelled', label: '已取消' },
]

export function TaskDetailContent({
  task,
  project,
  members,
  feedbacks,
  readOnly = false,
  degraded = false,
  onRefresh,
}: {
  task: Task
  project?: Project
  members: Array<{ id: string; name: string; kind: 'lead' | 'worker' }>
  feedbacks: Feedback[]
  readOnly?: boolean
  degraded?: boolean
  onRefresh?: () => void
}): ReactNode {
  const toast = useToast()
  const { pending, run } = useMutate()
  const [mode, setMode] = useState<ControlMode>(null)
  const [error, setError] = useState<string | undefined>()

  // control form state
  const [reason, setReason] = useState('用户要求停止')
  const [clearInbox, setClearInbox] = useState(false)
  const [steerText, setSteerText] = useState('')
  const [followUpText, setFollowUpText] = useState('')
  const [reviseBrief, setReviseBrief] = useState(task.brief)
  const [reviseAcceptance, setReviseAcceptance] = useState(task.acceptance.join('\n'))
  const [reviseMessage, setReviseMessage] = useState('')
  const [reassignTo, setReassignTo] = useState(task.assigneeBotId ?? members[0]?.id ?? '')
  const [reviewSummary, setReviewSummary] = useState('')
  const [reviewChecks, setReviewChecks] = useState<boolean[]>(() => task.acceptance.map(() => true))
  const [planFeedback, setPlanFeedback] = useState('')
  const planRes = useApiData<TaskExecutionPlan | null>(`ea:task-plan:${task.id}`, () => tasksApi.plan(task.id), { cacheMs: 0, pollMs: 15_000 })
  const decisions = useApiData<TaskDecision[]>(`ea:task-decisions:${task.id}`, () => tasksApi.decisions(task.id), { cacheMs: 0, pollMs: 15_000 })
  const usage = useApiData(`ea:task-usage:${task.id}`, () => tasksApi.usage(task.id), { cacheMs: 0, pollMs: 15_000 })

  const taskFeedback = useMemo(() => feedbacks.filter(item => item.taskId === task.id), [feedbacks, task.id])
  const statusOptions = task.status === 'done' ? STATUS_OPTIONS : STATUS_OPTIONS.filter(option => option.value !== 'done')
  const assignee = members.find(member => member.id === task.assigneeBotId)
  const controlsDisabled = readOnly || degraded

  const close = () => {
    setMode(null)
    setError(undefined)
  }

  const after = (message: string) => {
    toast.push('ok', message)
    close()
    onRefresh?.()
  }

  const submitInterrupt = () =>
    run('interrupt', () => tasksApi.interrupt(task.id, { reason, clearInbox }), {
      onSuccess: updated => after(`任务已停止（${updated.status}）`),
      onError: message => setError(message),
    })

  const submitSteer = () =>
    run('steer', () => tasksApi.steer(task.id, { message: steerText.trim(), actor: 'user' }), {
      onSuccess: () => {
        setSteerText('')
        after('追加指令已发送，Host 会转达给负责的工作 Bot')
      },
      onError: message => setError(message),
    })

  const submitFollowUp = () =>
    run('followup', () => projectsApi.message(task.projectId, {
      content: followUpText.trim(),
      taskId: task.id,
    }), {
      onSuccess: () => {
        setFollowUpText('')
        after('追问已交给主 Bot；澄清会转给 Worker，范围变化会改任务书或转人工。')
      },
      onError: message => setError(message),
    })

  const submitRevise = () =>
    run('revise', () => tasksApi.revise(task.id, {
      brief: reviseBrief.trim() || undefined,
      acceptance: reviseAcceptance.split('\n').map(line => line.trim()).filter(Boolean),
      message: reviseMessage.trim() || undefined,
      actor: 'user',
    }), {
      onSuccess: () => after('任务书已修订，历史修订已保留'),
      onError: message => setError(message),
    })

  const submitReview = (decision: TaskReviewDecision) =>
    run('review', () => tasksApi.review(task.id, {
      decision,
      summary: reviewSummary.trim(),
      criteria: task.acceptance.map((_item, index) => ({ index, met: reviewChecks[index] !== false })),
    }), {
      onSuccess: updated => after(updated.reviewState === 'accepted' ? '任务已验收通过' : updated.reviewState === 'rework' ? '已退回返工' : '已升级人工'),
      onError: message => setError(message),
    })

  const submitReassign = () =>
    run('reassign', () => tasksApi.reassign(task.id, reassignTo), {
      onSuccess: updated => after(`已重派给 ${members.find(member => member.id === updated.assigneeBotId)?.name ?? updated.assigneeBotId}`),
      onError: message => setError(message),
    })

  const submitStatus = (status: string) =>
    run('status', () => tasksApi.patch(task.id, { status: status as Task['status'] }), {
      onSuccess: (updated) => {
        toast.push('ok', `任务状态已更新为 ${updated.status}`)
        onRefresh?.()
      },
      onError: message => toast.push('err', message),
    })

  const ack = (feedback: Feedback) =>
    run(`ack-${feedback.id}`, () => projectsApi.ackFeedback(task.projectId, feedback.id), {
      onSuccess: () => {
        toast.push('ok', '反馈已标记处理')
        onRefresh?.()
      },
      onError: message => toast.push('err', message),
    })

  return (
    <div className="ea-task-detail">
      <div className="ea-task-summary">
        <div className="ea-task-summary-head">
          <TaskStatusBadge status={task.status} />
          <Badge tone={task.priority === 'urgent' ? 'danger' : task.priority === 'high' ? 'warn' : 'muted'}>
            {task.priority === 'urgent' ? '紧急' : task.priority === 'high' ? '高优先级' : task.priority === 'low' ? '低优先级' : '普通'}
          </Badge>
          {task.reviewState === 'pending' ? <Badge tone="purple">待验收</Badge> : null}
          {task.reviewState === 'rework' ? <Badge tone="warn">已退回返工</Badge> : null}
          {task.reviewState === 'escalated' ? <Badge tone="danger">待人工决定</Badge> : null}
          {task.reworkCount > 0 ? <Badge tone="warn">返工 {task.reworkCount}/{task.maxRework}</Badge> : null}
          {task.approvals.length > 0 ? <Badge tone="purple">{task.approvals.length} 个审批</Badge> : null}
        </div>
        <div className="ea-task-meta">
          <span>
            负责人：{assignee ? <>{assignee.name} <BotKindBadge kind={assignee.kind} /></> : <span className="ea-muted">未指派</span>}
          </span>
          <MetaDot />
          <span>更新 <TimeAgo iso={task.updatedAt} /></span>
          {project ? (<><MetaDot /><span>{project.name}</span></>) : null}
          {task.workspacePath ? (<><MetaDot /><span className="ea-mono" title={task.workspacePath}>{task.workspacePath}</span></>) : null}
          <MetaDot />
          <span className="ea-mono">{shortId(task.id)}</span>
        </div>
      </div>

      {usage.data === undefined ? null : (
        <div className="ea-task-usage">执行用量：{usage.data.requests} 次请求 · {(usage.data.totalTokens / 1000).toFixed(1)}K token · 缓存命中 {(usage.data.hitRate * 100).toFixed(1)}%</div>
      )}
      {(decisions.data ?? []).length > 0 ? (
        <section className="ea-task-decision-history">
          <div className="ea-task-section-title">决策记录</div>
          {decisions.data!.map(item => (
            <div key={item.id} className="ea-task-decision-row">
              <span>{item.question}</span>
              <small>{item.status === 'answered' ? (item.selected.join('、') || item.custom || '已回答') : item.status === 'cancelled' ? '已取消' : '待回答'}</small>
            </div>
          ))}
        </section>
      ) : null}

      {planRes.data === null ? (
        <section className="ea-task-plan-section">
          <div className="ea-task-section-title">任务计划</div>
          <p className="ea-muted">工作 Bot 尚未提交任务计划；计划获批前不会进入执行。</p>
        </section>
      ) : planRes.data !== undefined ? (
        <section className="ea-task-plan-section">
          <div className="ea-task-section-title">任务计划 <Badge tone={planRes.data.status === 'approved' ? 'ok' : planRes.data.status === 'pending' ? 'warn' : 'muted'}>{planRes.data.status === 'approved' ? '已批准' : planRes.data.status === 'pending' ? '待审核' : planRes.data.status === 'rejected' ? '已退回' : planRes.data.status}</Badge></div>
          <p className="ea-task-plan-understanding">{planRes.data.understanding}</p>
          {planRes.data.steps.length > 0 ? <div className="ea-task-plan-list"><strong>步骤</strong><ol>{planRes.data.steps.map((step, index) => <li key={index}>{step}</li>)}</ol></div> : null}
          {planRes.data.driftFlags.length > 0 ? <div className="ea-task-plan-drift"><strong>需求偏移</strong>{planRes.data.driftFlags.map((item, index) => <p key={index}>{item}</p>)}</div> : null}
          {planRes.data.questions.length > 0 ? <div className="ea-task-plan-drift"><strong>待澄清</strong>{planRes.data.questions.map((item, index) => <p key={index}>{item}</p>)}</div> : null}
          {planRes.data.status === 'pending' && !controlsDisabled ? (
            <>
              <Field label="审核意见 / 退回原因"><TextArea value={planFeedback} onChange={setPlanFeedback} rows={2} placeholder="例如：计划扩大了范围，请按任务书收回到 3 个竞品。" /></Field>
              <div className="ea-control-actions">
                <button className="ea-btn ea-btn-primary" disabled={pending === 'plan-review'} onClick={() => void run('plan-review', () => tasksApi.planReview(task.id, { decision: 'approved', feedback: planFeedback.trim() }), { onSuccess: () => { invalidate(`ea:task-plan:${task.id}`); invalidate(`project:${task.projectId}:tasks`); onRefresh?.() }, onError: setError })}>批准计划</button>
                <button className="ea-btn" disabled={pending === 'plan-review'} onClick={() => void run('plan-review', () => tasksApi.planReview(task.id, { decision: 'rejected', feedback: planFeedback.trim() }), { onSuccess: () => { invalidate(`ea:task-plan:${task.id}`); invalidate(`project:${task.projectId}:tasks`); onRefresh?.() }, onError: setError })}>退回修改</button>
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {task.status === 'review' && !controlsDisabled ? (
        <section className="ea-task-review">
          <div className="ea-task-section-title">验收</div>
          <p className="ea-muted">逐条对照验收标准。通过后任务完成；返工会把意见发给负责的 Worker；升级人工会生成待处理反馈。</p>
          {task.acceptance.length > 0 ? (
            <div className="ea-task-review-checks">
              {task.acceptance.map((item, index) => (
                <Checkbox
                  key={`${index}-${item}`}
                  checked={reviewChecks[index] !== false}
                  onChange={checked => setReviewChecks(current => current.map((value, position) => position === index ? checked : value))}
                  label={item}
                />
              ))}
            </div>
          ) : <p className="ea-muted">任务没有填写验收标准，按交付摘要判断。</p>}
          <Field label="验收说明 / 返工意见">
            <TextArea value={reviewSummary} onChange={setReviewSummary} rows={2} placeholder="例如：结构对照表缺少续航口径，请补齐后再交。" />
          </Field>
          {error ? <InlineError message={error} /> : null}
          <div className="ea-control-actions">
            <button className="ea-btn ea-btn-primary" onClick={() => void submitReview('accepted')} disabled={pending === 'review'}>验收通过</button>
            <button className="ea-btn" onClick={() => void submitReview('rework')} disabled={pending === 'review'}>退回返工</button>
            <button className="ea-btn ea-btn-danger" onClick={() => void submitReview('escalated')} disabled={pending === 'review'}>升级人工</button>
          </div>
        </section>
      ) : null}

      {controlsDisabled ? (
        <div className="ea-banner ea-banner-muted">
          {degraded
            ? '演示数据模式下控制按钮不可用；Host 接入后即可停止、追加、修订与重派。'
            : '此任务为只读视图。控制操作请在项目 → 任务中执行。'}
        </div>
      ) : (
        <div className="ea-control-panel">
          <div className="ea-control-buttons">
            <button className={`ea-btn ea-btn-sm${mode === 'interrupt' ? ' ea-btn-active' : ''}`} onClick={() => { setMode(mode === 'interrupt' ? null : 'interrupt'); setError(undefined) }}>
              停止任务
            </button>
            <button className={`ea-btn ea-btn-sm${mode === 'followup' ? ' ea-btn-active' : ''}`} onClick={() => { setMode(mode === 'followup' ? null : 'followup'); setError(undefined) }}>
              追问
            </button>
            <button className={`ea-btn ea-btn-sm${mode === 'steer' ? ' ea-btn-active' : ''}`} onClick={() => { setMode(mode === 'steer' ? null : 'steer'); setError(undefined) }}>
              追加指令
            </button>
            <button className={`ea-btn ea-btn-sm${mode === 'revise' ? ' ea-btn-active' : ''}`} onClick={() => { setMode(mode === 'revise' ? null : 'revise'); setError(undefined) }}>
              改任务书
            </button>
            <button className={`ea-btn ea-btn-sm${mode === 'reassign' ? ' ea-btn-active' : ''}`} onClick={() => { setMode(mode === 'reassign' ? null : 'reassign'); setError(undefined) }}>
              重派
            </button>
            <div className="ea-control-status">
              <span className="ea-muted">状态</span>
              <Select
                value={task.status}
                onChange={(value) => { if (value !== task.status) void submitStatus(value) }}
                options={statusOptions}
                disabled={pending === 'status'}
              />
            </div>
          </div>
          <p className="ea-control-hint">
            停止 / 追加 / 修订 / 重派是控制面动作，直接写任务状态并给主 Bot 一条系统事件；这里不是工作 Bot 的聊天框。
          </p>

          {mode === 'interrupt' ? (
            <div className="ea-control-form">
              <Field label="停止原因">
                <TextInput value={reason} onChange={setReason} placeholder="例如：方向变了，先停一下" />
              </Field>
              <Checkbox checked={clearInbox} onChange={setClearInbox} label="同时清空该任务会话的待处理消息" />
              <div className="ea-control-actions">
                <button className="ea-btn ea-btn-danger" onClick={() => void submitInterrupt()} disabled={pending === 'interrupt'}>
                  {pending === 'interrupt' ? '停止中…' : '确认停止'}
                </button>
                <button className="ea-btn" onClick={close}>取消</button>
              </div>
            </div>
          ) : null}

          {mode === 'followup' ? (
            <div className="ea-control-form">
              <Field label="追问（先交给主 Bot；纯澄清会转给 Worker，范围/验收变化会改任务书或转人工）">
                <TextArea value={followUpText} onChange={setFollowUpText} rows={3} placeholder="例如：续航口径为什么不用快充协议？请按这个口径再对一遍。" />
              </Field>
              <div className="ea-control-actions">
                <button className="ea-btn ea-btn-primary" onClick={() => void submitFollowUp()} disabled={!followUpText.trim() || pending === 'followup'}>
                  {pending === 'followup' ? '发送中…' : '把追问交给主 Bot'}
                </button>
                <button className="ea-btn" onClick={close}>取消</button>
              </div>
            </div>
          ) : null}

          {mode === 'steer' ? (
            <div className="ea-control-form">
              <Field label="追加指令（会作为 followup 转给负责的工作 Bot）">
                <TextArea value={steerText} onChange={setSteerText} rows={3} placeholder="例如：先只做访谈记录，不要写方案。" />
              </Field>
              <div className="ea-control-actions">
                <button className="ea-btn ea-btn-primary" onClick={() => void submitSteer()} disabled={!steerText.trim() || pending === 'steer'}>
                  {pending === 'steer' ? '发送中…' : '发送追加指令'}
                </button>
                <button className="ea-btn" onClick={close}>取消</button>
              </div>
            </div>
          ) : null}

          {mode === 'revise' ? (
            <div className="ea-control-form">
              <Field label="任务书" hint="修订会保留历史版本，并通知负责人。">
                <TextArea value={reviseBrief} onChange={setReviseBrief} rows={4} />
              </Field>
              <Field label="验收标准（每行一条）">
                <TextArea value={reviseAcceptance} onChange={setReviseAcceptance} rows={3} />
              </Field>
              <Field label="修订说明（可选）">
                <TextArea value={reviseMessage} onChange={setReviseMessage} rows={2} placeholder="给负责人的说明" />
              </Field>
              <div className="ea-control-actions">
                <button className="ea-btn ea-btn-primary" onClick={() => void submitRevise()} disabled={!reviseBrief.trim() || pending === 'revise'}>
                  {pending === 'revise' ? '保存中…' : '保存修订'}
                </button>
                <button className="ea-btn" onClick={close}>取消</button>
              </div>
            </div>
          ) : null}

          {mode === 'reassign' ? (
            <div className="ea-control-form">
              <Field label="重派给">
                <Select
                  value={reassignTo}
                  onChange={setReassignTo}
                  options={members.map(member => ({ value: member.id, label: `${member.name}（${member.kind === 'lead' ? '主 Bot' : '工作 Bot'}）` }))}
                />
              </Field>
              <div className="ea-control-actions">
                <button className="ea-btn ea-btn-primary" onClick={() => void submitReassign()} disabled={!reassignTo || pending === 'reassign'}>
                  {pending === 'reassign' ? '重派中…' : '确认重派'}
                </button>
                <button className="ea-btn" onClick={close}>取消</button>
              </div>
            </div>
          ) : null}

          <InlineError message={error} />
        </div>
      )}

      <section className="ea-task-section">
        <h3 className="ea-task-section-title">任务书</h3>
        <div className="ea-pre-wrap ea-task-brief">{task.brief}</div>
      </section>

      <section className="ea-task-section">
        <h3 className="ea-task-section-title">验收标准</h3>
        {task.acceptance.length === 0 ? (
          <p className="ea-muted">未填写验收标准。</p>
        ) : (
          <ul className="ea-check-list">
            {task.acceptance.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        )}
      </section>

      {task.dependsOn.length > 0 ? (
        <section className="ea-task-section">
          <h3 className="ea-task-section-title">依赖任务</h3>
          <div className="ea-chip-row">
            {task.dependsOn.map(id => (
              <span className="ea-chip ea-mono" key={id}>{shortId(id)}</span>
            ))}
          </div>
        </section>
      ) : null}

      {task.result ? (
        <section className="ea-task-section">
          <h3 className="ea-task-section-title">执行结果 <Badge tone={task.result.status === 'completed' ? 'ok' : task.result.status === 'blocked' ? 'warn' : 'danger'}>{task.result.status === 'completed' ? '已完成' : task.result.status === 'blocked' ? '阻塞' : '失败'}</Badge></h3>
          <div className="ea-result-card">
            <p className="ea-result-summary">{task.result.summary || '（未填写摘要）'}</p>
            {task.result.output ? <pre className="ea-result-output">{task.result.output}</pre> : null}
            {task.result.evidence.length > 0 ? (
              <div className="ea-result-list">
                <span className="ea-field-label">证据</span>
                {task.result.evidence.map(item => <code className="ea-code" key={item}>{item}</code>)}
              </div>
            ) : null}
            {task.result.artifacts.length > 0 ? (
              <div className="ea-result-list">
                <span className="ea-field-label">产物</span>
                {task.result.artifacts.map(item => <code className="ea-code" key={item}>{item}</code>)}
              </div>
            ) : null}
            {task.result.completedAt ? <div className="ea-muted">完成于 <TimeAgo iso={task.result.completedAt} /></div> : null}
          </div>
        </section>
      ) : null}

      <section className="ea-task-section">
        <h3 className="ea-task-section-title">执行反馈（只读）</h3>
        {taskFeedback.length === 0 ? (
          <p className="ea-muted">还没有该任务的执行反馈。工作 Bot 的进展 / 交付 / 阻塞会出现在这里和项目时间线。</p>
        ) : (
          <div className="ea-feedback-list">
            {taskFeedback.map(item => (
              <article className="ea-feedback-card" key={item.id}>
                <header className="ea-feedback-head">
                  <FeedbackKindBadge kind={item.kind} />
                  <FeedbackStatusBadge status={item.status} />
                  {item.requiresAttention ? <Badge tone="warn">需要关注</Badge> : null}
                  <TimeAgo iso={item.createdAt} />
                </header>
                <div className="ea-feedback-content">{item.content}</div>
                {item.evidence.length > 0 ? (
                  <div className="ea-chip-row">
                    {item.evidence.map(evidence => <code className="ea-code" key={evidence}>{evidence}</code>)}
                  </div>
                ) : null}
                {!readOnly && !degraded && item.status !== 'handled' && item.status !== 'closed' ? (
                  <button className="ea-btn ea-btn-xs" onClick={() => void ack(item)} disabled={pending === `ack-${item.id}`}>
                    {pending === `ack-${item.id}` ? '处理中…' : '标记已处理'}
                  </button>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>

      {task.revisions.length > 0 ? (
        <section className="ea-task-section">
          <h3 className="ea-task-section-title">修订历史</h3>
          <div className="ea-timeline-mini">
            {[...task.revisions].reverse().map(revision => (
              <div className="ea-revision" key={revision.id}>
                <div className="ea-revision-head">
                  <Badge tone={revision.actor === 'user' ? 'info' : 'default'}>{revision.actor === 'user' ? '用户' : '主 Bot'}</Badge>
                  <TimeAgo iso={revision.createdAt} />
                </div>
                <div className="ea-pre-wrap">{revision.brief}</div>
                {revision.acceptance.length > 0 ? (
                  <ul className="ea-check-list">
                    {revision.acceptance.map((item, index) => <li key={index}>{item}</li>)}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {task.artifacts.length > 0 ? (
        <section className="ea-task-section">
          <h3 className="ea-task-section-title">任务产物</h3>
          <div className="ea-chip-row">
            {task.artifacts.map(item => <code className="ea-code" key={item}>{item}</code>)}
          </div>
        </section>
      ) : null}

      <section className="ea-task-section">
        <h3 className="ea-task-section-title">元数据</h3>
        <KVList
          items={[
            { key: 'id', label: '任务 ID', value: task.id, mono: true },
            { key: 'project', label: '项目', value: project?.name ?? task.projectId },
            { key: 'assignee', label: '负责人', value: assignee?.name ?? task.assigneeBotId ?? '未指派' },
            { key: 'session', label: '会话', value: task.sessionId ?? '—', mono: true },
            { key: 'created', label: '创建', value: `${relativeTime(task.createdAt)}（${task.createdBy === 'user' ? '用户' : '主 Bot'}）` },
            { key: 'updated', label: '更新', value: relativeTime(task.updatedAt) },
            { key: 'approvals', label: '关联审批', value: task.approvals.length === 0 ? '—' : task.approvals.map(id => <span className="ea-chip ea-mono" key={id}>{shortId(id)}</span>) },
          ]}
        />
      </section>
    </div>
  )
}

/** Compact feedback preview used in overview / bot pages. */
export function FeedbackMini({ item }: { item: Feedback }): ReactNode {
  return (
    <div className="ea-feedback-mini">
      <div className="ea-feedback-head">
        <FeedbackKindBadge kind={item.kind} />
        <Badge tone="default">{item.authorBotId}</Badge>
        <TimeAgo iso={item.createdAt} />
      </div>
      <div className="ea-feedback-content">{item.content}</div>
    </div>
  )
}

export function ApprovalInlineStatus({ status }: { status?: string }): ReactNode {
  return <ApprovalStatusBadge status={status} />
}
