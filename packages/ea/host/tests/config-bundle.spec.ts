/**
 * Config bundles: export strips runtime fields, import merges by id with a
 * pre-import backup, and reports what it skipped.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createStore } from '../src/store.ts'
import { AuditService } from '../src/services/memory.ts'
import { DefaultsService } from '../src/services/defaults.ts'
import { BackupService } from '../src/services/backup.ts'
import { ConfigBundleService } from '../src/services/config-bundle.ts'

const roots: string[] = []

function bench(): { store: ReturnType<typeof createStore>; service: ConfigBundleService; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'ea-bundle-'))
  roots.push(root)
  const store = createStore(root)
  const audit = new AuditService(store)
  const defaults = new DefaultsService({ store, audit })
  const backup = new BackupService({ store, appVersion: 'test' })
  return { store, service: new ConfigBundleService({ store, defaults, backup, audit, appVersion: 'test' }), root }
}

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('config bundle', () => {
  it('exports bots, defaults and triggers without runtime fields', () => {
    const { service, store } = bench()
    const bundle = service.exportBundle()
    expect(bundle.kind).toBe('ea-config')
    expect(bundle.bots.length).toBe(store.allBots().length)
    expect(bundle.bots.every(bot => bot.activity === undefined)).toBe(true)
    expect(bundle.flows.length).toBeGreaterThanOrEqual(3)
    expect(bundle.projects.every(project => project.summaries === undefined)).toBe(true)
  })

  it('merges a bundle into a fresh workspace and backs up first', async () => {
    const source = bench()
    const bundle = source.service.exportBundle()
    const extraFlow = { ...bundle.flows[0]!, id: 'flow_imported', name: '导入流程' }
    const incoming = { ...bundle, flows: [...bundle.flows, extraFlow] }
    const target = bench()
    const report = await target.service.importBundle(incoming)
    expect(report.ok).toBe(true)
    expect(report.backupPath !== undefined && existsSync(report.backupPath)).toBe(true)
    expect(report.projects.skipped).toBe(bundle.projects.length)
    expect(target.store.allBots().length).toBe(bundle.bots.length)
    expect(target.store.listTriggers().length).toBe(bundle.triggers.length)
    expect(report.flows.created).toBe(1)
    expect(target.store.getFlow('flow_imported')?.name).toBe('导入流程')
    expect(target.store.listFlows().length).toBeGreaterThanOrEqual(incoming.flows.length)
  })

  it('is idempotent: a second import updates in place', async () => {
    const source = bench()
    const bundle = source.service.exportBundle()
    const extra = {
      ...bundle.bots[0]!,
      id: 'bot_imported',
      name: '导入的 Bot',
      kind: 'worker' as const,
    }
    const withExtra = { ...bundle, bots: [...bundle.bots, extra] }
    const target = bench()
    const first = await target.service.importBundle(withExtra)
    expect(first.bots.created).toBe(1)
    const second = await target.service.importBundle(withExtra)
    expect(second.bots.updated).toBe(withExtra.bots.length)
    expect(second.flows.updated).toBe(withExtra.flows.length)
    expect(target.store.allBots().length).toBe(withExtra.bots.length)
  })

  it('disables an imported trigger whose project is missing', async () => {
    const { service, store } = bench()
    const bundle = service.exportBundle()
    const imported = {
      ...bundle,
      triggers: [{
        id: 'trg_missing_project',
        name: '孤儿触发器',
        scope: 'project',
        projectId: 'proj_missing',
        type: 'cron',
        expression: '0 9 * * *',
        timezone: 'Asia/Shanghai',
        action: { kind: 'notify', prompt: 'x' },
        enabled: true,
        cooldownSeconds: 60,
        maxRunsPerHour: 20,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }],
    }
    const report = await service.importBundle(imported)
    expect(report.warnings.some(warning => warning.includes('项目不存在'))).toBe(true)
    expect(store.listTriggers().find(trigger => trigger.id === 'trg_missing_project')?.enabled).toBe(false)
  })

  it('rejects a malformed bundle without writing', async () => {
    const { service, store } = bench()
    const before = readFileSync(join(store.paths.bots), 'utf8')
    await expect(service.importBundle({ kind: 'nope' })).rejects.toMatchObject({ code: 'CONFIG_BUNDLE_INVALID' })
    expect(readFileSync(join(store.paths.bots), 'utf8')).toBe(before)
  })
})
