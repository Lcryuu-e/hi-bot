/** Task plans gate execution and can be approved or rejected by the lead. */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ProjectExecutionPlanSchema, ProjectSchema, TaskSchema } from '@ea/shared'
import { AuditService } from '../src/services/memory.ts'
import { TaskService } from '../src/services/tasks.ts'
import { createStore } from '../src/store.ts'

const roots: string[] = []
afterEach(() => { while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true }) })

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'ea-task-plan-'))
  roots.push(root)
  const store = createStore(root)
  const project = ProjectSchema.parse({ id: 'proj_task_plan', name: '任务计划', goal: '验证', leadBotId: 'bot_lead', workspacePath: join(root, 'project'), createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' })
  store.createProject(project)
  const task = TaskSchema.parse({ id: 'task_plan', projectId: project.id, title: 'PRD', brief: '写 PRD', status: 'planning', assigneeBotId: 'bot_worker', dependsOn: [], artifacts: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' })
  store.createTask(project.id, task)
  const tasks = new TaskService({
    store,
    orchestrator: { notifyLead: async () => {}, steerTask: async () => true } as never,
    feedback: {} as never,
    audit: new AuditService(store),
  })
  return { store, project, task, tasks }
}

describe('task plans', () => {
  it('refuses a duplicate completion after the task was accepted', async () => {
    const { store, project, task, tasks } = setup()
    store.setProjectPlan(ProjectExecutionPlanSchema.parse({
      id: 'plan', projectId: project.id, status: 'approved',
      baseline: { goal: '验证' }, stages: [{ id: 'stage', title: 'PRD', order: 0, taskIds: [task.id] }],
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }))
    await tasks.submitTaskPlan(project, task, { understanding: '写 PRD', inputs: [], outputs: ['PRD'], steps: ['写'], assumptions: [], risks: [], outOfScope: [], acceptanceMapping: ['覆盖'], driftFlags: [], questions: [] }, 'bot_worker')
    await tasks.reviewTaskPlan(project, tasks.get(project, task.id)!, { decision: 'approved', feedback: '按此执行' }, 'bot_lead')
    mkdirSync(project.workspacePath, { recursive: true })
    const file = join(project.workspacePath, 'prd.md')
    writeFileSync(file, '# PRD\n')
    await tasks.complete(project, task.id, { summary: 'done', output: '', evidence: [], artifacts: [file], status: 'completed' }, 'bot_worker')
    const reviewing = tasks.get(project, task.id)!
    expect(reviewing.status).toBe('review')
    await tasks.review(project, task.id, { decision: 'accepted', summary: 'ok', reviewer: 'lead' })
    expect(tasks.get(project, task.id)?.status).toBe('done')
    // A duplicate worker completion would otherwise drop the task back to review.
    await expect(tasks.complete(project, task.id, { summary: 'again', output: '', evidence: [], artifacts: [file], status: 'completed' }, 'bot_worker')).rejects.toThrow('不能再次提交完成')
    expect(tasks.get(project, task.id)?.status).toBe('done')
  })

  it('submits a plan and releases execution only after approval', async () => {
    const { project, task, tasks, store } = setup()
    const plan = await tasks.submitTaskPlan(project, task, { understanding: '写一份 PRD', inputs: [], outputs: ['PRD'], steps: ['澄清', '撰写'], assumptions: [], risks: [], outOfScope: [], acceptanceMapping: ['覆盖目标'], driftFlags: [], questions: [] }, 'bot_worker')
    expect(plan.status).toBe('pending')
    expect(tasks.get(project, task.id)?.status).toBe('planning')
    const approved = await tasks.reviewTaskPlan(project, tasks.get(project, task.id)!, { decision: 'approved', feedback: '按此执行' }, 'bot_lead')
    expect(approved.status).toBe('approved')
    expect(tasks.get(project, task.id)?.status).toBe('running')
    expect(store.getTaskPlan(task.id)?.status).toBe('approved')
  })

  it('rejects artifacts outside the project workspace', async () => {
    const { store, project, task, tasks } = setup()
    store.setProjectPlan(ProjectExecutionPlanSchema.parse({
      id: 'plan', projectId: project.id, status: 'approved',
      baseline: { goal: '验证' }, stages: [{ id: 'stage', title: 'PRD', order: 0, taskIds: [task.id] }],
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }))
    await tasks.submitTaskPlan(project, task, { understanding: '写 PRD', inputs: [], outputs: ['PRD'], steps: ['写'], assumptions: [], risks: [], outOfScope: [], acceptanceMapping: ['覆盖'], driftFlags: [], questions: [] }, 'bot_worker')
    await tasks.reviewTaskPlan(project, tasks.get(project, task.id)!, { decision: 'approved', feedback: '按此执行' }, 'bot_lead')
    mkdirSync(project.workspacePath, { recursive: true })
    const outside = join(tmpdir(), 'outside-' + Date.now() + '.txt')
    writeFileSync(outside, 'x')
    try {
      await expect(tasks.complete(project, task.id, { summary: 'done', output: '', evidence: [], artifacts: [outside], status: 'completed' }, 'bot_worker')).rejects.toThrow('项目工作区')
    } finally {
      rmSync(outside, { force: true })
    }
  })

  it('rejects a symlink inside the workspace that points outside it', async () => {
    const { store, project, task, tasks } = setup()
    store.setProjectPlan(ProjectExecutionPlanSchema.parse({
      id: 'plan', projectId: project.id, status: 'approved',
      baseline: { goal: '验证' }, stages: [{ id: 'stage', title: 'PRD', order: 0, taskIds: [task.id] }],
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }))
    await tasks.submitTaskPlan(project, task, { understanding: '写 PRD', inputs: [], outputs: ['PRD'], steps: ['写'], assumptions: [], risks: [], outOfScope: [], acceptanceMapping: ['覆盖'], driftFlags: [], questions: [] }, 'bot_worker')
    await tasks.reviewTaskPlan(project, tasks.get(project, task.id)!, { decision: 'approved', feedback: '按此执行' }, 'bot_lead')
    mkdirSync(project.workspacePath, { recursive: true })
    const outside = join(tmpdir(), 'outside-link-' + Date.now() + '.txt')
    writeFileSync(outside, 'x')
    const link = join(project.workspacePath, 'leak.txt')
    symlinkSync(outside, link)
    try {
      await expect(tasks.complete(project, task.id, { summary: 'done', output: '', evidence: [], artifacts: [link], status: 'completed' }, 'bot_worker')).rejects.toThrow('符号链接')
    } finally {
      rmSync(outside, { force: true })
      rmSync(link, { force: true })
    }
  })

  it('blocks completion until the task plan is approved', async () => {
    const { project, task, tasks, store } = setup()
    store.setProjectPlan(ProjectExecutionPlanSchema.parse({
      id: 'plan', projectId: project.id, status: 'approved',
      baseline: { goal: '验证' }, stages: [{ id: 'stage', title: 'PRD', order: 0, taskIds: [task.id] }],
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }))
    await expect(tasks.complete(project, task.id, { summary: 'done', output: '', evidence: [], artifacts: [], status: 'completed' }, 'bot_worker')).rejects.toThrow('计划')
  })
})
