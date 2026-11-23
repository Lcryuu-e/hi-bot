/**
 * Create a project from the left column.
 *
 * A project is the only thing that opens a Workspace, so the product asks for
 * the facts the Host requires, optionally prefilled by a business flow preset.
 * @module @deepseek-ai/dsh-ea-ui/client/project/NewProjectDialog
 */

import { useState, type ReactNode } from 'react'
import type { Bot, BusinessFlow, Project } from '@ea/shared'
import { botsApi, flowsApi, projectsApi } from '../api.ts'
import { Checkbox, Field, Modal, Select, TextArea, TextInput } from '../components.tsx'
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
  const flowsRes = useApiData<BusinessFlow[]>('ea:flows', flowsApi.list, { cacheMs: 10_000 })
  const botsRes = useApiData<Bot[]>('ea:project-create-bots', botsApi.list, { cacheMs: 10_000 })
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [scope, setScope] = useState('')
  const [criteria, setCriteria] = useState('')
  const [flowId, setFlowId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)

  const flows = (flowsRes.data ?? []).filter(flow => flow.enabled)
  const selectedFlow = flows.find(flow => flow.id === flowId)

  const reset = (): void => {
    setName('')
    setGoal('')
    setScope('')
    setCriteria('')
    setFlowId('')
    setMemberIds([])
    setError(undefined)
  }
  const close = (): void => {
    if (busy) return
    reset()
    onClose()
  }
  const chooseFlow = (id: string): void => {
    setFlowId(id)
    const flow = flows.find(item => item.id === id)
    if (flow === undefined) return
    setGoal(flow.project.goal)
    setScope(flow.project.scope)
    setCriteria(flow.project.successCriteria.join('\n'))
  }
  const submit = (): void => {
    if (busy) return
    const trimmedName = name.trim()
    const trimmedGoal = goal.trim()
    if (trimmedName === '' || trimmedGoal === '') {
      setError('名称与目标必填')
      return
    }
    if (memberIds.length === 0) {
      setError('请至少手动添加一个参与子 Bot')
      return
    }
    setBusy(true)
    setError(undefined)
    const successCriteria = criteria.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    void projectsApi.create({
      name: trimmedName,
      goal: trimmedGoal,
      ...(scope.trim() === '' ? {} : { scope: scope.trim() }),
      ...(successCriteria.length === 0 ? {} : { successCriteria }),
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
      subtitle="可选择业务流预填流程与文档要求；主 Bot 负责派活与推进"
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
      <Field label="业务流" hint={selectedFlow === undefined ? '可选：选择后自动预填目标、范围与成功标准，并生成流程任务' : `已套用「${selectedFlow.name}」：${selectedFlow.graph.nodes.length} 个节点`}>
        <Select
          value={flowId}
          onChange={chooseFlow}
          options={[{ value: '', label: '不使用业务流' }, ...flows.map(flow => ({ value: flow.id, label: `${flow.name}（${flow.graph.nodes.length} 节点）` }))]}
        />
      </Field>
      {selectedFlow !== undefined ? (
        <div className="ea-flow-preview">
          {selectedFlow.graph.nodes.map((node, index) => (
            <div className="ea-flow-preview-row" key={node.id}>
              <span className="ea-flow-preview-index">{index + 1}</span>
              <span className="ea-flow-preview-title">{node.title}</span>
              <span className="ea-flow-preview-meta">
                {node.outputs.length > 0 ? `📄 ${node.outputs.map(output => output.title).join('、')}` : '无文档要求'}
                {node.acceptance.length > 0 ? ` · ✅ ${node.acceptance.length}` : ''}
                {node.approval ? ' · ⚠ 审批' : ''}
              </span>
            </div>
          ))}
        </div>
      ) : null}
      <Field label="参与子 Bot" required hint="手动勾选；不限制数量，可多选。主 Bot 会自动协调这些 Bot 的分工。">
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
      <Field label="项目名称" required>
        <TextInput value={name} onChange={setName} placeholder="例如：Nova 上市筹备" onEnter={submit} />
      </Field>
      <Field label="目标" required hint="主 Bot 用这句判断交付边界">
        <TextArea value={goal} onChange={setGoal} rows={3} placeholder="要交付什么、交付给谁" />
      </Field>
      <Field label="范围" hint="可选：不做什么">
        <TextInput value={scope} onChange={setScope} placeholder="可选" onEnter={submit} />
      </Field>
      <Field label="成功标准（每行一条）" hint="可选；主 Bot 验收时参考">
        <TextArea value={criteria} onChange={setCriteria} rows={3} placeholder="例如：客户书面确认验收" />
      </Field>
      {error !== undefined ? <p className="ea-form-error">{error}</p> : null}
    </Modal>
  )
}
