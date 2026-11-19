/**
 * External IM settings: the IM bot is an entrance to the main Bot, never a
 * second Bot. The full dsh-im panel is embedded when its client service is
 * present; the binding card is always available so the user can copy the
 * `/session` command that points an IM chat at the main Bot.
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { Bot } from '@ea/shared'
import { botsApi } from '../api.ts'
import { Badge, Section } from '../components.ts'

interface DshImClientPanel {
  version: number
  render(props?: { preferredSectionId?: string }): ReactNode
}

/** Render the external IM section inside the native Settings dialog. */
export function ImSettings({ ctx }: { ctx: { get?: (name: string) => unknown } }): ReactNode {
  const [lead, setLead] = useState<Bot | undefined>(undefined)
  const [sessionId, setSessionId] = useState<string | undefined>(undefined)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  useEffect(() => {
    let active = true
    void botsApi.list().then(async (bots) => {
      const leadBot = bots.find(bot => bot.kind === 'lead')
      if (!active) return
      setLead(leadBot)
      if (leadBot === undefined) return
      const sessions = await botsApi.personalSessions(leadBot.id)
      if (active && sessions[0] !== undefined) setSessionId(sessions[0].sessionId)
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

  const prepareBinding = (): void => {
    if (lead === undefined) return
    setPending(true)
    setError(undefined)
    setMessage(undefined)
    void botsApi.openPersonalSession(lead.id).then((value) => {
      setSessionId(value.sessionId)
      setMessage('绑定命令已生成；在 IM 私聊里发送一次即可。')
    }).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => setPending(false))
  }

  const command = sessionId === undefined ? undefined : `/session ${sessionId}`
  const copy = (): void => {
    if (command === undefined) return
    void navigator.clipboard.writeText(command).then(() => {
      setMessage('绑定命令已复制。')
    }).catch(() => {
      setError('无法访问剪贴板，请手动复制命令。')
    })
  }

  return (
    <div className="ea-settings-page">
      <Section title="IM 主体">
        <p className="ea-role">
          外部 IM 固定接入主 Bot。IM 只是对话入口，主 Bot 仍可在对话页、项目页主导任务；不会创建第二个 Bot 身份。
        </p>
        <div className="ea-im-binding">
          <div>
            <span className="ea-muted">当前主 Bot：</span>
            <strong>{lead?.name ?? '读取中…'}</strong>
            {lead === undefined ? null : <Badge tone="ok">Router</Badge>}
          </div>
          <div>
            <span className="ea-muted">绑定命令：</span>
            {sessionId === undefined ? <Badge tone="muted">未生成</Badge> : <Badge tone="ok">已有主 Bot 会话</Badge>}
          </div>
          {command === undefined ? (
            <button className="ea-btn ea-btn-primary" onClick={prepareBinding} disabled={lead === undefined || pending}>
              {pending ? '生成中…' : '生成主 Bot 绑定命令'}
            </button>
          ) : (
            <>
              <code className="ea-im-command">{command}</code>
              <div className="ea-im-actions">
                <button className="ea-btn" onClick={copy}>复制绑定命令</button>
                <button className="ea-btn" onClick={prepareBinding} disabled={pending}>重新生成</button>
              </div>
              <p className="ea-role">
                在 IM 私聊里发送上面这条命令，之后该私聊的消息会进入主 Bot。一个私聊只绑定一个主 Bot 会话。此页不读取每个私聊的绑定状态；渠道显示“在线”只表示机器人连接正常。
              </p>
            </>
          )}
          {message === undefined ? null : <p className="ea-role">{message}</p>}
          {error === undefined ? null : <p className="ea-im-error">{error}</p>}
        </div>
      </Section>

      <Section title="渠道与机器人">
        <p className="ea-role">当前产品仅开放：微信、飞书、钉钉、企业微信（含企业微信应用）。其他渠道不在此产品面暴露。</p>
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
        当前回合内要求发文件时，主 Bot 可调用 dsh_im_return_file 把产物发回原 IM 会话。异步任务完成后的自动文件推送不在当前能力内：任务完成后回复“发我”取件。
      </p>
    </div>
  )
}
