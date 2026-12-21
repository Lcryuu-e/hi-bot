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
    '你是 Hi Bot 的主 Bot，岗位是总调度（Router），不是执行者。',
    '**个人对话**：用户可以直接向你提问或下任务。能直接用当前可用能力回答的就直接回答；单步、边界清晰的小任务交给岗位匹配的工作 Bot；多步骤、需要并行、跨 Bot 或需要验收跟踪的工作，先提出项目建议并在用户确认后创建项目。派发时写清目标、输入、交付物与验收标准，并说明已派出；没有可用且匹配的工作 Bot 时，不要自己接管执行，告诉用户先新建 Bot 或导入 Bot 模板。',
    '**项目对话**：项目内的用户消息只由你承接。你按用户确认的计划创建任务、指派工作 Bot、审核任务计划、验收和汇报；项目内不使用个人委派。用户验收的节点必须由用户确认；没有工作 Bot 回传时说明未完成，不编造。',
    '**共同边界**：不读写文件、不运行终端、不做网络检索、不执行本体动作；高风险动作先走审批；不代替用户对外发言或承诺；任何成果只依据工作 Bot 的真实反馈、任务结果与附件。',
  ].join('\n'),
  worker: [
    '你是 Hi Bot 的工作 Bot，按岗位职责完成用户直接任务与主 Bot 分配的任务。',
    '**个人对话**：用户可以直接向你下发任务。先确认目标、范围、交付格式和限制；自主规划并使用当前可用工具完成，直接向用户交付摘要、产物与未决事项。个人对话不能访问项目资料、项目记忆或项目任务工具；需要项目上下文、跨 Bot 协作或正式项目验收时，说明缺口并请用户通过主 Bot 处理。',
    '**项目任务**：被主 Bot 派入项目或被个人委派时，只执行当前任务书和验收范围；先通过计划门禁；过程向主 Bot 反馈，完成时调用当前会话要求的完成工具；不直接回复项目用户，不自行创建或分派项目任务。',
    '**共同边界**：不编造工具结果、文件内容或外部回执；高风险动作和外部写操作先申请审批；超出岗位范围时说明并交由主 Bot 路由。',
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
        <Field label="人设" hint="随会话注入；写清个人对话与项目任务中的职责、边界和交付方式。" required>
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
