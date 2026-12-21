/**
 * IM binding scope and uniqueness: project chats may only point at a project
 * lead, while Worker personal chats are allowed and task sessions are not.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createStore, nowIso } from '../src/store.ts'
import { ImBindingError, ImBindingService } from '../src/services/im-bindings.ts'
import { addTestWorker } from './fixtures.ts'

const roots: string[] = []
afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'ea-im-binding-'))
  roots.push(root)
  const store = createStore(root)
  const lead = store.getLeadBot()!
  const worker = addTestWorker(store, 'bot_test_worker', '测试工作 Bot')
  const now = nowIso()
  store.setSessionLink({ sessionId: 'session-lead', botId: lead.id, kind: 'lead', projectId: 'proj_1', createdAt: now })
  store.setSessionLink({ sessionId: 'session-worker-personal', botId: worker.id, kind: 'personal', createdAt: now })
  store.setSessionLink({ sessionId: 'session-worker-task', botId: worker.id, kind: 'worker', projectId: 'proj_1', taskId: 'task_1', createdAt: now })
  return { store, lead, worker, service: new ImBindingService({ store }) }
}

describe('ImBindingService', () => {
  it('allows Worker personal and lead project bindings', () => {
    const { lead, worker, service } = setup()
    const personal = service.create({ botId: worker.id, channel: 'feishu', imBotId: 'im-worker', sessionId: 'session-worker-personal', scope: 'personal' })
    const project = service.create({ botId: lead.id, channel: 'dingtalk', imBotId: 'im-lead', sessionId: 'session-lead', scope: 'project' })
    expect(personal.botId).toBe(worker.id)
    expect(project.scope).toBe('project')
  })

  it('rejects project scope on Worker personal and task sessions', () => {
    const { lead, worker, service } = setup()
    expect(() => service.create({ botId: worker.id, channel: 'feishu', imBotId: 'im-worker', sessionId: 'session-worker-personal', scope: 'project' })).toThrow(ImBindingError)
    expect(() => service.create({ botId: worker.id, channel: 'feishu', imBotId: 'im-task', sessionId: 'session-worker-task', scope: 'personal' })).toThrow(ImBindingError)
    expect(() => service.create({ botId: lead.id, channel: 'feishu', imBotId: 'im-task', sessionId: 'session-worker-task', scope: 'project' })).toThrow(ImBindingError)
  })

  it('allows one binding per channel per Bot, but different Bots may share a channel', () => {
    const { lead, worker, service } = setup()
    service.create({ botId: worker.id, channel: 'feishu', imBotId: 'im-a', conversationKey: 'p2p:one', sessionId: 'session-worker-personal', scope: 'personal' })
    expect(() => service.create({ botId: worker.id, channel: 'feishu', imBotId: 'im-b', conversationKey: 'p2p:two', sessionId: 'session-worker-personal', scope: 'personal' })).toThrow(/已绑定此渠道/)
    const dingtalk = service.create({ botId: worker.id, channel: 'dingtalk', imBotId: 'im-a', conversationKey: 'p2p:one', sessionId: 'session-worker-personal', scope: 'personal' })
    expect(dingtalk.channel).toBe('dingtalk')
    const leadBinding = service.create({ botId: lead.id, channel: 'feishu', imBotId: 'im-c', conversationKey: 'p2p:three', sessionId: 'session-lead', scope: 'project' })
    expect(leadBinding.botId).toBe(lead.id)
  })
})
