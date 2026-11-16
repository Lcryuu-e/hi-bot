/**
 * Edit one Bot: identity, model, and the two policies that change what the Bot
 * may do (approval threshold and extra tool denials). The system tool floor is
 * shown read-only because it ships with the product.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { LEAD_DENIED_TOOLS, WORKER_DENIED_TOOLS, type Bot } from '@ea/shared'
import { botsApi } from '../api.ts'
import { Checkbox, Field, Modal, Select, TextArea, TextInput } from '../components.tsx'
import { invalidate, useApiData } from '../data.ts'

/** Props of the edit-Bot dialog. */
export interface BotEditDialogProps {
  open: boolean
  botId: string | undefined
  onClose: () => void
  /** Called after a successful save. */
  onSaved?: (bot: Bot) => void
}

type TabKey = 'profile' | 'model' | 'policy'

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'profile', label: '资料' },
  { key: 'model', label: '模型' },
  { key: 'policy', label: '权限' },
]

/** Render the edit-Bot dialog. */
export function BotEditDialog({ open, botId, onClose, onSaved }: BotEditDialogProps): ReactNode {
  const result = useApiData<Bot>(
    `ea:bot:${botId ?? 'none'}`,
    () => botsApi.get(botId!),
    { cacheMs: 0, enabled: open && botId !== undefined },
  )
  const [tab, setTab] = useState<TabKey>('profile')
  const [draft, setDraft] = useState<Bot | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!open) return
    setTab('profile')
    setDraft(undefined)
    setError(undefined)
    setSaved(false)
  }, [open, botId])

  useEffect(() => {
    if (open && result.data !== undefined && draft === undefined) setDraft(result.data)
  }, [open, result.data, draft])

  if (!open) return null
  if (draft === undefined) {
    return (
      <Modal open={open} title="编辑 Bot" onClose={onClose}>
        <p className="ea-muted">{result.error ?? '读取中…'}</p>
      </Modal>
    )
  }

  const set = <K extends keyof Bot>(key: K, value: Bot[K]): void => { setDraft({ ...draft, [key]: value }) }
  const floor = draft.kind === 'lead' ? LEAD_DENIED_TOOLS : WORKER_DENIED_TOOLS

  const save = (): void => {
    if (busy) return
    setBusy(true)
    setError(undefined)
    setSaved(false)
    void botsApi.patch(draft.id, {
      name: draft.name.trim(),
      role: draft.role.trim(),
      persona: draft.persona,
      profile: draft.profile,
      activity: draft.activity,
      avatarColor: draft.avatarColor,
      enabled: draft.enabled,
      model: draft.model,
      approvalPolicy: draft.approvalPolicy,
      toolPolicy: { allow: '*', deny: draft.toolPolicy.deny },
    }).then((bot) => {
      invalidate('ea:bots')
      invalidate(/^ea:bot/)
      setSaved(true)
      onSaved?.(bot)
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(false))
  }

  return (
    <Modal
      open={open}
      title={`编辑 ${draft.name}`}
      subtitle="资料与策略对新会话生效；停用后不再接活。"
      onClose={onClose}
      width={640}
      footer={(
        <div className="ea-control-actions">
          <button className="ea-btn" onClick={onClose} disabled={busy}>关闭</button>
          <button className="ea-btn ea-btn-primary" onClick={save} disabled={busy}>
            {busy ? '保存中…' : '保存'}
          </button>
        </div>
      )}
    >
      <div className="ea-bot-tabs" role="tablist">
        {TABS.map(item => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={`ea-bot-tab${tab === item.key ? ' ea-bot-tab-active' : ''}`}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'profile' ? (
        <div className="ea-form">
          <div className="ea-form-grid">
            <Field label="名称" required><TextInput value={draft.name} onChange={value => set('name', value)} /></Field>
            <Field label="头像色"><TextInput value={draft.avatarColor ?? ''} onChange={value => set('avatarColor', value === '' ? undefined : value)} placeholder="#7b61ff" /></Field>
          </div>
          <Field label="岗位" required><TextInput value={draft.role} onChange={value => set('role', value)} /></Field>
          <Field label="人设" required><TextArea value={draft.persona} onChange={value => set('persona', value)} rows={7} /></Field>
          <Field label="简介（详情页展示）"><TextArea value={draft.profile} onChange={value => set('profile', value)} rows={3} /></Field>
          <Field label="最近动态（列表副标题）"><TextInput value={draft.activity ?? ''} onChange={value => set('activity', value === '' ? undefined : value)} /></Field>
          <Checkbox checked={draft.enabled} onChange={value => set('enabled', value)} label="启用（停用后不再接活）" />
        </div>
      ) : null}

      {tab === 'model' ? (
        <div className="ea-form">
          <div className="ea-form-grid">
            <Field label="Provider" required><TextInput value={draft.model.provider} onChange={value => set('model', { ...draft.model, provider: value })} /></Field>
            <Field label="Model" required><TextInput value={draft.model.model} onChange={value => set('model', { ...draft.model, model: value })} /></Field>
          </div>
          <Field label="Reasoning effort" hint="可选，例如 low / medium / high。">
            <TextInput
              value={draft.model.reasoningEffort ?? ''}
              onChange={value => set('model', value === '' ? { provider: draft.model.provider, model: draft.model.model } : { ...draft.model, reasoningEffort: value })}
            />
          </Field>
          <p className="ea-muted">Provider 的密钥在「设置 › 模型」管理。</p>
        </div>
      ) : null}

      {tab === 'policy' ? (
        <div className="ea-form">
          <Field label="审批策略" hint="决定本体动作在什么风险下需要人工批准；deny 规则永远优先。">
            <Select
              value={draft.approvalPolicy}
              onChange={value => set('approvalPolicy', value as Bot['approvalPolicy'])}
              options={[
                { value: 'inherit', label: '跟随工作区默认' },
                { value: 'strict', label: '严格：所有写操作都要审批' },
                { value: 'auto', label: '宽松：仅高风险需要审批' },
              ]}
            />
          </Field>
          <Field label="额外禁用工具" hint="每行一个工具名；不在工具目录里的名称会被忽略。">
            <TextArea
              value={draft.toolPolicy.deny.join('\n')}
              onChange={value => set('toolPolicy', {
                allow: '*',
                deny: [...new Set(value.split(/\r?\n/).map(line => line.trim()).filter(Boolean))],
              })}
              rows={6}
              placeholder="write&#10;bash"
            />
          </Field>
          <Field label="系统下限（只读）" hint="随产品发布，不能移除。">
            <div className="ea-tool-floor">{floor.map(name => <code key={name}>{name}</code>)}</div>
          </Field>
          <p className="ea-muted">知识范围与步数上限为预留字段，暂不生效，因此不在此处展示。</p>
        </div>
      ) : null}

      {error !== undefined ? <p className="ea-error">{error}</p> : null}
      {saved ? <p className="ea-muted">已保存。</p> : null}
    </Modal>
  )
}
