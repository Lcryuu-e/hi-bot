/**
 * Project intent gate: proposals are session-owned, single-use, and required
 * before a project can be created through the model-facing tool.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createStore, type EnterpriseStore } from '../src/store.ts'
import { ProjectProposalError, ProjectProposalService } from '../src/services/project-proposals.ts'

const roots: string[] = []

function tempStore(): EnterpriseStore {
  const root = mkdtempSync(join(tmpdir(), 'ea-prop-'))
  roots.push(root)
  return createStore(root)
}

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('project proposals', () => {
  it('proposes and consumes exactly once for the owning Session', () => {
    const store = tempStore()
    const service = new ProjectProposalService({ store })
    const proposal = service.propose({ sessionId: 'session-a', name: '竞品评测', goal: '输出对照表' })

    const accepted = service.consume('session-a', proposal.id)
    expect(accepted.status).toBe('accepted')
    expect(accepted.name).toBe('竞品评测')

    expect(() => service.consume('session-a', proposal.id)).toThrowError(ProjectProposalError)
    const reopened = createStore(store.paths.root)
    expect(reopened.getProposal(proposal.id)?.status).toBe('accepted')
  })

  it('rejects another Session and unknown proposals', () => {
    const store = tempStore()
    const service = new ProjectProposalService({ store })
    const proposal = service.propose({ sessionId: 'session-a', name: 'A', goal: 'B' })
    expect(() => service.consume('session-b', proposal.id)).toThrowError(/不属于当前会话/)
    expect(() => service.consume('session-a', 'prop_missing')).toThrowError(/找不到该立项建议/)
  })

  it('declines only the owning Session', () => {
    const store = tempStore()
    const service = new ProjectProposalService({ store })
    const proposal = service.propose({ sessionId: 'session-a', name: 'A', goal: 'B' })
    expect(service.decline('session-b', proposal.id)).toBeUndefined()
    expect(service.decline('session-a', proposal.id)?.status).toBe('declined')
    expect(service.list('session-a')[0]?.status).toBe('declined')
  })
})
