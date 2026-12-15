/** Reopening a delivered project restores the last stage and its projections. */
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ProjectExecutionPlanSchema, ProjectSchema, TaskSchema } from '@ea/shared'
import { createStore } from '../src/store.ts'
import { ProjectService } from '../src/services/projects.ts'

const roots: string[] = []
afterEach(() => { while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true }) })

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'ea-project-'))
  roots.push(root)
  const store = createStore(root)
  const project = ProjectSchema.parse({
    id: 'proj_reopen', name: '重新开启', goal: '验证', leadBotId: 'bot_lead',
    workspacePath: join(root, 'project'), status: 'completed', deliveredAt: '2026-01-02T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-01T00:00:00.000Z',
  })
  mkdirSync(project.workspacePath, { recursive: true })
  store.createProject(project)
  store.createTask(project.id, TaskSchema.parse({
    id: 'task_done', projectId: project.id, title: '交付', brief: '交付', status: 'done', dependsOn: [], artifacts: [],
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
  }))
  store.setProjectPlan(ProjectExecutionPlanSchema.parse({
    id: 'plan_reopen', projectId: project.id, version: 2, status: 'approved',
    baseline: { goal: '验证', scope: '', nonGoals: [], successCriteria: [], assumptions: [] },
    stages: [{
      id: 'ps_1', title: '交付', order: 0, taskIds: ['task_done'], deliverables: [], acceptance: [],
      acceptanceBy: 'user', status: 'accepted', acceptedAt: '2026-01-02T00:00:00.000Z', acceptedBy: 'user',
    }],
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
  }))
  const audit = { append: () => {} }
  const service = new ProjectService({
    ctx: {} as never,
    store,
    orchestrator: {} as never,
    memory: {} as never,
    audit: audit as never,
  })
  return { store, project, service }
}

describe('project reopen', () => {
  it('returns the project to active and reopens its last accepted stage', () => {
    const { store, project, service } = setup()
    const reopened = service.reopen(project.id)
    expect(reopened.status).toBe('active')
    expect(reopened.deliveredAt).toBeUndefined()
    const plan = store.getProjectPlan(project.id)
    expect(plan?.version).toBe(3)
    expect(plan?.stages[0]?.status).toBe('awaiting_acceptance')
    expect(plan?.stages[0]?.acceptedAt).toBeUndefined()
    expect(existsSync(join(project.workspacePath, 'PLAN.md'))).toBe(true)
  })

  it('refuses to reopen a project that is not delivered yet', () => {
    const { store, project, service } = setup()
    store.updateProject(project.id, { status: 'active' })
    expect(() => service.reopen(project.id)).toThrow('只有已完成的项目需要重新开启。')
  })
})
