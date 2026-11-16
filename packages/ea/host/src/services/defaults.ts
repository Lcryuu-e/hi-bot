/**
 * Workspace defaults: the single place the product's tunable baseline lives.
 *
 * The store owns `defaults.json` (seeded from the shared schema); this service
 * validates patches, persists them atomically and writes one audit row per
 * change. Consumers read defaults per operation so a saved change takes effect
 * without a restart.
 */
import {
  WorkspaceDefaultsSchema,
  type WorkspaceDefaults,
  type WorkspaceDefaultsPatch,
} from '@ea/shared'
import type { EnterpriseStore } from '../store.ts'
import type { AuditService } from './memory.ts'

/** Services the defaults coordinator depends on. */
export interface DefaultsServiceOptions {
  store: EnterpriseStore
  audit: AuditService
  log?: (...args: unknown[]) => void
}

/** Read and patch the workspace defaults. */
export class DefaultsService {
  private readonly store: EnterpriseStore
  private readonly audit: AuditService
  private readonly log: (...args: unknown[]) => void

  constructor(options: DefaultsServiceOptions) {
    this.store = options.store
    this.audit = options.audit
    this.log = options.log ?? (() => {})
  }

  /** @returns the current defaults (a copy). */
  get(): WorkspaceDefaults {
    return this.store.getDefaults()
  }

  /**
   * Deep-merge a patch into the stored defaults.
   * @param patch - any subset of the defaults document.
   * @returns the stored document after validation.
   */
  update(patch: WorkspaceDefaultsPatch): WorkspaceDefaults {
    const current = this.store.getDefaults()
    const next = WorkspaceDefaultsSchema.parse({
      ...current,
      ...patch,
      model: { ...current.model, ...(patch.model ?? {}) },
      approval: { ...current.approval, ...(patch.approval ?? {}) },
      tasks: { ...current.tasks, ...(patch.tasks ?? {}) },
      delegation: { ...current.delegation, ...(patch.delegation ?? {}) },
      memory: { ...current.memory, ...(patch.memory ?? {}) },
      ontology: { ...current.ontology, ...(patch.ontology ?? {}) },
    })
    const saved = this.store.setDefaults(next)
    this.audit.append({
      actorType: 'user',
      action: 'settings.defaults.update',
      decision: 'executed',
      result: JSON.stringify(patch).slice(0, 1000),
    })
    this.log('workspace defaults updated', Object.keys(patch).join(','))
    return saved
  }
}
