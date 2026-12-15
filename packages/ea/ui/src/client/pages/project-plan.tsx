/**
 * Project execution plan: baseline, stages, task gates, editable dates and
 * the durable PLAN.md attached to the project workspace.
 * @module @deepseek-ai/dsh-ea-ui/pages/project-plan
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { ProjectExecutionPlan, Task } from '@ea/shared'
import { projectsApi } from '../api.ts'
import { Badge, EmptyState, LoadingBlock } from '../components.ts'
import { invalidate, useApiData } from '../data.ts'

const STATUS_LABEL: Record<string, string> = {
  planned: '未开始', ready: '可以开始', running: '进行中',
  awaiting_acceptance: '待验收', accepted: '已通过', blocked: '阻塞',
}

interface StageDraft {
  acceptanceDate: string
  earliestStartDate: string
  holdUntil: string
  acceptanceBy: 'user' | 'lead'
  reportRequired: boolean
}

function draftsOf(plan: ProjectExecutionPlan): Record<string, StageDraft> {
  return Object.fromEntries(plan.stages.map(stage => [stage.id, {
    acceptanceDate: stage.acceptanceDate ?? '',
    earliestStartDate: stage.earliestStartDate ?? '',
    holdUntil: stage.holdUntil ?? '',
    acceptanceBy: stage.acceptanceBy,
    reportRequired: stage.reportRequired,
  }]))
}

/** Render the plan tab. */
export function ProjectPlanPanel({ projectId, tasks }: { readonly projectId: string; readonly tasks: readonly Task[] }): ReactNode {
  const plan = useApiData<ProjectExecutionPlan | null>(`ea:project-plan:${projectId}`, () => projectsApi.plan(projectId), { cacheMs: 0, pollMs: 15_000 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const [edit, setEdit] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, StageDraft>>({})
  const [goal, setGoal] = useState('')
  const [scope, setScope] = useState('')
  const [nonGoals, setNonGoals] = useState('')
  const [successCriteria, setSuccessCriteria] = useState('')
  const [assumptions, setAssumptions] = useState('')
  const data = plan.data

  useEffect(() => {
    if (data === null || data === undefined) return
    setDrafts(draftsOf(data))
    setGoal(data.baseline.goal)
    setScope(data.baseline.scope)
    setNonGoals(data.baseline.nonGoals.join('\n'))
    setSuccessCriteria(data.baseline.successCriteria.join('\n'))
    setAssumptions(data.baseline.assumptions.join('\n'))
  }, [data?.id, data?.version])

  const refresh = (): void => {
    invalidate(`ea:project-plan:${projectId}`)
    invalidate(`project:${projectId}:tasks`)
    invalidate('ea:board-overview')
  }
  const act = (fn: () => Promise<ProjectExecutionPlan>): void => {
    if (busy) return
    setBusy(true); setError(undefined)
    void fn().then(() => { refresh(); setEdit(false) })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(false))
  }
  const save = (): void => {
    if (data === null || data === undefined) return
    act(() => projectsApi.patchPlan(projectId, {
      version: data.version,
      baseline: {
        goal,
        scope,
        nonGoals: nonGoals.split('\n').map(item => item.trim()).filter(Boolean),
        successCriteria: successCriteria.split('\n').map(item => item.trim()).filter(Boolean),
        assumptions: assumptions.split('\n').map(item => item.trim()).filter(Boolean),
      },
      stages: data.stages.map(stage => {
        const draft = drafts[stage.id]
        return draft === undefined ? { id: stage.id } : {
          id: stage.id,
          ...(draft.acceptanceDate === '' ? {} : { acceptanceDate: draft.acceptanceDate }),
          ...(draft.earliestStartDate === '' ? {} : { earliestStartDate: draft.earliestStartDate }),
          ...(draft.holdUntil === '' ? {} : { holdUntil: draft.holdUntil }),
          acceptanceBy: draft.acceptanceBy,
          reportRequired: draft.reportRequired,
        }
      }),
    }))
  }

  if (plan.loading && data === undefined) return <LoadingBlock label="加载执行计划…" rows={4} />
  if (data === null) return <EmptyState title="还没有执行计划" description="在项目对话中描述需求后，主 Bot 会启动业务流并生成执行计划草稿。" />
  if (data === undefined) return <EmptyState title="执行计划不可用" description={plan.error ?? '请刷新重试。'} />

  const taskById = new Map(tasks.map(task => [task.id, task]))
  const setDraft = (id: string, patch: Partial<StageDraft>): void => {
    setDrafts(current => ({ ...current, [id]: { ...current[id]!, ...patch } }))
  }

  return (
    <div className="ea-plan">
      <div className="ea-plan-head">
        <div>
          <h2>执行计划</h2>
          <span>版本 {data.version} · {data.status === 'approved' ? '已确认' : '待确认'} · {data.stages.length} 个阶段</span>
        </div>
        <div className="ea-plan-actions">
          {edit ? (
            <>
              <button type="button" className="ea-btn ea-btn-sm" disabled={busy} onClick={() => { setEdit(false); setDrafts(draftsOf(data)) }}>取消</button>
              <button type="button" className="ea-btn ea-btn-primary ea-btn-sm" disabled={busy} onClick={save}>{busy ? '保存中…' : '保存计划'}</button>
            </>
          ) : (
            <>
              <button type="button" className="ea-btn ea-btn-sm" onClick={() => window.open(`/enterprise/api/projects/${encodeURIComponent(projectId)}/plan/document`, '_blank')}>计划文档</button>
              <button type="button" className="ea-btn ea-btn-sm" onClick={() => setEdit(true)}>编辑计划</button>
              {data.status !== 'approved'
                ? <span className="ea-plan-native-hint">由主 Bot 通过原生 Plan Review 确认</span>
                : <Badge tone="ok">已确认</Badge>}
            </>
          )}
        </div>
      </div>
      {error === undefined ? null : <p className="ea-error">{error}</p>}
      <section className="ea-plan-baseline">
        <h3>需求基线</h3>
        {edit ? (
          <div className="ea-plan-form">
            <label>目标<textarea value={goal} onChange={event => setGoal(event.target.value)} rows={2} /></label>
            <label>范围<textarea value={scope} onChange={event => setScope(event.target.value)} rows={2} /></label>
            <label>不做（每行一项）<textarea value={nonGoals} onChange={event => setNonGoals(event.target.value)} rows={2} /></label>
            <label>验收标准（每行一项）<textarea value={successCriteria} onChange={event => setSuccessCriteria(event.target.value)} rows={3} /></label>
            <label>假设（每行一项）<textarea value={assumptions} onChange={event => setAssumptions(event.target.value)} rows={2} /></label>
          </div>
        ) : (
          <>
            <p>{data.baseline.goal || '未填写目标'}</p>
            {data.baseline.scope === '' ? null : <p><strong>范围：</strong>{data.baseline.scope}</p>}
            {data.baseline.nonGoals.length === 0 ? null : <p><strong>不做：</strong>{data.baseline.nonGoals.join('；')}</p>}
            {data.baseline.successCriteria.length === 0 ? null : <p><strong>验收：</strong>{data.baseline.successCriteria.join('；')}</p>}
            {data.baseline.assumptions.length === 0 ? null : <p><strong>假设：</strong>{data.baseline.assumptions.join('；')}</p>}
          </>
        )}
      </section>
      <div className="ea-plan-stages">
        {data.stages.map((stage, index) => {
          const stageTasks = stage.taskIds.map(id => taskById.get(id)).filter((task): task is Task => task !== undefined)
          const done = stageTasks.filter(task => task.status === 'done').length
          const canAccept = data.status === 'approved' && stage.status === 'awaiting_acceptance' && stage.acceptanceBy === 'user'
          const draft = drafts[stage.id]
          return (
            <article className="ea-plan-stage" key={stage.id}>
              <div className="ea-plan-stage-head">
                <div><span>{index + 1}</span><strong>{stage.title}</strong></div>
                <Badge tone={stage.status === 'accepted' ? 'ok' : stage.status === 'blocked' ? 'danger' : 'muted'}>{STATUS_LABEL[stage.status] ?? stage.status}</Badge>
              </div>
              <div className="ea-plan-stage-meta">
                <span>任务 {done}/{stageTasks.length}</span>
                <span>验收人 {stage.acceptanceBy === 'user' ? '用户' : '主 Bot'}</span>
                {stage.acceptanceDate === undefined ? null : <span>验收日 {stage.acceptanceDate}</span>}
                {stage.reportRequired ? <span>完成需汇报</span> : null}
              </div>
              {edit && draft !== undefined ? (
                <div className="ea-plan-date-form">
                  <label>验收日期<input type="date" value={draft.acceptanceDate} onChange={event => setDraft(stage.id, { acceptanceDate: event.target.value })} /></label>
                  <label>最早启动<input type="date" value={draft.earliestStartDate} onChange={event => setDraft(stage.id, { earliestStartDate: event.target.value })} /></label>
                  <label>等待截止<input type="date" value={draft.holdUntil} onChange={event => setDraft(stage.id, { holdUntil: event.target.value })} /></label>
                  <label>验收人
                    <select
                      value={draft.acceptanceBy}
                      disabled={stage.status === 'accepted' || index === data.stages.length - 1 || stageTasks.some(task => task.kind === 'gate')}
                      onChange={event => setDraft(stage.id, { acceptanceBy: event.target.value as 'user' | 'lead' })}
                    >
                      <option value="user">用户</option>
                      <option value="lead">主 Bot</option>
                    </select>
                  </label>
                  <label className="ea-plan-check"><input type="checkbox" checked={draft.reportRequired} onChange={event => setDraft(stage.id, { reportRequired: event.target.checked })} />完成需汇报</label>
                </div>
              ) : null}
              {stage.deliverables.length === 0 ? null : <p className="ea-plan-line"><strong>交付：</strong>{stage.deliverables.join('、')}</p>}
              {stage.acceptance.length === 0 ? null : <p className="ea-plan-line"><strong>验收：</strong>{stage.acceptance.join('；')}</p>}
              <div className="ea-plan-task-list">
                {stageTasks.map(task => (
                  <div key={task.id} className="ea-plan-task">
                    <span>{task.title}</span>
                    <small>{task.status === 'done' ? '已完成' : task.status === 'running' ? '执行中' : task.status === 'review' ? '待验收' : task.status === 'todo' ? '未开始' : task.status}</small>
                  </div>
                ))}
              </div>
              {canAccept && !edit ? <button type="button" className="ea-btn ea-btn-sm ea-plan-accept" disabled={busy} onClick={() => { if (!window.confirm('确认这一阶段已通过验收？通过后会通知主 Bot 派发下一阶段。')) return; act(() => projectsApi.acceptStage(projectId, stage.id)) }}>阶段验收通过</button> : null}
              {data.status === 'approved' && stage.status === 'awaiting_acceptance' && stage.acceptanceBy === 'lead' && !edit ? <span className="ea-plan-native-hint">该阶段由主 Bot 验收</span> : null}
            </article>
          )
        })}
      </div>
    </div>
  )
}
