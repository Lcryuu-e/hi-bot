/** Flow plans gate task assignment and release stages only after acceptance. */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { BusinessFlowSchema, ProjectSchema, TaskSchema } from '@ea/shared'
import { acceptProjectStage, approveProjectPlan, buildFlowPlan, buildManualPlan, PlanStateError, refreshProjectPlan, taskAssignmentBlocker } from '../src/services/project-plan.ts'
import { projectPlanPath, writeProjectPlanDocument } from '../src/services/project-plan-document.ts'
import { StageReminderService } from '../src/services/stage-reminders.ts'
import { createStore } from '../src/store.ts'

const roots: string[] = []
afterEach(() => { while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true }) })

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'ea-plan-'))
  roots.push(root)
  const store = createStore(root)
  const project = ProjectSchema.parse({
    id: 'proj_plan', name: '计划测试', goal: '验证计划', leadBotId: 'bot_lead',
    workspacePath: join(root, 'project'), status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  })
  store.createProject(project)
  const flow = BusinessFlowSchema.parse({
    id: 'flow_plan', name: '两阶段', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    graph: {
      nodes: [
        { id: 'n1', title: 'PRD', description: '', brief: '写 PRD', position: { x: 0, y: 0 }, outputs: [], acceptance: ['完整'], approval: false },
        { id: 'n2', title: '原型', description: '', brief: '做原型', position: { x: 1, y: 0 }, outputs: [], acceptance: ['可评审'], approval: false },
      ],
      edges: [{ id: 'e1', from: 'n1', to: 'n2' }],
    },
  })
  const task = (id: string, title: string, node: string, extra: Record<string, unknown> = {}) => store.createTask('proj_plan', TaskSchema.parse({
    id, projectId: 'proj_plan', title, brief: title, flowNodeId: node, status: 'ready', dependsOn: [], artifacts: [],
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...extra,
  }))
  const first = task('task_prd', 'PRD', 'n1')
  const second = task('task_proto', '原型', 'n2', { status: 'todo', dependsOn: ['task_prd'] })
  const plan = buildFlowPlan(store, project, flow, [first, second])
  return { store, project, plan, first, second }
}

describe('project execution plan', () => {
  it('blocks assignment until the plan is approved', () => {
    const { store, project, first } = setup()
    expect(taskAssignmentBlocker(store, project.id, first.id)).toContain('没有')
    approveProjectPlan(store, project.id)
    expect(taskAssignmentBlocker(store, project.id, first.id)).toBeUndefined()
  })

  it('builds a manual plan with stage dependencies', () => {
    const { store } = setup()
    const project = ProjectSchema.parse({ id: 'proj_manual', name: '手工计划', goal: '验证', leadBotId: 'bot_lead', workspacePath: '/tmp/manual-plan', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' })
    store.createProject(project)
    const first = store.createTask(project.id, TaskSchema.parse({ id: 'manual_1', projectId: project.id, title: '需求', brief: '拆分需求', status: 'ready', dependsOn: [], artifacts: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }))
    const second = store.createTask(project.id, TaskSchema.parse({ id: 'manual_2', projectId: project.id, title: '实现', brief: '实现需求', status: 'todo', dependsOn: [first.id], artifacts: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }))
    const plan = buildManualPlan(store, project, [
      { title: '需求', brief: '拆分需求', requiredCapabilities: ['产品'], deliverables: ['需求文档'], acceptance: ['完整'], dependsOn: [] },
      { title: '实现', brief: '实现需求', requiredCapabilities: ['工程'], deliverables: ['代码'], acceptance: ['可运行'], dependsOn: [0] },
    ], [first, second])
    expect(plan.stages).toHaveLength(2)
    expect(plan.stages[1]!.dependsOn).toEqual([plan.stages[0]!.id])
    expect(plan.stages[1]!.taskIds).toEqual([second.id])
  })

  it('projects a dated stage into the project calendar', () => {
    const { store, project, plan, first } = setup()
    store.setProjectPlan({ ...plan, stages: plan.stages.map(stage => stage.id === plan.stages[0]!.id ? { ...stage, acceptanceDate: '2026-04-01' } : stage) })
    approveProjectPlan(store, project.id)
    const events = store.listCalendarEvents({ projectId: project.id })
    expect(events.some(event => event.planId === plan.id && event.stageId === plan.stages[0]!.id && event.role === 'stage_acceptance' && event.date === '2026-04-01')).toBe(true)
    expect(first.id).toBe(plan.stages[0]!.taskIds[0])
  })

  it('sends one reminder before a stage acceptance date', async () => {
    const { store, project, plan } = setup()
    const date = new Date()
    date.setDate(date.getDate() + 3)
    const acceptanceDate = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0')
    const dated = store.setProjectPlan({
      ...plan,
      status: 'approved',
      stages: plan.stages.map(stage => stage.id === plan.stages[0]!.id ? { ...stage, acceptanceDate } : stage),
    })
    const sent: string[] = []
    const reminders = new StageReminderService({
      store,
      orchestrator: { notifyLead: async (_project: unknown, text: string) => { sent.push(text) } } as never,
      imDelivery: { deliverRoutine: async () => true },
    })
    await reminders.check()
    await reminders.check()
    expect(sent).toHaveLength(1)
    expect(store.listStageReminders().some(item => item.projectId === project.id && item.stageId === dated.stages[0]!.id)).toBe(true)
  })

  it('writes a durable Markdown plan into the project workspace', () => {
    const { store, project, plan, first } = setup()
    approveProjectPlan(store, project.id)
    const path = writeProjectPlanDocument(project, plan, [first])
    expect(path).toBe(projectPlanPath(project))
    const document = readFileSync(path, 'utf8')
    expect(document).toContain('## 需求基线')
    expect(document).toContain('PRD')
    expect(document).toContain('原型')
  })


  it('runs the full stage chain with user stages and a final gate', async () => {
    const { store, project, plan, first, second } = setup()
    const gate = store.createTask(project.id, TaskSchema.parse({
      id: 'task_gate', projectId: project.id, title: '最终验收', brief: '交付验收', kind: 'gate',
      status: 'todo', dependsOn: [second.id], artifacts: [],
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }))
    const withGate = store.setProjectPlan({
      ...plan,
      status: 'approved',
      stages: plan.stages.map((stage, index) => ({
        ...stage,
        // Stages 1-2 are lead-owned; the final gate stage is user-owned.
        acceptanceBy: (index === 1 ? 'user' : 'lead') as 'user' | 'lead',
      })).concat([{
        id: 'ps_final', title: '交付验收', order: 2, taskIds: [gate.id],
        dependsOn: [plan.stages[1]!.id], requiredCapabilities: [], deliverables: ['最终交付物'],
        acceptance: ['全部节点完成'], acceptanceBy: 'user', reportRequired: true, status: 'planned',
      }]),
    })
    store.updateTask(project.id, first.id, { status: 'done' })
    refreshProjectPlan(store, project.id)
    // Stage 1 is lead-owned and can be accepted by the lead.
    acceptProjectStage(store, project.id, withGate.stages[0]!.id, 'lead')
    // Stage 2 is user-owned: the lead cannot sign it.
    store.updateTask(project.id, second.id, { status: 'done' })
    refreshProjectPlan(store, project.id)
    expect(() => acceptProjectStage(store, project.id, withGate.stages[1]!.id, 'lead')).toThrow('用户')
    acceptProjectStage(store, project.id, withGate.stages[1]!.id, 'user')
    // The final gate stage cannot be accepted by the lead before the user does.
    const planNow = store.getProjectPlan(project.id)!
    expect(planNow.stages.at(-1)?.acceptanceBy).toBe('user')
    expect(() => acceptProjectStage(store, project.id, 'ps_final', 'lead')).toThrow('用户')
    store.updateTask(project.id, gate.id, { status: 'done' })
    const accepted = acceptProjectStage(store, project.id, 'ps_final', 'user')
    expect(accepted.stages.every(stage => stage.status === 'accepted')).toBe(true)
  })

  it('refuses a stage whose upstream stages are not accepted yet', () => {
    const { store, project, plan, first, second } = setup()
    const gate = store.createTask(project.id, TaskSchema.parse({
      id: 'task_gate_early', projectId: project.id, title: '最终验收', brief: '交付验收', kind: 'gate',
      status: 'todo', dependsOn: [second.id], artifacts: [],
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }))
    store.setProjectPlan({
      ...plan,
      status: 'approved',
      stages: plan.stages.map(stage => ({ ...stage, acceptanceBy: 'lead' as 'user' | 'lead' })).concat([{
        id: 'ps_final_early', title: '交付验收', order: 2, taskIds: [gate.id],
        dependsOn: [plan.stages[1]!.id], requiredCapabilities: [], deliverables: ['最终交付物'],
        acceptance: ['全部节点完成'], acceptanceBy: 'user', reportRequired: true, status: 'planned',
      }]),
    })
    // Every task of the final stage is done, but its upstream stage is not
    // accepted: the gate must not be signed off early.
    store.updateTask(project.id, gate.id, { status: 'done' })
    refreshProjectPlan(store, project.id)
    expect(() => acceptProjectStage(store, project.id, 'ps_final_early', 'user')).toThrow()
    expect(store.getProjectPlan(project.id)?.stages.at(-1)?.acceptedAt).toBeUndefined()
    // Accept in order: the same call then succeeds.
    store.updateTask(project.id, first.id, { status: 'done' })
    refreshProjectPlan(store, project.id)
    acceptProjectStage(store, project.id, plan.stages[0]!.id, 'lead')
    store.updateTask(project.id, second.id, { status: 'done' })
    refreshProjectPlan(store, project.id)
    acceptProjectStage(store, project.id, plan.stages[1]!.id, 'lead')
    expect(() => acceptProjectStage(store, project.id, 'ps_final_early', 'user')).not.toThrow()
  })

  it('refuses to re-approve the plan of a delivered project', () => {
    const { store, project } = setup()
    approveProjectPlan(store, project.id)
    store.updateProject(project.id, { status: 'completed' })
    expect(() => approveProjectPlan(store, project.id)).toThrow('项目已完成')
  })

  it('honours an explicit acceptance owner on a manual plan stage', () => {
    const { store } = setup()
    const project = ProjectSchema.parse({ id: 'proj_manual_owner', name: '手工计划', goal: '验证验收人', leadBotId: 'bot_lead', workspacePath: '/tmp/manual-owner', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' })
    store.createProject(project)
    const task = store.createTask(project.id, TaskSchema.parse({
      id: 'manual_owner_task', projectId: project.id, title: '需求', brief: '写需求', status: 'ready',
      dependsOn: [], artifacts: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }))
    const plan = buildManualPlan(store, project, [
      { title: '需求', brief: '写需求', requiredCapabilities: [], deliverables: ['d'], acceptance: ['a'], dependsOn: [], acceptanceBy: 'lead' },
      { title: '交付', brief: '交付', requiredCapabilities: [], deliverables: ['d'], acceptance: ['a'], dependsOn: [0] },
    ], [task])
    expect(plan.stages[0]?.acceptanceBy).toBe('lead')
    // Without an explicit owner the last stage still belongs to the user.
    expect(plan.stages[1]?.acceptanceBy).toBe('user')
  })

  it('defaults a three-stage manual plan to lead/user/user without an explicit owner', () => {
    const { store } = setup()
    const project = ProjectSchema.parse({ id: 'proj_manual_three', name: '三阶段', goal: '验证默认', leadBotId: 'bot_lead', workspacePath: '/tmp/manual-three', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' })
    store.createProject(project)
    const plan = buildManualPlan(store, project, [1, 2, 3].map((order) => ({
      title: '阶段' + order, brief: '说明', requiredCapabilities: [], deliverables: ['d'], acceptance: ['a'], dependsOn: [],
    })), [])
    expect(plan.stages.map(stage => stage.acceptanceBy)).toEqual(['lead', 'lead', 'user'])
  })

  it('types state failures so the API can answer 409 instead of 500', () => {
    const { store } = setup()
    expect(() => acceptProjectStage(store, 'proj_missing', 'ps_1')).toThrow(PlanStateError)
  })

  it('refuses to let one actor sign a stage owned by the other', () => {
    const { store, project, plan } = setup()
    approveProjectPlan(store, project.id)
    const userStage = plan.stages.find(stage => stage.acceptanceBy === 'user')
    const leadStage = plan.stages.find(stage => stage.acceptanceBy === 'lead')
    if (userStage !== undefined) expect(() => acceptProjectStage(store, project.id, userStage.id, 'lead')).toThrow('不能代签')
    if (leadStage !== undefined) expect(() => acceptProjectStage(store, project.id, leadStage.id, 'user')).toThrow('不需要用户操作')
  })

  it('requires stage acceptance before the next stage', () => {
    const { store, project, plan, first, second } = setup()
    approveProjectPlan(store, project.id)
    expect(taskAssignmentBlocker(store, project.id, second.id)).toContain('阶段')
    store.updateTask(project.id, first.id, { status: 'done' })
    refreshProjectPlan(store, project.id)
    const awaiting = store.getProjectPlan(project.id)
    expect(awaiting?.stages[0]?.status).toBe('awaiting_acceptance')
    acceptProjectStage(store, project.id, plan.stages[0]!.id, 'lead')
    expect(taskAssignmentBlocker(store, project.id, second.id)).toBeUndefined()
  })
})
