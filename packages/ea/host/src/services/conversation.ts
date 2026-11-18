import {
  ProjectMessageSchema,
  MessageReceiptSchema,
  type FeedItem,
  type Feedback,
  type MessageReceipt,
  type Project,
  type ProjectMessage,
  type UserMessageCreate,
} from '@ea/shared'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'
import type { AgentOrchestrator } from './agents.ts'
import type { AuditService } from './memory.ts'

export interface ConversationServiceOptions {
  store: EnterpriseStore
  orchestrator: AgentOrchestrator
  audit: AuditService
  log?: (...args: unknown[]) => void
}

/**
 * The project's user conversation. This is the ONLY path that accepts user
 * messages for a project; it always targets the project lead session.
 */
export class ProjectConversationService {
  private readonly store: EnterpriseStore
  private readonly orchestrator: AgentOrchestrator
  private readonly audit: AuditService

  constructor(options: ConversationServiceOptions) {
    this.store = options.store
    this.orchestrator = options.orchestrator
    this.audit = options.audit
  }

  async postUserMessage(
    project: Project,
    input: UserMessageCreate,
  ): Promise<{ message: ProjectMessage; receipt: MessageReceipt }> {
    if (project.status === 'archived') throw new Error('Project is archived')
    if (input.replyToFeedbackId) {
      const feedback = this.store
        .listFeed(project.id)
        .find((row): row is Feedback => 'authorBotId' in row && row.id === input.replyToFeedbackId)
      if (!feedback) throw new Error('Reply target feedback not found in this project')
    }
    const now = nowIso()
    const message = ProjectMessageSchema.parse({
      id: makeId('msg'),
      projectId: project.id,
      authorType: 'user',
      content: input.content,
      taskId: input.taskId,
      replyToFeedbackId: input.replyToFeedbackId,
      createdAt: now,
      updatedAt: now,
    })
    this.store.appendMessage(message)

    const receipt = MessageReceiptSchema.parse({
      id: makeId('rcpt'),
      projectId: project.id,
      messageId: message.id,
      status: 'queued',
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    })
    this.store.createReceipt(receipt)

    const feedback = message.replyToFeedbackId
      ? this.store.listFeed(project.id).find((row): row is Feedback => 'authorBotId' in row && row.id === message.replyToFeedbackId)
      : undefined
    const delivered = await this.orchestrator.deliverUserMessage(
      project,
      { id: message.id, content: message.content },
      message.replyToFeedbackId,
      feedback?.taskId ?? message.taskId,
    )
    if (!delivered.delivered) {
      this.store.updateReceipt(receipt.id, {
        status: 'failed',
        error: delivered.error ?? 'delivery failed',
        attempts: 1,
      })
      this.systemEvent(
        project,
        `用户消息投递失败：${delivered.error ?? '未知错误'}。消息已保留，可重试。`,
        { messageId: message.id, receiptId: receipt.id },
      )
    } else {
      this.store.updateReceipt(receipt.id, {
        status: 'delivered',
        leadSessionId: delivered.sessionId,
        attempts: 1,
      })
    }

    this.audit.append({
      actorType: 'user',
      projectId: project.id,
      action: 'conversation.user_message',
      decision: delivered.delivered ? 'executed' : 'failed',
      result: delivered.delivered ? 'delivered_to_lead' : delivered.error,
    })
    const latestReceipt = this.store.listReceipts().find(item => item.id === receipt.id) ?? receipt
    return { message, receipt: latestReceipt }
  }

  /** Retry a failed delivery without duplicating the user-visible message. */
  async retryReceipt(project: Project, receipt: MessageReceipt): Promise<MessageReceipt> {
    const message = this.store
      .listFeed(project.id)
      .find((row): row is ProjectMessage => !('authorBotId' in row) && row.id === receipt.messageId)
    if (!message) throw new Error('Receipt message not found')
    const feedback = message.replyToFeedbackId
      ? this.store.listFeed(project.id).find((row): row is Feedback => 'authorBotId' in row && row.id === message.replyToFeedbackId)
      : undefined
    const delivered = await this.orchestrator.deliverUserMessage(
      project,
      { id: message.id, content: message.content },
      message.replyToFeedbackId,
      feedback?.taskId ?? message.taskId,
    )
    return (
      this.store.updateReceipt(receipt.id, {
        status: delivered.delivered ? 'delivered' : 'failed',
        error: delivered.error,
        leadSessionId: delivered.sessionId,
        attempts: receipt.attempts + 1,
      }) ?? receipt
    )
  }

  listFeed(projectId: string, options: { limit?: number; before?: string } = {}): FeedItem[] {
    const limit = Math.max(1, Math.min(options.limit ?? 100, 500))
    const rows = this.store
      .listFeed(projectId)
      .filter(row => (options.before ? row.createdAt < options.before : true))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    const selected = rows.slice(-limit)
    return selected.map((row): FeedItem => {
      if ('authorBotId' in row) return { type: 'feedback', feedback: row }
      return { type: 'message', message: row }
    })
  }

  listMessages(projectId: string): ProjectMessage[] {
    return this.store
      .listFeed(projectId)
      .filter((row): row is ProjectMessage => !('authorBotId' in row))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  systemEvent(project: Project, content: string, meta?: Record<string, unknown>): ProjectMessage {
    const now = nowIso()
    const message = ProjectMessageSchema.parse({
      id: makeId('msg'),
      projectId: project.id,
      authorType: 'system',
      content,
      meta,
      createdAt: now,
      updatedAt: now,
    })
    this.store.appendMessage(message)
    return message
  }

  listReceipts(projectId?: string): MessageReceipt[] {
    return this.store
      .listReceipts()
      .filter(receipt => (projectId ? receipt.projectId === projectId : true))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  /** Mark stale receipts failed so the UI never shows a permanently queued message. */
  reapStale(projectId?: string, olderThanMs = 5 * 60 * 1000): void {
    const now = Date.now()
    for (const receipt of this.store.listReceipts()) {
      if (projectId && receipt.projectId !== projectId) continue
      if (receipt.status !== 'queued' && receipt.status !== 'delivered') continue
      if (now - Date.parse(receipt.createdAt) < olderThanMs) continue
      this.store.updateReceipt(receipt.id, {
        status: 'failed',
        error: '主 Bot 未在预期时间内处理该消息；可重试。',
      })
    }
  }
}
