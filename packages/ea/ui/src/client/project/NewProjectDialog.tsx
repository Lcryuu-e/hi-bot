/**
 * Create a project from the left column.
 *
 * A project is the only thing that opens a Workspace, so the product asks for
 * the two facts the Host requires — name and goal — and lets the Host mirror
 * the Workspace that the native browser then lists.
 * @module @deepseek-ai/dsh-ea-ui/client/project/NewProjectDialog
 */

import { useState, type ReactNode } from 'react'
import type { Project } from '@ea/shared'
import { projectsApi } from '../api.ts'
import { Field, Modal, TextArea, TextInput } from '../components.tsx'
import { invalidate } from '../data.ts'

/** Props of the create-project dialog. */
export interface NewProjectDialogProps {
  /** Whether the dialog is on screen. */
  readonly open: boolean
  /** Dismiss without creating. */
  readonly onClose: () => void
  /** Called once the Host accepted the project. */
  readonly onCreated: (project: Project) => void
}

/**
 * Render the create-project dialog.
 * @param props - open state, dismissal and the created-project callback.
 * @returns the dialog element.
 */
export function NewProjectDialog({ open, onClose, onCreated }: NewProjectDialogProps): ReactNode {
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [scope, setScope] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)

  const reset = (): void => {
    setName('')
    setGoal('')
    setScope('')
    setError(undefined)
  }
  const close = (): void => {
    if (busy) return
    reset()
    onClose()
  }
  const submit = (): void => {
    if (busy) return
    const trimmedName = name.trim()
    const trimmedGoal = goal.trim()
    if (trimmedName === '' || trimmedGoal === '') {
      setError('名称与目标必填')
      return
    }
    setBusy(true)
    setError(undefined)
    void projectsApi.create({
      name: trimmedName,
      goal: trimmedGoal,
      ...(scope.trim() === '' ? {} : { scope: scope.trim() }),
    }).then((project) => {
      invalidate('ea:projects')
      reset()
      onCreated(project)
    }).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => { setBusy(false) })
  }

  return (
    <Modal
      open={open}
      title="新建项目"
      subtitle="项目会拥有独立工作区与会话，主 Bot 负责拆步与指派"
      onClose={close}
      footer={(
        <>
          <button type="button" className="ea-btn" onClick={close} disabled={busy}>取消</button>
          <button type="button" className="ea-btn ea-btn-primary" onClick={submit} disabled={busy}>
            {busy ? '创建中…' : '创建项目'}
          </button>
        </>
      )}
    >
      <Field label="项目名称" required>
        <TextInput value={name} onChange={setName} placeholder="例如：Nova 上市筹备" onEnter={submit} />
      </Field>
      <Field label="目标" required hint="主 Bot 用这句判断交付边界">
        <TextArea value={goal} onChange={setGoal} rows={3} placeholder="要交付什么、交付给谁" />
      </Field>
      <Field label="范围" hint="可选：不做什么">
        <TextInput value={scope} onChange={setScope} placeholder="可选" onEnter={submit} />
      </Field>
      {error !== undefined ? <p className="ea-form-error">{error}</p> : null}
    </Modal>
  )
}
