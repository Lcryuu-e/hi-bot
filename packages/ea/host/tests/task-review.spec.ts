/**
 * Task review is the commit point for a delivered task: workers can only move
 * work into review, and a Router decision marks it done or sends it back.
 */
import { mkdtempSync, rmSync } from 'node:fs'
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

  it('refuses to mark a task done without review', async () => {
    const { tasks, project } = setup()
    const task = tasks.create(project, { title: '交付', brief: '做一件事' })
    await expect(tasks.update(project, task.id, { status: 'done' })).rejects.toThrow('task_review')
  })
})
