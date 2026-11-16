/**
 * Backups: a directory copy that excludes earlier backups, with a manifest.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createStore } from '../src/store.ts'
import { BackupService } from '../src/services/backup.ts'

const roots: string[] = []

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('backup service', () => {
  it('copies the data directory, writes a manifest and skips backups', async () => {
    const root = mkdtempSync(join(tmpdir(), 'ea-backup-'))
    roots.push(root)
    const store = createStore(root)
    store.init()
    mkdirSync(join(root, 'feed'), { recursive: true })
    writeFileSync(join(root, 'feed', 'demo.jsonl'), '{"id":"x"}\n', 'utf8')
    const service = new BackupService({ store, appVersion: 'test' })

    const first = await service.backupNow()
    expect(existsSync(join(first.path, 'manifest.json'))).toBe(true)
    expect(existsSync(join(first.path, 'feed', 'demo.jsonl'))).toBe(true)
    expect(readdirSync(first.path).includes('backups')).toBe(false)

    const manifest = JSON.parse(readFileSync(join(first.path, 'manifest.json'), 'utf8')) as { counts: { bots: number } }
    expect(manifest.counts.bots).toBeGreaterThan(0)

    const second = await service.backupNow()
    expect(readdirSync(second.path).includes('backups')).toBe(false)
    const listed = await service.listBackups()
    expect(listed.length).toBe(2)
    expect(listed[0]!.createdAt >= listed[1]!.createdAt).toBe(true)
  })
})
