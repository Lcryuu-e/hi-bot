/**
 * Business flow presets: validated CRUD over the flow documents the project
 * creation dialog and the canvas editor use.
 *
 * Validation is graph-level (nodes, edges, no cycles) and runs before every
 * write, so a persisted flow can always be instantiated into tasks.
 */
import {
  BusinessFlowCreateSchema,
  BusinessFlowSchema,
  BusinessFlowUpdateSchema,
  validateFlowGraph,
  type BusinessFlow,
  type BusinessFlowCreate,
  type BusinessFlowUpdate,
} from '@ea/shared'
import { nowIso, type EnterpriseStore } from '../store.ts'
import type { AuditService } from './memory.ts'

/** Typed failure for flow validation and version conflicts. */
export class FlowError extends Error {
  constructor(readonly code: string, message: string, readonly details?: unknown) {
    super(message)
    this.name = 'FlowError'
  }
}

/** Services the flow coordinator depends on. */
export interface FlowServiceOptions {
  store: EnterpriseStore
  audit: AuditService
  log?: (...args: unknown[]) => void
}

/** CRUD for business flow presets. */
export class FlowService {
  private readonly store: EnterpriseStore
  private readonly audit: AuditService
  private readonly log: (...args: unknown[]) => void

  constructor(options: FlowServiceOptions) {
    this.store = options.store
    this.audit = options.audit
    this.log = options.log ?? (() => {})
  }

  /** @returns every stored flow. */
  list(): BusinessFlow[] {
    return this.store.listFlows()
  }

  /**
   * Read one flow.
   * @param id - flow identity.
   * @returns the flow, or undefined.
   */
  get(id: string): BusinessFlow | undefined {
    return this.store.getFlow(id)
  }

  /**
   * Create a flow from the editor's payload.
   * @param input - flow fields; the graph must be a valid DAG.
   * @returns the stored flow.
   */
  create(input: BusinessFlowCreate): BusinessFlow {
    const now = nowIso()
    const flow = BusinessFlowSchema.parse({
      ...BusinessFlowCreateSchema.parse(input),
      id: `flow_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      createdAt: now,
      updatedAt: now,
      version: 1,
    })
    this.assertValid(flow)
    const saved = this.store.createFlow(flow)
    this.audit.append({
      actorType: 'user',
      action: 'flow.create',
      decision: 'executed',
      result: `${saved.id} ${saved.name}`,
    })
    this.log('flow created', saved.id)
    return saved
  }

  /**
   * Replace a flow (optimistic concurrency through `version`).
   * @param id - flow identity.
   * @param input - editable fields plus the version the editor loaded.
   * @returns the stored flow with its version incremented.
   */
  update(id: string, input: BusinessFlowUpdate): BusinessFlow {
    const current = this.store.getFlow(id)
    if (current === undefined) throw new FlowError('FLOW_NOT_FOUND', '业务流不存在')
    const update = BusinessFlowUpdateSchema.parse(input)
    if (update.version !== current.version) {
      throw new FlowError('FLOW_CONFLICT', '业务流已被修改，请重新加载后再保存')
    }
    const next = BusinessFlowSchema.parse({
      ...current,
      ...update,
      ...(update.project === undefined ? {} : { project: { ...current.project, ...update.project } }),
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: nowIso(),
      version: current.version + 1,
    })
    this.assertValid(next)
    const saved = this.store.updateFlow(next)
    if (saved === undefined) throw new FlowError('FLOW_NOT_FOUND', '业务流不存在')
    this.audit.append({
      actorType: 'user',
      action: 'flow.update',
      decision: 'executed',
      result: `${saved.id} v${saved.version}`,
    })
    this.log('flow updated', saved.id, saved.version)
    return saved
  }

  /**
   * Delete a flow. Projects keep their frozen snapshot.
   * @param id - flow identity.
   */
  remove(id: string): void {
    if (!this.store.deleteFlow(id)) throw new FlowError('FLOW_NOT_FOUND', '业务流不存在')
    this.audit.append({ actorType: 'user', action: 'flow.delete', decision: 'executed', result: id })
    this.log('flow deleted', id)
  }

  /**
   * Upsert a flow from a config bundle.
   * @param flow - complete flow document.
   * @returns the stored flow.
   */
  importFlow(flow: BusinessFlow): BusinessFlow {
    this.assertValid(flow)
    return this.store.importFlow(flow)
  }

  private assertValid(flow: BusinessFlow): void {
    const errors = validateFlowGraph(flow.graph)
    if (errors.length > 0) throw new FlowError('FLOW_INVALID', errors.join('；'), errors)
  }
}
