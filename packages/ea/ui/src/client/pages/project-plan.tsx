/**
 * Project execution plan: baseline, stages, task gates and user approval.
 * @module @deepseek-ai/dsh-ea-ui/pages/project-plan
 */
import { useState, type ReactNode } from 'react'
import type { ProjectExecutionPlan, Task } from '@ea/shared'
import { projectsApi } from '../api.ts'
import { Badge, EmptyState, LoadingBlock } from '../components.ts'
import { invalidate, useApiData } from '../data.ts'

const STATUS_LABEL: Record<string, string> = {
  planned: '未开始',
  ready: '可以开始',
  running: '进行中',
  awaiting_acceptance: '待验收',
  accepted: '已通过',
  blocked: '阻塞',
}

/** Render the plan tab. */
export function ProjectPlanPanel({ projectId, tasks }: { readonly projectId: string; readonly tasks: readonly Task[] }): ReactNode {
  const plan = useApiData<ProjectExecutionPlan | null>(`ea:project-plan:${projectId}`, () => projectsApi.plan(projectId), { cacheMs: 0, pollMs: 15_000 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const data = plan.data

  const act = (fn: () => Promise<ProjectExecutionPlan>): void => {
    if (busy) return
    setBusy(true)
    setError(undefined)
    void fn().then(() => {
      invalidate(`ea:project-plan:${projectId}`)
      invalidate(`project:${projectId}:tasks`)
      invalidate('ea:board-overview')
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(false))
  }

  if (plan.loading && data === undefined) return <LoadingBlock label="加载执行计划…" rows={4} />
  if (data === null) return <EmptyState title="还没有执行计划" description="项目套用业务流后会自动生成执行计划草稿。" />
  if (data === undefined) return <EmptyState title="执行计划不可用" description={plan.error ?? '请刷新重试。'} />

  const taskById = new Map(tasks.map(task => [task.id, task]))
  return (
    <div className="ea-plan">
      <div className="ea-plan-head">
        <div>
          <h2>执行计划</h2>
          <span>版本 {data.version} · {data.status === 'approved' ? '已确认' : '待确认'} · {data.stages.length} 个阶段</span>
        </div>
        <div className="ea-plan-actions">
          {data.status !== 'approved'
            ? <button type="button" className="ea-btn ea-btn-primary ea-btn-sm" disabled={busy} onClick={() => act(() => projectsApi.approvePlan(projectId))}>{busy ? '确认中…' : '确认执行计划'}</button>
            : <Badge tone="ok">已确认</Badge>}
        </div>
      </div>
      {error === undefined ? null : <p className="ea-error">{error}</p>}
      <section className="ea-plan-baseline">
        <h3>需求基线</h3>
        <p>{data.baseline.goal}</p>
        {data.baseline.scope === '' ? null : <p><strong>范围：</strong>{data.baseline.scope}</p>}
        {data.baseline.nonGoals.length === 0 ? null : <p><strong>不做：</strong>{data.baseline.nonGoals.join('；')}</p>}
        {data.baseline.successCriteria.length === 0 ? null : <p><strong>验收：</strong>{data.baseline.successCriteria.join('；')}</p>}
        {data.baseline.assumptions.length === 0 ? null : <p><strong>假设：</strong>{data.baseline.assumptions.join('；')}</p>}
      </section>
      <div className="ea-plan-stages">
        {data.stages.map((stage, index) => {
          const stageTasks = stage.taskIds.map(id => taskById.get(id)).filter((task): task is Task => task !== undefined)
          const done = stageTasks.filter(task => task.status === 'done').length
          const canAccept = data.status === 'approved' && stage.status === 'awaiting_acceptance'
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
              {canAccept ? <button type="button" className="ea-btn ea-btn-sm ea-plan-accept" disabled={busy} onClick={() => act(() => projectsApi.acceptStage(projectId, stage.id))}>阶段验收通过</button> : null}
            </article>
          )
        })}
      </div>
    </div>
  )
}
