/**
 * Workspace defaults form: the single home for values every Bot and service
 * falls back to (model, approval threshold, task and memory bounds).
 */
import { useEffect, useState, type ReactNode } from 'react'
import { WORKSPACE_DEFAULTS_BASELINE, type WorkspaceDefaults } from '@ea/shared'
import { settingsApi } from '../api.ts'
import { ErrorBanner, Field, LoadingBlock, Section, Select, TextInput } from '../components.tsx'
import { invalidate, useApiData } from '../data.ts'

type Draft = {
  provider: string
  model: string
  minRisk: string
  maxRework: string
  maxActive: string
  profileMax: string
  scratchMax: string
  logMax: string
  ttlHours: string
  defaultDomain: string
}

function draftOf(defaults: WorkspaceDefaults): Draft {
  return {
    provider: defaults.model.provider,
    model: defaults.model.model,
    minRisk: defaults.approval.minRiskForApproval,
    maxRework: String(defaults.tasks.maxRework),
    maxActive: String(defaults.delegation.maxActivePerParent),
    profileMax: String(Math.round(defaults.memory.profileMaxBytes / 1024)),
    scratchMax: String(Math.round(defaults.memory.scratchMaxBytes / 1024)),
    logMax: String(Math.round(defaults.memory.logMaxBytes / 1024)),
    ttlHours: String(defaults.memory.scratchTtlHours),
    defaultDomain: defaults.ontology.defaultDomain,
  }
}

/** Render the defaults form. */
export function DefaultsForm(): ReactNode {
  const result = useApiData<WorkspaceDefaults>('ea:settings:defaults', settingsApi.defaults, { cacheMs: 2_000 })
  const [draft, setDraft] = useState<Draft | undefined>(undefined)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (result.data !== undefined && draft === undefined) setDraft(draftOf(result.data))
  }, [result.data, draft])

  if (result.error !== undefined) {
    return <ErrorBanner message={result.error} onRetry={result.refresh} />
  }
  if (draft === undefined) return <LoadingBlock label="读取默认值…" rows={2} />

  const set = (key: keyof Draft) => (value: string) => { setDraft({ ...draft, [key]: value }) }
  const numberOr = (value: string, fallback: number): number => {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : fallback
  }

  const save = (next: Draft): void => {
    setPending(true)
    setError(undefined)
    setMessage(undefined)
    void settingsApi.updateDefaults({
      model: { provider: next.provider, model: next.model },
      approval: { minRiskForApproval: next.minRisk as WorkspaceDefaults['approval']['minRiskForApproval'] },
      tasks: { maxRework: numberOr(next.maxRework, 3) },
      delegation: { maxActivePerParent: numberOr(next.maxActive, 4) },
      memory: {
        profileMaxBytes: numberOr(next.profileMax, 8) * 1024,
        scratchMaxBytes: numberOr(next.scratchMax, 2) * 1024,
        logMaxBytes: numberOr(next.logMax, 256) * 1024,
        scratchTtlHours: numberOr(next.ttlHours, 2),
      },
      ontology: { defaultDomain: next.defaultDomain.trim() || 'project-delivery' },
    }).then((saved: WorkspaceDefaults) => {
      setDraft(draftOf(saved))
      invalidate('ea:settings:defaults')
      setMessage('已保存；记忆、并发、返工与审批阈值立即生效，人设与工具策略对新会话生效。')
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setPending(false))
  }

  return (
    <div className="ea-settings-section">
      <Section title="模型默认值">
        <p className="ea-role">新建 Bot 初始使用的模型；已存在的 Bot 不受影响。</p>
        <div className="ea-form-grid">
          <Field label="Provider"><TextInput value={draft.provider} onChange={set('provider')} /></Field>
          <Field label="Model"><TextInput value={draft.model} onChange={set('model')} /></Field>
        </div>
      </Section>

      <Section title="审批与任务">
        <p className="ea-role">本体动作低于该风险时自动放行；deny 策略与高风险角色限制仍然优先。</p>
        <div className="ea-form-grid">
          <Field label="需要审批的最低风险">
            <Select
              value={draft.minRisk}
              onChange={set('minRisk')}
              options={[
                { value: 'low', label: '低风险起（最严格）' },
                { value: 'medium', label: '中风险起（默认）' },
                { value: 'high', label: '高风险起' },
              ]}
            />
          </Field>
          <Field label="任务返工上限"><TextInput type="number" value={draft.maxRework} onChange={set('maxRework')} /></Field>
          <Field label="每个主 Bot 的并发子任务"><TextInput type="number" value={draft.maxActive} onChange={set('maxActive')} /></Field>
        </div>
      </Section>

      <Section title="Bot 记忆">
        <p className="ea-role">按 Bot 隔离；超出上限时保留最近内容。</p>
        <div className="ea-form-grid">
          <Field label="Profile 上限（KB）"><TextInput type="number" value={draft.profileMax} onChange={set('profileMax')} /></Field>
          <Field label="临时便签上限（KB）"><TextInput type="number" value={draft.scratchMax} onChange={set('scratchMax')} /></Field>
          <Field label="日志上限（KB）"><TextInput type="number" value={draft.logMax} onChange={set('logMax')} /></Field>
          <Field label="临时便签有效期（小时）"><TextInput type="number" value={draft.ttlHours} onChange={set('ttlHours')} /></Field>
        </div>
      </Section>

      <Section title="本体">
        <p className="ea-role">新建项目默认绑定的本体域。</p>
        <Field label="默认本体域"><TextInput value={draft.defaultDomain} onChange={set('defaultDomain')} /></Field>
      </Section>

      {error !== undefined ? <p className="ea-error">{error}</p> : null}
      {message !== undefined ? <p className="ea-muted">{message}</p> : null}
      <div className="ea-control-actions">
        <button className="ea-btn ea-btn-primary" onClick={() => void save(draft)} disabled={pending}>
          {pending ? '保存中…' : '保存默认值'}
        </button>
        <button className="ea-btn" onClick={() => { const baseline = draftOf(WORKSPACE_DEFAULTS_BASELINE); setDraft(baseline); void save(baseline) }} disabled={pending}>
          恢复内置默认
        </button>
      </div>
    </div>
  )
}
