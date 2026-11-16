/**
 * Ontology tab: read-only domain cards plus instance import (company data such
 * as employees, teams and client owners).
 */
import { useRef, useState, type ReactNode } from 'react'
import { OntologyDomainSummary, OntologyInstanceImportRecord, OntologyInstanceImportResult } from '@ea/shared'
import { ontologyApi } from '../api.ts'
import { Badge, ErrorBanner, Section, Select } from '../components.tsx'
import { invalidate, useApiData } from '../data.ts'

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

/** Render the ontology tab. */
export function OntologyPanel(): ReactNode {
  const domains = useApiData<OntologyDomainSummary[]>('ont:domains', ontologyApi.list, { cacheMs: 4_000 })
  const [domain, setDomain] = useState<string | undefined>(undefined)
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<OntologyInstanceImportResult | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  const list = domains.data ?? []
  const active = domain ?? list[0]?.id

  const importFile = (file: File): void => {
    if (active === undefined) return
    setPending(true)
    setError(undefined)
    setResult(undefined)
    void file.text().then((text) => {
      const records = parseRecords(text)
      return ontologyApi.importInstances(active, records)
    }).then((imported) => {
      setResult(imported)
      invalidate(`ontology:instances:${active}:*`)
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => { setPending(false); if (fileRef.current !== null) fileRef.current.value = '' })
  }

  return (
    <div className="ea-settings-section">
      <Section title="本体域">
        <p className="ea-role">域结构随产品发布，启动时自动同步；这里只读展示版本与规模。</p>
        {domains.error !== undefined ? <ErrorBanner message={domains.error} onRetry={domains.refresh} /> : null}
        {domains.loading && list.length === 0 ? <p className="ea-muted">读取中…</p> : null}
        <div className="ea-ontology-cards">
          {list.map(item => (
            <div className="ea-ontology-card" key={item.id}>
              <div className="ea-row-title">{item.label} <span className="ea-muted">{item.id}</span></div>
              <div className="ea-row-sub">
                v{item.version} · {item.status === 'published' ? '已发布' : '草稿'} · {item.objectCount} 对象 / {item.actionCount} 动作
              </div>
              <Badge tone={item.status === 'published' ? 'ok' : 'warn'}>{item.status === 'published' ? '已发布' : '草稿'}</Badge>
            </div>
          ))}
        </div>
      </Section>

      <Section title="实例导入">
        <p className="ea-role">
          导入客户、员工、团队等公司知识。文件为 JSON 数组（每项含 type、id、data），按 type + id 覆盖。
        </p>
        <div className="ea-form-grid">
          <Select
            value={active ?? ''}
            onChange={setDomain}
            options={list.map(item => ({ value: item.id, label: item.label }))}
            disabled={list.length === 0}
          />
        </div>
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
          <button className="ea-btn" onClick={() => fileRef.current?.click()} disabled={pending || active === undefined}>
            {pending ? '导入中…' : '选择实例文件'}
          </button>
        </div>
        {result !== undefined ? (
          <div className="ea-import-report">
            <p>新增 {result.imported} / 更新 {result.updated} / 跳过 {result.skipped}</p>
            {result.errors.length > 0 ? (
              <ul className="ea-error-list">{result.errors.slice(0, 20).map(message => <li key={message}>{message}</li>)}</ul>
            ) : null}
          </div>
        ) : null}
        {error !== undefined ? <p className="ea-error">{error}</p> : null}
      </Section>
    </div>
  )
}
