/**
 * Workspace defaults: seeded baseline, deep-merge patches, clamping and audit.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createStore } from '../src/store.ts'
import { AuditService } from '../src/services/memory.ts'
import { DefaultsService } from '../src/services/defaults.ts'

const roots: string[] = []

function service(): { store: ReturnType<typeof createStore>; defaults: DefaultsService; audit: AuditService; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'ea-defaults-'))
  roots.push(root)
  const store = createStore(root)
  const audit = new AuditService(store)
  return { store, defaults: new DefaultsService({ store, audit }), audit, root }
}

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('workspace defaults', () => {
  it('writes the packaged baseline on first use', () => {
    const { defaults, root } = service()
    const value = defaults.get()
    expect(value.version).toBe(1)
    expect(value.approval.minRiskForApproval).toBe('medium')
    expect(value.router.maxActiveTasksPerProject).toBe(8)
    expect(value.router.autoReplan).toBe(true)
    expect(value.router.maxAutoReassign).toBe(1)
    expect(JSON.parse(readFileSync(join(root, 'defaults.json'), 'utf8'))).toMatchObject({ version: 1 })
  })

  it('deep-merges a patch and keeps untouched groups', () => {
    const { defaults } = service()
    const next = defaults.update({ memory: { scratchTtlHours: 8 }, tasks: { maxRework: 5 }, router: { staleMs: 900_000 } })
    expect(next.memory.scratchTtlHours).toBe(8)
    expect(next.memory.profileMaxBytes).toBe(8192)
    expect(next.tasks.maxRework).toBe(5)
    expect(next.router.staleMs).toBe(900_000)
    expect(next.approval.minRiskForApproval).toBe('medium')
  })

  it('rejects out-of-range values and audits accepted writes', () => {
    const { defaults, audit } = service()
    expect(() => defaults.update({ delegation: { maxActivePerParent: 99 } })).toThrow()
    const next = defaults.update({ delegation: { maxActivePerParent: 6 } })
    expect(next.delegation.maxActivePerParent).toBe(6)
    const rows = audit.list(10)
    expect(rows.some(row => row.action === 'settings.defaults.update')).toBe(true)
  })
})
