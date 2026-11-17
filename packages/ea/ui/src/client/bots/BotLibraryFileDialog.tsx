/**
 * Library-file editor used by the Bot profile's 「资料库」 tab. It edits the
 * name, group and body of one document and returns the complete file value to
 * the panel, which persists the updated library through the Bot PATCH route.
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { BotLibraryFile } from '@ea/shared'
import { Field, Modal, Select, TextArea, TextInput } from '../components.tsx'

/** The three library groups in display order. */
export type LibraryGroup = BotLibraryFile['group']

/** Group labels shared by the library list and the editor. */
export const LIBRARY_GROUP_LABELS: Readonly<Record<LibraryGroup, string>> = {
  role: '岗位要求',
  work: '工作说明',
  constraint: '约束',
}

/** Group choices for the editor's select. */
const GROUP_OPTIONS = (['role', 'work', 'constraint'] as const).map(value => ({ value, label: LIBRARY_GROUP_LABELS[value] }))

/** Props of the library-file editor. */
export interface BotLibraryFileDialogProps {
  /** Whether the modal is shown. */
  open: boolean
  /** Existing file when editing; undefined means create. */
  file: BotLibraryFile | undefined
  /** Group preselected for a new file. */
  defaultGroup: LibraryGroup
  /** Whether a save is in flight. */
  saving: boolean
  /** Server-side save error. */
  error: string | undefined
  onClose: () => void
  onSave: (file: BotLibraryFile) => void
}

/** Generate a stable-enough id for a newly created library file. */
function newFileId(): string {
  return `lib_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

/** Render the edit/create dialog for one library file. */
export function BotLibraryFileDialog({
  open, file, defaultGroup, saving, error, onClose, onSave,
}: BotLibraryFileDialogProps): ReactNode {
  const [title, setTitle] = useState('')
  const [group, setGroup] = useState<LibraryGroup>(defaultGroup)
  const [body, setBody] = useState('')
  const [localError, setLocalError] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (!open) return
    setTitle(file?.title ?? '')
    setGroup(file?.group ?? defaultGroup)
    setBody(file?.body ?? '')
    setLocalError(undefined)
  }, [open, file, defaultGroup])

  const submit = (): void => {
    const nextTitle = title.trim()
    if (nextTitle === '') {
      setLocalError('请填写资料名称')
      return
    }
    if (nextTitle.length > 200) {
      setLocalError('资料名称不能超过 200 个字符')
      return
    }
    setLocalError(undefined)
    onSave({
      id: file?.id ?? newFileId(),
      group,
      title: nextTitle,
      updatedAt: new Date().toISOString(),
      source: file?.source ?? '手动维护',
      body,
    })
  }

  return (
    <Modal
      open={open}
      title={file === undefined ? '新增资料' : '编辑资料'}
      subtitle="修改会立即保存到当前 Bot。"
      onClose={onClose}
      width={560}
      footer={(
        <div className="ea-control-actions">
          <button className="ea-btn" type="button" onClick={onClose} disabled={saving}>取消</button>
          <button className="ea-btn ea-btn-primary" type="button" onClick={submit} disabled={saving}>
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      )}
    >
      <div className="ea-form">
        <Field label="资料名称" required>
          <TextInput value={title} onChange={setTitle} placeholder="例如：交付标准与验收口径" />
        </Field>
        <Field label="分组">
          <Select value={group} onChange={value => setGroup(value as LibraryGroup)} options={GROUP_OPTIONS} />
        </Field>
        <Field label="正文">
          <TextArea value={body} onChange={setBody} rows={10} placeholder="这份资料的内容…" />
        </Field>
        <p className="ea-muted">来源：{file?.source ?? '手动维护'}</p>
      </div>
      {localError !== undefined ? <p className="ea-error">{localError}</p> : null}
      {localError === undefined && error !== undefined ? <p className="ea-error">{error}</p> : null}
    </Modal>
  )
}
