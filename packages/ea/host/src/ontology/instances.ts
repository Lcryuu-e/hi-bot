/**
 * JSONL instance layer for ontology domains.
 *
 * One record per line: `{ id, type, projectId?, data, createdAt, updatedAt, deleted? }`.
 * Project-scoped records carry `projectId` at the top level so the runtime can
 * enforce cross-project isolation on reads through actions as well as writes.
 */
import { randomBytes } from 'node:crypto'
import { instancesFilePath, appendJsonLine, atomicWriteFile, pathExists, readJsonLines } from './storage.ts'
import type { OntologyInstanceRecord, OntologyInstanceView } from './types.ts'

export const DEFAULT_SEARCH_LIMIT = 20
export const MAX_SEARCH_LIMIT = 200

const ID_PREFIXES: Record<string, string> = {
  Client: 'cli',
  Project: 'prj',
  Task: 'tsk',
  Deliverable: 'dlv',
  Approval: 'apr',
}

export function createInstanceId(type: string): string {
  const prefix = ID_PREFIXES[type] ?? (type.toLowerCase().slice(0, 3) || 'obj')
  return `${prefix}_${Date.now().toString(36)}${randomBytes(3).toString('hex')}`
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
}

export function parseInstanceRecord(value: unknown): OntologyInstanceRecord | undefined {
  const record = asRecord(value)
  if (!record) return undefined
  if (typeof record.id !== 'string' || record.id.length === 0) return undefined
  if (typeof record.type !== 'string' || record.type.length === 0) return undefined
  const data = asRecord(record.data) ?? {}
  const fallback = new Date(0).toISOString()
  return {
    id: record.id,
    type: record.type,
    ...(typeof record.projectId === 'string' && record.projectId.length > 0 ? { projectId: record.projectId } : {}),
    data,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : fallback,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : fallback,
    ...(record.deleted === true ? { deleted: true } : {}),
  }
}

/** Flatten an instance for API/tool consumers: `{ ...data, id, type, projectId }`. */
export function toInstanceView(record: OntologyInstanceRecord): OntologyInstanceView {
  return {
    ...record.data,
    id: record.id,
    type: record.type,
    ...(record.projectId !== undefined ? { projectId: record.projectId } : {}),
  }
}

export function clampSearchLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_SEARCH_LIMIT
  return Math.min(MAX_SEARCH_LIMIT, Math.max(1, Math.floor(limit)))
}

function collectSearchText(value: unknown, out: string[], depth: number): void {
  if (value === null || value === undefined) return
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    out.push(String(value))
    return
  }
  if (depth <= 0) return
  if (Array.isArray(value)) {
    for (const item of value) collectSearchText(item, out, depth - 1)
    return
  }
  for (const nested of Object.values(asRecord(value) ?? {})) collectSearchText(nested, out, depth - 1)
}

function matchesQuery(record: OntologyInstanceRecord, query: string): boolean {
  const haystack: string[] = [record.id, record.type]
  if (record.projectId) haystack.push(record.projectId)
  for (const value of Object.values(record.data)) collectSearchText(value, haystack, 2)
  return haystack.join('\n').toLowerCase().includes(query)
}

function compareRecords(a: OntologyInstanceRecord, b: OntologyInstanceRecord): number {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1
  return a.id.localeCompare(b.id)
}

export class OntologyInstanceStore {
  private readonly filePath: string

  constructor(
    dataDir: string,
    private readonly domainId: string,
    private readonly seedContent?: string,
  ) {
    this.filePath = instancesFilePath(dataDir, this.domainId)
  }

  get file(): string {
    return this.filePath
  }

  /** All records, optionally including soft-deleted ones. */
  list(includeDeleted = false): OntologyInstanceRecord[] {
    const raw = readJsonLines(this.filePath)
    const records: OntologyInstanceRecord[] = []
    for (const row of raw) {
      const record = parseInstanceRecord(row)
      if (!record) continue
      if (!includeDeleted && record.deleted === true) continue
      records.push(record)
    }
    return records
  }

  /**
   * Ensure the instance store exists; copies the repo demo seed when the store
   * is missing or empty. Returns the number of seeded records.
   */
  ensureSeeded(): number {
    const existing = this.list(true)
    if (existing.length > 0) return 0
    const seeded = this.parseSeed()
    if (seeded.length === 0) {
      if (!pathExists(this.filePath)) atomicWriteFile(this.filePath, '')
      return 0
    }
    atomicWriteFile(this.filePath, `${seeded.map(record => JSON.stringify(record)).join('\n')}\n`)
    return seeded.length
  }

  /**
   * Reconcile the packaged seed with a non-empty store: append records whose id
   * is absent. Soft-deleted ids stay deleted, and user edits are never touched.
   * @returns the number of seed records appended.
   */
  ensureSeedPresent(): number {
    const existing = this.list(true)
    if (existing.length === 0) return this.ensureSeeded()
    const known = new Set(existing.map(record => record.id))
    const missing = this.parseSeed().filter(record => !known.has(record.id))
    if (missing.length === 0) return 0
    const merged = [...existing, ...missing]
    atomicWriteFile(this.filePath, `${merged.map(record => JSON.stringify(record)).join('\n')}\n`)
    return missing.length
  }

  private parseSeed(): OntologyInstanceRecord[] {
    if (!this.seedContent) return []
    const records: OntologyInstanceRecord[] = []
    const seen = new Set<string>()
    for (const line of this.seedContent.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (trimmed === '') continue
      let parsed: unknown
      try {
        parsed = JSON.parse(trimmed) as unknown
      } catch {
        continue
      }
      const record = parseInstanceRecord(parsed)
      if (!record || seen.has(record.id)) continue
      seen.add(record.id)
      records.push(record)
    }
    return records
  }

  find(type: string, id: string): OntologyInstanceRecord | undefined {
    return this.list().find(record => record.type === type && record.id === id)
  }

  search(type: string, query: string, limit?: number, projectId?: string): OntologyInstanceRecord[] {
    const normalizedQuery = query.trim().toLowerCase()
    const matches = this.list().filter((record) => {
      if (record.type !== type) return false
      if (projectId !== undefined && record.projectId !== projectId) return false
      return normalizedQuery === '' || matchesQuery(record, normalizedQuery)
    })
    matches.sort(compareRecords)
    return matches.slice(0, clampSearchLimit(limit))
  }

  /** Search across types; used by the Host `?type=*` instances API. */
  searchAny(query: string, limit?: number, allowedTypes?: readonly string[]): OntologyInstanceRecord[] {
    const normalizedQuery = query.trim().toLowerCase()
    const allowed = allowedTypes ? new Set(allowedTypes) : undefined
    const matches = this.list().filter((record) => {
      if (allowed && !allowed.has(record.type)) return false
      return normalizedQuery === '' || matchesQuery(record, normalizedQuery)
    })
    matches.sort(compareRecords)
    return matches.slice(0, clampSearchLimit(limit))
  }

  insert(record: OntologyInstanceRecord): void {
    appendJsonLine(this.filePath, record)
  }

  /** Merge `patch` into an instance's data. Returns the updated record (or undefined). */
  update(type: string, id: string, patch: Record<string, unknown>): OntologyInstanceRecord | undefined {
    const all = this.list(true)
    const index = all.findIndex(record => record.type === type && record.id === id)
    if (index === -1) return undefined
    const current = all[index]
    if (!current || current.deleted === true) return undefined
    const updated: OntologyInstanceRecord = {
      ...current,
      data: { ...current.data, ...patch },
      updatedAt: new Date().toISOString(),
    }
    all[index] = updated
    this.writeAll(all)
    return updated
  }

  /** Soft-delete an instance. Returns the tombstoned record (or undefined). */
  softDelete(type: string, id: string): OntologyInstanceRecord | undefined {
    const all = this.list(true)
    const index = all.findIndex(record => record.type === type && record.id === id)
    if (index === -1) return undefined
    const current = all[index]
    if (!current || current.deleted === true) return undefined
    const updated: OntologyInstanceRecord = { ...current, deleted: true, updatedAt: new Date().toISOString() }
    all[index] = updated
    this.writeAll(all)
    return updated
  }

  private writeAll(records: OntologyInstanceRecord[]): void {
    atomicWriteFile(this.filePath, records.length === 0 ? '' : `${records.map(record => JSON.stringify(record)).join('\n')}\n`)
  }
}
