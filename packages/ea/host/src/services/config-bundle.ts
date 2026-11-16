/**
 * Portable configuration bundles: export the workspace's Bots, defaults and
 * triggers to one JSON document, and merge such a document back.
 *
 * Projects travel in the bundle for reference but are never imported: a project
 * owns a workspace and a lead Session, so the product creates it. The report
 * names them as skipped.
 */
import {
  ConfigBundleSchema,
  type ConfigBundle,
  type ConfigImportReport,
  type ImportCounts,
  type Trigger,
} from '@ea/shared'
import { nowIso, type EnterpriseStore } from '../store.ts'
import type { AuditService } from './memory.ts'
import type { BackupService } from './backup.ts'
import type { DefaultsService } from './defaults.ts'
import type { FlowService } from './flows.ts'

/** Failure raised when an uploaded bundle cannot be applied. */
export class ConfigBundleError extends Error {
  constructor(readonly code: string, message: string, readonly details?: unknown) {
    super(message)
    this.name = 'ConfigBundleError'
  }
}

/** Services a config bundle coordinator depends on. */
export interface ConfigBundleServiceOptions {
  store: EnterpriseStore
  defaults: DefaultsService
  backup: BackupService
  audit: AuditService
  flows?: FlowService
  appVersion: string
  log?: (...args: unknown[]) => void
}

function counts(): ImportCounts {
  return { created: 0, updated: 0, skipped: 0 }
}

function withoutKeys(value: object, keys: readonly string[]): Record<string, unknown> {
  const excluded = new Set(keys)
  const copy: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (!excluded.has(key)) copy[key] = entry
  }
  return copy
}

/** Export and merge workspace configuration. */
export class ConfigBundleService {
  private readonly store: EnterpriseStore
  private readonly defaults: DefaultsService
  private readonly backup: BackupService
  private readonly audit: AuditService
  private readonly flows?: FlowService
  private readonly appVersion: string
  private readonly log: (...args: unknown[]) => void

  constructor(options: ConfigBundleServiceOptions) {
    this.store = options.store
    this.defaults = options.defaults
    this.backup = options.backup
    this.audit = options.audit
    this.flows = options.flows
    this.appVersion = options.appVersion
    this.log = options.log ?? (() => {})
  }

  /** @returns the current configuration as a portable bundle. */
  exportBundle(): ConfigBundle {
    const bots = this.store.allBots()
    const projects = this.store.listProjects()
    const triggers = this.store.listTriggers()
    const flows = this.store.listFlows()
    return ConfigBundleSchema.parse({
      kind: 'ea-config',
      version: 1,
      exportedAt: nowIso(),
      appVersion: this.appVersion,
      defaults: this.defaults.get(),
      // Runtime fields are not configuration: they are re-derived by the host.
      bots: bots.map(bot => withoutKeys(bot, ['activity'])),
      projects: projects.map(project => withoutKeys(project, ['summaries'])),
      triggers: triggers.map(trigger => withoutKeys(trigger, ['lastRunAt', 'lastResult'])),
      flows,
      counts: { bots: bots.length, projects: projects.length, triggers: triggers.length, flows: flows.length },
    })
  }

  /**
   * Merge a bundle into the workspace. A full-data backup is taken first.
   * @param raw - parsed JSON body from the import endpoint.
   * @returns per-entity counts, warnings and the backup path.
   */
  async importBundle(raw: unknown): Promise<ConfigImportReport> {
    const parsed = ConfigBundleSchema.safeParse(raw)
    if (!parsed.success) {
      throw new ConfigBundleError('CONFIG_BUNDLE_INVALID', '配置文件格式不正确', parsed.error.issues)
    }
    const bundle = parsed.data
    const backup = await this.backup.backupNow()
    const report: ConfigImportReport = {
      ok: true,
      bots: counts(),
      projects: counts(),
      triggers: counts(),
      flows: counts(),
      warnings: [],
      backupPath: backup.path,
    }

    if (bundle.defaults !== undefined) this.defaults.update(bundle.defaults)

    const existingLeads = this.store.allBots().filter(bot => bot.kind === 'lead')
    for (const bot of bundle.bots) {
      if (bot.kind === 'lead' && existingLeads.some(lead => lead.id !== bot.id)) {
        report.bots.skipped += 1
        report.warnings.push(`主 Bot 只能有一个，已跳过 ${bot.name}（${bot.id}）`)
        continue
      }
      const existed = this.store.getBot(bot.id) !== undefined
      this.store.importBot(bot)
      if (existed) report.bots.updated += 1
      else {
        report.bots.created += 1
        if (bot.kind === 'lead') existingLeads.push(bot)
      }
    }

    report.projects.skipped = bundle.projects.length
    if (bundle.projects.length > 0) {
      report.warnings.push(`项目不参与导入，已跳过 ${bundle.projects.length} 个（项目由产品创建）`)
    }

    for (const trigger of bundle.triggers) {
      const missingProject = trigger.projectId !== undefined && this.store.getProject(trigger.projectId) === undefined
      const next: Trigger = missingProject ? { ...trigger, enabled: false } : trigger
      if (missingProject) {
        report.warnings.push(`触发器 ${trigger.name} 的项目不存在，已导入但停用`)
      }
      const existed = this.store.listTriggers().some(item => item.id === trigger.id)
      this.store.importTrigger(next)
      if (existed) report.triggers.updated += 1
      else report.triggers.created += 1
    }

    for (const flow of bundle.flows) {
      const existed = this.store.getFlow(flow.id) !== undefined
      if (this.flows === undefined) {
        this.store.importFlow(flow)
      } else {
        this.flows.importFlow(flow)
      }
      if (existed) report.flows.updated += 1
      else report.flows.created += 1
    }

    this.audit.append({
      actorType: 'user',
      action: 'settings.config.import',
      decision: 'executed',
      result: JSON.stringify({ bots: report.bots, projects: report.projects, triggers: report.triggers, flows: report.flows }).slice(0, 1000),
    })
    this.log('config bundle imported', JSON.stringify(report.bots), JSON.stringify(report.triggers))
    return report
  }
}
