/**
 * Data & backup tab: export the portable configuration, import a bundle, and
 * take a whole-directory backup.
 */
import { useRef, useState, type ReactNode } from 'react'
import type { BackupInfo, ConfigBundle, ConfigImportReport } from '@ea/shared'
import { settingsApi } from '../api.ts'
import { ErrorBanner, Section } from '../components.tsx'
import { downloadJson, invalidate, useApiData } from '../data.ts'

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function formatTime(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString('zh-CN', { hour12: false })
}

/** Render the data and backup tab. */
export function DataPanel(): ReactNode {
  const backups = useApiData<BackupInfo[]>('ea:settings:backups', settingsApi.backups, { cacheMs: 2_000 })
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<string | undefined>(undefined)
  const [message, setMessage] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [report, setReport] = useState<ConfigImportReport | undefined>(undefined)

  const exportConfig = (): void => {
    setPending('export')
    setError(undefined)
    setMessage(undefined)
    void settingsApi.exportConfig().then((bundle: ConfigBundle) => {
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
      downloadJson(`ea-config-${stamp}.json`, bundle)
      setMessage(`已导出 ${bundle.bots.length} 个 Bot、${bundle.triggers.length} 个触发器。`)
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setPending(undefined))
  }

  const importFile = (file: File): void => {
    setPending('import')
    setError(undefined)
    setMessage(undefined)
    setReport(undefined)
    void file.text().then((text) => {
      const parsed = JSON.parse(text) as ConfigBundle
      return settingsApi.importConfig(parsed)
    }).then((result) => {
      setReport(result)
      setMessage('配置已合并；导入前的数据已自动备份。')
      invalidate('ea:bots')
      invalidate(/^ea:bot/)
      invalidate('ea:settings:backups')
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => { setPending(undefined); if (fileRef.current !== null) fileRef.current.value = '' })
  }

  const backupNow = (): void => {
    setPending('backup')
    setError(undefined)
    setMessage(undefined)
    void settingsApi.backup().then((info) => {
      setMessage(`备份完成：${info.path}`)
      backups.refresh()
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setPending(undefined))
  }

  const latest = backups.data?.[0]
  const dataDir = latest === undefined ? undefined : latest.path.replace(/\/backups\/[^/]+$/, '')

  return (
    <div className="ea-settings-section">
      <Section title="配置导出">
        <p className="ea-role">导出 Bot、默认值与触发器；项目只作参考、不参与导入。文件不含凭证。</p>
        <div className="ea-control-actions">
          <button className="ea-btn" onClick={exportConfig} disabled={pending !== undefined}>
            {pending === 'export' ? '导出中…' : '导出配置'}
          </button>
        </div>
      </Section>

      <Section title="配置导入">
        <p className="ea-role">按 ID 合并：同 ID 覆盖，新 ID 新增。导入前自动备份整份数据。</p>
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
          <button className="ea-btn" onClick={() => fileRef.current?.click()} disabled={pending !== undefined}>
            {pending === 'import' ? '导入中…' : '选择配置文件'}
          </button>
        </div>
        {report !== undefined ? (
          <div className="ea-import-report">
            <p>Bot：新增 {report.bots.created} / 覆盖 {report.bots.updated} / 跳过 {report.bots.skipped}</p>
            <p>触发器：新增 {report.triggers.created} / 覆盖 {report.triggers.updated} / 跳过 {report.triggers.skipped}</p>
            <p>项目：跳过 {report.projects.skipped}</p>
            {report.warnings.length > 0 ? (
              <ul className="ea-error-list">{report.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
            ) : null}
            {report.backupPath !== undefined ? <p className="ea-muted">备份：{report.backupPath}</p> : null}
          </div>
        ) : null}
      </Section>

      <Section title="数据备份">
        <p className="ea-role">把整个数据目录复制一份（不含历史备份）；恢复时把目录复制回来即可。</p>
        <div className="ea-control-actions">
          <button className="ea-btn ea-btn-primary" onClick={backupNow} disabled={pending !== undefined}>
            {pending === 'backup' ? '备份中…' : '立即备份'}
          </button>
          <button className="ea-btn" onClick={backups.refresh}>刷新列表</button>
        </div>
        {dataDir !== undefined ? <p className="ea-muted">数据目录：{dataDir}</p> : null}
        {backups.error !== undefined ? <ErrorBanner message={backups.error} onRetry={backups.refresh} /> : null}
        {backups.data !== undefined && backups.data.length > 0 ? (
          <ul className="ea-backup-list">
            {backups.data.slice(0, 5).map(item => (
              <li key={item.path}>
                <span>{formatTime(item.createdAt)}</span>
                <span className="ea-muted">{formatBytes(item.bytes)} · {item.counts.bots} Bot / {item.counts.projects} 项目</span>
              </li>
            ))}
          </ul>
        ) : backups.loading ? null : <p className="ea-muted">暂无备份。</p>}
      </Section>

      {error !== undefined ? <p className="ea-error">{error}</p> : null}
      {message !== undefined ? <p className="ea-muted">{message}</p> : null}
    </div>
  )
}
