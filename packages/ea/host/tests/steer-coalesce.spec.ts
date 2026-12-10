/**
 * Steer coalescing batches rapid corrections into one worker message.
 *
 * Two directives sent inside the window must not produce two turns: the worker
 * would otherwise answer the first and skip the second.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProjectSchema, TaskSchema } from '@ea/shared'
import { AgentOrchestrator } from '../src/services/agents.ts'
import { createStore, type EnterpriseStore } from '../src/store.ts'

const roots: string[] = []

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
  vi.useRealTimers()
})

function setup(): {
  store: EnterpriseStore
  orchestrator: AgentOrchestrator
  delivered: string[]
} {
  const root = mkdtempSync(join(tmpdir(), 'ea-steer-'))
  roots.push(root)
  const store = createStore(root)
  const delivered: string[] = []
  const ctx = { on: () => {}, get: () => undefined }
  const orchestrator = new AgentOrchestrator({
    ctx: ctx as never,
    store,
    memory: {} as never,
    log: () => {},
  })
  // The worker session is a recorder: steering must batch before it is called.
  Object.assign(orchestrator as unknown as Record<string, unknown>, {
    ensureWorkerSession: async () => ({
      sessionId: 'session-worker',
      agent: { steer: (message: { content: Array<{ text: string }> }) => { delivered.push(message.content[0]?.text ?? '') } },
    }),
  })
  return { store, orchestrator, delivered }
}

describe('steer coalescing', () => {
  beforeEach(() => { vi.useFakeTimers() })

  it('delivers two rapid directives as one worker message', async () => {
    const { store, orchestrator, delivered } = setup()
    const project = ProjectSchema.parse({
      id: 'proj_steer', name: '纠偏', goal: '验证', leadBotId: 'bot_lead',
      workspacePath: '/tmp/steer', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    })
    store.createProject(project)
    const worker = store.createBot({
      id: 'bot_worker', name: '执行工程师', kind: 'worker', role: '实现', enabled: true,
      persona: '你是执行工程师。',
      model: { provider: 'deepseek-official', model: 'deepseek-flash' },
      toolPolicy: { allow: '*', deny: [] },
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    } as never)
    const task = store.createTask(project.id, TaskSchema.parse({
      id: 'task_steer', projectId: project.id, title: '实现', brief: '实现',
      status: 'running', assigneeBotId: worker.id, dependsOn: [], artifacts: [],
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }))

    expect(await orchestrator.steerTask(project, task, '第一条：把标题改成大写', 'user')).toBe(true)
    expect(await orchestrator.steerTask(project, task, '第二条：副标题保持原样', 'user')).toBe(true)
    expect(delivered).toEqual([])

    await vi.advanceTimersByTimeAsync(6_000)
    expect(delivered.length).toBe(1)
    expect(delivered[0]).toContain('第一条')
    expect(delivered[0]).toContain('第二条')
  })
})
