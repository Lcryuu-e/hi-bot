/** Add/edit one Bot-scoped skill loaded through DSH's native skill catalog. */
import { useEffect, useState, type ReactNode } from 'react'
import type { BotSkill } from '@ea/shared'
import { Checkbox, Field, Modal, TextArea, TextInput } from '../components.ts'

/** Props of the Bot skill editor. */
export interface BotSkillDialogProps {
  readonly open: boolean
  readonly skill?: BotSkill
  readonly saving: boolean
  readonly error?: string
  readonly onClose: () => void
  readonly onSave: (skill: BotSkill) => void
}

/** Render the add/edit skill dialog. */
export function BotSkillDialog({ open, skill, saving, error, onClose, onSave }: BotSkillDialogProps): ReactNode {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [content, setContent] = useState('')
  const [enabled, setEnabled] = useState(true)
  const [modelInvocable, setModelInvocable] = useState(true)

  useEffect(() => {
    if (!open) return
    setName(skill?.name ?? '')
    setDescription(skill?.description ?? '')
    setContent(skill?.content ?? '')
    setEnabled(skill?.enabled ?? true)
    setModelInvocable(skill?.modelInvocable ?? true)
  }, [open, skill])

  const submit = (): void => {
    if (saving) return
    onSave({
      id: skill?.id ?? `skill_${Date.now()}`,
      name: name.trim(),
      description: description.trim(),
      content,
      enabled,
      modelInvocable,
      userInvocable: skill?.userInvocable ?? true,
      files: skill?.files ?? [],
      ...(skill?.resourceRoot === undefined ? {} : { resourceRoot: skill.resourceRoot }),
      ...(skill?.source === undefined ? {} : { source: skill.source }),
      updatedAt: new Date().toISOString(),
    })
  }

  return (
    <Modal
      open={open}
      title={skill === undefined ? '添加技能' : '编辑技能'}
      subtitle="技能只在当前 Bot 的会话中注册；模型按需加载正文"
      onClose={onClose}
      width={680}
      footer={(
        <>
          <button type="button" className="ea-btn" onClick={onClose} disabled={saving}>取消</button>
          <button type="button" className="ea-btn ea-btn-primary" onClick={submit} disabled={saving || name.trim() === '' || description.trim() === '' || content.trim() === ''}>
            {saving ? '保存中…' : '保存技能'}
          </button>
        </>
      )}
    >
      <Field label="技能名称" required hint="kebab-case，例如 project-acceptance">
        <TextInput value={name} onChange={setName} placeholder="project-acceptance" />
      </Field>
      <Field label="描述" required hint="模型先看到这一句，再决定是否加载正文">
        <TextInput value={description} onChange={setDescription} placeholder="项目验收与交付检查清单" />
      </Field>
      <Field label="技能正文" required hint="Markdown；支持工作步骤、检查清单和引用">
        <TextArea value={content} onChange={setContent} rows={12} placeholder="## 何时使用..." />
      </Field>
      <div className="ea-bot-skill-options">
        <Checkbox checked={enabled} onChange={setEnabled} label="启用" />
        <Checkbox checked={modelInvocable} onChange={setModelInvocable} label="允许模型加载" />
      </div>
      {error === undefined ? null : <p className="ea-form-error">{error}</p>}
    </Modal>
  )
}
