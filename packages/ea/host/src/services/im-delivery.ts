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
import { join } from 'node:path'
import type { Delegation } from '@ea/shared'
import type { EnterpriseStore } from '../store.ts'
import type { CordisContextLike } from '../dsh.ts'
import { ImBindingDiscovery } from './im-binding-discovery.ts'
import { resolveHibotHome } from '../product-home.ts'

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
  sendFile?: (botId: string, target: string | Record<string, unknown>, file: { bytes: Buffer; fileName: string }) => Promise<unknown>
}

interface DingtalkBotConfig {
  botId?: string
  clientId: string
  secretRef: string
}

interface FeishuBotConfig {
  appId: string
  secretRef: string
  domain?: string
}

interface WecomAppBotConfig {
  corpId: string
  agentId: string
  secretRef: string
  apiBaseUrl?: string
}

/** Channel-independent content sent by a delegation or an on-demand artifact request. */
interface DeliveryPayload {
  title: string
  summary?: string
  brief?: string
  status?: string
  artifacts: readonly { path?: string; name?: string }[]
}

/** Result of one asynchronous delivery attempt. */
export interface ImDeliveryResult {
  delivered: boolean
  reason?: string
  sentFiles: number
  /** Number of attempts spent on this delivery. */
  attempts?: number
}

/** One durable delivery outcome shown in the IM settings panel. */
export interface ImDeliveryRecord {
  readonly key: string
  readonly sessionId?: string
  readonly title: string
  readonly channel?: string
  readonly delivered: boolean
  readonly reason?: string
  readonly sentFiles: number
  readonly attempts: number
  readonly at: string
}

/** Channel-neutral asynchronous delivery for completed delegations. */
export class ImDeliveryService {
  private readonly ctx: CordisContextLike
  private readonly store: EnterpriseStore
  private readonly log: (...args: unknown[]) => void
  private readonly markerFile: string
  private dingtalkToken?: { value: string; expiresAt: number }
  private feishuToken?: { value: string; expiresAt: number }
  private wecomToken?: { value: string; expiresAt: number }

  constructor(options: { ctx: CordisContextLike; store: EnterpriseStore; log?: (...args: unknown[]) => void }) {
    this.ctx = options.ctx
    this.store = options.store
    this.log = options.log ?? (() => {})
    this.markerFile = join(this.store.paths.root, 'im-deliveries.jsonl')
  }

  private delivered(key: string): boolean {
    return this.records(500).some(record => record.key === key && record.delivered)
  }

  private mark(record: ImDeliveryRecord): void {
    try {
      appendFileSync(this.markerFile, JSON.stringify(record) + '\n')
    } catch (error) {
      this.log('im delivery marker write failed', error)
    }
  }

  /**
   * Read recent delivery outcomes, newest first.
   * @param limit - maximum records to return.
   * @returns durable outcomes.
   */
  records(limit = 20): ImDeliveryRecord[] {
    try {
      if (!existsSync(this.markerFile)) return []
      return readFileSync(this.markerFile, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
        try {
          const record = JSON.parse(line) as Partial<ImDeliveryRecord>
          if (typeof record.key !== 'string' || typeof record.title !== 'string') return []
          return [{
            key: record.key,
            ...(record.sessionId === undefined ? {} : { sessionId: record.sessionId }),
            title: record.title,
            ...(record.channel === undefined ? {} : { channel: record.channel }),
            delivered: record.delivered === true || record.delivered === undefined,
            ...(record.reason === undefined ? {} : { reason: record.reason }),
            sentFiles: typeof record.sentFiles === 'number' ? record.sentFiles : 0,
            attempts: typeof record.attempts === 'number' ? record.attempts : 1,
            at: typeof record.at === 'string' ? record.at : new Date().toISOString(),
          }]
        } catch {
          return []
        }
      }).reverse().slice(0, limit)
    } catch (error) {
      this.log('im delivery records read failed', error)
      return []
    }
  }

  private async deliverWithRetry(info: DshImInfo, payload: DeliveryPayload, key: string, sessionId?: string): Promise<ImDeliveryResult> {
    const maxAttempts = 3
    let last: ImDeliveryResult = { delivered: false, reason: 'not-attempted', sentFiles: 0 }
    let attempts = 0
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      attempts = attempt
      try {
        last = await this.deliverPayload(info, payload)
      } catch (error) {
        last = { delivered: false, reason: error instanceof Error ? error.message : String(error), sentFiles: 0 }
      }
      if (last.delivered) break
      const terminal = last.reason === 'unbound' || last.reason === 'only-dm'
        || last.reason?.startsWith('unsupported') === true
        || last.reason?.endsWith('-config-missing') === true
        || last.reason?.endsWith('-auth-failed') === true
        || last.reason?.endsWith('-target-unsupported') === true
      if (terminal || attempt === maxAttempts) break
      await new Promise(resolve => setTimeout(resolve, 500 * attempt))
    }
    const result = { ...last, attempts }
    this.mark({
      key,
      ...(sessionId === undefined ? {} : { sessionId }),
      title: payload.title,
      channel: info.channel,
      delivered: result.delivered,
      ...(result.reason === undefined ? {} : { reason: result.reason }),
      sentFiles: result.sentFiles,
      attempts: result.attempts,
      at: new Date().toISOString(),
    })
    return result
  }

  /**
   * Send a routine notification to one discovered IM binding.
   * @param sessionId - Bot personal Session whose bindings are read.
   * @param text - notification body.
   * @param channel - preferred channel; omitted means the first binding.
   * @returns whether the message was accepted by dsh-im.
   */
  async deliverRoutine(sessionId: string, text: string, channel?: string): Promise<boolean> {
    const key = `routine:${sessionId}:${channel ?? 'any'}:${text.slice(0, 80)}`
    const unbound = (reason: string): false => {
      this.mark({
        key,
        sessionId,
        title: '阶段提醒',
        ...(channel === undefined ? {} : { channel }),
        delivered: false,
        reason,
        sentFiles: 0,
        attempts: 1,
        at: new Date().toISOString(),
      })
      return false
    }
    const dshIm = this.ctx.get?.('dshIm') as DshImLike | undefined
    if (dshIm?.send === undefined) return unbound('dsh-im-unavailable')
    const rows = new ImBindingDiscovery().discover(sessionId)
    const row = rows.find(item => channel === undefined || item.channel === channel)
    if (row === undefined) return unbound('unbound')
    const separator = row.conversationKey.indexOf(':')
    const chatId = separator < 0 ? row.conversationKey : row.conversationKey.slice(separator + 1)
    if (chatId === '') return false
    try {
      await dshIm.send(row.imBotId, { kind: 'user', route: { chatId } }, text)
      return true
    } catch (error) {
      this.log('routine IM delivery failed', error)
      return unbound(error instanceof Error ? error.message : String(error))
    }
  }

  /**
   * Notify the parent IM chat after a delegation reaches a terminal or review
   * state, and send its artifacts.
   * @param delegation - completed delegation.
   * @returns delivery result; failures are logged, never thrown into completion.
   */
  async deliverDelegation(delegation: Delegation): Promise<ImDeliveryResult> {
    if (delegation.audience === 'internal') return { delivered: false, reason: 'internal-only', sentFiles: 0 }
    if (delegation.deliverToIm !== true) return { delivered: false, reason: 'not-requested', sentFiles: 0 }
    const key = `deleg:${delegation.id}:${delegation.updatedAt}`
    if (this.delivered(key)) return { delivered: true, sentFiles: 0 }
    try {
      const dshIm = this.ctx.get?.('dshIm') as DshImLike | undefined
      const info = await dshIm?.describeConversation?.(delegation.parentSessionId)
      if (info === null || info === undefined) {
        const result = { delivered: false, reason: 'unbound', sentFiles: 0, attempts: 1 }
        this.mark({ key, sessionId: delegation.parentSessionId, title: delegation.title, delivered: false, reason: 'unbound', sentFiles: 0, attempts: 1, at: new Date().toISOString() })
        return result
      }
      if (info.chatType !== 'dm') {
        this.mark({ key, sessionId: delegation.parentSessionId, title: delegation.title, channel: info.channel, delivered: false, reason: 'only-dm', sentFiles: 0, attempts: 1, at: new Date().toISOString() })
        return { delivered: false, reason: 'only-dm', sentFiles: 0, attempts: 1 }
      }
      return await this.deliverWithRetry(info, {
        title: delegation.title,
        ...(delegation.summary === undefined ? {} : { summary: delegation.summary }),
        brief: delegation.brief,
        status: delegation.status,
        artifacts: delegation.artifacts,
      }, key, delegation.parentSessionId)
    } catch (error) {
      this.log('async IM delivery failed', delegation.id, error)
      return { delivered: false, reason: error instanceof Error ? error.message : String(error), sentFiles: 0 }
    }
  }

  private async deliverPayload(info: DshImInfo, payload: DeliveryPayload): Promise<ImDeliveryResult> {
    return info.channel === 'dingtalk'
      ? this.deliverDingtalk(info, payload)
      : info.channel === 'feishu'
        ? this.deliverFeishu(info, payload)
        : info.channel === 'wecom'
          ? this.deliverWecomRobot(info, payload)
          : info.channel === 'wecom-app'
            ? this.deliverWecomApp(info, payload)
            : { delivered: false, reason: `unsupported:${info.channel}`, sentFiles: 0 }
  }

  /**
   * Deliver explicitly requested artifacts to the current Session's IM chat.
   * This is the lazy project-artifact bridge; it never scans or mirrors a project.
   * @param sessionId - Session whose IM binding receives the files.
   * @param title - message title.
   * @param summary - short summary.
   * @param artifacts - validated artifact paths.
   * @returns delivery result.
   */
  async deliverArtifacts(sessionId: string, title: string, summary: string, artifacts: readonly { path?: string; name?: string }[], channel?: string): Promise<ImDeliveryResult> {
    const key = `artifacts:${sessionId}:${Date.now()}`
    try {
      const rows = new ImBindingDiscovery().discover(sessionId)
      const row = rows.find(item => channel === undefined || item.channel === channel) ?? rows[0]
      const separator = row?.conversationKey.indexOf(':') ?? -1
      const discovered: DshImInfo | undefined = row === undefined ? undefined : {
        channel: row.channel,
        botId: row.imBotId,
        conversationKey: row.conversationKey,
        chatType: 'dm',
        chatId: separator < 0 ? row.conversationKey : row.conversationKey.slice(separator + 1),
      }
      const dshIm = this.ctx.get?.('dshIm') as DshImLike | undefined
      const info = discovered ?? await dshIm?.describeConversation?.(sessionId)
      if (info === null || info === undefined) {
        this.mark({ key, sessionId, title, delivered: false, reason: 'unbound', sentFiles: 0, attempts: 1, at: new Date().toISOString() })
        return { delivered: false, reason: 'unbound', sentFiles: 0, attempts: 1 }
      }
      if (info.chatType !== 'dm') {
        this.mark({ key, sessionId, title, channel: info.channel, delivered: false, reason: 'only-dm', sentFiles: 0, attempts: 1, at: new Date().toISOString() })
        return { delivered: false, reason: 'only-dm', sentFiles: 0, attempts: 1 }
      }
      return await this.deliverWithRetry(info, { title, summary, artifacts }, key, sessionId)
    } catch (error) {
      return { delivered: false, reason: error instanceof Error ? error.message : String(error), sentFiles: 0 }
    }
  }

  private dingtalkConfig(botId?: string): DingtalkBotConfig | undefined {
    try {
      const path = join(resolveHibotHome(), 'integrations', 'dsh-dingtalk', 'config.json')
      const config = JSON.parse(readFileSync(path, 'utf8')) as { bots?: DingtalkBotConfig[] }
      return config.bots?.find(bot => botId !== undefined && (bot as { id?: string }).id === botId) ?? config.bots?.[0]
    } catch {
      return undefined
    }
  }

  private credentialSecret(ref: string): string | undefined {
    try {
      const path = join(resolveHibotHome(), '.credentials.yaml')
      const line = readFileSync(path, 'utf8').split('\n').find(item => item.includes(ref))
      if (line === undefined) return undefined
      return line.split(':').slice(1).join(':').trim().replace(/^['"]|['"]$/g, '')
    } catch {
      return undefined
    }
  }

  private async dingtalkAccessToken(bot: DingtalkBotConfig): Promise<string | undefined> {
    if (this.dingtalkToken !== undefined && this.dingtalkToken.expiresAt > Date.now()) return this.dingtalkToken.value
    const secret = this.credentialSecret(bot.secretRef)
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

  private feishuConfig(botId?: string): FeishuBotConfig | undefined {
    try {
      const path = join(resolveHibotHome(), 'integrations', 'dsh-feishu', 'config.json')
      const config = JSON.parse(readFileSync(path, 'utf8')) as { bots?: FeishuBotConfig[] }
      return config.bots?.find(bot => botId !== undefined && (bot as { id?: string }).id === botId) ?? config.bots?.[0]
    } catch {
      return undefined
    }
  }

  private async feishuAccessToken(bot: FeishuBotConfig): Promise<{ token: string; base: string } | undefined> {
    const base = bot.domain === 'lark' ? 'https://open.larksuite.com' : 'https://open.feishu.cn'
    if (this.feishuToken !== undefined && this.feishuToken.expiresAt > Date.now()) {
      return { token: this.feishuToken.value, base }
    }
    const secret = this.credentialSecret(bot.secretRef)
    if (secret === undefined) return undefined
    const response = await fetch(`${base}/open-apis/auth/v3/tenant_access_token/internal`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ app_id: bot.appId, app_secret: secret }),
    })
    const body = await response.json() as { code?: number; tenant_access_token?: string; expire?: number }
    if (body.code !== 0 || body.tenant_access_token === undefined) return undefined
    this.feishuToken = { value: body.tenant_access_token, expiresAt: Date.now() + Math.max(60, (body.expire ?? 7200) - 60) * 1000 }
    return { token: body.tenant_access_token, base }
  }

  private async deliverFeishu(info: DshImInfo, payload: DeliveryPayload): Promise<ImDeliveryResult> {
    const bot = this.feishuConfig(info.botId)
    if (bot === undefined) return { delivered: false, reason: 'feishu-config-missing', sentFiles: 0 }
    const openId = info.conversationKey.startsWith('p2p:') ? info.conversationKey.slice(4) : ''
    if (openId === '') return { delivered: false, reason: 'feishu-target-unsupported', sentFiles: 0 }
    const auth = await this.feishuAccessToken(bot)
    if (auth === undefined) return { delivered: false, reason: 'feishu-auth-failed', sentFiles: 0 }
    const title = payload.status === 'review' ? '待验收' : '已完成'
    const summary = (payload.summary ?? payload.brief ?? '').replace(/\s+/g, ' ').slice(0, 1200)
    const sendMessage = async (msgType: string, content: Record<string, unknown>): Promise<boolean> => {
      const response = await fetch(`${auth.base}/open-apis/im/v1/messages?receive_id_type=open_id`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${auth.token}` },
        body: JSON.stringify({ receive_id: openId, msg_type: msgType, content: JSON.stringify(content) }),
      })
      const body = await response.json() as { code?: number }
      return response.ok && body.code === 0
    }
    if (!await sendMessage('text', { text: `[${title}] ${payload.title}\n${summary}` })) {
      return { delivered: false, reason: 'feishu-text-failed', sentFiles: 0 }
    }
    let sentFiles = 0
    for (const artifact of payload.artifacts) {
      if (artifact.path === undefined) continue
      try {
        const bytes = readFileSync(artifact.path)
        const fileName = basename(artifact.path)
        const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
        const fileType = ext === 'pdf' ? 'pdf' : ext === 'doc' || ext === 'docx' ? 'doc' : ext === 'xls' || ext === 'xlsx' ? 'xls' : ext === 'ppt' || ext === 'pptx' ? 'ppt' : ext === 'mp4' ? 'mp4' : ext === 'opus' ? 'opus' : 'stream'
        const form = new FormData()
        form.append('file_type', fileType)
        form.append('file_name', fileName)
        form.append('file', new Blob([bytes], { type: 'application/octet-stream' }), fileName)
        const upload = await fetch(`${auth.base}/open-apis/im/v1/files`, {
          method: 'POST',
          headers: { authorization: `Bearer ${auth.token}` },
          body: form,
        })
        const uploaded = await upload.json() as { code?: number; data?: { file_key?: string } }
        if (!upload.ok || uploaded.code !== 0 || uploaded.data?.file_key === undefined) continue
        if (await sendMessage('file', { file_key: uploaded.data.file_key })) sentFiles += 1
      } catch (error) {
        this.log('async Feishu artifact send failed', artifact.path, error)
      }
    }
    return { delivered: true, sentFiles }
  }

  private wecomConfig(botId?: string): WecomAppBotConfig | undefined {
    try {
      const path = join(resolveHibotHome(), 'integrations', 'dsh-wecom-app', 'config.json')
      const config = JSON.parse(readFileSync(path, 'utf8')) as { bots?: WecomAppBotConfig[] }
      return config.bots?.find(bot => botId !== undefined && (bot as { id?: string }).id === botId) ?? config.bots?.[0]
    } catch {
      return undefined
    }
  }

  private async wecomAccessToken(bot: WecomAppBotConfig): Promise<{ token: string; base: string } | undefined> {
    const base = (bot.apiBaseUrl ?? 'https://qyapi.weixin.qq.com').replace(/\/+$/, '')
    if (this.wecomToken !== undefined && this.wecomToken.expiresAt > Date.now()) return { token: this.wecomToken.value, base }
    const secret = this.credentialSecret(bot.secretRef)
    if (secret === undefined) return undefined
    const response = await fetch(`${base}/cgi-bin/gettoken?corpid=${encodeURIComponent(bot.corpId)}&corpsecret=${encodeURIComponent(secret)}`)
    const body = await response.json() as { errcode?: number; access_token?: string; expires_in?: number }
    if (body.errcode !== 0 || body.access_token === undefined) return undefined
    this.wecomToken = { value: body.access_token, expiresAt: Date.now() + Math.max(60, (body.expires_in ?? 7200) - 60) * 1000 }
    return { token: body.access_token, base }
  }

  private async deliverWecomRobot(info: DshImInfo, payload: DeliveryPayload): Promise<ImDeliveryResult> {
    const dshIm = this.ctx.get?.('dshIm') as DshImLike | undefined
    if (dshIm?.send === undefined || dshIm.sendFile === undefined) return { delivered: false, reason: 'wecom-delivery-unavailable', sentFiles: 0 }
    const chatId = info.chatId ?? (info.conversationKey.includes(':') ? info.conversationKey.split(':').pop() : '')
    if (chatId === undefined || chatId === '') return { delivered: false, reason: 'wecom-target-unsupported', sentFiles: 0 }
    const target = { kind: 'user', route: { chatId } }
    const title = payload.status === 'review' ? '待验收' : '已完成'
    const summary = (payload.summary ?? payload.brief ?? '').replace(/\s+/g, ' ').slice(0, 1200)
    await dshIm.send(info.botId, target, `[${title}] ${payload.title}\n${summary}`)
    let sentFiles = 0
    for (const artifact of payload.artifacts) {
      if (artifact.path === undefined) continue
      try {
        await dshIm.sendFile(info.botId, target, { bytes: readFileSync(artifact.path), fileName: basename(artifact.path) })
        sentFiles += 1
      } catch (error) {
        this.log('async WeCom robot artifact send failed', artifact.path, error)
      }
    }
    return { delivered: true, sentFiles }
  }

  private async deliverWecomApp(info: DshImInfo, payload: DeliveryPayload): Promise<ImDeliveryResult> {
    const bot = this.wecomConfig(info.botId)
    if (bot === undefined) return { delivered: false, reason: 'wecom-config-missing', sentFiles: 0 }
    const userId = info.conversationKey.startsWith('p2p:') ? info.conversationKey.slice(4) : ''
    if (userId === '') return { delivered: false, reason: 'wecom-target-unsupported', sentFiles: 0 }
    const auth = await this.wecomAccessToken(bot)
    if (auth === undefined) return { delivered: false, reason: 'wecom-auth-failed', sentFiles: 0 }
    const title = payload.status === 'review' ? '待验收' : '已完成'
    const summary = (payload.summary ?? payload.brief ?? '').replace(/\s+/g, ' ').slice(0, 1200)
    const send = async (payload: Record<string, unknown>): Promise<boolean> => {
      const response = await fetch(`${auth.base}/cgi-bin/message/send?access_token=${encodeURIComponent(auth.token)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ touser: userId, agentid: bot.agentId, ...payload }),
      })
      const body = await response.json() as { errcode?: number }
      return response.ok && body.errcode === 0
    }
    if (!await send({ msgtype: 'text', text: { content: `[${title}] ${payload.title}\n${summary}` } })) {
      return { delivered: false, reason: 'wecom-text-failed', sentFiles: 0 }
    }
    let sentFiles = 0
    for (const artifact of payload.artifacts) {
      if (artifact.path === undefined) continue
      try {
        const bytes = readFileSync(artifact.path)
        const fileName = basename(artifact.path)
        const form = new FormData()
        form.append('media', new Blob([bytes], { type: 'application/octet-stream' }), fileName)
        const upload = await fetch(`${auth.base}/cgi-bin/media/upload?access_token=${encodeURIComponent(auth.token)}&type=file`, { method: 'POST', body: form })
        const media = await upload.json() as { errcode?: number; media_id?: string }
        if (!upload.ok || media.errcode !== 0 || media.media_id === undefined) continue
        if (await send({ msgtype: 'file', file: { media_id: media.media_id } })) sentFiles += 1
      } catch (error) {
        this.log('async WeCom artifact send failed', artifact.path, error)
      }
    }
    return { delivered: true, sentFiles }
  }

  private async deliverDingtalk(info: DshImInfo, payload: DeliveryPayload): Promise<ImDeliveryResult> {
    const bot = this.dingtalkConfig(info.botId)
    if (bot === undefined) return { delivered: false, reason: 'dingtalk-config-missing', sentFiles: 0 }
    const staffId = info.conversationKey.startsWith('p2p:') ? info.conversationKey.slice(4) : ''
    if (staffId === '') return { delivered: false, reason: 'dingtalk-target-unsupported', sentFiles: 0 }
    const token = await this.dingtalkAccessToken(bot)
    if (token === undefined) return { delivered: false, reason: 'dingtalk-auth-failed', sentFiles: 0 }
    const title = payload.status === 'review' ? '待验收' : '已完成'
    const summary = (payload.summary ?? payload.brief ?? '').replace(/\s+/g, ' ').slice(0, 1200)
    const text = `[${title}] ${payload.title}\n${summary}`
    const textResponse = await fetch('https://api.dingtalk.com/v1.0/robot/oToMessages/batchSend', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-acs-dingtalk-access-token': token },
      body: JSON.stringify({ robotCode: bot.clientId, userIds: [staffId], msgKey: 'sampleText', msgParam: JSON.stringify({ content: text }) }),
    })
    if (!textResponse.ok) return { delivered: false, reason: `dingtalk-text-${textResponse.status}`, sentFiles: 0 }
    let sentFiles = 0
    for (const artifact of payload.artifacts) {
      if (artifact.path === undefined) continue
      try {
        const bytes = readFileSync(artifact.path)
        const fileName = basename(artifact.path)
        const form = new FormData()
        form.append('media', new Blob([bytes], { type: 'application/octet-stream' }), fileName)
        const upload = await fetch(`https://oapi.dingtalk.com/media/upload?access_token=${encodeURIComponent(token)}&type=file`, { method: 'POST', body: form })
        const media = await upload.json() as { media_id?: string }
        if (!upload.ok || media.media_id === undefined) continue
        const send = await fetch('https://api.dingtalk.com/v1.0/robot/oToMessages/batchSend', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-acs-dingtalk-access-token': token },
          body: JSON.stringify({
            robotCode: bot.clientId,
            userIds: [staffId],
            msgKey: 'sampleFile',
            msgParam: JSON.stringify({
              mediaId: media.media_id,
              fileName,
              fileType: fileName.split('.').pop()?.toLowerCase() ?? 'file',
            }),
          }),
        })
        if (send.ok) sentFiles += 1
      } catch (error) {
        this.log('async artifact send failed', artifact.path, error)
      }
    }
    return { delivered: true, sentFiles }
  }
}
