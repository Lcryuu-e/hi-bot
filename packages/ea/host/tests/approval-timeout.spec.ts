/** Undecided approvals escalate on a timer, exactly once. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Approval } from '@ea/shared'
import { createStore } from '../src/store.ts'
import { ApprovalService } from '../src/services/approvals.ts'

const roots: string[] = []

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

function setup(): { service: ApprovalService; expired: Approval[] } {
  const root = mkdtempSync(join(tmpdir(), 'ea-approval-'))
  roots.push(root)
  const store = createStore(root)
  const expired: Approval[] = []
  const service = new ApprovalService({
    store,
    audit: { append: () => undefined } as never,
    onExpired: (approval) => { expired.push(approval) },
  })
  return { service, expired }
}

describe('approval timeout', () => {
  it('escalates one pending approval once it waits ten minutes', () => {
    const { service, expired } = setup()
    const approval = service.create({ projectId: 'p1', action: 'fs.write', risk: 'high' })
    service.sweepExpired(Date.now() + 5 * 60_000)
    expect(expired).toEqual([])
    service.sweepExpired(Date.now() + 11 * 60_000)
    expect(expired.map(item => item.id)).toEqual([approval.id])
    service.sweepExpired(Date.now() + 12 * 60_000)
    expect(expired).toHaveLength(1)
  })

  it('ignores an approval that was already decided', async () => {
    const { service, expired } = setup()
    const approval = service.create({ projectId: 'p1', action: 'fs.write' })
    await service.decide(approval.id, { decision: 'approved', decidedBy: 'local-user' })
    service.sweepExpired(Date.now() + 11 * 60_000)
    expect(expired).toEqual([])
  })
})
