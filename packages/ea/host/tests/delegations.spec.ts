/**
 * Session-level delegation store and service behavior.
 *
 * The orchestrator is replaced with a recorder: these specs cover the product
 * contract (scope, limits, handoffs, completion notices) without booting DSH
 * agents.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createStore, nowIso, type EnterpriseStore } from '../src/store.ts'
import { DelegationError, DelegationsService, type DelegationOrchestrator } from '../src/services/delegations.ts'
import type { EaHandoffData } from '../src/handoff.ts'
import { addTestWorker } from './fixtures.ts'

const roots: string[] = []

function tempStore(): EnterpriseStore {
  const root = mkdtempSync(join(tmpdir(), 'ea-deleg-'))
  roots.push(root)
  const store = createStore(root)
  addTestWorker(store, 'bot_researcher', '研究员')
  addTestWorker(store, 'bot_engineer', '执行工程师')
  return store
}

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

interface Recorder {
  handoffs: Array<{ sessionId: string; payload: Omit<EaHandoffData, 'at'> & { at?: string } }>
  messages: Array<{ sessionId: string; text: string; sourceKind: string; wake: boolean }>
  cancelled: string[]
  created: Array<{ parentSessionId: string; botId: string; title: string }>
}

function recorder(childPrefix = 'child'): { orchestrator: DelegationOrchestrator; rec: Recorder } {
  const rec: Recorder = { handoffs: [], messages: [], cancelled: [], created: [] }
  let sequence = 0
  const orchestrator = {
    createDelegatedSession: async (params: { parentSessionId: string; bot: { id: string }; title: string }) => {
      sequence += 1
      rec.created.push({ parentSessionId: params.parentSessionId, botId: params.bot.id, title: params.title })
      return { sessionId: `${childPrefix}-${sequence}`, agent: {} }
    },
    resumeDelegatedSession: async () => ({}),
    recordSessionHandoff: async (sessionId: string, payload: Omit<EaHandoffData, 'at'> & { at?: string }) => {
      rec.handoffs.push({ sessionId, payload })
    },
    deliverSessionMessage: (sessionId: string, text: string, sourceKind: string, _extra?: Record<string, unknown>, wake = true) => {
      rec.messages.push({ sessionId, text, sourceKind, wake })
      return true
    },
    // A real child settles later; these specs assert the dispatch contract
    // before the idle watch can fail the delegation.
    whenSessionIdle: () => new Promise<boolean>(() => {}),
    cancelSession: (sessionId: string) => {
      rec.cancelled.push(sessionId)
      return true
    },
  }
  return { orchestrator, rec }
}

async function approvePlan(service: DelegationsService, delegationId: string, botId = 'bot_researcher'): Promise<void> {
  await service.submitPlan(delegationId, {
    understanding: '按任务书完成', inputs: [], outputs: [], steps: ['执行'], assumptions: [],
    risks: [], outOfScope: [], acceptanceMapping: [], driftFlags: [], questions: [],
  }, botId)
  await service.reviewPlan(delegationId, { decision: 'approved', feedback: '' }, 'bot_lead')
}

function parent(store: EnterpriseStore, kind: 'lead' | 'personal' | 'worker' = 'personal'): string {
  const sessionId = 'session-parent'
  store.setSessionLink({
    sessionId,
    botId: kind === 'worker' ? 'bot_researcher' : 'bot_lead',
    kind,
    createdAt: nowIso(),
  })
  return sessionId
}

describe('delegation store', () => {
  it('folds the append-only log after a restart', () => {
    const store = tempStore()
    const at = nowIso()
    store.setDelegation({
      id: 'deleg_1',
      parentSessionId: 'session-a',
      childSessionId: 'child-1',
      botId: 'bot_researcher',
      title: '查资料',
      brief: '查 X',
      status: 'running',
      artifacts: [],
      createdAt: at,
      updatedAt: at,
    })
    store.updateDelegation('deleg_1', { status: 'done', summary: '完成' })

    const reopened = createStore(store.paths.root)
    const found = reopened.getDelegation('deleg_1')
    expect(found?.status).toBe('done')
    expect(found?.summary).toBe('完成')
    expect(reopened.listDelegations({ parentSessionId: 'session-a' })).toHaveLength(1)
  })
})

describe('delegation service', () => {
  it('dispatches a child session and records the parent handoff', async () => {
    const store = tempStore()
    const { orchestrator, rec } = recorder()
    const service = new DelegationsService({ store, orchestrator })
    const parentSessionId = parent(store)

    const result = await service.dispatch({ parentSessionId, botId: 'bot_researcher', title: '查资料', brief: '查 X 并给结论' })

    expect(result.childSessionId).toBe('child-1')
    expect(rec.created).toEqual([{ parentSessionId, botId: 'bot_researcher', title: '查资料' }])
    expect(rec.messages[0]?.sessionId).toBe('child-1')
    expect(rec.messages[0]?.sourceKind).toBe('ea-delegation')
    expect(rec.handoffs[0]?.sessionId).toBe(parentSessionId)
    expect(rec.handoffs[0]?.payload.kind).toBe('dispatch')
    expect(store.getDelegation(result.delegationId)?.status).toBe('planning')
  })

  it('keeps a delegation in planning until its task plan is approved', async () => {
    const store = tempStore()
    const { orchestrator } = recorder()
    const service = new DelegationsService({ store, orchestrator })
    const parentSessionId = parent(store)
    const { childSessionId, delegationId } = await service.dispatch({ parentSessionId, botId: 'bot_researcher', title: '查资料', brief: '查 X' })

    await expect(service.complete(childSessionId, { summary: '提前完成' })).rejects.toMatchObject({ code: 'E_PLAN_REQUIRED' })
    await approvePlan(service, delegationId)
    expect(store.getDelegation(delegationId)?.status).toBe('running')
  })

  it('gives the child a grace window before the idle watch can fail it', async () => {
    const store = tempStore()
    const { orchestrator } = recorder()
    let idleCalls = 0
    const watched = {
      ...orchestrator,
      whenSessionIdle: async () => { idleCalls += 1; return false },
    }
    const service = new DelegationsService({ store, orchestrator: watched as never })
    const parentSessionId = parent(store)
    const { delegationId } = await service.dispatch({ parentSessionId, botId: 'bot_researcher', title: '计划后继续', brief: '做一件事' })
    await approvePlan(service, delegationId)
    await new Promise(resolve => setTimeout(resolve, 2_400))
    expect(store.getDelegation(delegationId)?.status).toBe('running')
    expect(idleCalls).toBeGreaterThan(0)
  })

  it('edits the intent only while planning', async () => {
    const store = tempStore()
    const { orchestrator } = recorder()
    const service = new DelegationsService({ store, orchestrator })
    const parentSessionId = parent(store)
    const { delegationId } = await service.dispatch({ parentSessionId, botId: 'bot_researcher', title: '查资料', brief: '查 X', intent: { goal: '查 X', deliverable: '摘要', scope: '', nonGoals: [], assumptions: [], constraints: [] } })

    const updated = service.updateIntent(delegationId, { scope: '只查公开资料' })
    expect(updated.intent?.scope).toBe('只查公开资料')
    await approvePlan(service, delegationId)
    expect(() => service.updateIntent(delegationId, { scope: '改范围' })).toThrow('不能再改 Intent')
  })

  it('merges dispatch and plan milestones into a timeline', async () => {
    const store = tempStore()
    const { orchestrator } = recorder()
    const service = new DelegationsService({ store, orchestrator })
    const parentSessionId = parent(store)
    const { delegationId } = await service.dispatch({ parentSessionId, botId: 'bot_researcher', title: '查资料', brief: '查 X' })
    await approvePlan(service, delegationId)
    const entries = service.timeline(parentSessionId)
    expect(entries.some(entry => entry.label === '已派出')).toBe(true)
    expect(entries.some(entry => entry.label === '提交任务计划')).toBe(true)
    expect(entries.some(entry => entry.label === '计划已批准')).toBe(true)
  })

  it('delivers a completion report and notifies the parent', async () => {
    const store = tempStore()
    const { orchestrator, rec } = recorder()
    let deliveredId = ''
    const imDelivery = { deliverDelegation: async (delegation: { id: string }) => { deliveredId = delegation.id; return { delivered: false } } }
    const service = new DelegationsService({ store, orchestrator, imDelivery })
    const parentSessionId = parent(store)
    const { childSessionId, delegationId } = await service.dispatch({ parentSessionId, botId: 'bot_researcher', title: '查资料', brief: '查 X' })
    await approvePlan(service, delegationId)

    const reportPath = join(store.paths.botWorkspacesDir, 'bot_researcher', 'report.md')
    mkdirSync(join(store.paths.botWorkspacesDir, 'bot_researcher'), { recursive: true })
    writeFileSync(reportPath, 'report')
    const updated = await service.complete(childSessionId, {
      summary: '结论是 Y',
      artifacts: [{ name: 'report.md', path: reportPath }],
    })

    expect(updated?.status).toBe('done')
    const delivered = rec.handoffs.find(item => item.payload.kind === 'delivered')
    expect(delivered?.payload.summary).toBe('结论是 Y')
    expect(delivered?.payload.artifacts?.[0]?.name).toBe('report.md')
    await new Promise(resolve => setTimeout(resolve, 3_200))
    expect(rec.messages.some(item => item.sourceKind === 'ea-delegation-result' && item.sessionId === parentSessionId)).toBe(true)
    expect(store.getDelegation(delegationId)?.status).toBe('done')
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(deliveredId).toBe(delegationId)
  })

  it('reopens a completed delegation in its original child session', async () => {
    const store = tempStore()
    const { orchestrator, rec } = recorder()
    const service = new DelegationsService({ store, orchestrator })
    const parentSessionId = parent(store)
    const { childSessionId, delegationId } = await service.dispatch({ parentSessionId, botId: 'bot_researcher', title: '写文档', brief: '写初稿' })
    await approvePlan(service, delegationId)
    const docPath = join(store.paths.botWorkspacesDir, 'bot_researcher', 'doc.md')
    mkdirSync(join(store.paths.botWorkspacesDir, 'bot_researcher'), { recursive: true })
    writeFileSync(docPath, 'draft')
    await service.complete(childSessionId, { summary: '初稿', artifacts: [{ name: 'doc.md', path: docPath }] })

    const revised = await service.revise(delegationId, { message: '第二段改短', acceptance: ['内容准确'] })

    expect(revised.status).toBe('running')
    expect(revised.childSessionId).toBe(childSessionId)
    expect(revised.reworkCount).toBe(1)
    expect(revised.acceptance).toEqual(['内容准确'])
    expect(revised.artifacts[0]?.name).toBe('doc.md')
    const message = rec.messages.find(item => item.sourceKind === 'ea-delegation-revise')
    expect(message?.sessionId).toBe(childSessionId)
    expect(message?.text).toContain('第二段改短')
  })

  it('holds an accepted delegation in review and accepts it', async () => {
    const store = tempStore()
    const { orchestrator } = recorder()
    const service = new DelegationsService({ store, orchestrator })
    const parentSessionId = parent(store)
    const { childSessionId, delegationId } = await service.dispatch({
      parentSessionId,
      botId: 'bot_researcher',
      title: '查资料',
      brief: '查 X',
      acceptance: ['结论有来源'],
    })

    await approvePlan(service, delegationId)
    const delivered = await service.complete(childSessionId, { summary: '结论是 Y' })
    expect(delivered?.status).toBe('review')
    expect(delivered?.reviewState).toBe('pending')

    const accepted = await service.review(delegationId, { decision: 'accepted', summary: '来源完整' })
    expect(accepted.status).toBe('done')
    expect(accepted.reviewState).toBe('accepted')
    expect(accepted.review?.summary).toBe('来源完整')
  })

  it('cancels the child session and marks the delegation', async () => {
    const store = tempStore()
    const { orchestrator, rec } = recorder()
    const service = new DelegationsService({ store, orchestrator })
    const parentSessionId = parent(store)
    const { delegationId, childSessionId } = await service.dispatch({ parentSessionId, botId: 'bot_researcher', title: '查资料', brief: '查 X' })

    const updated = await service.cancel(delegationId, '不需要了')

    expect(updated.status).toBe('cancelled')
    expect(rec.cancelled).toContain(childSessionId)
  })

  it('rejects worker parents, self dispatch, and over-limit parents', async () => {
    const store = tempStore()
    const { orchestrator } = recorder()
    const service = new DelegationsService({ store, orchestrator })

    const workerParent = parent(store, 'worker')
    await expect(service.dispatch({ parentSessionId: workerParent, botId: 'bot_researcher', title: 't', brief: 'b' }))
      .rejects.toMatchObject({ code: 'E_SCOPE' })

    const personal = parent(store)
    await expect(service.dispatch({ parentSessionId: personal, botId: 'bot_lead', title: 't', brief: 'b' }))
      .rejects.toMatchObject({ code: 'E_SELF_DISPATCH' })
  })

  it('caps concurrent delegations per parent', async () => {
    const store = tempStore()
    const { orchestrator } = recorder()
    const service = new DelegationsService({ store, orchestrator, maxActivePerParent: 1 })
    const parentSessionId = parent(store)
    await service.dispatch({ parentSessionId, botId: 'bot_researcher', title: '一', brief: 'a' })
    await expect(service.dispatch({ parentSessionId, botId: 'bot_engineer', title: '二', brief: 'b' }))
      .rejects.toBeInstanceOf(DelegationError)
  })
})
