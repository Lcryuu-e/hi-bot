/**
 * Unified External IM settings.
 *
 * dsh-im owns the real chat→Session mapping. EA only generates the /session
 * command and displays the channels dsh-im reports for each Bot's personal
 * Session; there is no second registration step.
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { Bot } from '@ea/shared'
import { botsApi, type ImDeliveryRecord } from '../api.ts'
import { Badge, Section, TimeAgo } from '../components.ts'

interface DshImClientPanel {
  version: number
  render(props?: { preferredSectionId?: string }): ReactNode
  /** Hide the duplicate dsh-im settings section; EA owns the External IM page. */
  setSettingsVisible?: (visible: boolean) => void
}

interface DiscoveredBinding {
  channel: string
  imBotId: string
  conversationKey: string
}

const CHANNEL_LABEL: Record<string, string> = {
  feishu: '飞书',
  dingtalk: '钉钉',
  wecom: '企业微信机器人',
  'wecom-app': '企业微信应用',
  weixin: '微信',
}

/** Render the unified External IM settings section. */
export function ImSettings({ ctx }: { ctx: { get?: (name: string) => unknown } }): ReactNode {
  const [bots, setBots] = useState<Bot[]>([])
  const [discovered, setDiscovered] = useState<Record<string, DiscoveredBinding[]>>({})
  const [commands, setCommands] = useState<Record<string, string>>({})
  const [deliveries, setDeliveries] = useState<ImDeliveryRecord[]>([])
  const [pending, setPending] = useState<string | undefined>(undefined)
  const [message, setMessage] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  const refreshBindings = (list: Bot[]): void => {
    void Promise.all(list.map(bot => botsApi.discoveredImBindings(bot.id).catch(() => []))).then((rows) => {
      const next: Record<string, DiscoveredBinding[]> = {}
      list.forEach((bot, index) => { next[bot.id] = rows[index] ?? [] })
      setDiscovered(next)
    })
  }

  const refreshDeliveries = (): void => {
    void botsApi.imDeliveries(20).then(setDeliveries).catch(() => {})
  }

  useEffect(() => {
    let active = true
    refreshDeliveries()
    const timer = window.setInterval(refreshDeliveries, 15_000)
    void botsApi.list().then((list) => {
      if (!active) return
      setBots(list)
      refreshBindings(list)
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : String(cause))
    })
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  let im: DshImClientPanel | undefined
  try {
    im = ctx.get?.('dshImClient') as DshImClientPanel | undefined
  } catch {
    im = undefined
  }

  useEffect(() => {
    im?.setSettingsVisible?.(false)
  }, [im])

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

  const refresh = (): void => {
    refreshBindings(bots)
    refreshDeliveries()
    setMessage('已读取 dsh-im 当前绑定和最近投递。')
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
          这里只生成绑定命令并显示 dsh-im 已经接上的渠道。发送 /session 后，dsh-im 自己完成绑定，不需要再登记 botId。
        </p>
        <div className="ea-im-bot-list">
          {bots.map(bot => {
            const owned = discovered[bot.id] ?? []
            const channels = new Set(owned.map(binding => binding.channel))
            const command = commands[bot.id]
            return (
              <div className="ea-im-bot-row" key={bot.id}>
                <div className="ea-im-bot-head">
                  <strong>{bot.name}</strong>
                  <Badge tone={bot.kind === 'lead' ? 'ok' : 'muted'}>{bot.kind === 'lead' ? '主 Bot' : 'Worker'}</Badge>
                  <span className="ea-muted">{owned.length} 个渠道绑定</span>
                </div>
                <div className="ea-im-binding-list">
                  {owned.length === 0 ? <span className="ea-muted">暂无 IM 绑定</span> : null}
                  {owned.map(binding => (
                    <span className="ea-im-binding-chip" key={`${binding.channel}:${binding.imBotId}:${binding.conversationKey}`}>
                      <span>{CHANNEL_LABEL[binding.channel] ?? binding.channel}</span>
                      <code>{binding.imBotId}</code>
                    </span>
                  ))}
                </div>
                <div className="ea-im-bot-actions">
                  <button className="ea-btn ea-btn-sm" onClick={() => prepare(bot)} disabled={pending === bot.id}>
                    {command === undefined ? '生成个人绑定命令' : '重新生成'}
                  </button>
                  <button className="ea-btn ea-btn-sm" onClick={refresh}>刷新绑定</button>
                  {command === undefined ? null : (
                    <>
                      <code className="ea-im-command">/session {command}</code>
                      <button className="ea-btn ea-btn-sm" onClick={() => copy(bot.id)}>复制</button>
                    </>
                  )}
                </div>
                {channels.size > 1 ? <p className="ea-role">该 Bot 已绑定多个平台；同一渠道只建议保留一个入口。</p> : null}
                {owned.length > 0 ? <p className="ea-role">解绑：在对应 IM 聊天发送 /new，或在 IM 设置中切换该聊天绑定的 Session。</p> : null}
              </div>
            )
          })}
        </div>
        {message === undefined ? null : <p className="ea-role">{message}</p>}
        {error === undefined ? null : <p className="ea-im-error">{error}</p>}
      </Section>

      <Section title="最近投递">
        <p className="ea-role">Gate 和委派完成后的外部 IM 投递结果。失败会保留原因，便于重试。</p>
        <div className="ea-im-delivery-list">
          {deliveries.length === 0 ? <span className="ea-muted">暂无投递记录</span> : null}
          {deliveries.map(record => (
            <div className="ea-im-delivery-row" key={record.key}>
              <div className="ea-im-delivery-main">
                <strong>{record.title}</strong>
                <Badge tone={record.delivered ? 'ok' : 'warn'}>{record.delivered ? '已送达' : '失败'}</Badge>
                {record.channel === undefined ? null : <span className="ea-muted">{CHANNEL_LABEL[record.channel] ?? record.channel}</span>}
                <span className="ea-muted">{record.sentFiles} 个文件 · {record.attempts} 次尝试</span>
              </div>
              <div className="ea-im-delivery-meta">
                {record.reason === undefined ? null : <span className="ea-im-error">{record.reason}</span>}
                <TimeAgo iso={record.at} />
              </div>
            </div>
          ))}
        </div>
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
        绑定命令只包含 Session ID，不是一次性令牌；重新生成不会让旧命令自动失效。要从某个 IM 聊天移除绑定，发送 /new 或在 IM 设置里切换 Session。
      </p>
    </div>
  )
}
