/**
 * Ontology runtime types.
 *
 * The interfaces in the "Host contract" section below are copied verbatim from
 * docs/CONTRACTS.md §3 — the Host core imports these, so keep them stable.
 * Everything after that is the normalized in-memory schema shape used by the
 * loader, policy engine, connectors and instance store.
 */
import type { AuditEvent, OntologyDomainSummary, RiskLevel } from '@ea/shared'

/* ------------------------------------------------------------------ */
/* Host contract (docs/CONTRACTS.md §3)                                */
/* ------------------------------------------------------------------ */

export interface OntologyActor {
  botId?: string
  botRole?: string
  projectId?: string
}

export interface OntologyExecuteInput {
  domainId: string
  action: string
  params: Record<string, unknown>
  actor: OntologyActor
  approvalGranted?: boolean
  /** Lowest risk that still needs approval for this caller (Bot policy). */
  approvalFloor?: RiskLevel
}

export interface OntologyDecision {
  decision: 'allow' | 'require_approval' | 'deny'
  risk: RiskLevel
  reason?: string
}

export interface OntologyExecuteResult {
  ok: boolean
  decision: OntologyDecision
  approvalRequired?: boolean
  result?: unknown
  receipt?: Record<string, unknown>
  error?: string
}

export interface OntologyRuntime {
  listDomains(): Promise<OntologyDomainSummary[]>
  getSchema(domainId: string): Promise<Record<string, unknown>>
  validate(domainId: string, schema?: Record<string, unknown>): Promise<{ ok: boolean; errors: string[] }>
  publish(domainId: string, schema?: Record<string, unknown>): Promise<{ ok: boolean; version: number; errors?: string[] }>
  search(domainId: string, type: string, query: string, limit?: number): Promise<unknown[]>
  get(domainId: string, type: string, id: string): Promise<unknown | undefined>
  execute(input: OntologyExecuteInput): Promise<OntologyExecuteResult>
  /**
   * Validate and upsert instances by (type, id). Validation failures are
   * reported per record and skipped; valid records are written.
   * @param domainId - ontology domain.
   * @param records - candidate instances.
   * @returns counts plus one message per rejected record.
   */
  importInstances(domainId: string, records: readonly { type: string; id: string; data: Record<string, unknown> }[]): Promise<{
    imported: number
    updated: number
    skipped: number
    errors: string[]
  }>
}

export interface CreateOntologyRuntimeOptions {
  /** Enterprise data dir, e.g. <DSH_HOME>/enterprise */
  dataDir: string
  /** Repo ontology root, e.g. <repo>/ontology/domains */
  ontologyRoot: string
  /** Called for every action decision/execution. Host writes it to audit.jsonl. */
  onAudit?: (event: Omit<AuditEvent, 'id' | 'at'> & { at?: string; id?: string }) => void | Promise<void>
}

/* ------------------------------------------------------------------ */
/* Runtime extras (additive; not required by the Host contract)        */
/* ------------------------------------------------------------------ */

export interface OntologyRuntimeExtras {
  /** Published version numbers for a domain, ascending. */
  listVersions(domainId: string): Promise<number[]>
  /** Read a historical published schema snapshot. */
  getSchemaVersion(domainId: string, version: number): Promise<OntologySchemaBundle | undefined>
  /** Re-point the `current` pointer to an existing published version. */
  rollback(domainId: string, version: number): Promise<{ ok: boolean; version: number; errors?: string[] }>
  /** Copy the repository demo seed into the instance store if it is empty. */
  seedInstances(domainId: string): Promise<{ inserted: number }>
  /**
   * Publish every packaged domain whose source schema differs from the
   * published snapshot. Call once after the runtime loads.
   * @returns the domains that were re-published.
   */
  syncPublishedDomains(): Promise<{ published: string[] }>
}

export interface OntologyRuntimeFull extends OntologyRuntime, OntologyRuntimeExtras {}

/* ------------------------------------------------------------------ */
/* Normalized domain schema                                            */
/* ------------------------------------------------------------------ */

export type OntologyPropertyType = 'string' | 'number' | 'boolean' | 'date' | 'enum' | 'ref'
export type OntologyActionKind = 'read' | 'create' | 'update' | 'delete'
export type OntologyPolicyDecision = 'allow' | 'require_approval' | 'deny'
export type OntologyRelationCardinality = 'one-to-one' | 'one-to-many' | 'many-to-one' | 'many-to-many'
export type OntologyConnectorKind = 'mock'

export interface OntologyPropertyDef {
  name: string
  type: OntologyPropertyType
  required?: boolean
  enum?: string[]
  ref?: string
  description?: string
}

export interface OntologyObjectDef {
  id: string
  label: string
  description?: string
  projectScoped: boolean
  properties: OntologyPropertyDef[]
}

export interface OntologyRelationDef {
  id: string
  label?: string
  description?: string
  from: string
  to: string
  cardinality: OntologyRelationCardinality
  /** Foreign-key property on the `from` object (many-to-one / one-to-one). */
  field?: string
  /** Foreign-key property on the `to` object (one-to-many). */
  inverseField?: string
}

export interface OntologyActionDef {
  id: string
  label: string
  description?: string
  kind: OntologyActionKind
  risk: RiskLevel
  object: string
  connector: OntologyConnectorKind
  /** Whether the action is bound to one project (isolation enforced by runtime). */
  projectScoped: boolean
  params: OntologyPropertyDef[]
  /** Static property patch applied by the mock connector for update actions. */
  apply?: Record<string, unknown>
}

export interface OntologyPolicyRule {
  id: string
  description?: string
  decision: OntologyPolicyDecision
  reason?: string
  /** Action ids or `*`. */
  actions?: string[]
  kinds?: OntologyActionKind[]
  risks?: RiskLevel[]
  riskAtLeast?: RiskLevel
  /** Actor bot roles the rule matches; omitted means any role. */
  roles?: string[]
  /** Actor bot roles the rule skips. */
  rolesExclude?: string[]
}

export interface OntologyPolicySet {
  defaultDecision: OntologyPolicyDecision
  rules: OntologyPolicyRule[]
}

export interface OntologyGlossaryTerm {
  term: string
  aliases: string[]
  definition: string
  object?: string
}

export interface OntologyManifest {
  id: string
  label: string
  description?: string
  version: number
  status: 'draft' | 'published'
  owner?: string
  updatedAt?: string
}

export interface OntologySchemaBundle {
  manifest: OntologyManifest
  objects: OntologyObjectDef[]
  relations: OntologyRelationDef[]
  actions: OntologyActionDef[]
  policies: OntologyPolicySet
  glossary: OntologyGlossaryTerm[]
}

/* ------------------------------------------------------------------ */
/* Instance layer                                                      */
/* ------------------------------------------------------------------ */

export interface OntologyInstanceRecord {
  id: string
  type: string
  projectId?: string
  data: Record<string, unknown>
  createdAt: string
  updatedAt: string
  deleted?: boolean
}

/** Flattened instance view returned by search/get/execute. */
export type OntologyInstanceView = Record<string, unknown> & {
  id: string
  type: string
  projectId?: string
}

export interface OntologyReceipt {
  id: string
  domain: string
  action: string
  connector: OntologyConnectorKind
  at: string
  projectId?: string
  instanceId?: string
  paramsHash: string
  approvalGranted: boolean
  verified: boolean
  latencyMs: number
}

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

export class OntologyDomainNotFoundError extends Error {
  readonly domainId: string

  constructor(domainId: string) {
    super(`Ontology domain not found: ${domainId}`)
    this.name = 'OntologyDomainNotFoundError'
    this.domainId = domainId
  }
}

export class OntologyValidationError extends Error {
  readonly errors: string[]

  constructor(errors: string[]) {
    super(`Ontology schema is invalid: ${errors.join('; ')}`)
    this.name = 'OntologyValidationError'
    this.errors = errors
  }
}

export class OntologyTypeNotFoundError extends Error {
  readonly domainId: string
  readonly type: string

  constructor(domainId: string, type: string, knownTypes: string[]) {
    super(`unknown ontology type "${type}" in domain "${domainId}"; known types: ${knownTypes.join(', ')}`)
    this.name = 'OntologyTypeNotFoundError'
    this.domainId = domainId
    this.type = type
  }
}
