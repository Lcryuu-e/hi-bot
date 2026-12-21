/**
 * Import one worker Bot from the shareable Markdown preset.
 *
 * The dialog previews the parsed identity and library documents before creating
 * anything, then posts the same markdown to the Host importer.
 * @module @deepseek-ai/dsh-ea-ui/client/bots/BotImportDialog
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Bot } from '@ea/shared'
import { API_BASE, botsApi, type BotImportPreview } from '../api.ts'
import { Badge, Field, Modal, TextArea } from '../components.tsx'

/** Props of the Bot preset import dialog. */
export interface BotImportDialogProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly onImported: (bot: Bot) => void
}

const GROUP_LABELS = { role: '岗位要求', work: '工作说明', constraint: '约束' } as const

interface DesktopSaveResult { status: 'saved' | 'cancelled' | 'requested' | 'error'; path?: string }
interface DesktopFileActionsLike {
  save: (input: { url: string; name?: string; mediaType?: string; mode: 'download' | 'saveAs' }) => Promise<DesktopSaveResult>
}

function browserDownload(url: string, filename: string): void {
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

/** Render the Markdown import flow. */
export function BotImportDialog({ open, onClose, onImported }: BotImportDialogProps): ReactNode {
  const [markdown, setMarkdown] = useState('')
  const [preview, setPreview] = useState<BotImportPreview | undefined>(undefined)
  const [busy, setBusy] = useState<'preview' | 'import' | 'template' | 'spec' | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const [fileName, setFileName] = useState<string | undefined>(undefined)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setMarkdown('')
    setPreview(undefined)
    setError(undefined)
    setNotice(undefined)
    setFileName(undefined)
    setBusy(undefined)
  }, [open])

  const parse = (): void => {
    if (busy !== undefined) return
    if (markdown.trim() === '') { setError('请先粘贴模板或选择 Markdown 文件。'); return }
    setBusy('preview')
    setError(undefined)
    void botsApi.previewImport(markdown).then((next) => {
      setPreview(next)
      setError(undefined)
    }).catch((cause: unknown) => {
      setPreview(undefined)
      setError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => setBusy(undefined))
  }

  const importBot = (): void => {
    if (preview === undefined || busy !== undefined) return
    setBusy('import')
    setError(undefined)
    void botsApi.importMarkdown(markdown).then((bot) => {
      onImported(bot)
      onClose()
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(undefined))
  }

  const downloadTemplate = (): void => {
    if (busy !== undefined) return
    setError(undefined)
    setNotice(undefined)
    const desktop = (window as Window & { dshDesktop?: { fileActions?: DesktopFileActionsLike } }).dshDesktop?.fileActions
    if (desktop === undefined) {
      const url = new URL(`${API_BASE}/api/bots/import/template?download=1`, window.location.href).href
      browserDownload(url, 'bot-template.md')
      void botsApi.importTemplate().then((result) => {
        setMarkdown(current => current.trim() === '' ? result.content : current)
        setPreview(undefined)
        setNotice('浏览器未保存文件时，模板已填入下方编辑器，可直接复制。')
      }).catch(() => {
        setNotice('已发起下载，请查看浏览器下载记录。')
      })
      return
    }
    setBusy('template')
    void botsApi.importTemplate().then(async (result) => {
      setMarkdown(current => current.trim() === '' ? result.content : current)
      const blobUrl = URL.createObjectURL(new Blob([result.content], { type: 'text/markdown' }))
      try {
        const saved = await desktop.save({
          url: blobUrl,
          name: result.filename || 'bot-template.md',
          mediaType: 'text/markdown',
          mode: 'download',
        })
        if (saved.status === 'saved') setNotice(`模板已保存到：${saved.path ?? '下载目录'}`)
        if (saved.status === 'requested') setNotice('已发起下载，请查看系统下载记录。')
        if (saved.status === 'error') setError('模板保存失败，请重试。')
      } finally {
        URL.revokeObjectURL(blobUrl)
      }
    })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(undefined))
  }

  const downloadDesignSpec = (): void => {
    if (busy !== undefined) return
    setError(undefined)
    setNotice(undefined)
    const desktop = (window as Window & { dshDesktop?: { fileActions?: DesktopFileActionsLike } }).dshDesktop?.fileActions
    if (desktop === undefined) {
      const url = new URL(`${API_BASE}/api/bots/import/design-spec?download=1`, window.location.href).href
      browserDownload(url, 'HIBOT-BOT-DESIGN.md')
      setNotice('已发起设计规范下载，请查看浏览器下载记录。')
      return
    }
    setBusy('spec')
    void botsApi.importDesignSpec().then(async (result) => {
      const blobUrl = URL.createObjectURL(new Blob([result.content], { type: 'text/markdown' }))
      try {
        const saved = await desktop.save({
          url: blobUrl,
          name: result.filename,
          mediaType: 'text/markdown',
          mode: 'download',
        })
        if (saved.status === 'saved') setNotice(`设计规范已保存到：${saved.path ?? '下载目录'}`)
        if (saved.status === 'requested') setNotice('已发起下载，请查看系统下载记录。')
        if (saved.status === 'error') setError('设计规范保存失败，请重试。')
      } finally {
        URL.revokeObjectURL(blobUrl)
      }
    })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(undefined))
  }

  const copyTemplate = (): void => {
    if (busy !== undefined) return
    setError(undefined)
    setNotice(undefined)
    setBusy('template')
    void botsApi.importTemplate().then(async (result) => {
      try {
        await navigator.clipboard.writeText(result.content)
        setNotice('模板已复制到剪贴板。')
      } catch {
        setMarkdown(result.content)
        setNotice('剪贴板不可用，已填入编辑器，请手动复制。')
      }
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(undefined))
  }

  const readFile = (file: File | undefined): void => {
    if (file === undefined) return
    setFileName(file.name)
    setPreview(undefined)
    setError(undefined)
    const reader = new FileReader()
    reader.onload = () => setMarkdown(String(reader.result ?? ''))
    reader.onerror = () => setError('读取文件失败。')
    reader.readAsText(file, 'utf-8')
  }

  const groups = preview === undefined ? [] : (['role', 'work', 'constraint'] as const).map(group => ({
    group,
    items: preview.library.filter(file => file.group === group),
  }))

  return (
    <Modal
      open={open}
      title="导入 Bot 模板"
      subtitle="Markdown 模板 -> 预览身份与资料库 -> 创建一个子 Bot"
      onClose={onClose}
      width={760}
      footer={(
        <div className="ea-control-actions">
          <button type="button" className="ea-btn" onClick={onClose} disabled={busy !== undefined}>取消</button>
          <button type="button" className="ea-btn" onClick={downloadTemplate} disabled={busy !== undefined}>{busy === 'template' ? '保存中…' : '下载模板'}</button>
          <button type="button" className="ea-btn" onClick={downloadDesignSpec} disabled={busy !== undefined}>{busy === 'spec' ? '保存中…' : '下载设计规范'}</button>
          <button type="button" className="ea-btn" onClick={parse} disabled={busy !== undefined}>{busy === 'preview' ? '解析中…' : '解析预览'}</button>
          <button type="button" className="ea-btn ea-btn-primary" onClick={importBot} disabled={preview === undefined || busy !== undefined}>
            {busy === 'import' ? '导入中…' : '导入 Bot'}
          </button>
        </div>
      )}
    >
      <div className="ea-bot-import">
        <div className="ea-bot-import-tools">
          <button type="button" className="ea-btn ea-btn-sm" onClick={() => inputRef.current?.click()} disabled={busy !== undefined}>选择 Markdown 文件</button>
          <button type="button" className="ea-btn ea-btn-sm" onClick={copyTemplate} disabled={busy !== undefined}>复制模板</button>
          <input
            ref={inputRef}
            className="ea-hidden-input"
            type="file"
            accept=".md,.markdown,text/markdown,text/plain"
            onChange={(event) => readFile(event.currentTarget.files?.[0])}
          />
          {fileName === undefined ? <span className="ea-role">或直接粘贴 Markdown 内容</span> : <span className="ea-role">已选择：{fileName}</span>}
        </div>
        <Field label="Markdown 模板" required hint="包含名称、岗位、人设、岗位要求、工作说明、约束；配套规范可点「下载设计规范」。">
          <TextArea value={markdown} onChange={(value) => { setMarkdown(value); setPreview(undefined) }} rows={12} placeholder="粘贴 Bot 模板…" />
        </Field>
        {error !== undefined ? <p className="ea-error">{error}</p> : null}
        {notice === undefined ? null : <p className="ea-bot-import-notice">{notice}</p>}
        {preview === undefined ? null : (
          <div className="ea-bot-import-preview">
            <div className="ea-bot-import-head">
              <div><strong>{preview.name}</strong><span>{preview.role}</span></div>
              <Badge tone="ok">子 Bot</Badge>
            </div>
            <div className="ea-bot-import-groups">
              {groups.map(group => (
                <div className="ea-bot-import-group" key={group.group}>
                  <span>{GROUP_LABELS[group.group]}</span>
                  <strong>{group.items.length}</strong>
                  {group.items.length === 0 ? <small>—</small> : <small>{group.items.map(item => item.title).join(' · ')}</small>}
                </div>
              ))}
            </div>
            {preview.warnings.length > 0 ? <div className="ea-bot-import-warnings">{preview.warnings.map(warning => <p key={warning}>⚠ {warning}</p>)}</div> : null}
            <details className="ea-bot-import-persona"><summary>查看人设</summary><pre>{preview.persona}</pre></details>
          </div>
        )}
      </div>
    </Modal>
  )
}
