/**
 * Task review is the commit point for a delivered task: workers can only move
 * work into review, and a Router decision marks it done or sends it back.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ProjectSchema } from '@ea/shared'
import { createStore } from '../src/store.ts'
import { AuditService } from '../src/services/memory.ts'
import { TaskService } from '../src/services/tasks.ts'

const roots: string[] = []

function setup(): { store: ReturnType<typeof createStore>; tasks: TaskService; project: ReturnType<typeof ProjectSchema.parse> } {
  const root = mkdtempSync(join(tmpdir(), 'ea-review-'))
  roots.push(root)
  const store = createStore(root)
  const project = ProjectSchema.parse({
    id: 'proj_review',
    name: '验收测试',
    goal: '验证 review',
    leadBotId: 'bot_lead',
    workspacePath: join(root, 'project'),
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  })
  store.createProject(project)
  mkdirSync(join(root, 'project'), { recursive: true })
  const tasks = new TaskService({
    store,
    orchestrator: {} as never,
    feedback: {} as never,
    audit: new AuditService(store),
  })
  return { store, tasks, project }
}

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('task review', () => {
  it('accepts a review task and records the decision', async () => {
    const { tasks, project } = setup()
    const task = tasks.create(project, { title: '交付', brief: '做一件事', acceptance: ['完整'] })
    await tasks.update(project, task.id, { status: 'running' })
    await tasks.update(project, task.id, { status: 'review' })
    const reviewed = await tasks.review(project, task.id, {
      decision: 'accepted',
      summary: '通过',
      criteria: [{ index: 0, met: true }],
    })
    expect(reviewed.status).toBe('done')
    expect(reviewed.reviewState).toBe('accepted')
    expect(reviewed.review?.criteria[0]).toMatchObject({ index: 0, met: true })
  })

  it('creates a gate that depends on upstream work and cannot be assigned', async () => {
    const { tasks, project } = setup()
    const work = tasks.create(project, { title: '工作', brief: '做一件事' })
    expect(() => tasks.create(project, { kind: 'gate', title: '门禁', brief: '验收', dependsOn: [] })).toThrow('至少一个')
    const gate = tasks.create(project, { kind: 'gate', title: '门禁', brief: '验收', dependsOn: [work.id] })
    expect(gate.kind).toBe('gate')
    await expect(tasks.assign(project, gate.id, 'bot_worker')).rejects.toThrow('Gate')
  })


  it('requires the user to close a gate in a user-owned stage', async () => {
    const { tasks, store, project } = setup()
    const work = tasks.create(project, { title: '工作', brief: '做一件事' })
    const gate = tasks.create(project, { kind: 'gate', title: '门禁', brief: '验收', dependsOn: [work.id] })
    await tasks.update(project, work.id, { status: 'running' })
    await tasks.update(project, work.id, { status: 'review' })
    await tasks.review(project, work.id, { decision: 'accepted', summary: '通过' })
    const ready = store.getTask(project.id, gate.id)
    expect(ready?.status).toBe('ready')
    store.setProjectPlan({
      id: 'plan_review', projectId: project.id, version: 1, status: 'approved',
      baseline: { goal: '验证', scope: '', nonGoals: [], successCriteria: [], assumptions: [] },
      stages: [{ id: 'stage_final', title: '最终', order: 0, taskIds: [gate.id], dependsOn: [], requiredCapabilities: [], deliverables: [], acceptance: [], acceptanceBy: 'user', reportRequired: true, status: 'awaiting_acceptance' }],
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', plannedByBotId: 'bot_lead',
    })
    await expect(tasks.review(project, gate.id, { decision: 'accepted', reviewer: 'lead' })).rejects.toThrow('用户')
    const accepted = await tasks.review(project, gate.id, { decision: 'accepted', reviewer: 'user' })
    expect(accepted.status).toBe('done')
  })

  it('accepts a gate only after upstream work and artifacts exist', async () => {
    const { tasks, project } = setup()
    const work = tasks.create(project, { title: '工作', brief: '做一件事' })
    const gate = tasks.create(project, { kind: 'gate', title: '门禁', brief: '验收', dependsOn: [work.id] })
    await expect(tasks.review(project, gate.id, { decision: 'accepted' })).rejects.toThrow('Gate 尚未满足输入')
    await tasks.update(project, work.id, { status: 'running' })
    await tasks.update(project, work.id, { status: 'review' })
    const artifact = join(project.workspacePath, 'gate.txt')
    writeFileSync(artifact, 'gate')
    await tasks.review(project, work.id, { decision: 'accepted' })
    tasks.update(project, work.id, { result: { summary: 'done', output: '', evidence: [], artifacts: ['gate.txt'], status: 'completed' } })
    expect(tasks.get(project, gate.id)?.status).toBe('ready')
    const passed = await tasks.review(project, gate.id, { decision: 'accepted', summary: '一次交付' })
    expect(passed.status).toBe('done')
    expect(passed.kind).toBe('gate')
    expect(passed.result?.artifacts).toEqual([artifact])
  })

  it('refuses a gate when an upstream artifact is missing', async () => {
    const { tasks, project } = setup()
    const work = tasks.create(project, { title: '工作', brief: '做一件事' })
    const gate = tasks.create(project, { kind: 'gate', title: '门禁', brief: '验收', dependsOn: [work.id] })
    await tasks.update(project, work.id, { status: 'running' })
    await tasks.update(project, work.id, { status: 'review' })
    await tasks.review(project, work.id, { decision: 'accepted' })
    await tasks.update(project, work.id, { result: { summary: 'done', output: '', evidence: [], artifacts: [join(project.workspacePath, 'missing.txt')], status: 'completed' } })
    await tasks.update(project, gate.id, { status: 'ready' })
    await expect(tasks.review(project, gate.id, { decision: 'accepted' })).rejects.toThrow('产物缺失')
  })

  it('requires an assignee for integration work', async () => {
    const { tasks, project } = setup()
    expect(() => tasks.create(project, { kind: 'integration', title: '集成', brief: '合并产物' })).toThrow('Integration')
  })

  it('keeps a reworked gate ready without passing it', async () => {
    const { tasks, project } = setup()
    const work = tasks.create(project, { title: '工作', brief: '做一件事' })
    const gate = tasks.create(project, { kind: 'gate', title: '门禁', brief: '验收', dependsOn: [work.id] })
    await tasks.update(project, work.id, { status: 'running' })
    await tasks.update(project, work.id, { status: 'review' })
    await tasks.review(project, work.id, { decision: 'accepted' })
    await tasks.update(project, gate.id, { status: 'ready' })
    const reworked = await tasks.review(project, gate.id, { decision: 'rework', summary: '重做' })
    expect(reworked.status).toBe('ready')
    expect(reworked.reviewState).toBe('rework')
    expect(reworked.result).toBeUndefined()
  })

  it('supports a nested gate that depends on another gate', async () => {
    const { tasks, project } = setup()
    const work = tasks.create(project, { title: '工作', brief: '做一件事' })
    const inner = tasks.create(project, { kind: 'gate', title: '内层门禁', brief: '验收工作', dependsOn: [work.id] })
    const outer = tasks.create(project, { kind: 'gate', title: '外层门禁', brief: '验收内层门禁', dependsOn: [inner.id] })
    await tasks.update(project, work.id, { status: 'running' })
    await tasks.update(project, work.id, { status: 'review' })
    await tasks.review(project, work.id, { decision: 'accepted' })
    await tasks.update(project, inner.id, { status: 'ready' })
    await tasks.review(project, inner.id, { decision: 'accepted' })
    await tasks.update(project, outer.id, { status: 'ready' })
    const passed = await tasks.review(project, outer.id, { decision: 'accepted' })
    expect(passed.kind).toBe('gate')
    expect(passed.status).toBe('done')
  })

  it('rejects a dependency edit that creates a cycle', async () => {
    const { tasks, project } = setup()
    const first = tasks.create(project, { title: 'A', brief: 'A' })
    const second = tasks.create(project, { title: 'B', brief: 'B', dependsOn: [first.id] })
    await expect(tasks.update(project, first.id, { dependsOn: [second.id] })).rejects.toThrow('cycle')
  })

  it('enforces gate artifact rules', async () => {
    const { tasks, project } = setup()
    const work = tasks.create(project, { title: '工作', brief: '做一件事' })
    const gate = tasks.create(project, {
      kind: 'gate', title: '门禁', brief: '验收', dependsOn: [work.id],
      gateRules: { requiredArtifacts: ['report.pdf'], allowedExtensions: ['pdf'], minBytes: 10 },
    })
    const artifact = join(project.workspacePath, 'gate.txt')
    writeFileSync(artifact, 'short')
    await tasks.update(project, work.id, { status: 'running' })
    await tasks.update(project, work.id, { status: 'review' })
    await tasks.review(project, work.id, { decision: 'accepted' })
    await tasks.update(project, work.id, { result: { summary: 'done', output: '', evidence: [], artifacts: ['gate.txt'], status: 'completed' } })
    await expect(tasks.review(project, gate.id, { decision: 'accepted' })).rejects.toThrow('必需产物缺失')
  })

  it('refuses to mark a task done without review', async () => {
    const { tasks, project } = setup()
    const task = tasks.create(project, { title: '交付', brief: '做一件事' })
    await expect(tasks.update(project, task.id, { status: 'done' })).rejects.toThrow('task_review')
  })
})
