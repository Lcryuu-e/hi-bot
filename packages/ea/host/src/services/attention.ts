/**
 * Structured human escalation for Router work.
 *
 * Feedback is a project timeline entry; Attention is the small set of items
 * that genuinely need a person. The same record serves project tasks and
 * personal-page delegations.
 * @module @deepseek-ai/dsh-ea-host/attention
 */
import { AttentionSchema, AttentionAnswerSchema, type Attention, type AttentionAnswer } from '@ea/shared'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'

/** Fields needed to open one attention item. */
export interface AttentionInput {
  projectId?: string
  taskId?: string
  delegationId?: string
  parentSessionId?: string
  routineId?: string
  authorBotId?: string
  /** ask_user_question call this record mirrors, when known. */
  callId?: string
  /** Session that asked the question. */
  sessionId?: string
  /** Original question batch for structured answers. */
  questions?: Array<Record<string, unknown>>
  kind: Attention['kind']
  question: string
  context?: string
  options?: Attention['options']
  evidence?: string[]
}

/** Result of forwarding an answered item to its router or parent Session. */
export interface AttentionDelivery {
  delivered: boolean
  error?: string
}

/** Create, answer, cancel and list Attention records. */
export class AttentionService {
  private readonly store: EnterpriseStore
  private readonly deliverAnswer?: (attention: Attention, answer: AttentionAnswer) => Promise<AttentionDelivery>
  private readonly isQuestionAnswerable?: (sessionId: string, callId: string) => boolean

  constructor(options: {
    store: EnterpriseStore
    deliver?: (attention: Attention, answer: AttentionAnswer) => Promise<AttentionDelivery>
    /** Whether one question call can still be answered in its Session. */
    isQuestionAnswerable?: (sessionId: string, callId: string) => boolean
  }) {
    this.store = options.store
    this.deliverAnswer = options.deliver
    this.isQuestionAnswerable = options.isQuestionAnswerable
  }

  /**
   * Open one item unless an open item already covers the same subject.
   * @param input - question and its associated project/task/delegation.
   * @returns the existing or newly created item.
   */
  create(input: AttentionInput): Attention {
    // One record per question call: repeated mirror events and re-renders must
    // not multiply cards for the same ask.
    if (input.callId !== undefined) {
      const sameCall = this.store.listAttention().find(item => item.kind === 'decision' && item.callId === input.callId)
      if (sameCall !== undefined) return sameCall
    }
    // A question is one conversation turn's ask: it must never inherit an older
    // record's identity, or its answer would settle the wrong call.
    if (input.kind === 'decision') {
      const now = nowIso()
      return this.store.setAttention(AttentionSchema.parse({
        id: makeId('attn'),
        ...(input.projectId === undefined ? {} : { projectId: input.projectId }),
        ...(input.taskId === undefined ? {} : { taskId: input.taskId }),
        ...(input.delegationId === undefined ? {} : { delegationId: input.delegationId }),
        ...(input.parentSessionId === undefined ? {} : { parentSessionId: input.parentSessionId }),
        ...(input.routineId === undefined ? {} : { routineId: input.routineId }),
        ...(input.authorBotId === undefined ? {} : { authorBotId: input.authorBotId }),
        ...(input.callId === undefined ? {} : { callId: input.callId }),
        ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }),
        ...(input.questions === undefined ? {} : { questions: input.questions }),
        kind: input.kind,
        question: input.question,
        context: input.context ?? '',
        ...(input.options === undefined ? {} : { options: input.options }),
        ...(input.evidence === undefined ? {} : { evidence: input.evidence }),
        status: 'open',
        createdAt: now,
        updatedAt: now,
      }))
    }
    const existing = this.store.listAttention({ status: 'open' }).find(item =>
      item.kind === input.kind
      && (input.projectId === undefined ? item.projectId === undefined : item.projectId === input.projectId)
      && (input.taskId === undefined ? item.taskId === undefined : item.taskId === input.taskId)
      && (input.delegationId === undefined ? item.delegationId === undefined : item.delegationId === input.delegationId)
      && (input.parentSessionId === undefined ? item.parentSessionId === undefined : item.parentSessionId === input.parentSessionId)
      && (input.routineId === undefined ? item.routineId === undefined : item.routineId === input.routineId),
    )
    if (existing !== undefined) return existing
    const dismissed = this.store.listAttention({ status: 'cancelled' }).find(item =>
      item.kind === input.kind
      && (input.projectId === undefined ? item.projectId === undefined : item.projectId === input.projectId)
      && (input.taskId === undefined ? item.taskId === undefined : item.taskId === input.taskId)
      && (input.delegationId === undefined ? item.delegationId === undefined : item.delegationId === input.delegationId)
      && (input.parentSessionId === undefined ? item.parentSessionId === undefined : item.parentSessionId === input.parentSessionId)
      && Date.now() - Date.parse(item.updatedAt) < 24 * 60 * 60_000,
    )
    if (dismissed !== undefined) return dismissed
    const now = nowIso()
    return this.store.setAttention(AttentionSchema.parse({
      id: makeId('attn'),
      ...(input.projectId === undefined ? {} : { projectId: input.projectId }),
      ...(input.taskId === undefined ? {} : { taskId: input.taskId }),
      ...(input.delegationId === undefined ? {} : { delegationId: input.delegationId }),
      ...(input.parentSessionId === undefined ? {} : { parentSessionId: input.parentSessionId }),
      ...(input.routineId === undefined ? {} : { routineId: input.routineId }),
      ...(input.authorBotId === undefined ? {} : { authorBotId: input.authorBotId }),
      ...(input.callId === undefined ? {} : { callId: input.callId }),
      ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }),
      ...(input.questions === undefined ? {} : { questions: input.questions }),
      kind: input.kind,
      question: input.question,
      context: input.context ?? '',
      options: input.options ?? [],
      evidence: input.evidence ?? [],
      status: 'open',
      createdAt: now,
      updatedAt: now,
    }))
  }

  /**
   * Answer an open item.
   * @param id - attention id.
   * @param input - answer text and optional selected option.
   * @param answeredBy - user or synthetic actor.
   * @returns the updated item, or undefined when missing/not open.
   */
  answer(id: string, input: AttentionAnswer, answeredBy = 'local-user'): Attention | undefined {
    const parsed = AttentionAnswerSchema.parse(input)
    const current = this.store.getAttention(id)
    if (current === undefined || current.status !== 'open') return undefined
    const option = parsed.optionId === undefined ? undefined : current.options.find(item => item.id === parsed.optionId)
    return this.store.updateAttention(id, {
      status: 'answered',
      answer: option === undefined ? parsed.answer : `${option.label}：${parsed.answer}`,
      answeredBy,
      answeredAt: nowIso(),
    })
  }

  /**
   * Forward an answered item to the lead/parent Session.
   *
   * This is separate from answer() so the record is durable before delivery is
   * attempted, and a failed delivery remains retryable.
   * @param id - answered attention id.
   * @returns the item with delivery status, or undefined when it cannot be delivered.
   */
  async deliver(id: string): Promise<Attention | undefined> {
    const current = this.store.getAttention(id)
    if (current === undefined || current.status !== 'answered') return current
    if (current.deliveryStatus === 'delivered') return current
    if (this.deliverAnswer === undefined) {
      return this.store.updateAttention(id, {
        deliveryStatus: 'failed',
        deliveryError: 'Attention delivery is not configured',
      })
    }
    const answer: AttentionAnswer = { answer: current.answer ?? '' }
    const result = await this.deliverAnswer(current, answer)
    return this.store.updateAttention(id, {
      deliveryStatus: result.delivered ? 'delivered' : 'failed',
      // A later success must not keep the earlier failure text: it would read
      // as an error on a record that actually went through.
      deliveryError: result.delivered ? '' : (result.error ?? ''),
      ...(result.delivered ? { deliveredAt: nowIso() } : {}),
    })
  }

  cancel(id: string): Attention | undefined {
    const current = this.store.getAttention(id)
    if (current === undefined || current.status !== 'open') return current
    return this.store.updateAttention(id, { status: 'cancelled' })
  }

  /**
   * Retire a question record whose original turn or topic is gone.
   * @param id - attention id.
   * @param reason - why the record no longer applies.
   * @returns the updated item, or undefined when it was already settled.
   */
  /**
   * Retire earlier questions when the user starts a new turn.
   * @param input.sessionId - Session that received the message.
   * @param input.projectId - Project it speaks for, when the caller is user-facing.
   * @param input.isLive - Whether one record still has a foreground wait.
   * @returns ids of retired records.
   */
  retireForNewTurn(input: {
    sessionId: string
    projectId?: string
    isLive: (sessionId: string, callId: string) => boolean
  }): string[] {
    const retired: string[] = []
    for (const record of this.store.listAttention({ status: 'open' })) {
      if (record.kind !== 'decision') continue
      const sameSession = record.sessionId === input.sessionId
      const sameProject = input.projectId !== undefined && record.projectId === input.projectId
      if (!sameSession && !sameProject) continue
      if (record.sessionId !== undefined && record.callId !== undefined
        && input.isLive(record.sessionId, record.callId)) continue
      this.expire(record.id, '用户已开启下一轮对话，该提问已失效')
      retired.push(record.id)
    }
    return retired
  }

  /**
   * Retire a question when the next user turn starts in its Session.
   * @param sessionId - Session that asked.
   * @param reason - why the record no longer applies.
   * @returns how many records were retired.
   */
  /**
   * Retire a question whose wait expired without an answer.
   *
   * A timed-out question can no longer settle the call that asked it, so the
   * card must disappear rather than invite an answer nothing can consume.
   * @param sessionId - Session that asked.
   * @param callId - tool call identity.
   * @param reason - user-visible explanation.
   * @returns the retired item, if it was still open.
   */
  expireQuestion(sessionId: string, callId: string, reason: string): Attention | undefined {
    const record = this.store.listAttention({ status: 'open' })
      .find(item => item.kind === 'decision' && item.callId === callId && item.sessionId === sessionId)
    if (record === undefined) return undefined
    return this.expire(record.id, reason)
  }

  /**
   * Close a question whose answer already reached its Session.
   * @param sessionId - Session that asked.
   * @param callId - tool call identity.
   * @param answer - formatted answer text.
   * @returns the resolved item, if one was still open.
   */
  resolveQuestion(sessionId: string, callId: string, answer: string): Attention | undefined {
    const record = this.store.listAttention({ status: 'open' })
      .find(item => item.kind === 'decision' && item.callId === callId && item.sessionId === sessionId)
    if (record === undefined) return undefined
    return this.store.updateAttention(record.id, {
      status: 'answered',
      answer,
      answeredBy: 'user',
      answeredAt: nowIso(),
    })
  }

  expireSessionQuestions(sessionId: string, reason: string): number {
    let count = 0
    for (const item of this.store.listAttention({ status: 'open' })) {
      if (item.kind !== 'decision' || item.sessionId !== sessionId) continue
      this.expire(item.id, reason)
      count += 1
    }
    return count
  }

  expire(id: string, reason: string): Attention | undefined {
    const current = this.store.getAttention(id)
    if (current === undefined) return undefined
    if (current.status === 'cancelled') return current
    return this.store.updateAttention(id, {
      status: 'cancelled',
      // A real answer outranks the retirement note; only an unanswered record
      // takes the reason as its visible text.
      ...((current.answer ?? '').trim() === '' ? { answer: reason } : {}),
      answeredBy: current.answeredBy ?? 'system',
      answeredAt: current.answeredAt ?? nowIso(),
    })
  }

  list(filter: { projectId?: string; status?: Attention['status']; parentSessionId?: string } = {}): Attention[] {
    const staleBefore = Date.now() - 7 * 24 * 60 * 60_000
    // Turn boundaries retire a question; this TTL is only a safety net for a
    // Session that is never used again.
    const questionTtlMs = 24 * 60 * 60_000
    for (const item of this.store.listAttention({ status: 'open' })) {
      if (item.kind === 'decision' && (item.callId === undefined || item.sessionId === undefined)) {
        // Without a call and Session an answer has nowhere to go: such a card
        // can never be submitted, so it must not stay open.
        this.expire(item.id, '提问缺少会话定位信息，无法回答，本条已失效')
        continue
      }
      if (item.kind === 'decision' && item.callId !== undefined && item.sessionId !== undefined
        && this.isQuestionAnswerable !== undefined && !this.isQuestionAnswerable(item.sessionId, item.callId)) {
        // Reading the inbox heals itself: a card whose Session no longer waits
        // can never be answered, no matter when it was created.
        this.expire(item.id, '所属会话已不在等待该提问，本条已失效')
        continue
      }
      if (item.kind === 'decision' && item.callId !== undefined
        && Date.now() - Date.parse(item.createdAt) > questionTtlMs) {
        this.expire(item.id, '提问已超过 24 小时未回答，所属会话可能已继续，本条已失效')
        continue
      }
      if (Date.parse(item.createdAt) < staleBefore) {
        this.store.updateAttention(item.id, {
          status: 'cancelled',
          answeredBy: 'system',
          answer: '超过 7 天未处理，自动归档',
          answeredAt: nowIso(),
        })
      }
    }
    return this.store.listAttention(filter)
  }
}
