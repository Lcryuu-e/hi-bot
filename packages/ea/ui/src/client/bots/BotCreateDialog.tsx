/**
 * Create one Bot.
 *
 * Creation captures only the identity a Bot needs to exist: name, role,
 * persona, model and role. Policies, routines and knowledge are edited after
 * creation, where their consequences are visible and reviewable.
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { Bot, BotCreate, WorkspaceDefaults } from '@ea/shared'
import { botsApi } from '../api.ts'
import { Checkbox, Field, Modal, Select, TextArea, TextInput } from '../components.tsx'
import { invalidate } from '../data.ts'

/** Props of the create-Bot dialog. */
export interface BotCreateDialogProps {
  open: boolean
  /** Existing Bots: decides whether a lead option is available. */
  bots: Bot[]
  /** Workspace defaults the dialog prefills from. */
  defaults?: WorkspaceDefaults
  onClose: () => void
  onCreated: (bot: Bot) => void
  /** Open the Markdown preset importer instead of creating by hand. */
  onImport?: () => void
}

const PERSONA = {
  lead: [
    '你是企业项目团队的主 Bot。',
    '承接用户对话；判断为项目级工作时先 project_propose，用户同意后再带 proposalId 调 project_create。',
    '用 task_create / task_assign 派活，验收与汇总；子 Bot 的结果只保留结论与产物路径。',
  ].join('\n'),
  worker: [
    '你是企业项目团队的工作 Bot。',
    '只处理主 Bot 分配给你的任务；在任务开始、阻塞、交付和需要评审时用 project_feedback 反馈。',
    '不要直接回复项目用户；结论要带证据；需要客户、同事或历史项目信息时先查本体。',
  ].join('\n'),
} as const

/** Render the create-Bot dialog. */
export function BotCreateDialog({ open, bots, defaults, onClose, onCreated, onImport }: BotCreateDialogProps): ReactNode {
  const hasLead = bots.some(bot => bot.kind === 'lead')
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'worker' | 'lead'>(hasLead ? 'worker' : 'worker')
  const [role, setRole] = useState('工作 Bot')
  const [persona, setPersona] = useState<string>(PERSONA.worker)
  const [provider, setProvider] = useState(defaults?.model.provider ?? 'deepseek-official')
  const [model, setModel] = useState(defaults?.model.model ?? 'deepseek-flash')
  const [enabled, setEnabled] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (!open) return
    setError(undefined)
    setKind(hasLead ? 'worker' : 'worker')
    setPersona(PERSONA.worker)
    setProvider(defaults?.model.provider ?? 'deepseek-official')
    setModel(defaults?.model.model ?? 'deepseek-flash')
  }, [open, defaults, hasLead])

  const close = (): void => {
    if (busy) return
    setName('')
    setRole('工作 Bot')
    setError(undefined)
    onClose()
  }

  const submit = (): void => {
    if (busy) return
    if (name.trim() === '' || role.trim() === '' || persona.trim() === '' || provider.trim() === '' || model.trim() === '') {
      setError('名称、岗位、人设、Provider 与 Model 都必须填写。')
      return
    }
    setBusy(true)
    setError(undefined)
    const input: BotCreate = {
      name: name.trim(),
      kind,
      role: role.trim(),
      persona,
      model: { provider: provider.trim(), model: model.trim() },
      enabled,
    }
    void botsApi.create(input).then((bot) => {
      invalidate('ea:bots')
      invalidate(/^ea:bot/)
      onCreated(bot)
      onClose()
      setName('')
      setRole('工作 Bot')
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(false))
  }

  return (
    <Modal
      open={open}
      title="新建 Bot"
      subtitle="先定身份、类型与模型；工具与审批策略创建后在编辑页调整。"
      onClose={close}
      width={600}
      footer={(
        <div className="ea-control-actions">
          {onImport === undefined ? null : <button className="ea-btn" onClick={onImport} disabled={busy}>导入模板</button>}
          <button className="ea-btn" onClick={close} disabled={busy}>取消</button>
          <button className="ea-btn ea-btn-primary" onClick={submit} disabled={busy}>
            {busy ? '创建中…' : '创建 Bot'}
          </button>
        </div>
      )}
    >
      <div className="ea-form">
        <Field label="名称" required>
          <TextInput value={name} onChange={setName} placeholder="例如：内容运营" />
        </Field>
        <div className="ea-form-grid">
          <Field label="类型" hint={hasLead ? '已有主 Bot：新 Bot 固定为工作 Bot；更换主 Bot 需先停用旧的。' : '第一个 Bot 可以设为主 Bot。'}>
            <Select
              value={kind}
              onChange={(value) => {
                const next = value as 'worker' | 'lead'
                setKind(next)
                setPersona(next === 'lead' ? PERSONA.lead : PERSONA.worker)
                setRole(next === 'lead' ? '主 Bot · 需求澄清 / 立项 / 派活 / 汇总' : '工作 Bot')
              }}
              options={[
                { value: 'worker', label: '工作 Bot' },
                { value: 'lead', label: '主 Bot', disabled: hasLead },
              ]}
            />
          </Field>
        </div>
        <Field label="岗位" required>
          <TextInput value={role} onChange={setRole} placeholder="例如：工作 Bot · 内容运营" />
        </Field>
        <Field label="人设" hint="随会话注入；写清职责、边界与反馈方式。" required>
          <TextArea value={persona} onChange={setPersona} rows={6} />
        </Field>
        <div className="ea-form-grid">
          <Field label="Provider" required><TextInput value={provider} onChange={setProvider} /></Field>
          <Field label="Model" required><TextInput value={model} onChange={setModel} /></Field>
        </div>
        <Checkbox checked={enabled} onChange={setEnabled} label="创建后立即启用" />
        {error !== undefined ? <p className="ea-error">{error}</p> : null}
      </div>
    </Modal>
  )
}
