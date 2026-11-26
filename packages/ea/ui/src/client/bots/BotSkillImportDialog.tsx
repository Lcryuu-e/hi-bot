/** Import a complete GitHub or local skill directory into one Bot. */
import { useEffect, useState, type ReactNode } from 'react'
import type { Bot } from '@ea/shared'
import { skillsApi, type GithubSkillPreview } from '../api.ts'
import { Badge, Field, Modal, TextInput } from '../components.ts'

/** Props of the GitHub skill import dialog. */
type ImportMode = 'github' | 'local'

interface DirectoryPickerBridge {
  pick: () => Promise<string | null>
}

function directoryPicker(): DirectoryPickerBridge | undefined {
  return (globalThis as { __DSH_DIRECTORY_PICKER__?: DirectoryPickerBridge }).__DSH_DIRECTORY_PICKER__
}

export interface BotSkillImportDialogProps {
  readonly open: boolean
  readonly botId: string
  readonly onClose: () => void
  readonly onImported: (bot: Bot) => void
}

/** Render URL → preview → import for a multi-file skill directory. */
export function BotSkillImportDialog({ open, botId, onClose, onImported }: BotSkillImportDialogProps): ReactNode {
  const [mode, setMode] = useState<ImportMode>('github')
  const [url, setUrl] = useState('')
  const [preview, setPreview] = useState<GithubSkillPreview | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (!open) return
    setMode('github')
    setUrl('')
    setPreview(undefined)
    setLoading(false)
    setImporting(false)
    setError(undefined)
  }, [open])

  const fetchPreview = (): void => {
    if (url.trim() === '' || loading) return
    setLoading(true)
    setError(undefined)
    setPreview(undefined)
    const request = mode === 'github' ? skillsApi.previewGithub(url.trim()) : skillsApi.previewLocal(url.trim())
    void request.then(setPreview).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => { setLoading(false) })
  }

  const chooseLocalPath = (): void => {
    const picker = directoryPicker()
    if (picker === undefined) {
      setError('当前环境不支持系统目录选择；请直接输入绝对路径，或使用桌面版。')
      return
    }
    setError(undefined)
    void picker.pick().then((selected) => {
      if (selected === null) return
      setUrl(selected)
      setPreview(undefined)
    }).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    })
  }

  const importSkill = (): void => {
    if (preview === undefined || importing) return
    setImporting(true)
    setError(undefined)
    const request = mode === 'github' ? skillsApi.importGithub(botId, preview.previewId) : skillsApi.importLocal(botId, preview.previewId)
    void request.then((bot) => {
      onImported(bot)
      onClose()
    }).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => { setImporting(false) })
  }

  return (
    <Modal
      open={open}
      title="导入技能"
      subtitle="支持 GitHub 仓库/目录、本地目录或 SKILL.md；会导入整个技能目录"
      onClose={onClose}
      width={760}
      footer={(
        <>
          <button type="button" className="ea-btn" onClick={onClose} disabled={importing}>取消</button>
          {preview === undefined ? (
            <button type="button" className="ea-btn ea-btn-primary" onClick={fetchPreview} disabled={loading || url.trim() === ''}>
              {loading ? '读取中…' : '预览'}
            </button>
          ) : (
            <button type="button" className="ea-btn ea-btn-primary" onClick={importSkill} disabled={importing}>
              {importing ? '导入中…' : '导入为草稿'}
            </button>
          )}
        </>
      )}
    >
      <div className="ea-skill-import-mode" role="tablist" aria-label="导入来源">
        <button type="button" role="tab" aria-selected={mode === 'github'} className={mode === 'github' ? 'active' : ''} onClick={() => { setMode('github'); setUrl(''); setPreview(undefined) }}>GitHub</button>
        <button type="button" role="tab" aria-selected={mode === 'local'} className={mode === 'local' ? 'active' : ''} onClick={() => { setMode('local'); setUrl(''); setPreview(undefined) }}>本地目录</button>
      </div>
      <Field
        label={mode === 'github' ? 'GitHub 链接' : '本地路径'}
        required
        hint={mode === 'github' ? '例如 https://github.com/owner/repo/tree/main/skills/foo' : '例如 /Users/me/skills/foo 或 /Users/me/skills/foo/SKILL.md'}
      >
        <div className="ea-skill-import-path">
          <TextInput
            value={url}
            onChange={(value) => { setUrl(value); setPreview(undefined) }}
            placeholder={mode === 'github' ? 'https://github.com/owner/repo/tree/main/skills/foo' : '/Users/me/skills/foo'}
          />
          {mode === 'local' ? (
            <button type="button" className="ea-btn" onClick={chooseLocalPath}>选择目录</button>
          ) : null}
        </div>
      </Field>
      {error === undefined ? null : <p className="ea-form-error">{error}</p>}
      {preview === undefined ? null : (
        <div className="ea-skill-import-preview">
          <div className="ea-skill-import-head">
            <strong>{preview.skill.name}</strong>
            <Badge tone="ok">{preview.files.length} 个文件</Badge>
            <span className="ea-muted">{preview.source.kind === 'github' ? preview.source.repo + ' · ' + preview.source.commit.slice(0, 7) : preview.source.path}</span>
          </div>
          <p className="ea-role">{preview.skill.description}</p>
          <div className="ea-skill-import-meta">
            <span>许可证：{preview.source.license ?? '未检测到'}</span>
            <span>路径：{preview.source.path}</span>
            <span>导入后默认停用</span>
          </div>
          {preview.warnings.map(warning => <p className="ea-skill-import-warning" key={warning}>⚠ {warning}</p>)}
          <div className="ea-skill-import-files">
            {preview.files.map(file => (
              <div className="ea-skill-import-file" key={file.path}>
                <span>{file.path}</span>
                <span className="ea-muted">{file.kind} · {file.size} B</span>
              </div>
            ))}
          </div>
          <details className="ea-skill-import-content">
            <summary>查看 SKILL.md 预览</summary>
            <pre>{preview.skill.content.slice(0, 12_000)}{preview.skill.content.length > 12_000 ? '\n…' : ''}</pre>
          </details>
        </div>
      )}
    </Modal>
  )
}
