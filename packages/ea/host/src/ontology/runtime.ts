/**
 * Ontology runtime (M1).
 *
 * Public factory `createOntologyRuntime(options)` implements the
 * docs/CONTRACTS.md §3 interface and is intentionally independent from the Host
 * core: it only touches the filesystem under `dataDir` and the repo
 * `ontologyRoot`, so it can be unit tested without DSH.
 *
 * Decision pipeline for `execute`:
 *   load schema → known action? → validate params → policy (scope, risk, YAML)
 *   → require_approval gate → mock connector → read-back verify → receipt + audit.
 * The connector is never invoked when approval is required and not granted.
 */
import { createHash, randomBytes } from 'node:crypto'
import type { AuditEvent, OntologyDomainSummary, RiskLevel } from '@ea/shared'
import { executeMockConnector, ConnectorError } from './connectors.ts'
import { OntologyInstanceStore, toInstanceView } from './instances.ts'
import {
  listSourceDomainIds,
  loadDraftSchema,
  loadPublishedSchema,
  loadRuntimeSchema,
  peekSourceManifest,
  publishedVersions,
  readSeedContent,
  type SourceFileName,
} from './loader.ts'
import { evaluatePolicy } from './policy.ts'
import { buildActionParamsSchema, findActionDef, findObjectDef, formatZodErrorList, riskRank, validateInstanceData, validateSchemaBundle } from './schema.ts'
import {
  nextVersionNumber,
  readCurrentPointer,
  readVersionSnapshot,
  writeCurrentPointer,
  writeVersionSnapshot,
} from './storage.ts'
import {
  OntologyDomainNotFoundError,
  OntologyTypeNotFoundError,
  OntologyValidationError,
  type CreateOntologyRuntimeOptions,
  type OntologyActor,
  type OntologyDecision,
  type OntologyExecuteInput,
  type OntologyExecuteResult,
  type OntologyReceipt,
  type OntologyRuntimeFull,
  type OntologySchemaBundle,
} from './types.ts'

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>
    const sorted: Record<string, unknown> = {}
    for (const key of Object.keys(record).sort()) sorted[key] = canonicalize(record[key])
    return sorted
  }
  return value
}

/**
 * Stable identity of the authored behavior: objects, relations, actions,
 * policies and glossary plus the descriptive manifest fields. Publish-bookkeeping
 * (version, status, timestamps) is excluded, so re-syncing an unchanged source
 * publishes nothing.
 */
function schemaHash(schema: OntologySchemaBundle): string {
  const content = {
    manifest: {
      id: schema.manifest.id,
      label: schema.manifest.label,
      description: schema.manifest.description,
      owner: schema.manifest.owner,
    },
    objects: schema.objects,
    relations: schema.relations,
    actions: schema.actions,
    policies: schema.policies,
    glossary: schema.glossary,
  }
  return createHash('sha256').update(JSON.stringify(content)).digest('hex')
}

export function hashParams(params: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify(canonicalize(params))).digest('hex').slice(0, 32)
}

function createReceiptId(): string {
  return `rcpt_${Date.now().toString(36)}${randomBytes(3).toString('hex')}`
}

interface AuditInput {
  domainId: string
  actionId: string
  actor: OntologyActor
  projectId?: string
  decision: NonNullable<AuditEvent['decision']>
  risk: RiskLevel
  paramsHash?: string
  result?: string
  receipt?: Record<string, unknown>
}

export function createOntologyRuntime(options: CreateOntologyRuntimeOptions): OntologyRuntimeFull {
  const dataDir = options?.dataDir
  const ontologyRoot = options?.ontologyRoot
  if (typeof dataDir !== 'string' || dataDir.length === 0) {
    throw new Error('createOntologyRuntime: options.dataDir is required')
  }
  if (typeof ontologyRoot !== 'string' || ontologyRoot.length === 0) {
    throw new Error('createOntologyRuntime: options.ontologyRoot is required')
  }

  const storeCache = new Map<string, OntologyInstanceStore>()
  const onAudit = options?.onAudit

  function getStore(domainId: string): OntologyInstanceStore {
    let store = storeCache.get(domainId)
    if (!store) {
      store = new OntologyInstanceStore(dataDir, domainId, readSeedContent(ontologyRoot, domainId))
      storeCache.set(domainId, store)
    }
    return store
  }

  const seedChecked = new Set<string>()
  function ensureStore(domainId: string): OntologyInstanceStore {
    const store = getStore(domainId)
    if (!seedChecked.has(domainId)) {
      // Packaged seed data ships with the product: a fresh store gets it, and an
      // existing store receives only ids it does not already hold.
      store.ensureSeedPresent()
      seedChecked.add(domainId)
    }
    return store
  }

  async function emitAudit(input: AuditInput): Promise<void> {
    if (!onAudit) return
    const actorType: AuditEvent['actorType'] = input.actor.botId || input.actor.botRole ? 'bot' : 'system'
    const actorId = input.actor.botId ?? input.actor.botRole
    const projectId = input.projectId ?? input.actor.projectId
    const event: Omit<AuditEvent, 'id' | 'at'> & { at: string } = {
      at: new Date().toISOString(),
      actorType,
      ...(actorId !== undefined ? { actorId } : {}),
      ...(projectId !== undefined ? { projectId } : {}),
      action: `${input.domainId}.${input.actionId}`,
      decision: input.decision,
      risk: input.risk,
      ...(input.paramsHash !== undefined ? { paramsHash: input.paramsHash } : {}),
      ...(input.result !== undefined ? { result: input.result } : {}),
      ...(input.receipt !== undefined ? { receipt: input.receipt } : {}),
    }
    try {
      await onAudit(event)
    } catch {
      // Auditing must never break an action; the Host logs audit failures itself.
    }
  }

  function unknownDomainError(domainId: string): Error {
    return new OntologyDomainNotFoundError(domainId)
  }

  function loadSchemaOrThrow(domainId: string): OntologySchemaBundle {
    const loaded = loadRuntimeSchema(dataDir, ontologyRoot, domainId)
    if (loaded.ok && loaded.schema) return loaded.schema
    if (loaded.notFound) throw unknownDomainError(domainId)
    throw new OntologyValidationError(loaded.errors)
  }

  function assertKnownType(schema: OntologySchemaBundle, domainId: string, type: string): void {
    if (!schema.objects.some(object => object.id === type)) {
      throw new OntologyTypeNotFoundError(domainId, type, schema.objects.map(object => object.id))
    }
  }

  return {
    async listDomains(): Promise<OntologyDomainSummary[]> {
      const summaries: OntologyDomainSummary[] = []
      for (const domainId of listSourceDomainIds(ontologyRoot)) {
        const published = loadPublishedSchema(dataDir, domainId)
        if (published.ok && published.schema) {
          summaries.push({
            id: domainId,
            label: published.schema.manifest.label,
            version: published.version ?? published.schema.manifest.version,
            status: 'published',
            objectCount: published.schema.objects.length,
            actionCount: published.schema.actions.length,
            ...(published.publishedAt !== undefined ? { updatedAt: published.publishedAt } : {}),
          })
          continue
        }
        const draft = loadDraftSchema(ontologyRoot, domainId)
        if (draft.ok && draft.schema) {
          summaries.push({
            id: domainId,
            label: draft.schema.manifest.label,
            version: draft.schema.manifest.version,
            status: 'draft',
            objectCount: draft.schema.objects.length,
            actionCount: draft.schema.actions.length,
            ...(draft.source ? { updatedAt: draft.source.manifestUpdatedAt } : {}),
          })
          continue
        }
        const peek = peekSourceManifest(ontologyRoot, domainId)
        summaries.push({
          id: domainId,
          label: peek?.label ?? domainId,
          version: peek?.version ?? 1,
          status: 'draft',
          objectCount: 0,
          actionCount: 0,
          ...(peek ? { updatedAt: peek.updatedAt } : {}),
        })
      }
      return summaries
    },

    async getSchema(domainId: string): Promise<Record<string, unknown>> {
      const schema = loadSchemaOrThrow(domainId)
      return schema as unknown as Record<string, unknown>
    },

    async validate(domainId: string, schema?: Record<string, unknown>): Promise<{ ok: boolean; errors: string[] }> {
      if (schema !== undefined) {
        const result = validateSchemaBundle(schema, domainId)
        return { ok: result.ok, errors: result.errors }
      }
      const draft = loadDraftSchema(ontologyRoot, domainId)
      return { ok: draft.ok, errors: draft.errors }
    },

    async publish(domainId: string, schema?: Record<string, unknown>): Promise<{ ok: boolean; version: number; errors?: string[] }> {
      const currentVersion = readCurrentPointer(dataDir, domainId)?.version ?? 0
      try {
        if (schema !== undefined) {
          const result = validateSchemaBundle(schema, domainId)
          if (!result.ok || !result.schema) return { ok: false, version: currentVersion, errors: result.errors }
          const version = nextVersionNumber(dataDir, domainId)
          writeVersionSnapshot(dataDir, domainId, version, result.schema)
          writeCurrentPointer(dataDir, { domain: domainId, version, publishedAt: new Date().toISOString() })
          return { ok: true, version }
        }
        const draft = loadDraftSchema(ontologyRoot, domainId)
        if (!draft.ok || !draft.schema) return { ok: false, version: currentVersion, errors: draft.errors }
        const version = nextVersionNumber(dataDir, domainId)
        const files: { name: string; content: string }[] = (draft.source?.files ?? []).map((file: { name: SourceFileName; content: string }) => ({
          name: file.name,
          content: file.content,
        }))
        if (draft.source?.seedContent !== undefined) files.push({ name: 'seed.jsonl', content: draft.source.seedContent })
        writeVersionSnapshot(dataDir, domainId, version, draft.schema, files)
        writeCurrentPointer(dataDir, { domain: domainId, version, publishedAt: new Date().toISOString() })
        return { ok: true, version }
      } catch (error) {
        return {
          ok: false,
          version: currentVersion,
          errors: [`failed to publish ${domainId}: ${error instanceof Error ? error.message : String(error)}`],
        }
      }
    },

    async syncPublishedDomains(): Promise<{ published: string[] }> {
      const published: string[] = []
      for (const domainId of listSourceDomainIds(ontologyRoot)) {
        const draft = loadDraftSchema(ontologyRoot, domainId)
        if (!draft.ok || !draft.schema) continue
        const current = loadPublishedSchema(dataDir, domainId)
        if (current.ok && current.schema && schemaHash(current.schema) === schemaHash(draft.schema)) continue
        const result = await this.publish(domainId)
        if (result.ok) published.push(domainId)
      }
      return { published }
    },

    async search(domainId: string, type: string, query: string, limit?: number): Promise<unknown[]> {
      const schema = loadSchemaOrThrow(domainId)
      const store = ensureStore(domainId)
      if (type === '*') {
        // The Host instances API uses `?type=*` when the UI filters by type only.
        return store
          .searchAny(query ?? '', limit, schema.objects.map(object => object.id))
          .map(toInstanceView)
      }
      assertKnownType(schema, domainId, type)
      return store.search(type, query ?? '', limit).map(toInstanceView)
    },

    async get(domainId: string, type: string, id: string): Promise<unknown | undefined> {
      const schema = loadSchemaOrThrow(domainId)
      assertKnownType(schema, domainId, type)
      const store = ensureStore(domainId)
      const record = store.find(type, id)
      return record ? toInstanceView(record) : undefined
    },

    async importInstances(domainId: string, records: readonly { type: string; id: string; data: Record<string, unknown> }[]): Promise<{
      imported: number
      updated: number
      skipped: number
      errors: string[]
    }> {
      const schema = loadSchemaOrThrow(domainId)
      const store = ensureStore(domainId)
      const batch = new Set(records.map(record => `${record.type}:${record.id}`))
      const result = { imported: 0, updated: 0, skipped: 0, errors: [] as string[] }
      for (const record of records) {
        const object = findObjectDef(schema, record.type)
        if (!object) {
          result.skipped += 1
          result.errors.push(`${record.type}/${record.id}: 未知对象类型`)
          continue
        }
        const problems = validateInstanceData(object, record.data)
        const refProblems: string[] = []
        for (const property of object.properties) {
          if (property.type !== 'ref') continue
          const target = record.data[property.name]
          if (typeof target !== 'string' || target === '') continue
          if (batch.has(`${property.ref}:${target}`)) continue
          if (store.find(property.ref ?? '', target) === undefined) {
            refProblems.push(`${property.name} 引用的 ${property.ref}「${target}」不存在`)
          }
        }
        const allProblems = [...problems, ...refProblems]
        if (allProblems.length > 0) {
          result.skipped += 1
          result.errors.push(`${record.type}/${record.id}: ${allProblems.join('；')}`)
          continue
        }
        const existing = store.find(record.type, record.id)
        const at = new Date().toISOString()
        if (existing) {
          store.update(record.type, record.id, record.data)
          result.updated += 1
        } else {
          store.insert({ id: record.id, type: record.type, data: record.data, createdAt: at, updatedAt: at })
          result.imported += 1
        }
        await emitAudit({
          domainId,
          actionId: 'import_instances',
          actor: {},
          decision: 'executed',
          risk: 'low',
          paramsHash: hashParams({ type: record.type, id: record.id }),
          result: `${record.type}/${record.id}`,
        })
      }
      return result
    },

    async execute(input: OntologyExecuteInput): Promise<OntologyExecuteResult> {
      const startedAt = Date.now()
      const domainId = typeof input?.domainId === 'string' ? input.domainId : ''
      const actionId = typeof input?.action === 'string' ? input.action : ''
      const actor: OntologyActor = input?.actor ?? {}
      const rawParams = input?.params && typeof input.params === 'object' ? input.params : {}
      const paramsHash = hashParams(rawParams)

      const loaded = loadRuntimeSchema(dataDir, ontologyRoot, domainId)
      if (!loaded.ok || !loaded.schema) {
        const error = loaded.notFound
          ? `ontology domain not found: ${domainId}`
          : `ontology schema is invalid for domain ${domainId}: ${loaded.errors.join('; ')}`
        const decision: OntologyDecision = { decision: 'deny', risk: 'critical', reason: error }
        await emitAudit({ domainId, actionId, actor, decision: 'deny', risk: 'critical', paramsHash, result: error })
        return { ok: false, decision, error }
      }
      const schema = loaded.schema
      const action = findActionDef(schema, actionId)
      if (!action) {
        const reason = `unknown ontology action "${actionId}" in domain ${domainId}`
        const decision: OntologyDecision = { decision: 'deny', risk: 'critical', reason }
        await emitAudit({ domainId, actionId, actor, decision: 'deny', risk: 'critical', paramsHash, result: reason })
        return { ok: false, decision, error: reason }
      }
      const risk = action.risk
      const object = findObjectDef(schema, action.object)
      if (!object) {
        const reason = `action ${actionId} targets unknown object "${action.object}"`
        const decision: OntologyDecision = { decision: 'deny', risk, reason }
        await emitAudit({ domainId, actionId, actor, decision: 'deny', risk, paramsHash, result: reason })
        return { ok: false, decision, error: reason }
      }

      const paramSchema = buildActionParamsSchema(action)
      const parsedParams = paramSchema.safeParse(rawParams)
      if (!parsedParams.success) {
        const error = `invalid params for ${domainId}.${actionId}: ${formatZodErrorList(parsedParams.error).join('; ')}`
        const decision: OntologyDecision = { decision: 'deny', risk, reason: error }
        await emitAudit({ domainId, actionId, actor, decision: 'deny', risk, paramsHash, result: error })
        return { ok: false, decision, error }
      }
      const params = parsedParams.data
      const requestedProjectId = typeof params.projectId === 'string' ? params.projectId : undefined

      const policy = evaluatePolicy(schema, action, actor, requestedProjectId)
      if (policy.decision === 'deny') {
        const decision: OntologyDecision = { decision: 'deny', risk, reason: policy.reason }
        await emitAudit({
          domainId,
          actionId,
          actor,
          projectId: requestedProjectId,
          decision: 'deny',
          risk,
          paramsHash,
          result: policy.reason,
        })
        return { ok: false, decision, error: policy.reason }
      }

      // A Bot's approval policy may lower the approval threshold for this call.
      // It never lifts a deny rule or the built-in role invariants above.
      const floor = input?.approvalFloor
      const relaxedByFloor = policy.decision === 'require_approval'
        && input?.approvalGranted !== true
        && floor !== undefined
        && riskRank(risk) < riskRank(floor)
      if (relaxedByFloor) {
        await emitAudit({
          domainId,
          actionId,
          actor,
          projectId: requestedProjectId,
          decision: 'allow',
          risk,
          paramsHash,
          result: `approval policy: risk ${risk} below floor ${floor}; ${policy.reason}`,
        })
      }

      if (policy.decision === 'require_approval' && input?.approvalGranted !== true && !relaxedByFloor) {
        const decision: OntologyDecision = { decision: 'require_approval', risk, reason: policy.reason }
        await emitAudit({
          domainId,
          actionId,
          actor,
          projectId: requestedProjectId,
          decision: 'require_approval',
          risk,
          paramsHash,
          result: policy.reason,
        })
        return { ok: false, decision, approvalRequired: true, error: `approval required: ${policy.reason}` }
      }

      const decision: OntologyDecision =
        policy.decision === 'require_approval'
          ? { decision: 'allow', risk, reason: relaxedByFloor ? `approval policy: risk ${risk} below floor ${floor}` : `approval granted; ${policy.reason}` }
          : { decision: 'allow', risk, reason: policy.reason }
      const projectId = action.projectScoped ? actor.projectId : undefined

      try {
        const store = ensureStore(domainId)
        const execution = executeMockConnector({
          domainId,
          schema,
          action,
          object,
          params,
          actor,
          ...(projectId !== undefined ? { projectId } : {}),
          store,
        })
        const verified = execution.verify()
        const receipt: OntologyReceipt = {
          id: createReceiptId(),
          domain: domainId,
          action: action.id,
          connector: action.connector,
          at: new Date().toISOString(),
          ...(projectId !== undefined ? { projectId } : {}),
          ...(execution.instanceId !== undefined ? { instanceId: execution.instanceId } : {}),
          paramsHash,
          approvalGranted: input?.approvalGranted === true,
          verified,
          latencyMs: Date.now() - startedAt,
        }
        if (!verified) {
          await emitAudit({
            domainId,
            actionId,
            actor,
            projectId,
            decision: 'failed',
            risk,
            paramsHash,
            result: 'read-back verification failed',
            receipt: { ...receipt },
          })
          return {
            ok: false,
            decision,
            receipt: { ...receipt } as unknown as Record<string, unknown>,
            error: `execution verification failed for ${domainId}.${action.id}`,
          }
        }
        await emitAudit({
          domainId,
          actionId,
          actor,
          projectId,
          decision: 'executed',
          risk,
          paramsHash,
          result: `${action.id} executed and verified`,
          receipt: { ...receipt } as unknown as Record<string, unknown>,
        })
        return {
          ok: true,
          decision,
          result: execution.result,
          receipt: { ...receipt } as unknown as Record<string, unknown>,
        }
      } catch (error) {
        const message =
          error instanceof ConnectorError
            ? `[${error.code}] ${error.message}`
            : error instanceof Error
              ? error.message
              : String(error)
        await emitAudit({ domainId, actionId, actor, projectId, decision: 'failed', risk, paramsHash, result: message })
        return { ok: false, decision, error: message }
      }
    },

    async listVersions(domainId: string): Promise<number[]> {
      return publishedVersions(dataDir, domainId)
    },

    async getSchemaVersion(domainId: string, version: number): Promise<OntologySchemaBundle | undefined> {
      const snapshot = readVersionSnapshot(dataDir, domainId, version)
      if (!snapshot) return undefined
      const result = validateSchemaBundle(snapshot, domainId)
      if (!result.ok || !result.schema) return undefined
      return { ...result.schema, manifest: { ...result.schema.manifest, version, status: 'published' } }
    },

    async rollback(domainId: string, version: number): Promise<{ ok: boolean; version: number; errors?: string[] }> {
      const versions = publishedVersions(dataDir, domainId)
      if (!versions.includes(version)) {
        return {
          ok: false,
          version: readCurrentPointer(dataDir, domainId)?.version ?? 0,
          errors: [`cannot roll back ${domainId}: version ${version} not found (available: ${versions.join(', ') || 'none'})`],
        }
      }
      writeCurrentPointer(dataDir, { domain: domainId, version, publishedAt: new Date().toISOString() })
      return { ok: true, version }
    },

    async seedInstances(domainId: string): Promise<{ inserted: number }> {
      // Validate the domain exists before touching the instance store.
      loadSchemaOrThrow(domainId)
      const store = getStore(domainId)
      return { inserted: store.ensureSeeded() }
    },
  }
}
