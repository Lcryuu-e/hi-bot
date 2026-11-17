/**
 * Ontology data tab: browse instances by object type and import them from a
 * JSON file (company knowledge such as employees, teams and clients).
 */
import { useMemo, useRef, useState, type ReactNode } from 'react'
import type { OntologyInstanceImportRecord, OntologyInstanceImportResult } from '@ea/shared'
import { ontologyApi } from '../api.ts'
import { ErrorBanner, Field, Section, Select } from '../components.tsx'
import { invalidate, useApiData } from '../data.ts'
import { OrgGraph } from './ontology/OrgGraph.tsx'

interface SchemaObject {
  id?: string
  name?: string
  label?: string
}

function parseRecords(text: string): OntologyInstanceImportRecord[] {
  const parsed = JSON.parse(text) as unknown
  const rows = Array.isArray(parsed)
    ? parsed
    : parsed !== null && typeof parsed === 'object' && Array.isArray((parsed as { records?: unknown }).records)
      ? (parsed as { records: unknown[] }).records
      : undefined
  if (rows === undefined) throw new Error('文件应为实例数组，或包含 records 数组的对象')
  return rows.map((row, index) => {
    const record = row as { type?: unknown; id?: unknown; data?: unknown }
    if (typeof record.type !== 'string' || typeof record.id !== 'string') {
      throw new Error(`第 ${index + 1} 条缺少 type 或 id`)
    }
    return {
      type: record.type,
      id: record.id,
      data: record.data !== null && typeof record.data === 'object' ? record.data as Record<string, unknown> : {},
    }
  })
}

/** Render the instance browser and importer. */
export function OntologyData({ domain }: { domain: string }): ReactNode {
  const schema = useApiData<{ domain: string; version: number; schema: Record<string, unknown> }>(
    `ontology:schema:${domain}`,
    () => ontologyApi.get(domain),
    { cacheMs: 10_000 },
  )
  const objects = useMemo<SchemaObject[]>(() => {
    const raw = schema.data?.schema?.objects ?? (schema.data?.schema as { schema?: { objects?: unknown } } | undefined)?.schema?.objects
    return Array.isArray(raw) ? raw as SchemaObject[] : []
  }, [schema.data])
  const types = objects.map(item => ({ value: String(item.id ?? item.name ?? ''), label: String(item.label ?? item.id ?? '') })).filter(item => item.value !== '')
  const [type, setType] = useState<string | undefined>(undefined)
  const activeType = type ?? types[0]?.value ?? ''
  const instances = useApiData<unknown[]>(
    `ontology:instances:${domain}:${activeType}`,
    () => ontologyApi.instances(domain, { type: activeType, limit: 50 }),
    { cacheMs: 5_000, enabled: activeType !== '' },
  )
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<OntologyInstanceImportResult | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  const importFile = (file: File): void => {
    setPending(true)
    setError(undefined)
    setResult(undefined)
    void file.text().then((text) => ontologyApi.importInstances(domain, parseRecords(text)))
      .then((imported) => {
        setResult(imported)
        invalidate(new RegExp(`^ontology:instances:${domain}:`))
        instances.refresh()
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => { setPending(false); if (fileRef.current !== null) fileRef.current.value = '' })
  }

  return (
    <div className="ea-settings-section">
      <OrgGraph domain={domain} />

      <Section title="其他对象">
        <div className="ea-form-grid">
          <Field label="类型">
            <Select value={activeType} onChange={setType} options={types} disabled={types.length === 0} />
          </Field>
        </div>
        {instances.error !== undefined ? <ErrorBanner message={instances.error} onRetry={instances.refresh} /> : null}
        {instances.loading && (instances.data ?? []).length === 0 ? <p className="ea-muted">读取中…</p> : null}
        {(instances.data ?? []).length === 0 && !instances.loading ? <p className="ea-muted">该类型暂无实例，可从右上角导入。</p> : null}
        <div className="ea-table-wrap">
          <table className="ea-table ea-table-compact">
            <thead>
              <tr><th>ID</th><th>名称/摘要</th><th>字段</th></tr>
            </thead>
            <tbody>
              {(instances.data ?? []).map((row, index) => {
                const record = row as { id?: string; type?: string; data?: Record<string, unknown>; [key: string]: unknown }
                const flat: Record<string, unknown> = {}
                for (const [key, value] of Object.entries(record)) {
                  if (key === 'id' || key === 'type' || key === 'projectId' || key === 'createdAt' || key === 'updatedAt' || key === 'deleted' || key === 'data') continue
                  flat[key] = value
                }
                Object.assign(flat, record.data ?? {})
                const name = String(flat.name ?? flat.title ?? '—')
                const detail = Object.entries(flat).filter(([key]) => key !== 'name' && key !== 'title').slice(0, 4).map(([key, value]) => `${key}: ${String(value)}`).join(' · ')
                return (
                  <tr key={String(record.id ?? index)}>
                    <td><span className="ea-mono">{record.id ?? '—'}</span><div className="ea-table-sub">{record.type ?? ''}</div></td>
                    <td>{name}</td>
                    <td className="ea-muted">{detail || '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="导入数据">
        <p className="ea-role">JSON 数组，每项含 type、id、data；按 type + id 覆盖。员工需带 teamId（团队），客户负责人用 ownerId。</p>
        <div className="ea-control-actions">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file !== undefined) importFile(file)
            }}
          />
          <button type="button" className="ea-btn" onClick={() => fileRef.current?.click()} disabled={pending}>
            {pending ? '导入中…' : '选择实例文件'}
          </button>
        </div>
        {result !== undefined ? (
          <div className="ea-import-report">
            <p>新增 {result.imported} / 更新 {result.updated} / 跳过 {result.skipped}</p>
            {result.errors.length > 0 ? <ul className="ea-error-list">{result.errors.slice(0, 20).map(message => <li key={message}>{message}</li>)}</ul> : null}
          </div>
        ) : null}
        {error !== undefined ? <p className="ea-error">{error}</p> : null}
      </Section>
    </div>
  )
}
