/**
 * Whole-data-directory backups.
 *
 * A backup is a plain directory copy under `<dataDir>/backups/<timestamp>/`
 * plus a manifest. It deliberately stays a copy (not an archive) so it can be
 * inspected, copied to another machine, or diffed without extra tooling.
 */
import { cp, mkdir, readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { BackupInfo } from '@ea/shared'
import type { EnterpriseStore } from '../store.ts'

/** Manifest written inside each backup directory. */
interface BackupManifest {
  createdAt: string
  appVersion: string
  bytes: number
  counts: { bots: number; projects: number; triggers: number }
}

/** Services a backup coordinator depends on. */
export interface BackupServiceOptions {
  store: EnterpriseStore
  appVersion: string
  log?: (...args: unknown[]) => void
}

/** Create and list data-directory backups. */
export class BackupService {
  private readonly store: EnterpriseStore
  private readonly appVersion: string
  private readonly log: (...args: unknown[]) => void

  constructor(options: BackupServiceOptions) {
    this.store = options.store
    this.appVersion = options.appVersion
    this.log = options.log ?? (() => {})
  }

  /**
   * Copy the data directory (excluding older backups) into a timestamped
   * directory and write its manifest.
   * @returns the new backup.
   */
  async backupNow(): Promise<BackupInfo> {
    const createdAt = new Date().toISOString()
    const stamp = createdAt.replace(/[:.]/g, '-')
    const root = this.store.paths.root
    const backupsRoot = this.store.paths.backups
    const target = join(backupsRoot, stamp)
    await mkdir(target, { recursive: true })
    const entries = await readdir(root, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name === 'backups') continue
      await cp(join(root, entry.name), join(target, entry.name), { recursive: true, verbatimSymlinks: true })
    }
    const counts = {
      bots: this.store.allBots().length,
      projects: this.store.listProjects().length,
      triggers: this.store.listTriggers().length,
    }
    const bytes = await directorySize(target)
    const manifest: BackupManifest = { createdAt, appVersion: this.appVersion, bytes, counts }
    await cp(join(root, 'defaults.json'), join(target, 'defaults.json')).catch(() => undefined)
    const { writeFile } = await import('node:fs/promises')
    await writeFile(join(target, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
    this.log('backup created', target, bytes)
    return { path: target, createdAt, bytes, counts }
  }

  /** @returns known backups, newest first. */
  async listBackups(): Promise<BackupInfo[]> {
    const dirs = await readdir(this.store.paths.backups, { withFileTypes: true }).catch(() => [])
    const items: BackupInfo[] = []
    for (const dir of dirs) {
      if (!dir.isDirectory()) continue
      const path = join(this.store.paths.backups, dir.name)
      const manifest = await readManifest(path)
      if (manifest === undefined) continue
      items.push({ path, createdAt: manifest.createdAt, bytes: manifest.bytes, counts: manifest.counts })
    }
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
}

async function readManifest(path: string): Promise<BackupManifest | undefined> {
  try {
    const raw = JSON.parse(await readFile(join(path, 'manifest.json'), 'utf8')) as BackupManifest
    return raw
  } catch {
    return undefined
  }
}

async function directorySize(path: string): Promise<number> {
  let total = 0
  const entries = await readdir(path, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    const full = join(path, entry.name)
    if (entry.isDirectory()) total += await directorySize(full)
    else if (entry.isFile()) total += (await stat(full)).size
  }
  return total
}
