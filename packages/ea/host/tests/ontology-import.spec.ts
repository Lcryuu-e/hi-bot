/**
 * Ontology instance import: type and property validation, refs inside the same
 * batch, upsert semantics, and packaged-domain auto-publish.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createOntologyRuntime } from '../src/ontology/index.ts'

const roots: string[] = []
const ontologyRoot = join(process.cwd(), 'ontology', 'domains')

function runtime() {
  const root = mkdtempSync(join(tmpdir(), 'ea-ontology-'))
  roots.push(root)
  return createOntologyRuntime({ dataDir: root, ontologyRoot })
}

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('ontology instance import', () => {
  it('imports a team and an employee that reference each other in one batch', async () => {
    const rt = runtime()
    const result = await rt.importInstances('project-delivery', [
      { type: 'Team', id: 'team_test', data: { name: '测试团队', leadId: 'emp_test' } },
      { type: 'Employee', id: 'emp_test', data: { name: '测试员工', teamId: 'team_test', status: 'active' } },
    ])
    expect(result.imported).toBe(2)
    expect(result.skipped).toBe(0)
    expect(result.errors).toEqual([])
    const employee = await rt.get('project-delivery', 'Employee', 'emp_test')
    expect(employee).toMatchObject({ id: 'emp_test', name: '测试员工' })
  })

  it('rejects unknown types, bad enums and dangling refs per record', async () => {
    const rt = runtime()
    const result = await rt.importInstances('project-delivery', [
      { type: 'Nope', id: 'x', data: {} },
      { type: 'Employee', id: 'emp_bad', data: { name: '缺团队', teamId: 'team_missing' } },
      { type: 'Employee', id: 'emp_enum', data: { name: '状态错误', status: 'retired', teamId: 'team_delivery' } },
    ])
    expect(result.imported).toBe(0)
    expect(result.skipped).toBe(3)
    expect(result.errors.join('\n')).toContain('未知对象类型')
    expect(result.errors.join('\n')).toContain('不存在')
    expect(result.errors.join('\n')).toContain('status')
  })

  it('updates an existing instance by type and id', async () => {
    const rt = runtime()
    await rt.importInstances('project-delivery', [
      { type: 'Team', id: 'team_test', data: { name: '初版' } },
    ])
    const second = await rt.importInstances('project-delivery', [
      { type: 'Team', id: 'team_test', data: { name: '改名' } },
    ])
    expect(second.updated).toBe(1)
    const team = await rt.get('project-delivery', 'Team', 'team_test') as { name?: string }
    expect(team.name).toBe('改名')
  })

  it('publishes packaged domains once, then reports nothing to do', async () => {
    const rt = runtime()
    const first = await rt.syncPublishedDomains()
    expect(first.published).toContain('project-delivery')
    const second = await rt.syncPublishedDomains()
    expect(second.published).toEqual([])
    const domains = await rt.listDomains()
    expect(domains.some(domain => domain.id === 'project-delivery' && domain.status === 'published')).toBe(true)
  })
})
