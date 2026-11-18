/** Per-task directories stay under the project root and carry shared docs. */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { WorkspaceService } from '../src/services/workspaces.ts'

const roots: string[] = []

function root(): string {
  const path = mkdtempSync(join(tmpdir(), 'ea-workspace-'))
  roots.push(path)
  return path
}

afterEach(() => {
  while (roots.length > 0) {
    const path = roots.pop()
    if (path !== undefined) rmSync(path, { recursive: true, force: true })
  }
})

describe('WorkspaceService', () => {
  it('creates a private task directory and copies shared docs', () => {
    const project = root()
    writeFileSync(join(project, 'PROJECT.md'), 'project')
    writeFileSync(join(project, 'MEMORY.md'), 'memory')
    const service = new WorkspaceService()
    const prepared = service.prepare(project, 'task_1')
    expect(prepared.mode).toBe('directory')
    expect(prepared.path).toBe(join(project, '.ea', 'tasks', 'task_1'))
    expect(readFileSync(join(prepared.path, 'PROJECT.md'), 'utf8')).toBe('project')
    expect(readFileSync(join(prepared.path, 'MEMORY.md'), 'utf8')).toBe('memory')
  })

  it('reuses an existing workspace and rejects unsafe ids', () => {
    const project = root()
    const service = new WorkspaceService()
    const first = service.prepare(project, 'task_1')
    expect(service.prepare(project, 'task_1').path).toBe(first.path)
    expect(existsSync(first.path)).toBe(true)
    expect(() => service.prepare(project, '../escape')).toThrow(/unsupported/)
  })

  it('removes only the generated task directory', () => {
    const project = root()
    const service = new WorkspaceService()
    const prepared = service.prepare(project, 'task_1')
    expect(service.remove(project, 'task_1')).toBe(true)
    expect(existsSync(prepared.path)).toBe(false)
    expect(existsSync(project)).toBe(true)
    expect(service.remove(project, 'missing')).toBe(false)
  })
})
