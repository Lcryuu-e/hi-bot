/**
 * Project execution plans and stage gates.
 *
 * A flow creates the plan skeleton; the plan stays pending until the user
 * approves it. Task assignment and stage transitions consult this record.
 * @module @deepseek-ai/dsh-ea-host/services/project-plan
 */
import {
  ProjectExecutionPlanSchema,
  ProjectPlanStageSchema,
  type BusinessFlow,
  type Project,
  type ProjectExecutionPlan,
  type ProjectPlanStage,
  type Task,
} from '@ea/shared'
import { existsSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'
import { writeProjectPlanDocument } from './project-plan-document.ts'
import { syncPlanCalendar } from './project-plan-calendar.ts'

/** A stage or plan request conflicts with the plan's current state. */
export class PlanStateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PlanStateError'
  }
}

function stageStatus(plan: ProjectExecutionPlan, stage: ProjectPlanStage, tasks: readonly Task[]): ProjectPlanStage['status'] {
  if (stage.acceptedAt !== undefined) return 'accepted'
  const own = stage.taskIds.map(id => tasks.find(task => task.id === id)).filter((task): task is Task => task !== undefined)
  // A finished stage still waits for its upstream stages: accepting it early
  // would skip the delivery order the plan approved.
  const dependenciesAccepted = stage.dependsOn.every(id => plan.stages.find(item => item.id === id)?.status === 'accepted')
  if (own.length > 0 && own.every(task => task.status === 'done') && dependenciesAccepted) return 'awaiting_acceptance'
  const gate = own.find(task => task.kind === 'gate')
  const work = own.filter(task => task.kind !== 'gate')
  if (stage.acceptanceBy === 'user' && gate?.status === 'ready' && work.every(task => task.status === 'done') && dependenciesAccepted) {
    return 'awaiting_acceptance'
  }
  if (own.some(task => task.status === 'running' || task.status === 'waiting_input')) return 'running'
  const dependencies = stage.dependsOn.map(id => plan.stages.find(item => item.id === id))
  if (dependencies.some(item => item === undefined || item.status !== 'accepted')) return 'planned'
  return plan.status === 'approved' ? 'ready' : 'planned'
}

/** Recompute stage availability from task completion and accepted predecessors. */
export function refreshProjectPlan(store: EnterpriseStore, projectId: string): ProjectExecutionPlan | undefined {
  const plan = store.getProjectPlan(projectId)
  if (plan === undefined) return undefined
  const tasks = store.listTasks(projectId)
  const nextStages = plan.stages.map(stage => ({
    ...stage,
    status: stageStatus(plan, stage, tasks),
  }))
  const changed = nextStages.some((stage, index) => stage.status !== plan.stages[index]?.status)
  if (!changed) return plan
  const saved = store.setProjectPlan({ ...plan, stages: nextStages, updatedAt: nowIso() })
  for (const [index, stage] of saved.stages.entries()) {
    const previous = plan.stages[index]
    if (stage.reportRequired && stage.status === 'awaiting_acceptance' && previous?.status !== 'awaiting_acceptance') {
      const own = stage.taskIds.map(id => tasks.find(task => task.id === id)).filter((task): task is Task => task !== undefined)
      const lines = own.map(task => '- ' + task.title + '：' + (task.result?.summary ?? '已完成') + (task.result?.artifacts?.length ? '（产物：' + task.result.artifacts.join('、') + '）' : ''))
      store.appendMessage({
        id: makeId('msg'),
        projectId,
        authorType: 'system',
        content: ['阶段「' + stage.title + '」已完成，等待验收。', ...lines].join('\n'),
        createdAt: nowIso(),
        updatedAt: nowIso(),
      })
    }
  }
  return saved
}

/** One manually planned stage supplied by the lead when no flow is used. */
export interface ManualPlanStage {
  title: string
  brief: string
  requiredCapabilities: string[]
  deliverables: string[]
  acceptance: string[]
  dependsOn: number[]
  /** Who signs this stage; defaults to the flow split (lead, last stage user). */
  acceptanceBy?: 'user' | 'lead'
}

/** Build a plan and stage skeleton from the lead's own requirement breakdown. */
export function buildManualPlan(
  store: EnterpriseStore,
  project: Project,
  stages: readonly ManualPlanStage[],
  tasks: readonly Task[],
): ProjectExecutionPlan {
  const existing = store.getProjectPlan(project.id)
  if (existing !== undefined) return existing
  const stageIds = stages.map((_stage, index) => `ps_manual_${index + 1}`)
  const planStages: ProjectPlanStage[] = stages.map((stage, index) => ProjectPlanStageSchema.parse({
    id: stageIds[index],
    title: stage.title,
    order: index,
    taskIds: tasks[index] === undefined ? [] : [tasks[index].id],
    dependsOn: stage.dependsOn.map(item => stageIds[item]).filter((value): value is string => value !== undefined),
    requiredCapabilities: [...stage.requiredCapabilities],
    deliverables: [...stage.deliverables],
    acceptance: [...stage.acceptance],
    // Same split as a business flow unless the stage names its own owner.
    acceptanceBy: stage.acceptanceBy ?? (index === stages.length - 1 ? 'user' : 'lead'),
    reportRequired: true,
    status: 'planned',
  }))
  const at = nowIso()
  return store.setProjectPlan(ProjectExecutionPlanSchema.parse({
    id: makeId('plan'),
    projectId: project.id,
    version: 1,
    status: 'pending',
    baseline: {
      goal: project.goal,
      scope: project.scope,
      nonGoals: [],
      successCriteria: [...project.successCriteria],
      assumptions: ['由主 Bot 根据用户需求拆分，需确认阶段、验收与日期。'],
    },
    stages: planStages,
    createdAt: at,
    updatedAt: at,
    plannedByBotId: project.leadBotId,
  }))
}

/** Build the initial plan from a flow and its instantiated tasks. */
export function buildFlowPlan(store: EnterpriseStore, project: Project, flow: BusinessFlow, tasks: readonly Task[]): ProjectExecutionPlan {
  const existing = store.getProjectPlan(project.id)
  if (existing !== undefined) return existing
  const stageByNode = new Map<string, string>(flow.graph.nodes.map(node => [node.id, `ps_${node.id}`]))
  const stages: ProjectPlanStage[] = flow.graph.nodes.map((node, index) => {
    const id = stageByNode.get(node.id)!
    return ProjectPlanStageSchema.parse({
      id,
      title: node.title,
      order: index,
      flowNodeId: node.id,
      taskIds: tasks.filter(task => task.flowNodeId === node.id).map(task => task.id),
      dependsOn: flow.graph.edges
        .filter(edge => edge.to === node.id)
        .map(edge => stageByNode.get(edge.from))
        .filter((value): value is string => value !== undefined),
      deliverables: node.outputs.map(output => output.title),
      acceptance: [...node.acceptance],
      acceptanceBy: node.approval ? 'user' : 'lead',
      reportRequired: true,
      status: 'planned',
    })
  })
  const terminal = flow.graph.nodes.filter(node => !flow.graph.edges.some(edge => edge.from === node.id))
  const gate = tasks.find(task => task.kind === 'gate' && task.dependsOn.length > 0)
  if (gate !== undefined) {
    stages.push(ProjectPlanStageSchema.parse({
      id: 'ps_final',
      title: `${flow.name} · 交付验收`,
      order: stages.length,
      taskIds: [gate.id],
      dependsOn: terminal.map(node => stageByNode.get(node.id)).filter((value): value is string => value !== undefined),
      deliverables: ['最终交付物'],
      acceptance: ['所有流程节点已完成并验收', '所有节点产物齐全'],
      acceptanceBy: 'user',
      reportRequired: true,
      status: 'planned',
    }))
  }
  const at = nowIso()
  const plan = ProjectExecutionPlanSchema.parse({
    id: makeId('plan'),
    projectId: project.id,
    flowId: flow.id,
    flowVersion: flow.version,
    version: 1,
    status: 'pending',
    baseline: {
      goal: project.goal,
      scope: project.scope,
      nonGoals: [],
      successCriteria: [...project.successCriteria],
      assumptions: ['由业务流自动生成，需用户确认阶段、验收与日期。'],
    },
    stages,
    createdAt: at,
    updatedAt: at,
    plannedByBotId: project.leadBotId,
  })
  return store.setProjectPlan(plan)
}

/** Approve the plan and open root stages. */
export function approveProjectPlan(store: EnterpriseStore, projectId: string): ProjectExecutionPlan {
  const plan = store.getProjectPlan(projectId)
  if (plan === undefined) throw new PlanStateError('项目还没有执行计划。')
  // A delivered project has nothing left to approve; reopening it is an
  // explicit product action, not a side effect of confirming a plan.
  if (store.getProject(projectId)?.status === 'completed') throw new PlanStateError('项目已完成，计划不能再次确认；如需继续请先重新开启项目。')
  if (plan.status === 'approved') return refreshProjectPlan(store, projectId) ?? plan
  const at = nowIso()
  const approved = store.setProjectPlan({
    ...plan,
    status: 'approved',
    approvedAt: at,
    updatedAt: at,
    approvedBy: 'user',
  })
  const project = store.getProject(projectId)
  if (project !== undefined) writeProjectPlanDocument(project, approved, store.listTasks(projectId))
  const refreshed = refreshProjectPlan(store, projectId) ?? approved
  if (project !== undefined) syncPlanCalendar(store, project, refreshed)
  return refreshed
}

/** Accept one completed stage and release its dependants. */
export function acceptProjectStage(store: EnterpriseStore, projectId: string, stageId: string, actor = 'user'): ProjectExecutionPlan {
  const stored = store.getProjectPlan(projectId)
  if (stored === undefined) throw new PlanStateError('项目还没有执行计划。')
  if (stored.status !== 'approved') throw new PlanStateError('执行计划还没有确认。')
  // Recompute availability first: the caller may hold a stale snapshot, and a
  // stage that is not yet awaiting acceptance must not be signed off early.
  const plan = refreshProjectPlan(store, projectId) ?? stored
  const stage = plan.stages.find(item => item.id === stageId)
  if (stage === undefined) throw new PlanStateError('未知阶段。')
  if (stage.acceptanceBy === 'lead' && actor === 'user') throw new PlanStateError('该阶段由主 Bot 验收，不需要用户操作。')
  if (stage.acceptanceBy === 'user' && actor === 'lead') throw new PlanStateError('该阶段需要用户在项目执行计划中验收，主 Bot 不能代签。')
  if (stage.acceptedAt !== undefined) throw new PlanStateError('阶段「' + stage.title + '」已经验收。')
  const upstream = stage.dependsOn
    .map(id => plan.stages.find(item => item.id === id))
    .filter((item): item is ProjectPlanStage => item !== undefined)
  const blocked = upstream.filter(item => item.acceptedAt === undefined)
  if (blocked.length > 0) throw new PlanStateError('阶段「' + stage.title + '」的上游阶段尚未验收：' + blocked.map(item => item.title).join('、'))
  const tasks = store.listTasks(projectId)
  const own = stage.taskIds.map(id => tasks.find(task => task.id === id)).filter((task): task is Task => task !== undefined)
  if (own.length > 0 && !own.every(task => task.status === 'done')) throw new PlanStateError('阶段任务尚未全部完成。')
  const gate = own.find(task => task.kind === 'gate')
  if (gate !== undefined) {
    if (gate.status !== 'done') throw new PlanStateError('阶段「' + stage.title + '」的最终 Gate 尚未通过。')
    const gateArtifacts = [...(gate.result?.artifacts ?? []), ...gate.artifacts]
      .map(path => isAbsolute(path) ? path : resolve(gate.workspacePath ?? store.getProject(projectId)?.workspacePath ?? '', path))
    const missing = gateArtifacts.filter(path => !existsSync(path))
    if (missing.length > 0) throw new PlanStateError('阶段「' + stage.title + '」的 Gate 产物缺失：' + missing.join('、'))
  }
  if (stage.status !== 'awaiting_acceptance') throw new PlanStateError('阶段「' + stage.title + '」当前不可验收（' + stage.status + '）。')
  const at = nowIso()
  const next = store.setProjectPlan({
    ...plan,
    stages: plan.stages.map(item => item.id === stageId
      ? { ...item, status: 'accepted', acceptedAt: at, acceptedBy: actor }
      : item),
    updatedAt: at,
  })
  const project = store.getProject(projectId)
  if (project !== undefined) writeProjectPlanDocument(project, next, tasks)
  const refreshed = refreshProjectPlan(store, projectId) ?? next
  if (project !== undefined) syncPlanCalendar(store, project, refreshed)
  return refreshed
}

/** Find the stage containing one task. */
export function stageForTask(plan: ProjectExecutionPlan, taskId: string): ProjectPlanStage | undefined {
  return plan.stages.find(stage => stage.taskIds.includes(taskId))
}

/** Explain why a task may not be assigned yet, if it is gated. */
export function taskAssignmentBlocker(store: EnterpriseStore, projectId: string, taskId: string): string | undefined {
  const plan = store.getProjectPlan(projectId)
  if (plan === undefined) return undefined
  if (plan.status !== 'approved') return '项目执行计划还没有被用户确认，不能派发任务。'
  const stage = stageForTask(plan, taskId)
  if (stage !== undefined && stage.status !== 'ready' && stage.status !== 'running') {
    return `阶段「${stage.title}」尚未放行（当前 ${stage.status}）。请先完成并验收上一阶段。`
  }
  return undefined
}
