/**
 * Durable Markdown form of a project execution plan.
 *
 * The document is written into the project workspace so the lead Bot can
 * recover the approved baseline and stage dates after context compaction.
 * @module @deepseek-ai/dsh-ea-host/services/project-plan-document
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Project, ProjectExecutionPlan, Task } from '@ea/shared'

/** Stable workspace-relative plan filename. */
export const PROJECT_PLAN_FILE = 'PLAN.md'

/** Absolute path of the project plan document. */
export function projectPlanPath(project: Pick<Project, 'workspacePath'>): string {
  return join(project.workspacePath, PROJECT_PLAN_FILE)
}

/** Render the plan as the Markdown document the lead Bot reads. */
export function renderProjectPlanMarkdown(project: Project, plan: ProjectExecutionPlan, tasks: readonly Task[]): string {
  const taskById = new Map(tasks.map(task => [task.id, task]))
  const stageLabel = (id: string): string => plan.stages.find(stage => stage.id === id)?.title ?? '未知阶段'
  const statusLabel = (status: string): string => ({
    planned: '未开始', ready: '可以开始', running: '进行中', awaiting_acceptance: '待验收',
    accepted: '已通过', blocked: '阻塞', todo: '待办', planning: '制定计划',
    waiting_input: '等待输入', review: '待验收', done: '已完成', failed: '失败', cancelled: '已取消',
  } as Record<string, string>)[status] ?? status
  const lines = [
    `# 项目执行计划：${project.name}`,
    '',
    `- 计划版本：v${plan.version}`,
    `- 计划状态：${plan.status === 'approved' ? '已确认' : plan.status === 'pending' ? '待确认' : statusLabel(plan.status)}`,
    `- 更新时间：${new Date(plan.updatedAt).toLocaleString('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`,
    '',
    '## 需求基线',
    '',
    `- 目标：${plan.baseline.goal || '未填写'}`,
    `- 范围：${plan.baseline.scope || '未填写'}`,
    `- 不做：${plan.baseline.nonGoals.length > 0 ? plan.baseline.nonGoals.join('；') : '未填写'}`,
    `- 验收：${plan.baseline.successCriteria.length > 0 ? plan.baseline.successCriteria.join('；') : '未填写'}`,
    `- 假设：${plan.baseline.assumptions.length > 0 ? plan.baseline.assumptions.join('；') : '无'}`,
    '',
    '## 阶段与任务',
    '',
  ]
  for (const stage of [...plan.stages].sort((a, b) => a.order - b.order)) {
    lines.push(
      `### ${stage.order + 1}. ${stage.title}`,
      '',
      `- 状态：${statusLabel(stage.status)}`,
      `- 验收人：${stage.acceptanceBy === 'user' ? '用户' : '主 Bot'}`,
      `- 验收日期：${stage.acceptanceDate ?? '未设置'}`,
      `- 最早启动：${stage.earliestStartDate ?? '未设置'}`,
      `- 等待截止：${stage.holdUntil ?? '未设置'}`,
      `- 完成需汇报：${stage.reportRequired ? '是' : '否'}`,
      `- 依赖阶段：${stage.dependsOn.length > 0 ? stage.dependsOn.map(stageLabel).join('、') : '无'}`,
      `- 交付物：${stage.deliverables.length > 0 ? stage.deliverables.join('、') : '未定义'}`,
      `- 验收标准：${stage.acceptance.length > 0 ? stage.acceptance.join('；') : '未定义'}`,
      '',
      '| 任务 | 状态 | 职能要求 |',
      '| --- | --- | --- |',
    )
    for (const taskId of stage.taskIds) {
      const task = taskById.get(taskId)
      lines.push(`| ${task?.title ?? taskId} | ${task === undefined ? '未知' : statusLabel(task.status)} | ${stage.requiredCapabilities.length === 0 ? '未指定' : stage.requiredCapabilities.join('、')} |`)
    }
    lines.push('')
  }
  lines.push('## 变更规则', '', '- 需求范围、验收标准或阶段日期变化时，先修改本计划并重新确认。', '- 日期只用于提醒，不自动放行下一阶段；阶段必须验收通过。', '')
  return lines.join('\n')
}

/** Write the Markdown plan into the project workspace and return its path. */
export function writeProjectPlanDocument(project: Project, plan: ProjectExecutionPlan, tasks: readonly Task[]): string {
  mkdirSync(project.workspacePath, { recursive: true })
  const path = projectPlanPath(project)
  const markdown = renderProjectPlanMarkdown(project, plan, tasks)
  // A read must not churn the file, and a crash mid-write must not leave half a
  // document: only changed content is written, and it is renamed into place.
  if (existsSync(path)) {
    try { if (readFileSync(path, 'utf8') === markdown) return path } catch { /* rewrite below */ }
  }
  const tmp = `${path}.tmp-${process.pid}`
  writeFileSync(tmp, markdown, 'utf8')
  renameSync(tmp, path)
  return path
}
