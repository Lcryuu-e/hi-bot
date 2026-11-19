/**
 * Asynchronous IM delivery for completed work.
 *
 * The dsh-im file tool only works inside an active IM turn. Remote work finishes
 * after that turn, so this service uses the channel's host API directly and
 * delivers after completion. DingTalk is the first adapter; the result shape is
 * channel-neutral so Feishu/WeCom adapters can follow without changing callers.
 * @module @deepseek-ai/dsh-ea-host/im-delivery
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Delegation } from '@ea/shared'
import type { EnterpriseStore } from '../store.ts'
import type { CordisContextLike } from '../dsh.ts'

interface DshImInfo {
  channel: string
  botId: string
  conversationKey: string
  chatType: string
  chatId?: string
}

interface DshImLike {
  describeConversation?: (sessionId: string) => Promise<DshImInfo | null>
  send?: (botId: string, target: string | Record<string, unknown>, text: string, options?: Record<string, unknown>) => Promise<unknown>
}

interface DingtalkBotConfig {
  botId?: string
  clientId: string
  secretRef: string
}

/** Result of one asynchronous delivery attempt. */
export interface ImDeliveryResult {
  delivered: boolean
  reason?: string
  sentFiles: number
}

/** Channel-neutral asynchronous delivery for completed delegations. */
export class ImDeliveryService {
  private readonly ctx: CordisContextLike
  private readonly store: EnterpriseStore
  private readonly log: (...args: unknown[]) => void
  private readonly markerFile: string
  private dingtalkToken?: { value: string; expiresAt: number }

  constructor(options: { ctx: CordisContextLike; store: EnterpriseStore; log?: (...args: unknown[]) => void }) {
    this.ctx = options.ctx
    this.store = options.store
    this.log = options.log ?? (() => {})
    this.markerFile = join(this.store.paths.root, 'im-deliveries.jsonl')
  }

  private delivered(key: string): boolean {
    try {
      if (!existsSync(this.markerFile)) return false
      return readFileSync(this.markerFile, 'utf8').split('\n').some(line => line.includes(`"key":"${key}"`))
    } catch {
      return false
    }
  }

  private mark(key: string): void {
    try {
      appendFileSync(this.markerFile, JSON.stringify({ key, at: new Date().toISOString() }) + '\n')
    } catch (error) {
      this.log('im delivery marker write failed', error)
    }
  }

  /**
   * Notify the parent IM chat after a delegation reaches a terminal or review
   * state, and send its artifacts.
   * @param delegation - completed delegation.
   * @returns delivery result; failures are logged, never thrown into completion.
   */
  async deliverDelegation(delegation: Delegation): Promise<ImDeliveryResult> {
    const key = `deleg:${delegation.id}:${delegation.updatedAt}`
    if (this.delivered(key)) return { delivered: true, sentFiles: 0 }
    try {
      const dshIm = this.ctx.get?.('dshIm') as DshImLike | undefined
      const info = await dshIm?.describeConversation?.(delegation.parentSessionId)
      if (info === null || info === undefined) return { delivered: false, reason: 'unbound', sentFiles: 0 }
      if (info.channel !== 'dingtalk') return { delivered: false, reason: `unsupported:${info.channel}`, sentFiles: 0 }
      if (info.chatType !== 'dm') return { delivered: false, reason: 'only-dm', sentFiles: 0 }
      const result = await this.deliverDingtalk(info, delegation)
      if (result.delivered) this.mark(key)
      return result
    } catch (error) {
      this.log('async IM delivery failed', delegation.id, error)
      return { delivered: false, reason: error instanceof Error ? error.message : String(error), sentFiles: 0 }
    }
  }

  private dingtalkConfig(): DingtalkBotConfig | undefined {
    try {
      const path = join(homedir(), '.dsh', 'integrations', 'dsh-dingtalk', 'config.json')
      const config = JSON.parse(readFileSync(path, 'utf8')) as { bots?: DingtalkBotConfig[] }
      return config.bots?.[0]
    } catch {
      return undefined
    }
  }

  private dingtalkSecret(bot: DingtalkBotConfig): string | undefined {
    try {
      const path = join(homedir(), '.dsh', '.credentials.yaml')
      const line = readFileSync(path, 'utf8').split('\n').find(item => item.includes(bot.secretRef))
      if (line === undefined) return undefined
      return line.split(':').slice(1).join(':').trim().replace(/^['"]|['"]$/g, '')
    } catch {
      return undefined
    }
  }

  private async dingtalkAccessToken(bot: DingtalkBotConfig): Promise<string | undefined> {
    if (this.dingtalkToken !== undefined && this.dingtalkToken.expiresAt > Date.now()) return this.dingtalkToken.value
    const secret = this.dingtalkSecret(bot)
    if (secret === undefined) return undefined
    const response = await fetch('https://api.dingtalk.com/v1.0/oauth2/accessToken', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ appKey: bot.clientId, appSecret: secret }),
    })
    const body = await response.json() as { accessToken?: string; expireIn?: number }
    if (body.accessToken === undefined) return undefined
    this.dingtalkToken = { value: body.accessToken, expiresAt: Date.now() + Math.max(60, (body.expireIn ?? 7200) - 60) * 1000 }
    return body.accessToken
  }

  private async deliverDingtalk(info: DshImInfo, delegation: Delegation): Promise<ImDeliveryResult> {
    const bot = this.dingtalkConfig()
    if (bot === undefined) return { delivered: false, reason: 'dingtalk-config-missing', sentFiles: 0 }
    const staffId = info.conversationKey.startsWith('p2p:') ? info.conversationKey.slice(4) : ''
    if (staffId === '') return { delivered: false, reason: 'dingtalk-target-unsupported', sentFiles: 0 }
    const token = await this.dingtalkAccessToken(bot)
    if (token === undefined) return { delivered: false, reason: 'dingtalk-auth-failed', sentFiles: 0 }
    const title = delegation.status === 'review' ? '待验收' : '已完成'
    const summary = (delegation.summary ?? delegation.brief).replace(/\s+/g, ' ').slice(0, 1200)
    const text = `[${title}] ${delegation.title}\n${summary}`
    const textResponse = await fetch('https://api.dingtalk.com/v1.0/robot/oToMessages/batchSend', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-acs-dingtalk-access-token': token },
      body: JSON.stringify({ robotCode: bot.clientId, userIds: [staffId], msgKey: 'sampleText', msgParam: JSON.stringify({ content: text }) }),
    })
    if (!textResponse.ok) return { delivered: false, reason: `dingtalk-text-${textResponse.status}`, sentFiles: 0 }
    let sentFiles = 0
    for (const artifact of delegation.artifacts) {
      if (artifact.path === undefined) continue
      try {
        const bytes = readFileSync(artifact.path)
        const fileName = basename(artifact.path)
        const image = /\.(?:png|jpe?g|webp|gif)$/i.test(fileName)
        const form = new FormData()
        form.append('media', new Blob([bytes], { type: image ? 'image/png' : 'application/octet-stream' }), fileName)
        const upload = await fetch(`https://oapi.dingtalk.com/media/upload?access_token=${encodeURIComponent(token)}&type=${image ? 'image' : 'file'}`, { method: 'POST', body: form })
        const media = await upload.json() as { media_id?: string }
        if (!upload.ok || media.media_id === undefined) continue
        const message = image
          ? { msgKey: 'sampleImageMsg', msgParam: JSON.stringify({ photoURL: media.media_id }) }
          : {
            msgKey: 'sampleFile',
            msgParam: JSON.stringify({
              mediaId: media.media_id,
              fileName,
              fileType: fileName.split('.').pop()?.toLowerCase() ?? 'file',
            }),
          }
        const send = await fetch('https://api.dingtalk.com/v1.0/robot/oToMessages/batchSend', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-acs-dingtalk-access-token': token },
          body: JSON.stringify({ robotCode: bot.clientId, userIds: [staffId], ...message }),
        })
        if (send.ok) sentFiles += 1
      } catch (error) {
        this.log('async artifact send failed', artifact.path, error)
      }
    }
    return { delivered: true, sentFiles }
  }
}
