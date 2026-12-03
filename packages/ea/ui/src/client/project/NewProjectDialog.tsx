/**
 * Create a project from the left column.
 *
 * Creation is intentionally only name + invited worker Bots. Goal, scope,
 * acceptance criteria, flow and ontology are configured on the project config
 * page after the project exists.
 * @module @deepseek-ai/dsh-ea-ui/client/project/NewProjectDialog
 */
import { useState, type ReactNode } from 'react'
import type { Bot, BusinessFlow, Project } from '@ea/shared'
import { botsApi, flowsApi, projectsApi } from '../api.ts'
import { Checkbox, Field, Modal, Select, TextInput } from '../components.tsx'
import { invalidate, useApiData } from '../data.ts'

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
  const botsRes = useApiData<Bot[]>('ea:project-create-bots', botsApi.list, { cacheMs: 10_000 })
  const flowsRes = useApiData<BusinessFlow[]>('ea:project-create-flows', flowsApi.list, { cacheMs: 10_000 })
  const [flowId, setFlowId] = useState('')
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)

  const reset = (): void => {
    setName('')
    setFlowId('')
    setMemberIds([])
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
    if (trimmedName === '') {
      setError('项目名称必填')
      return
    }
    if (memberIds.length === 0) {
      setError('请至少邀请一个子 Bot')
      return
    }
    setBusy(true)
    setError(undefined)
    void projectsApi.create({
      name: trimmedName,
      // The config page owns the real goal; keep the schema valid until then.
      goal: `${trimmedName}（待配置）`,
      memberBotIds: memberIds,
      ...(flowId === '' ? {} : { flowId }),
    }).then((project) => {
      invalidate('ea:projects')
      invalidate(/^project:/)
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
      subtitle="选择业务流或留空使用手工计划；目标、范围、验收可稍后在项目配置里补齐"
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
      <Field label="业务流" hint="选择后按流程生成阶段任务；留空则使用手工计划">
        <Select value={flowId} onChange={setFlowId} options={[{ value: '', label: '不使用业务流（手工计划）' }, ...(flowsRes.data ?? []).filter(flow => flow.enabled).map(flow => ({ value: flow.id, label: `${flow.name}（${flow.graph.nodes.length} 节点）` }))]} />
      </Field>
      <Field label="邀请子 Bot" required hint="手动勾选参与项目的子 Bot，不限制数量">
        <div className="ea-project-members-picker">
          {(botsRes.data ?? []).filter(bot => bot.kind === 'worker' && bot.enabled).map(bot => (
            <Checkbox
              key={bot.id}
              checked={memberIds.includes(bot.id)}
              onChange={(checked) => setMemberIds(current => checked ? [...current, bot.id] : current.filter(id => id !== bot.id))}
              label={<><strong>{bot.name}</strong><span className="ea-muted"> · {bot.role}</span></>}
            />
          ))}
        </div>
      </Field>
      {error !== undefined ? <p className="ea-form-error">{error}</p> : null}
    </Modal>
  )
}
