import {
  FeedbackSchema,
  type Feedback,
  type FeedbackCreate,
  type Project,
  type Task,
} from '@ea/shared'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'
import type { AgentOrchestrator } from './agents.ts'
import type { AuditService } from './memory.ts'

export interface FeedbackServiceOptions {
  store: EnterpriseStore
  orchestrator: AgentOrchestrator
  audit: AuditService
  onEvent?: (event: string, project: Project, feedback: Feedback) => void | Promise<void>
  log?: (...args: unknown[]) => void
}

/**
 * Worker stage feedback. Feedback appears in the project feed immediately and
 * does not need the lead to relay it. Only `requiresAttention` wakes the lead.
 */
export class FeedbackService {
  private readonly store: EnterpriseStore
  private readonly orchestrator: AgentOrchestrator
  private readonly audit: AuditService
  private readonly onEvent?: (event: string, project: Project, feedback: Feedback) => void | Promise<void>
  private readonly log: (...args: unknown[]) => void

  constructor(options: FeedbackServiceOptions) {
    this.store = options.store
    this.orchestrator = options.orchestrator
    this.audit = options.audit
    this.onEvent = options.onEvent
    this.log = options.log ?? (() => {})
  }

  list(projectId: string): Feedback[] {
    return this.store
      .listFeed(projectId)
      .filter((row): row is Feedback => 'authorBotId' in row)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  async create(project: Project, input: FeedbackCreate, authorBotId: string): Promise<Feedback> {
    const author = this.store.getBot(authorBotId)
    if (!author) throw new Error(`Unknown author bot: ${authorBotId}`)
    const task = input.taskId ? this.store.getTask(project.id, input.taskId) : undefined
    if (input.taskId && !task) throw new Error(`Unknown task: ${input.taskId}`)
    if (task && task.projectId !== project.id) throw new Error('Task does not belong to this project')
    if (task !== undefined && (input.kind === 'delivery' || input.kind === 'review_request')) {
      const duplicate = this.list(project.id).find(item => item.taskId === task.id
        && item.kind === input.kind
        && (item.content === input.content || Date.now() - Date.parse(item.createdAt) < 60_000)
        && Date.now() - Date.parse(item.createdAt) < 5 * 60_000)
      if (duplicate !== undefined) return duplicate
    }
    const now = nowIso()
    const feedback = FeedbackSchema.parse({
      id: makeId('fb'),
      projectId: project.id,
      taskId: input.taskId,
      authorBotId,
      authorType: 'worker',
      kind: input.kind,
      content: input.content,
      evidence: input.evidence ?? [],
      targetBotId: input.targetBotId,
      targetTaskId: input.targetTaskId,
      requiresAttention: input.requiresAttention ?? input.kind === 'blocker',
      status: 'new',
      createdAt: now,
      updatedAt: now,
    })
    this.store.appendFeedback(feedback)

    // A delivery/review feedback moves a running task into review even when the
    // worker forgot to call task_complete; the lead still needs to accept it.
    if (task && (feedback.kind === 'delivery' || feedback.kind === 'review_request') && task.status === 'running') {
      this.store.updateTask(project.id, task.id, { status: 'review' })
    }

    this.audit.append({
      actorType: 'bot',
      actorId: authorBotId,
      projectId: project.id,
      taskId: task?.id,
      action: 'feedback.create',
      decision: 'executed',
      result: `${feedback.kind}: ${feedback.content.slice(0, 200)}`,
    })

    // A delivery feedback is also the worker's inline transcript card. The task
    // service may already have committed the same id; the Chat definition folds
    // duplicate ids into one card.
    if ((feedback.kind === 'delivery' || feedback.kind === 'progress' || feedback.kind === 'blocker') && task !== undefined && authorBotId !== undefined && task.status === 'running') {
      await this.orchestrator.recordHandoff(project, {
        id: `handoff-${task.id}`,
        kind: feedback.kind === 'delivery' ? 'delivered' : 'progress',
        fromBotId: project.leadBotId,
        fromBotName: this.store.getBot(project.leadBotId)?.name,
        toBotId: authorBotId,
        agentName: author.name,
        agentRole: author.role,
        title: task.title,
        summary: feedback.content,
        status: feedback.kind === 'delivery' ? 'done' : 'running',
        taskId: task.id,
        childSessionId: task.sessionId,
      })
    }
    await this.notifyProject(project, feedback, author.name, task)
    if (feedback.targetBotId && feedback.targetBotId !== authorBotId) {
      await this.notifyTarget(project, feedback, feedback.targetBotId)
    }
    await this.onEvent?.(`feedback.${feedback.kind}`, project, feedback)
    if (feedback.kind === 'delivery') await this.onEvent?.('report.submitted', project, feedback)
    return feedback
  }

  private compact(feedback: Feedback, authorName: string, task?: Task): string {
    return [
      `[子 Bot 阶段反馈] ${authorName}${task ? ` · 任务「${task.title}」(${task.id})` : ''}`,
      `类型：${feedback.kind}`,
      `内容：${feedback.content}`,
      feedback.evidence.length ? `证据：${feedback.evidence.join('；')}` : '',
      `需要主 Bot 处理：${feedback.requiresAttention ? '是' : '否（仅同步上下文）'}`,
      '（这条反馈已直接显示在项目动态里，不需要你转述；只在需要决策/汇总时处理。）',
    ]
      .filter(Boolean)
      .join('\n')
  }

  private async notifyProject(project: Project, feedback: Feedback, authorName: string, task?: Task): Promise<void> {
    try {
      await this.orchestrator.notifyLead(project, this.compact(feedback, authorName, task), {
        wake: feedback.requiresAttention,
        source: 'ea-feedback',
      })
    } catch (error) {
      this.log('feedback lead notification failed', error)
    }
  }

  private async notifyTarget(project: Project, feedback: Feedback, targetBotId: string): Promise<void> {
    try {
      const sessionId = feedback.targetTaskId
        ? this.store.getTask(project.id, feedback.targetTaskId)?.sessionId
        : this.store
          .listSessionLinks()
          .filter(link => link.projectId === project.id && link.botId === targetBotId && link.kind === 'worker')
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.sessionId
      if (!sessionId) return
      await this.orchestrator.notifySession(
        sessionId,
        project,
        `[同项目伙伴反馈] ${feedback.content}${feedback.evidence.length ? `\n证据：${feedback.evidence.join('；')}` : ''}`,
        false,
      )
    } catch (error) {
      this.log('feedback target notification failed', error)
    }
  }

  ack(projectId: string, feedbackId: string, handledBy = 'local-user'): Feedback | undefined {
    const existing = this.list(projectId).find(feedback => feedback.id === feedbackId)
    if (!existing) return undefined
    return this.store.updateFeedback(projectId, feedbackId, {
      status: 'handled',
      handledBy,
      handledAt: nowIso(),
    })
  }

  listNeedingAttention(projectId: string): Feedback[] {
    return this.list(projectId).filter(feedback => feedback.requiresAttention && feedback.status === 'new')
  }
}
