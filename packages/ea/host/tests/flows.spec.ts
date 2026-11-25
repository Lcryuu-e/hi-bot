/**
 * Business flows: graph validation, CRUD with optimistic versions, and
 * instantiation into task dependencies.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { analyzeFlowGraph, buildFlowTaskBrief, type BusinessFlow, type FlowNode } from '@ea/shared'
import { createStore } from '../src/store.ts'
import { AuditService } from '../src/services/memory.ts'
import { FlowError, FlowService } from '../src/services/flows.ts'
import { TaskService } from '../src/services/tasks.ts'

const roots: string[] = []

function bench(): { store: ReturnType<typeof createStore>; flows: FlowService; audit: AuditService; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'ea-flows-'))
  roots.push(root)
  const store = createStore(root)
  const audit = new AuditService(store)
  return { store, flows: new FlowService({ store, audit }), audit, root }
}

function node(id: string, title: string): FlowNode {
  return { id, title, brief: '做事', outputs: [], acceptance: [], approval: false, position: { x: 0, y: 0 } }
}

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('flow graph helpers', () => {
  it('orders nodes topologically and reports cycles', () => {
    const graph = { nodes: [node('a', 'A'), node('b', 'B'), node('c', 'C')], edges: [
      { id: 'e1', from: 'a', to: 'b' },
      { id: 'e2', from: 'b', to: 'c' },
    ] }
    expect(analyzeFlowGraph(graph).order.map(item => item.id)).toEqual(['a', 'b', 'c'])
    expect(analyzeFlowGraph({ ...graph, edges: [...graph.edges, { id: 'e3', from: 'c', to: 'a' }] }).cycle).toBe(true)
  })

  it('composes the task brief from the document policy, outputs and acceptance', () => {
    const brief = buildFlowTaskBrief(
      { docPolicy: '统一放 artifacts/' },
      {
        ...node('a', '需求澄清'),
        outputs: [{ id: 'o1', title: '需求确认单', format: 'markdown', required: true, spec: '含验收标准' }],
        acceptance: ['客户确认'],
      },
    )
    expect(brief).toContain('文档通用规范')
    expect(brief).toContain('需求确认单')
    expect(brief).toContain('客户确认')
  })
})

describe('flow service', () => {
  it('seeds built-in flows and rejects a cycle', () => {
    const { flows } = bench()
    expect(flows.list().length).toBeGreaterThanOrEqual(3)
    expect(() => flows.create({
      name: '环',
      graph: {
        nodes: [node('a', 'A'), node('b', 'B')],
        edges: [
          { id: 'e1', from: 'a', to: 'b' },
          { id: 'e2', from: 'b', to: 'a' },
        ],
      },
    })).toThrow(FlowError)
  })

  it('requires a node and assigns version 1', () => {
    const { flows } = bench()
    expect(() => flows.create({ name: '空' })).toThrow(/至少需要一个节点/)
    const created = flows.create({ name: '测试流程', graph: { nodes: [node('a', 'A')], edges: [] } })
    expect(created.version).toBe(1)
  })

  it('bumps the version and rejects a stale write', () => {
    const { flows } = bench()
    const created = flows.create({ name: '测试流程', graph: { nodes: [node('a', 'A')], edges: [] } })
    const updated = flows.update(created.id, { version: created.version, name: '改名' })
    expect(updated.version).toBe(2)
    expect(updated.name).toBe('改名')
    expect(() => flows.update(created.id, { version: created.version, name: '旧写入' })).toThrow(/已被修改/)
  })

  it('deletes a flow', () => {
    const { flows } = bench()
    const created = flows.create({ name: '临时', graph: { nodes: [node('a', 'A')], edges: [] } })
    flows.remove(created.id)
    expect(flows.get(created.id)).toBeUndefined()
  })
})

describe('flow instantiation', () => {
  it('creates tasks in dependency order with flowNodeId and docs in the brief', () => {
    const { store, flows } = bench()
    const flow = flows.create({
      name: '交付',
      docPolicy: '文档放 artifacts/',
      graph: {
        nodes: [
          { ...node('a', '第一步'), outputs: [{ id: 'o1', title: '需求单', format: 'markdown', required: true, spec: '含目标' }], acceptance: ['确认'] },
          node('b', '第二步'),
        ],
        edges: [{ id: 'e1', from: 'a', to: 'b' }],
      },
    })
    const project = store.createProject({
      id: 'proj_test',
      name: '测试项目',
      goal: '目标',
      scope: '',
      successCriteria: [],
      status: 'active',
      leadBotId: store.getLeadBot()!.id,
      memberBotIds: [],
      workspacePath: join(store.paths.root, 'projects', 'proj_test'),
      ontologyDomain: 'project-delivery',
      createdBy: 'user',
      summaries: { taskCount: 0, doneCount: 0, openApprovals: 0 },
    })
    const audit = new AuditService(store)
    const tasks = new TaskService({ store, orchestrator: {} as never, feedback: {} as never, audit })
    const created = tasks.instantiateFlow(project, flow as BusinessFlow)
    expect(created.map(task => task.title)).toEqual(['第一步', '第二步', '交付 · 交付验收'])
    expect(created[0]!.flowNodeId).toBe('a')
    expect(created[0]!.status).toBe('ready')
    expect(created[1]!.status).toBe('todo')
    expect(created[1]!.dependsOn).toEqual([created[0]!.id])
    expect(created[2]!.kind).toBe('gate')
    expect(created[2]!.dependsOn).toEqual([created[1]!.id])
    expect(created[0]!.brief).toContain('需求单')
  })
})
