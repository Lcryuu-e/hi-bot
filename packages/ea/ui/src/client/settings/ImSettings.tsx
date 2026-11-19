/**
 * Unified External IM settings.
 *
 * Every EA Bot is bound here: project lead and Worker personal sessions share
 * one surface, but binding scope stays explicit. DSH-IM channel configuration
 * remains embedded below the binding table.
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { Bot, ImBinding } from '@ea/shared'
import { botsApi } from '../api.ts'
import { Badge, Section } from '../components.ts'

interface DshImClientPanel {
  version: number
  render(props?: { preferredSectionId?: string }): ReactNode
}

type Channel = ImBinding['channel']

const CHANNELS: Array<{ id: Channel; label: string }> = [
  { id: 'feishu', label: '飞书' },
  { id: 'dingtalk', label: '钉钉' },
  { id: 'wecom', label: '企业微信机器人' },
  { id: 'weixin', label: '微信' },
]

const CHANNEL_LABEL = new Map(CHANNELS.map(item => [item.id, item.label]))

/** Render the unified External IM settings section. */
export function ImSettings({ ctx }: { ctx: { get?: (name: string) => unknown } }): ReactNode {
  const [bots, setBots] = useState<Bot[]>([])
  const [imBots, setImBots] = useState<Array<{ botId: string; channel: string }>>([])
  const [bindings, setBindings] = useState<ImBinding[]>([])
  const [commands, setCommands] = useState<Record<string, string>>({})
  const [drafts, setDrafts] = useState<Record<string, { channel: Channel; imBotId: string }>>({})
  const [pending, setPending] = useState<string | undefined>(undefined)
  const [message, setMessage] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  const refreshBindings = (): void => {
    void botsApi.imBindingsAll().then(setBindings).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    })
  }

  useEffect(() => {
    let active = true
    void Promise.all([botsApi.list(), botsApi.imBots().catch(() => [])]).then(([list, available]) => {
      if (!active) return
      setBots(list)
      setImBots(available)
      refreshBindings()
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : String(cause))
    })
    return () => { active = false }
  }, [])

  let im: DshImClientPanel | undefined
  try {
    im = ctx.get?.('dshImClient') as DshImClientPanel | undefined
  } catch {
    im = undefined
  }

  const draftFor = (botId: string): { channel: Channel; imBotId: string } => {
    const existing = drafts[botId]
    if (existing !== undefined) return existing
    const bound = new Set(bindings.filter(binding => binding.botId === botId).map(binding => binding.channel))
    const channel = CHANNELS.find(item => !bound.has(item.id))?.id ?? 'feishu'
    const first = imBots.find(bot => bot.channel === channel)
    return { channel, imBotId: first?.botId ?? '' }
  }

  const updateDraft = (botId: string, patch: Partial<{ channel: Channel; imBotId: string }>): void => {
    setDrafts(current => {
      const base = { ...draftFor(botId), ...patch }
      if (patch.channel !== undefined) {
        const first = imBots.find(bot => bot.channel === patch.channel)
        base.imBotId = first?.botId ?? ''
      }
      return { ...current, [botId]: base }
    })
  }

  const prepare = (bot: Bot): void => {
    setPending(bot.id)
    setError(undefined)
    setMessage(undefined)
    void botsApi.openPersonalSession(bot.id).then((value) => {
      setCommands(current => ({ ...current, [bot.id]: value.sessionId }))
      setMessage(`${bot.name} 的个人绑定命令已生成。`)
    }).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => setPending(undefined))
  }

  const create = (bot: Bot): void => {
    const sessionId = commands[bot.id]
    const draft = draftFor(bot.id)
    if (sessionId === undefined || draft.imBotId.trim() === '') return
    setPending(bot.id)
    setError(undefined)
    void botsApi.createImBinding(bot.id, {
      botId: bot.id,
      channel: draft.channel,
      imBotId: draft.imBotId.trim(),
      sessionId,
      direction: 'both',
      scope: 'personal',
      enabled: true,
    }).then(() => {
      updateDraft(bot.id, { imBotId: '' })
      refreshBindings()
      setMessage(`${bot.name} 已绑定 ${CHANNEL_LABEL.get(draft.channel) ?? draft.channel}。`)
    }).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => setPending(undefined))
  }

  const remove = (binding: ImBinding): void => {
    setPending(binding.botId)
    void botsApi.removeImBinding(binding.id).then(() => {
      refreshBindings()
      setMessage('已解绑。')
    }).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => setPending(undefined))
  }

  const copy = (botId: string): void => {
    const command = commands[botId]
    if (command === undefined) return
    void navigator.clipboard.writeText(`/session ${command}`).then(() => setMessage('绑定命令已复制。')).catch(() => {
      setError('无法访问剪贴板，请手动复制。')
    })
  }

  return (
    <div className="ea-settings-page">
      <Section title="Bot IM 绑定">
        <p className="ea-role">
          所有 Bot 都在这里统一绑定。每个 Bot 同一渠道只能绑定一个 IM 机器人；项目 scope 只用于项目 lead，Worker 只能绑定个人会话。
        </p>
        <div className="ea-im-bot-list">
          {bots.map(bot => {
            const owned = bindings.filter(binding => binding.botId === bot.id)
            const bound = new Set(owned.map(binding => binding.channel))
            const draft = draftFor(bot.id)
            const command = commands[bot.id]
            return (
              <div className="ea-im-bot-row" key={bot.id}>
                <div className="ea-im-bot-head">
                  <strong>{bot.name}</strong>
                  <Badge tone={bot.kind === 'lead' ? 'ok' : 'muted'}>{bot.kind === 'lead' ? '主 Bot' : 'Worker'}</Badge>
                  <span className="ea-muted">{owned.length} 个绑定</span>
                </div>
                <div className="ea-im-binding-list">
                  {owned.length === 0 ? <span className="ea-muted">暂无 IM 绑定</span> : null}
                  {owned.map(binding => (
                    <span className="ea-im-binding-chip" key={binding.id}>
                      <span>{CHANNEL_LABEL.get(binding.channel) ?? binding.channel}</span>
                      <code>{binding.imBotId}</code>
                      <button className="ea-bot-link" onClick={() => remove(binding)} disabled={pending === bot.id}>解绑</button>
                    </span>
                  ))}
                </div>
                <div className="ea-im-bot-actions">
                  <button className="ea-btn ea-btn-sm" onClick={() => prepare(bot)} disabled={pending === bot.id}>
                    {command === undefined ? '生成个人绑定命令' : '重新生成'}
                  </button>
                  {command === undefined ? null : (
                    <>
                      <code className="ea-im-command">/session {command}</code>
                      <button className="ea-btn ea-btn-sm" onClick={() => copy(bot.id)}>复制</button>
                      <select
                        className="ea-select"
                        value={draft.channel}
                        onChange={event => updateDraft(bot.id, { channel: event.target.value as Channel })}
                      >
                        {CHANNELS.map(item => (
                          <option key={item.id} value={item.id} disabled={bound.has(item.id)}>
                            {item.label}{bound.has(item.id) ? '（已绑定）' : ''}
                          </option>
                        ))}
                      </select>
                      {imBots.some(item => item.channel === draft.channel) ? (
                        <select
                          className="ea-select"
                          value={draft.imBotId}
                          onChange={event => updateDraft(bot.id, { imBotId: event.target.value })}
                        >
                          {imBots.filter(item => item.channel === draft.channel).map(item => (
                            <option key={item.botId} value={item.botId}>{item.botId}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className="ea-input"
                          value={draft.imBotId}
                          onChange={event => updateDraft(bot.id, { imBotId: event.target.value })}
                          placeholder="dsh-im botId"
                        />
                      )}
                      <button className="ea-btn ea-btn-primary ea-btn-sm" onClick={() => create(bot)} disabled={pending === bot.id || draft.imBotId.trim() === ''}>
                        登记
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
        <p className="ea-role">
          绑定登记会优先从 dsh-im 已接入机器人中选择 botId，不需要手填。
          {imBots.length === 0 ? ' 当前未读到 dsh-im 机器人列表；请先在下方渠道面板接入机器人。' : ''}
          绑定命令只包含会话 ID，不是一次性令牌；重新生成命令不会让旧命令自动失效。
        </p>
        {message === undefined ? null : <p className="ea-role">{message}</p>}
        {error === undefined ? null : <p className="ea-im-error">{error}</p>}
      </Section>

      <Section title="渠道与机器人">
        <p className="ea-role">当前产品仅开放：微信、飞书、钉钉、企业微信（含企业微信应用）。</p>
        {im === undefined ? (
          <div className="ea-im-missing">
            <p className="ea-role">
              未检测到 dsh-im 客户端面板。请先在 web profile 安装 <code>@xmanrui/dsh-im</code>，重启 Host 后回到这里。
            </p>
            <code className="ea-im-command">dsh plugin --profile web add -w @xmanrui/dsh-im</code>
          </div>
        ) : (
          <div className="ea-im-embedded">
            {im.render({ preferredSectionId: 'channels' })}
          </div>
        )}
      </Section>

      <p className="ea-role">
        绑定页面只登记 Bot 与 IM 的绑定关系。每个 Bot 同一渠道只允许一个机器人，避免同一入口重复投递。
      </p>
    </div>
  )
}
