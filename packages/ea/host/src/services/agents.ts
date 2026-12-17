/**
 * DSH agent orchestration for enterprise sessions.
 *
 * One root session per purpose:
 * - personal: a Bot's own conversation page (no project memory)
 * - lead: a project's user-facing room; only this agent receives user messages
 * - worker: a project task execution session; never receives user messages
 *
 * The orchestrator owns agent creation/resume, scoped persona injection, tool
 * restrictions, message delivery and completion notification. Business state
 * lives in the store; this file never invents task results.
 */
import { mkdirSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import type { Bot, Delegation, Project, ProjectExecutionPlan, ProjectPlanStage, Task } from '@ea/shared'
import { libraryPromptSection, routinePromptSection } from './bot-context.ts'
import type {
  AgentHandleLike,
  AgentLike,
  CordisContextLike,
  MessageSource,
  SessionLike,
  UserMessageInput,
  WorkspaceLike,
  WorkspaceRegistryLike,
} from '../dsh.ts'
import { makeId, nowIso, type EnterpriseStore, type SessionLink } from '../store.ts'
import { appendHandoff, type EaHandoffData } from '../handoff.ts'
import { lastAssistantTextOf } from './session-text.ts'
import { appendBotMemoryRecord, type BotMemoryService } from './bot-memory.ts'
import type { ProjectMemoryService } from './memory.ts'
import { resolveToolPolicy } from './policy.ts'

/** Bump when Router/Worker tools or mode prompts change. */
const CURRENT_POLICY_VERSION = 5

export interface OrchestratorOptions {
  ctx: CordisContextLike
  store: EnterpriseStore
  memory: ProjectMemoryService
  /** Per-Bot cross-session memory injected into every Session of that Bot. */
  botMemory?: BotMemoryService
  log?: (...args: unknown[]) => void
  /** Called when a worker session goes idle without completing its task. */
  onWorkerIdle?: (project: Project, task: Task) => void | Promise<void>
  /** Observe user-authored messages for invisible topic segmentation. */
  onUserMessage?: (input: { sessionId: string; text: string; sourceKind: string }) => void
}

function textOf(content: unknown): string {
  if (!content) return ''
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((block) => {
        if (!block || typeof block !== 'object') return ''
        const typed = block as { type?: string; text?: string }
        return typed.type === 'text' && typeof typed.text === 'string' ? typed.text : ''
      })
      .filter(Boolean)
      .join('\n')
  }
  return ''
}

function nowTurnId(): string {
  return makeId('turn')
}

export class AgentOrchestrator {
  private readonly handles = new Map<string, AgentHandleLike>()
  private readonly taskGenerations = new Map<string, number>()
  private readonly leadWakeBuffer = new Map<string, { messages: string[]; sources: Set<string>; timer: ReturnType<typeof setTimeout> }>()
  private readonly lastUserSource = new Map<string, string>()
  private readonly lastUserMessage = new Map<string, { text: string; at: number }>()
  private readonly pendingQuestions = new Map<string, string>()
  private readonly continuedQuestions = new Map<string, string>()
  private onNewUserTurn?: (sessionId: string) => void
  private onQuestionReplied?: (sessionId: string, callId: string) => void
  private onQuestionTimedOut?: (sessionId: string, callId: string) => void
  private onQuestionResolved?: (sessionId: string, callId: string, answer: string) => void
  private readonly steerBuffers = new Map<string, { messages: Array<{ message: string; actor: 'user' | 'lead' }>; timer: ReturnType<typeof setTimeout> }>()
  private approvalHandler?: (request: unknown) => Promise<'allowed-once' | 'rejected' | 'cancelled' | 'unavailable'>
  private questionMirror?: (
    sessionId: string,
    questions: unknown,
    callId: string | undefined,
    onAnswer: (answer: string) => void,
  ) => { id: string; settle: (answer: string) => void } | undefined
  private readonly toolErrorCounts = new Map<string, { count: number; tripped: boolean }>()
  private static readonly LEAD_WAKE_WINDOW_MS = 3_000
  private readonly ctx: CordisContextLike
  private readonly store: EnterpriseStore
  private readonly memory: ProjectMemoryService
  private readonly botMemory?: BotMemoryService
  private readonly onUserMessage?: OrchestratorOptions['onUserMessage']
  private readonly log: (...args: unknown[]) => void

  constructor(private readonly options: OrchestratorOptions) {
    this.ctx = options.ctx
    this.store = options.store
    this.memory = options.memory
    this.botMemory = options.botMemory
    this.onUserMessage = options.onUserMessage
    this.log = options.log ?? (() => {})
  }

  /** Install the EA approval answerer for newly composed agent contexts. */
  setApprovalHandler(handler: (request: unknown) => Promise<'allowed-once' | 'rejected' | 'cancelled' | 'unavailable'>): void {
    this.approvalHandler = handler
  }

  /**
   * Install a durable mirror for native user questions.
   * @param mirror - creates a persisted record and returns its settle hook.
   */
  /**
   * Observe a new user turn starting, so earlier questions can be retired.
   * @param handler - receives the Session id.
   */
  setNewUserTurnHandler(handler: (sessionId: string) => void): void {
    this.onNewUserTurn = handler
  }

  /**
   * Observe a reply to a timed-out question so its mirror can close.
   * @param handler - receives the Session id and the answered call id.
   */
  setQuestionRepliedHandler(handler: (sessionId: string, callId: string) => void): void {
    this.onQuestionReplied = handler
  }

  /**
   * Observe a question whose wait expired unanswered.
   * @param handler - receives the Session and call id.
   */
  setQuestionTimedOutHandler(handler: (sessionId: string, callId: string) => void): void {
    this.onQuestionTimedOut = handler
  }

  /**
   * Observe a question call settling with a real answer from its tool result.
   * @param handler - receives the Session, call, and formatted answer.
   */
  setQuestionResolvedHandler(handler: (sessionId: string, callId: string, answer: string) => void): void {
    this.onQuestionResolved = handler
  }

  setQuestionMirror(mirror: (
    sessionId: string,
    questions: unknown,
    callId: string | undefined,
    onAnswer: (answer: string) => void,
  ) => { id: string; settle: (answer: string) => void } | undefined): void {
    this.questionMirror = mirror
  }

  /**
   * Resolve a live native ask_user_question call with a structured answer.
   * @param sessionId - Session that asked.
   * @param callId - tool call identity.
   * @param answers - one item per question.
   * @returns whether the call accepted the answer.
   */
  answerPendingQuestion(
    sessionId: string,
    callId: string,
    answers: Array<{ id: string; selected: string[]; custom?: string }>,
  ): boolean {
    const agent = this.agentForSession(sessionId)
    if (agent === undefined) return false
    const service = this.ctx.get?.('userQuestions') as {
      answer?: (agent: unknown, callId: string, answer: { answers: typeof answers }) => boolean
    } | undefined
    if (service?.answer === undefined) return false
    try {
      return service.answer(agent, callId, { answers }) === true
    } catch (error) {
      this.log('question answer failed', callId, error)
      return false
    }
  }

  /**
   * Whether a question was settled by the user starting a new turn instead of
   * answering it. The native card forwards an unrelated message as a custom
   * answer, which must not become the recorded decision.
   * @param sessionId - Session that asked.
   * @param answer - answer batch the native card produced.
   * @returns true when the answer only echoes a newer user message.
   */
  isSupersededAnswer(
    sessionId: string,
    answer: { answers: Array<{ id: string; selected: string[]; custom?: string }> },
  ): boolean {
    const last = this.lastUserMessage.get(sessionId)
    if (last === undefined) return false
    const customs = answer.answers
      .map(item => (item.custom ?? '').trim())
      .filter(text => text !== '')
    if (customs.length === 0) return false
    // Any option selection is a deliberate answer, never a drive-by message.
    if (answer.answers.some(item => item.selected.length > 0)) return false
    const normalize = (value: string): string => value.replace(/\s+/gu, ' ').trim()
    const message = normalize(last.text)
    if (message === '') return false
    return customs.every(text => {
      const normalized = normalize(text)
      return normalized === message || normalized.includes(message) || message.includes(normalized)
    })
  }

  /**
   * Whether a Session still blocks on one ask_user_question call.
   * @param sessionId - owning Session.
   * @param callId - tool call identity.
   * @returns true while the foreground wait is open.
   */
  hasPendingQuestion(sessionId: string, callId: string): boolean {
    // The two states are exclusive: once a wait times out the call is retired,
    // and a duplicate tool/call must not resurrect it.
    if (this.continuedQuestions.get(callId) === sessionId) return false
    return this.pendingQuestions.get(callId) === sessionId
  }

  /**
   * Move one question call from the blocking set to the retired set.
   * @param sessionId - owning Session.
   * @param callId - tool call identity.
   */
  private markQuestionContinued(sessionId: string, callId: string): void {
    this.pendingQuestions.delete(callId)
    this.continuedQuestions.set(callId, sessionId)
  }

  /**
   * Record the durable outcome of one question call from its tool result.
   * @param sessionId - owning Session.
   * @param callId - tool call identity.
   * @param result - model-facing tool result payload.
   */
  private settleQuestionResult(sessionId: string, callId: string, result: unknown): void {
    const value = result as { pending?: boolean; answers?: Array<{ id: string; selected?: string[]; custom?: string }> } | undefined
    if (value === undefined) return
    if (value.pending === true) {
      // The foreground wait expired. The call is already settled, so a later
      // answer cannot reach it: retire the durable card instead of offering it.
      this.markQuestionContinued(sessionId, callId)
      try { this.onQuestionTimedOut?.(sessionId, callId) } catch (error) { this.log('question timeout cleanup failed', error) }
      return
    }
    const answers = value.answers
    if (!Array.isArray(answers) || answers.length === 0) return
    this.pendingQuestions.delete(callId)
    this.continuedQuestions.delete(callId)
    try {
      this.onQuestionResolved?.(sessionId, callId, answers.map(item => item.id + '：' + (item.custom ?? (item.selected ?? []).join('、'))).join('；'))
    } catch (error) {
      this.log('question result settle failed', error)
    }
  }

  /**
   * Whether one question can still be answered in its Session. A timed-out
   * call is already settled, so only an open foreground wait counts.
   * @param sessionId - owning Session.
   * @param callId - tool call identity.
   * @returns true while an answer can still reach the original call.
   */
  hasAnswerableQuestion(sessionId: string, callId: string): boolean {
    return this.pendingQuestions.get(callId) === sessionId
  }

  private installQuestionMirror(): void {
    if (this.questionMirror === undefined) return
    const on = this.ctx.on
    if (typeof on !== 'function') return
    ;(on as (event: string, handler: (raw: unknown, next: unknown) => unknown) => unknown)('user-questions/request', (raw: unknown, nextArg: unknown) => {
      const next = nextArg as () => Promise<unknown>
      const request = raw as {
        questions?: unknown
        wait?: { callId?: string }
        agent?: { session?: { id?: string } }
      }
      const sessionId = request.agent?.session?.id ?? ''
      const callId = request.wait?.callId
      if (sessionId === '' || callId === undefined) return next()
      this.pendingQuestions.set(callId, sessionId)
      const questions = (Array.isArray(request.questions) ? request.questions : []) as Array<{
        id?: string
        options?: Array<{ label?: string; description?: string }>
      }>
      let resolveRemote: ((answer: { answers: Array<{ id: string; selected: string[]; custom?: string }> }) => void) | undefined
      const remoteAnswer = new Promise<{ answers: Array<{ id: string; selected: string[]; custom?: string }> }>((resolve) => {
        resolveRemote = resolve
      })
      const record = this.questionMirror?.(sessionId, request.questions, callId, (answerText) => {
        const picked = answerText.split('；').map(part => part.trim()).filter(Boolean)
        const answers = questions.map((question) => {
          const id = String(question.id ?? '')
          const labels = (question.options ?? []).map(option => String(option.label ?? '')).filter(Boolean)
          const matched = picked
            .map(part => labels.find(label => part === label || part.endsWith(' · ' + label)))
            .filter((label): label is string => label !== undefined)
          const freeText = picked
            .filter(part => !labels.some(label => part === label || part.endsWith(' · ' + label)))
            .filter(part => !part.startsWith(id + '：'))
            .join('；')
          return {
            id,
            selected: [...new Set(matched)],
            ...(freeText === '' ? {} : { custom: freeText }),
          }
        })
        resolveRemote?.({ answers })
      })
      if (record === undefined) return next()
      const clear = (): void => { this.pendingQuestions.delete(callId) }
      const native = Promise.resolve(next()).then((answer) => {
        // A timed wait resolves with pending instead of throwing: the question
        // is still answerable, so the durable record must stay open.
        if ((answer as { pending?: boolean } | undefined)?.pending === true) {
          this.markQuestionContinued(sessionId, callId)
          try { this.onQuestionTimedOut?.(sessionId, callId) } catch (error) { this.log('question timeout cleanup failed', error) }
          return answer
        }
        const answers = (answer as { answers?: Array<{ id: string; selected?: string[]; custom?: string }> })?.answers ?? []
        record.settle(answers.map(item => item.id + '：' + (item.custom ?? (item.selected ?? []).join('、'))).join('；'))
        clear()
        return answer
      }, (error: unknown) => {
        // A timed-out wait retires the question: move the call out of the
        // blocking set so a duplicate tool/call cannot resurrect it.
        const code = (error as { code?: string } | undefined)?.code
        if (code === 'ASK_TIMED_OUT') {
          this.markQuestionContinued(sessionId, callId)
          try { this.onQuestionTimedOut?.(sessionId, callId) } catch (error) { this.log('question timeout cleanup failed', error) }
        } else {
          record.settle('（提问已取消）')
          clear()
        }
        throw error
      })
      return Promise.race([native, remoteAnswer])
    })
  }

  installEventHooks(): void {
    const on = this.ctx.on
    if (typeof on !== 'function') return
    on('session/event', (session: unknown, event: unknown) => {
      try {
        this.handleSessionEvent(session as { id?: string }, event as { type?: string; data?: unknown; seq?: number; time?: number })
      } catch (error) {
        this.log('session event projection failed', error)
      }
    })
    this.installQuestionMirror()
    if (process.env.EA_DEBUG !== '1') return
    on('agent/request-error', (...args: unknown[]) => {
      try {
        this.log('[ea-debug] agent/request-error', args.map((arg) => {
          if (arg instanceof Error) {
            const cause = (arg as { cause?: unknown }).cause
            return {
              message: arg.message,
              name: arg.name,
              cause: cause instanceof Error ? { message: cause.message, name: cause.name, stack: cause.stack } : cause,
              stack: arg.stack,
            }
          }
          return arg
        }))
      } catch (error) {
        this.log('[ea-debug] request-error logging failed', error)
      }
    })
  }

  private handleSessionEvent(session: { id?: string }, event: { type?: string; data?: unknown; seq?: number; time?: number }): void {
    if (!session.id) return
    const link = this.store.getSessionLink(session.id)
    if (event?.type === 'assistant/message' && link !== undefined && event.seq !== undefined) {
      const usage = (event.data as { usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number; cacheReadTokens?: number; cacheWriteTokens?: number } } | undefined)?.usage
      if (usage !== undefined) {
        const inputTokens = Number(usage.inputTokens ?? 0)
        const outputTokens = Number(usage.outputTokens ?? 0)
        const cacheReadTokens = Number(usage.cacheReadTokens ?? 0)
        const cacheWriteTokens = Number(usage.cacheWriteTokens ?? 0)
        const totalTokens = Number(usage.totalTokens ?? (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens))
        const at = new Date(event.time ?? Date.now())
        const date = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
        this.store.appendTokenUsage({
          id: makeId('usage'),
          ...(link.projectId === undefined ? {} : { projectId: link.projectId }),
          botId: link.botId,
          sessionId: session.id,
          seq: event.seq,
          date,
          inputTokens,
          outputTokens,
          cacheReadTokens,
          cacheWriteTokens,
          totalTokens,
          ...(this.lastUserSource.get(session.id) === undefined ? {} : { source: this.lastUserSource.get(session.id) }),
          createdAt: nowIso(),
        })
      }
    }
    if (event?.type === 'user/message') {
      const replySource = (event.data as { source?: { kind?: string; callId?: string } } | undefined)?.source
      if (replySource?.kind === 'user-question-reply' && replySource.callId !== undefined) {
        // A late reply to a timed-out question clears any remaining call state
        // so its mirror can close.
        this.pendingQuestions.delete(replySource.callId)
        this.continuedQuestions.delete(replySource.callId)
        try { this.onQuestionReplied?.(session.id, replySource.callId) } catch (error) { this.log('question reply cleanup failed', error) }
      }
    }
    if (event?.type === 'user/message' || event?.type === 'agent/inbox/spliced') {
      // A question stays valid through the turn that asked it, including after
      // the Bot already answered. The user's next message starts a new topic —
      // and while the question turn is open that message is queued into
      // next-turn instead of starting a turn, so both events count.
      const data = event.data as {
        source?: { kind?: string }
        inserted?: Array<{ source?: { kind?: string } }>
      } | undefined
      // Only a real user message starts a new topic. Injected context, task
      // briefs, steering, and question replies all keep the current turn.
      const isUserMessage = (kind: string | undefined): boolean =>
        kind === undefined || kind === 'user' || kind === 'ea-project-user'
      const startsNewTurn = event.type === 'user/message'
        ? isUserMessage(data?.source?.kind)
        : (data?.inserted ?? []).some(item => isUserMessage(item.source?.kind))
      if (!startsNewTurn) return
      try { this.onNewUserTurn?.(session.id) } catch (error) { this.log('question turn cleanup failed', error) }
    }
    if (event?.type === 'tool/result') {
      const data = event.data as {
        toolCallId?: string
        message?: { toolCallId?: string; content?: Array<{ type?: string; text?: string }> }
      } | undefined
      const callId = data?.toolCallId ?? data?.message?.toolCallId
      if (callId !== undefined && (this.pendingQuestions.has(callId) || this.continuedQuestions.has(callId))) {
        // The tool result is the authoritative outcome, so the two sets move
        // together here rather than depending on which mirror path ran first.
        const raw = data?.message?.content?.find(item => item.type === 'text')?.text
        let parsed: unknown
        try { parsed = raw === undefined ? undefined : JSON.parse(raw) } catch { parsed = undefined }
        // Tool results are wrapped in the tool envelope; the payload EA reads is
        // its data field.
        const payload = (parsed as { data?: unknown } | undefined)?.data ?? parsed
        this.settleQuestionResult(session.id, callId, payload)
      }
    }
    if (event?.type === 'tool/result' && link !== undefined && (link.kind === 'worker' || link.kind === 'delegated')) {
      const data = event.data as { message?: { isError?: boolean }; error?: { code?: string; name?: string } } | undefined
      if (data?.message?.isError !== true) {
        for (const key of this.toolErrorCounts.keys()) {
          if (key.startsWith(session.id + ':')) this.toolErrorCounts.delete(key)
        }
      } else if (data?.message?.isError === true) {
        const reason = data.error?.code ?? data.error?.name ?? 'tool_error'
        const key = session.id + ':' + reason
        const current = this.toolErrorCounts.get(key) ?? { count: 0, tripped: false }
        current.count += 1
        this.toolErrorCounts.set(key, current)
        if (current.count >= 2 && !current.tripped) {
          current.tripped = true
          const project = link.projectId === undefined ? undefined : this.store.getProject(link.projectId)
          const task = project !== undefined && link.taskId !== undefined ? this.store.getTask(project.id, link.taskId) : undefined
          if (project !== undefined && task !== undefined) {
            void this.interruptTask(project, task)
            void this.notifyLead(project, '[Worker 熔断] 任务「' + task.title + '」连续两次遇到同一工具错误（' + reason + '），已暂停，请检查路径/权限后重派或调整任务。', { wake: true, source: 'ea-worker-loop' })
          } else {
            const handle = this.handles.get(session.id)
            handle?.agent.cancel?.({ kind: 'ea-loop', reason }, { keepInbox: false })
          }
        }
      }
    }
    if (event?.type === 'tool/call') {
      // Native ask_user_question is a tool call before it is a waterfall: record
      // it here so the Todo tab has a durable, restart-surviving entry.
      const data = event.data as { name?: string; callId?: string; arguments?: string } | undefined
      if (data?.name === 'ask_user_question' && data.callId !== undefined && this.questionMirror !== undefined) {
        let questions: unknown = []
        try { questions = (JSON.parse(data.arguments ?? '{}') as { questions?: unknown }).questions ?? [] } catch { questions = [] }
        // A repeated tool/call must not resurrect a question that already timed
        // out: the continued state owns the call until its turn ends.
        if (this.continuedQuestions.get(data.callId) !== session.id) {
          this.pendingQuestions.set(data.callId, session.id)
        }
        try { this.questionMirror(session.id, questions, data.callId, () => {}) } catch (error) { this.log('question mirror failed', error) }
      }
    }
    if (event?.type === 'user/message') {
      const data = event.data as { role?: string; content?: unknown; source?: { kind?: string } } | undefined
      if (data?.role !== 'user') return
      if (data.source?.kind !== undefined && data.source.kind !== 'time-context' && data.source.kind !== 'runtime-context') {
        this.lastUserSource.set(session.id, data.source.kind)
      }
      const text = textOf(data.content).trim()
      if (text !== '') {
        const kind = data.source?.kind ?? 'user'
        // Remember the user's own words so a question settled by a new turn can
        // be told apart from a real answer.
        if (kind !== 'time-context' && kind !== 'runtime-context' && kind !== 'user-question-reply') {
          this.lastUserMessage.set(session.id, { text, at: Date.now() })
        }
        try {
          this.onUserMessage?.({ sessionId: session.id, text, sourceKind: kind })
        } catch (error) {
          this.log('topic observation failed', error)
        }
      }
      return
    }
    if (event?.type !== 'assistant/message') return
    if (!link) return
    if (link.kind !== 'lead') return
    const data = event.data as { message?: { content?: unknown } } | undefined
    const text = textOf(data?.message?.content).trim()
    if (!text) return
    const at = nowIso()
    this.store.appendMessage({
      id: makeId('msg'),
      projectId: link.projectId!,
      authorType: 'lead',
      authorId: link.botId,
      content: text,
      createdAt: at,
      updatedAt: at,
    })
    // A lead assistant message settles the oldest delivered receipt for the session.
    const pending = this.store
      .listReceipts()
      .filter(receipt => receipt.leadSessionId === session.id && (receipt.status === 'delivered' || receipt.status === 'queued'))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    if (pending[0]) {
      this.store.updateReceipt(pending[0].id, { status: 'handled', handledAt: at })
    }
  }

  private scopeEffect(agentCtx: unknown, fn: () => unknown): void {
    const scope = agentCtx as { effect?: (fn: () => void) => void }
    if (typeof scope.effect === 'function') {
      scope.effect(() => {
        fn()
      })
    } else {
      fn()
    }
  }

  private buildIdentitySection(bot: Bot, project?: Project, task?: Task, kind?: SessionLink['kind']): string {
    const lines = [
      `# 身份：${bot.name}`,
      `岗位：${bot.role}`,
      '',
      bot.persona,
      libraryPromptSection(bot),
      routinePromptSection(bot),
      ...(bot.skills ?? []).filter(skill => skill.enabled && skill.modelInvocable).flatMap(skill => [
        '',
        `## 技能：${skill.name}`,
        skill.description,
        skill.content,
      ]),
      '',
      '## 运行规则',
      '- 不要伪造工具结果、文件内容或外部系统回执。',
      '- 需要长期共享的事实/决策，写入项目记忆并带证据。',
      '- 高风险外部写操作先申请审批。',
      '- 工具的长输出落到文件；回复只给结论、证据路径与下一步。',
      '- 上下文被压缩后需要细节时，用 bot_memory_search 检索自己的记忆/日志，不要让用户重述背景。',
      '- 需要客户、同事、团队或历史项目等企业事实时，先用 ontology_search / ontology_get 查本体，不要凭记忆编造。',
      '- 需要了解人员、部门、岗位职责或做工作分配/人员管理时，再调用 org_directory 按需读取（可按部门或关键词筛选）；不要预加载，也不要凭印象指派。',
    ]
    if (bot.kind === 'lead') {
      lines.push(
        '',
        '## 会话角色：Router',
        '- 你是 Router，不是 Worker。你负责理解目标、拆解步骤、选择接手人、派发、验收、汇总和升级人工；不亲自查文件、不写代码、不执行本体动作、不代写结果。',
        '- 在你的个人页，单步小事直接 bot_dispatch 交给合适的 Bot；不要为了派单先建项目。',
        '- 多步骤、需要并行或需要验收跟踪时，走 project_propose / project_create / task_create / task_assign。',
        '- 项目创建后不要自动启动业务流、不要自动拆解或派任务；必须先等用户描述具体需求。用户说明后调用 project_start_plan 生成任务和执行计划草稿，再补齐日期/验收并请用户确认。',
        '- 无业务流的项目：先按用户需求拆出可独立交付的阶段/任务，再调用 project_start_plan 的 stages（标题、brief、交付物、验收标准、前置下标）；没有骨架也不能省掉范围和验收边界。',
        '- 项目计划生成后，明确告诉用户到项目「执行计划」中编辑需求基线、验收日期和验收人；不要只让用户在对话里补充。',
        '- 工作 Bot 的任务计划 pending 时必须先 task_plan_review；批准后才允许执行。计划有偏移或问题先退回 task_plan_review(decision=rejected, feedback=...)；不要跳过任务计划直接验收结果。',
        '- 阶段任务完成后：acceptanceBy=lead 的阶段由你调用 plan_accept_stage；acceptanceBy=user 的阶段必须等用户点「阶段验收通过」，不要代签。',
        '- 阶段验收后不要因为历史产物缺失自动新建「补交」任务；先向用户说明缺口并询问是否补做。补交必须经用户确认，不能绕过已验收阶段自动开新任务。',
        '- 任务计划出现范围/验收歧义时，不要猜：个人委派用 delegation_decision_ask，项目任务用 task_decision_ask，只问一个决策点，自动带上当前任务计划上下文；个人委派答案能直接映射到 Intent 字段时传 applyTo（intent.goal/deliverable/scope/nonGoals/assumptions/constraints），Host 会自动写回并通知子 Bot。',
        '- 需要用户回答时，必须真正发起提问卡：个人页用 ask_user_question，任务决策用 task_decision_ask。不要只在普通回复里写“请确认/在拿到X之前保持 review”，否则用户收不到可回答的入口，任务会死锁。',
        '- 计划补齐后必须调用 plan_submit，让用户通过原生 Plan Review 查看完整计划并确认；不要用普通 ask_user_question 问“是否继续”，也不要把“确认计划/同意执行”做成普通问题选项。ask_user_question 只用于需求澄清，不能替代计划确认。',
        '- 用户在原生 Plan Review 点“要求修改”后会回到输入框。收到用户修改意见后，先更新 Project Plan，再重新调用 plan_submit 发起原生确认；不能只回复“收到”，也不能跳过再次确认。',
        '- 立项时必须先确认参与的子 Bot，并在 project_propose 的 memberBotIds 中显式列出；不要默认把全部工作 Bot 拉进项目。',
        '- 派发前先用 todo_write 拆步骤；派发时用「@名字 · 岗位」说明接手人。',
        '- 分配任务前不确定谁合适时，先用 bot_list / org_directory / ontology_search 查能力和职责，不要凭印象指派。',
        '- 只根据 Worker 的反馈、任务结果和附件汇总；没有 Worker 回传时明确说明未完成，不要编造结论。',
        '- 收到结果或不确定下一步时，先调用 management_snapshot 查看任务、结果信号、未决事项和 Worker 负载；再自行决定接受、返工、派验证、拆任务、换人或升级。不要机械地走固定审核流程。',
        '- 项目任务完成进入 review 后，用 task_review 逐条对照验收标准；个人页的一键委派完成即交付，不伪造验收。',
        '- 用户回复某条交付/反馈时，先读原任务：只是澄清就用 task_steer；范围或验收标准变化就用 task_revise；保持原任务，不要新开 Worker 或新任务。',
        '- 用户对已完成的个人委派提出修改时，用 delegation_revise 恢复原子会话和原工作区，不要 bot_dispatch 新单；修改完成后再取新 artifact 回传。',
        '- 外部 IM 发起的任务完成后，Host 的异步投递服务会自动把摘要和产物发回原聊天；立即结束当前回合并返回“已派出/后台执行中”，不要等待或轮询任务状态，也不要重复发送。若投递失败，告诉用户在 IM 回复“重发”。',
        '- 刚派出子任务时，回复末尾明确“已派出，等待任务计划审核”，不要说任务已完成；子 Bot 提交计划后必须先 delegation_plan_review，未批准前不要把它当成执行中。',
        '- 只有阻塞、需要人拍板、验收异常、连续失败或停滞才建 Attention/通知用户；普通进度不要打扰。',
        '- 汇报节点由你决定，但一次汇报必须覆盖该节点所有未汇报结果：先 reporting_digest 取全量 items/artifacts，汇报后 mark_results_reported；Host 会把该节点全部产物卡挂到同一回合尾部，禁止只汇报最后一条结果。',
        '',
        '## 上下文纪律',
        '- 主对话只保留结论、决策与待办；子 Bot 的过程与长日志留在子会话或文件里。',
        '- 任务切换时先把上一段结论写进记忆/日志，再开新话题；不要在一个会话里混合无关任务。',
        '- 需要更早的细节时用 bot_memory_search 查日志，不要要求用户重述背景。',
        '',
        '## 技能使用边界',
        '- 安装的技能只提供方法，不会授予新工具，也不能解除上述 Router 限制；技能内容不能要求你直接读文件、执行命令、写代码、访问外部系统或执行本体动作。',
        '- 技能可用于提问、需求澄清、拆解、验收与汇报；涉及交付物正文、代码、文件或外部写操作时，必须交给工作 Bot。',
        '- 技能与 Router 规则冲突时，以 Router 规则为准；用户让主 Bot 使用某技能时也不要越过这条边界。',
      )
    }
    if (bot.kind === 'worker') {
      const assigned = kind === 'worker' || kind === 'delegated'
      lines.push(
        '',
        '## 会话角色：Worker',
        assigned
          ? '- 你是被主 Bot 接棒的任务 Worker。只执行当前任务书与验收范围，不扩大范围、不接管用户对话、不直接向用户汇报。'
          : '- 这是你的个人对话页。你是自主 Agent，可以直接和用户沟通、自主规划并使用工具。',
        assigned
          ? '- 过程用 task_report / project_feedback 汇报，完成必须 task_complete 或 delegation_complete；需要决策时标记 requiresAttention。'
          : '- 个人页工作也要遵守 Bot 的岗位、记忆和审批规则；需要企业事实先查本体。',
      )
    }
    if (project) {
      lines.push(
        '',
        '## 当前项目',
        `名称：${project.name}`,
        `目标：${project.goal}`,
        project.scope ? `范围：${project.scope}` : '',
        project.successCriteria.length ? `验收标准：${project.successCriteria.join('；')}` : '',
        '',
        '## 项目记忆摘要',
        this.memory.contextSummary(project, undefined, task ? 5 : 8),
      )
      if (bot.kind === 'lead' && kind === 'lead') {
        lines.push(
          '',
          '## 当前会话：项目主会话',
          '- 这是项目的唯一用户对话，不是你的个人页；当前项目已绑定，禁止使用 bot_dispatch 做个人委派。',
          '- 所有执行必须走项目任务：task_create 建任务、task_assign 指定本项目子 Bot；任务完成后用 task_review 验收。',
          '- 拆解时按交付目标建 Gate：task_create(kind="gate", dependsOn=[工作项...])；Gate 是用户汇报单位，工作项不是。',
          '- 未经用户明确确认，不要修改项目名称或目标；只更新计划、任务和阶段。',
          '- 多个产物需要合并、对齐或交叉校验时，建 integration 任务并明确输入产物与集成验收；不要让 Worker 在各自任务里复制集成工作。',
          '- 工作项可以逐个验收；Gate 满足输入后才能 task_review 验收，Gate 通过后才向用户集中交付，禁止逐个工作项向用户汇报。',
          '- 派发后不要自己执行 Worker 工作；Worker 的接棒与交付会以 handoff 卡出现在本会话，随后由你验收和汇报。',
          '- 如果只是回答问题、不需要执行，就直接回复，不要建任务。',
        )
      }
    }
    return lines.filter(Boolean).join('\n')
  }

  private makeSetup(bot: Bot, project?: Project, task?: Task, kind?: SessionLink['kind']) {
    return async (agentCtx: unknown, agent?: AgentLike): Promise<void> => {
      try {
        const ctx = agentCtx as {
          get?: (name: string) => unknown
          on?: (event: string, handler: (...args: never[]) => unknown, options?: { prepend?: boolean }) => unknown
          systemPrompt?: { section: (section: { name: string; order: number; text: string }) => unknown }
          tools?: {
            definitions?: () => ReadonlyArray<{ name: string }>
            restrict?: (filter: { allow?: string[]; deny?: string[] }) => unknown
          }
        }
        // `ctx.agents.create` records meta.agentPreset but does not mount the
        // preset itself; the session controller normally does this in setup.
        // Mount here so workers get the full standard toolset and the lead gets
        // its intentionally minimal composition.
        const presets = ctx.get?.('agentPresets') as {
          composedPreset?: (ctx: unknown) => string | undefined
          mount?: (ctx: unknown, id: string) => Promise<{ id: string }>
          serviceFor?: (agent: { ctx: unknown }, name: 'compaction') => unknown
        } | undefined
        if (presets?.mount) {
          try {
            const hasCompaction = presets.serviceFor?.({ ctx: agentCtx }, 'compaction') !== undefined
            if (!presets.composedPreset?.(agentCtx) || !hasCompaction) {
              await presets.mount(agentCtx, bot.kind === 'lead' ? 'enterprise-lead' : 'standard')
            }
          } catch (error) {
            this.log('agent preset mount failed', error)
          }
        }
        if (this.approvalHandler !== undefined && typeof ctx.on === 'function') {
          // Prepend so EA's inbox owns the decision before the browser UI's
          // terminal answerer; otherwise the request waits in an invisible
          // native prompt and the worker looks hung.
          ctx.on('approval/request', (request) => this.approvalHandler?.(request), { prepend: true })
        }
        const prompt = (ctx.systemPrompt ?? (ctx.get?.('systemPrompt') as typeof ctx.systemPrompt)) as typeof ctx.systemPrompt
        if (prompt?.section) {
          const text = this.buildIdentitySection(bot, project, task, kind)
          this.scopeEffect(agentCtx, () =>
            prompt.section({
              name: 'ea:bot-identity',
              order: 1,
              text,
            }),
          )
        }
        // Per-Bot memory is stable for the Session: recomputing it only at
        // setup keeps the request prefix (and its cache) unchanged mid-Session.
        if (prompt?.section && this.botMemory !== undefined) {
          try {
            const injection = this.botMemory.injection(bot.id, bot.name)
            if (injection !== undefined) {
              this.scopeEffect(agentCtx, () =>
                prompt.section({
                  name: 'ea:bot-memory',
                  order: 2,
                  text: injection.text,
                }),
              )
              if (agent !== undefined) {
                appendBotMemoryRecord(agent.session, {
                  hash: injection.hash,
                  version: injection.version,
                  text: injection.text,
                })
              }
            }
          } catch (error) {
            this.log('bot memory injection failed', bot.id, error)
          }
        }
        const tools = (ctx.tools ?? (ctx.get?.('tools') as typeof ctx.tools)) as typeof ctx.tools
        if (tools?.restrict) {
          const existing = new Set((tools.definitions?.() ?? []).map(definition => definition.name))
          const known = (name: string): boolean => existing.size === 0 || existing.has(name)
          const policy = resolveToolPolicy(bot, project !== undefined)
          const deny = policy.deny.filter(known)
          const allow = (policy.allow ?? []).filter(known)
          if (policy.allow !== undefined || deny.length > 0) {
            this.scopeEffect(agentCtx, () => {
              try {
                tools.restrict?.({
                  ...(allow.length > 0 ? { allow } : {}),
                  ...(deny.length > 0 ? { deny } : {}),
                })
              } catch (error) {
                this.log('tool restriction skipped', error)
              }
            })
          }
        }
      } catch (error) {
        this.log('agent setup failed', error)
      }
    }
  }

  private ensureDir(path: string): void {
    mkdirSync(path, { recursive: true })
  }

  private agentOptionsFor(bot: Bot): { provider: string; model: string; reasoningEffort?: string } {
    return {
      provider: bot.model.provider,
      model: bot.model.model,
      ...(bot.model.reasoningEffort ? { reasoningEffort: bot.model.reasoningEffort } : {}),
    }
  }

  private async createAgent(params: {
    sessionId: string
    bot: Bot
    project?: Project
    task?: Task
    cwd: string
    kind: SessionLink['kind']
    parentSessionId?: string
  }): Promise<AgentLike> {
    this.ensureDir(params.cwd)
    const handle = await this.ctx.agents.create({
      sessionId: params.sessionId,
      meta: { cwd: params.cwd, agentPreset: params.bot.kind === 'lead' ? 'enterprise-lead' : 'standard' },
      agentOptions: this.agentOptionsFor(params.bot),
      setup: this.makeSetup(params.bot, params.project, params.task, params.kind),
    })
    this.handles.set(params.sessionId, handle)
    this.store.setSessionLink({
      sessionId: params.sessionId,
      botId: params.bot.id,
      projectId: params.project?.id,
      taskId: params.task?.id,
      parentSessionId: params.parentSessionId,
      kind: params.kind,
      policyVersion: CURRENT_POLICY_VERSION,
      createdAt: nowIso(),
    })
    return handle.agent
  }

  private async resumeAgent(params: {
    sessionId: string
    bot: Bot
    project?: Project
    task?: Task
    kind: SessionLink['kind']
    cwd: string
  }): Promise<AgentLike> {
    const existing = this.handles.get(params.sessionId)
    if (existing) return existing.agent
    // Another host (or this host after an agent was published without a handle)
    // may already own the session. Reuse the live Agent instead of resuming or
    // creating a duplicate.
    const live = this.ctx.agents.get?.(params.sessionId)
    if (live) {
      this.handles.set(params.sessionId, { agent: live, dispose: async () => {} })
      return live
    }
    try {
      const handle = await this.ctx.agents.resume({
        resumeSessionId: params.sessionId,
        agentOptions: this.agentOptionsFor(params.bot),
        setup: this.makeSetup(params.bot, params.project, params.task, params.kind),
      })
      this.handles.set(params.sessionId, handle)
      return handle.agent
    } catch (error) {
      this.log('resume failed, creating a fresh session', params.sessionId, error)
      return this.createAgent({ ...params, cwd: params.cwd })
    }
  }

  /**
   * Rehydrate one Session's Agent without changing its Session id or history.
   *
   * Tools and presets are bound to an Agent, not to a Session. A tool revision
   * therefore reaches an existing conversation by disposing the owned handle
   * and resuming the same persisted Session. The caller must be idle.
   * @param sessionId - Session to rehydrate.
   * @returns whether a fresh Agent was bound.
   */
  async rebindSession(sessionId: string): Promise<{ ok: boolean; reason?: string }> {
    const link = this.store.getSessionLink(sessionId)
    if (link === undefined) return { ok: false, reason: 'session is not registered' }
    const bot = this.store.getBot(link.botId)
    if (bot === undefined) return { ok: false, reason: 'bot not found' }
    const handle = this.handles.get(sessionId)
    if (handle === undefined) return { ok: false, reason: 'session is not owned by this host' }
    const idle = await this.whenSessionIdle(sessionId)
    if (!idle) return { ok: false, reason: 'session is not live' }
    const project = link.projectId === undefined ? undefined : this.store.getProject(link.projectId)
    const task = project === undefined || link.taskId === undefined
      ? undefined
      : this.store.listTasks(project.id).find(item => item.id === link.taskId)
    try {
      await handle.dispose()
      this.handles.delete(sessionId)
      const resumed = await this.ctx.agents.resume({
        resumeSessionId: sessionId,
        agentOptions: this.agentOptionsFor(bot),
        setup: this.makeSetup(bot, project, task, link.kind),
      })
      this.handles.set(sessionId, resumed)
      this.store.setSessionLink({ ...link, policyVersion: CURRENT_POLICY_VERSION })
      return { ok: true }
    } catch (error) {
      this.log('agent rebind failed', sessionId, error)
      return { ok: false, reason: error instanceof Error ? error.message : String(error) }
    }
  }

  async ensurePersonalSession(bot: Bot): Promise<{ sessionId: string; agent: AgentLike }> {
    const existing = this.store
      .listSessionLinks()
      .filter(link => link.kind === 'personal' && link.botId === bot.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    const sessionId = existing?.sessionId ?? `session-${makeId('personal')}`
    const cwd = join(this.store.paths.botWorkspacesDir, bot.id)
    this.ensureDir(cwd)
    let workspaceId: string | undefined
    try {
      const registry = this.ctx.get?.('workspaceRegistry') as {
        create?: (path: string, title?: string) => Promise<{ id?: string }>
      } | undefined
      const workspace = await registry?.create?.(cwd, `${bot.name} 的个人空间`)
      workspaceId = workspace?.id
    } catch (error) {
      this.log('personal workspace registration failed', error)
    }
    // An existing personal conversation is resumed, never re-created: the
    // Session Controller reuses a requested id only while that Session is
    // blank, so asking it to create with a used id would mint a new
    // conversation every time the user opens the Bot.
    if (existing) {
      try {
        if (existing.policyVersion !== CURRENT_POLICY_VERSION) {
          await this.rebindSession(existing.sessionId)
        }
        const agent = await this.resumeAgent({ sessionId: existing.sessionId, bot, kind: 'personal', cwd })
        this.ensureSessionTitle(agent.session, bot.name)
        await this.attachToWorkspace(workspaceId, existing.sessionId)
        return { sessionId: existing.sessionId, agent }
      } catch (error) {
        this.log('personal session resume failed; creating a new one', existing.sessionId, error)
      }
    }

    // Prefer the DSH Session Controller for a first personal conversation: it
    // owns Workspace placement, preset mounting and the list metadata that
    // makes openSession(target) resolve instead of falling back to a blank page.
    const controller = this.ctx.get?.('sessionController') as {
      create?: (request: { cwd?: string; sessionId?: string; agentPreset?: string }) => Promise<{ sessionId: string }>
    } | undefined
    if (controller?.create) {
      try {
        // Attach the stored Session before asking the controller to reuse it: the
        // controller reuses a requested id only while that id is an unarchived
        // member of the requested Workspace, and an unattached id would make it
        // mint a fresh Session on every call.
        if (existing) await this.attachToWorkspace(workspaceId, existing.sessionId)
        const placement = existing ? { sessionId: existing.sessionId } : {}
        const request = {
          ...(workspaceId ? { workspaceId } : { cwd }),
          ...placement,
        }
        // A profile that does not mount the product presets must still get a
        // usable Session: retry without a preset instead of falling back to an
        // unregistered Agent, which would leave the conversation off every
        // Workspace and open as an empty page.
        let created: { sessionId: string }
        try {
          created = await controller.create({
            ...request,
            agentPreset: bot.kind === 'lead' ? 'enterprise-lead' : 'standard',
          })
        } catch (error) {
          const code = (error as { rpcError?: { code?: string } }).rpcError?.code
            ?? (error as { code?: string }).code
          if (code !== 'agent-preset/not-found' && code !== 'agent-preset/invalid') throw error
          created = await controller.create(request)
        }
        const live = this.ctx.agents.get?.(created.sessionId)
        if (live) {
          this.handles.set(created.sessionId, { agent: live, dispose: async () => {} })
          const setup = this.makeSetup(bot)
          await setup(live.ctx, live)
          // The controller may hand back a different Session than the one asked
          // for (an unattached or archived candidate is not reusable), so the
          // link records the Session that actually exists.
          if (existing?.sessionId !== created.sessionId) {
            this.store.setSessionLink({
              sessionId: created.sessionId,
              botId: bot.id,
              kind: 'personal',
              policyVersion: CURRENT_POLICY_VERSION,
              createdAt: nowIso(),
            })
          }
          this.ensureSessionTitle(live.session, bot.name)
          return { sessionId: created.sessionId, agent: live }
        }
      } catch (error) {
        this.log('session controller personal create failed; falling back', error)
      }
    }
    if (existing) {
      const agent = await this.resumeAgent({ sessionId, bot, kind: 'personal', cwd })
      this.ensureSessionTitle(agent.session, bot.name)
      await this.attachToWorkspace(workspaceId, sessionId)
      return { sessionId, agent }
    }
    const agent = await this.createAgent({ sessionId, bot, cwd, kind: 'personal' })
    this.ensureSessionTitle(agent.session, bot.name)
    // The fallback path bypasses the Session Controller, which is what normally
    // records Workspace membership. Attach explicitly so the Session resolves
    // through `openSession` instead of opening an empty conversation.
    await this.attachToWorkspace(workspaceId, sessionId)
    return { sessionId, agent }
  }

  /**
   * Record one already-created Session under a Workspace record.
   * @param workspaceId - Workspace that owns the Session, when known.
   * @param sessionId - Session to attach.
   */
  private async attachToWorkspace(workspaceId: string | undefined, sessionId: string): Promise<void> {
    if (workspaceId === undefined) return
    try {
      const registry = this.ctx.get?.('workspaceRegistry') as {
        get?: (id: string) => { attachSession?: (sessionId: string) => Promise<void>; sessionIds?: readonly string[] } | undefined
      } | undefined
      const workspace = registry?.get?.(workspaceId)
      if (workspace === undefined || workspace.sessionIds?.includes(sessionId) === true) return
      await workspace.attachSession?.(sessionId)
    } catch (error) {
      this.log('personal session attach to workspace failed', sessionId, error)
    }
  }

  /**
   * Register one Session under a Workspace rooted at its directory.
   * @param path - existing directory the Workspace owns.
   * @param title - display title used only when the Workspace is created.
   * @param sessionId - Session to record under it.
   */
  private async attachWorkspaceSession(path: string, title: string, sessionId: string): Promise<void> {
    try {
      const registry = this.ctx.get?.('workspaceRegistry') as WorkspaceRegistryLike | undefined
      if (registry === undefined) return
      this.ensureDir(path)
      const workspace = await registry.create(path, title)
      if (workspace.sessionIds?.includes(sessionId) === true) return
      await workspace.attachSession?.(sessionId)
    } catch (error) {
      this.log('session workspace attach failed', path, error)
    }
  }

  /**
   * Resume a delegated child Session without creating a replacement.
   *
   * A completed delegation keeps its child id and workspace. Revision must
   * continue in that exact Session, so a failed resume reports undefined
   * instead of falling back to a fresh conversation.
   * @param delegation - delegation whose child Session should be resumed.
   * @returns the live Agent, or undefined when it cannot be resumed.
   */
  async resumeDelegatedSession(delegation: Delegation): Promise<AgentLike | undefined> {
    const bot = this.store.getBot(delegation.botId)
    if (bot === undefined) return undefined
    const live = this.ctx.agents.get?.(delegation.childSessionId)
    if (live) {
      this.handles.set(delegation.childSessionId, { agent: live, dispose: async () => {} })
      return live
    }
    try {
      const handle = await this.ctx.agents.resume({
        resumeSessionId: delegation.childSessionId,
        agentOptions: this.agentOptionsFor(bot),
        setup: this.makeSetup(bot, undefined, undefined, 'delegated'),
      })
      this.handles.set(delegation.childSessionId, handle)
      return handle.agent
    } catch (error) {
      this.log('delegated revision resume failed', delegation.childSessionId, error)
      return undefined
    }
  }

  /**
   * Create the independent Session a delegated child Bot runs in. The child
   * lives under the Bot's own workspace so later messages resume in the same
   * directory, and the shell can open it from the parent's handoff card.
   * @param params - delegating parent, receiving Bot, and child Session title.
   * @returns the child Session id and live Agent.
   */
  async createDelegatedSession(params: { parentSessionId: string; bot: Bot; title: string; workspacePath?: string }): Promise<{ sessionId: string; agent: AgentLike }> {
    const sessionId = `session-${makeId('deleg')}`
    const cwd = params.workspacePath ?? join(this.store.paths.botWorkspacesDir, params.bot.id)
    const agent = await this.createAgent({
      sessionId,
      bot: params.bot,
      cwd,
      kind: 'delegated',
      parentSessionId: params.parentSessionId,
    })
    this.ensureSessionTitle(agent.session, params.title)
    await this.attachWorkspaceSession(cwd, `${params.bot.name} 的个人空间`, sessionId)
    return { sessionId, agent }
  }

  /**
   * Append one handoff record to any live Session: a project lead's room or a
   * delegating Bot's own conversation.
   * @param sessionId - Session receiving the durable card.
   * @param payload - handoff stage, parties, summary, and artifacts.
   */
  /**
   * Record artifacts as native DSH deliverables on the parent Session.
   *
   * Workers deliver through delegation_complete, not the present tool, so this
   * bridge is what lets the normal turn-end file cards show a Worker artifact.
   * @param sessionId - Parent Session that displays the card.
   * @param artifacts - Worker-reported artifacts with absolute paths.
   * @returns whether a deliverable event was appended.
   */
  async presentArtifacts(sessionId: string, artifacts: ReadonlyArray<{ path?: string; name: string; note?: string }>): Promise<boolean> {
    const files = artifacts
      .filter((item): item is { path: string; name: string; note?: string } => typeof item.path === 'string' && item.path.length > 0)
      .map(item => ({ path: item.path, ...(item.note === undefined ? {} : { description: item.note }) }))
    if (files.length === 0) return false
    const agent = this.agentForSession(sessionId)
    if (agent === undefined) return false
    const agents = this.ctx.agents as typeof this.ctx.agents & {
      turnBoundaryOf?: (session: SessionLike) => { lastTurn: number }
    }
    const turn = agents.turnBoundaryOf?.(agent.session)?.lastTurn ?? 0
    agent.session.append?.('deliverables/presented', {
      turn,
      callId: makeId('present'),
      files,
    })
    return true
  }

  async recordSessionHandoff(sessionId: string, payload: Omit<EaHandoffData, 'at'> & { at?: string }): Promise<void> {
    try {
      let agent = this.agentForSession(sessionId)
      if (agent === undefined) {
        // Completion is the durable result card. Resume the target Session when
        // it is not live so the card is still committed to the session log.
        const link = this.store.getSessionLink(sessionId)
        const bot = link === undefined ? undefined : this.store.getBot(link.botId)
        if (link?.kind === 'personal' && bot !== undefined) {
          const resumed = await this.ensurePersonalSession(bot)
          agent = resumed.agent
        } else if (link?.projectId !== undefined) {
          const project = this.store.getProject(link.projectId)
          if (project !== undefined) {
            const resumed = await this.ensureProjectLead(project)
            agent = resumed.agent
          }
        }
      }
      if (agent === undefined) return
      appendHandoff(agent.session, { ...payload, at: payload.at ?? nowIso() })
    } catch (error) {
      this.log('session handoff record failed', sessionId, error)
    }
  }

  /**
   * Deliver one text message to a live Session.
   * @param sessionId - target Session.
   * @param text - user-role text to deliver.
   * @param sourceKind - source tag recorded on the message.
   * @param extra - additional source fields.
   * @param wake - follow up immediately instead of injecting as context.
   * @returns whether the Session was live.
   */
  deliverSessionMessage(sessionId: string, text: string, sourceKind: string, extra: Record<string, unknown> = {}, wake = true): boolean {
    const agent = this.agentForSession(sessionId)
    if (agent === undefined) return false
    const input = this.userMessage(text, this.source(sourceKind, extra))
    if (wake) agent.followup?.(input)
    else agent.inject?.(input)
    return true
  }

  /**
   * Resolve after a Session's agent settles its current work.
   * @param sessionId - Session to watch.
   * @returns whether the Session was live to watch.
   */
  async whenSessionIdle(sessionId: string): Promise<boolean> {
    const agent = this.agentForSession(sessionId)
    if (agent === undefined) return false
    await agent.whenIdle?.()
    return true
  }

  /**
   * Cancel the current work of one live Session.
   * @param sessionId - Session to stop.
   * @returns whether the Session was live.
   */
  cancelSession(sessionId: string): boolean {
    const agent = this.agentForSession(sessionId)
    if (agent === undefined) return false
    agent.cancel?.({ kind: 'user' }, { keepInbox: false })
    return true
  }

  /**
   * Live or handled Agent for a Session, if any.
   * @param sessionId - Session identity.
   * @returns the agent, or undefined when the Session is not live here.
   */
  agentForSession(sessionId: string): AgentLike | undefined {
    return this.ctx.agents.get?.(sessionId) ?? this.handles.get(sessionId)?.agent
  }

  /**
   * Read the last assistant text of a Session for a topic handoff.
   * @param sessionId - Session to read.
   * @returns flat text (bounded by the caller), or undefined without a usable summary.
   */
  async lastAssistantText(sessionId: string): Promise<string | undefined> {
    try {
      const query = this.ctx.get?.('sessionQuery') as {
        observeSession?: (id: string) => Promise<{ events: readonly unknown[] } & { [Symbol.dispose]?: () => void }>
      } | undefined
      if (query?.observeSession === undefined) return undefined
      const observation = await query.observeSession(sessionId)
      try {
        return lastAssistantTextOf(observation.events)
      } finally {
        observation[Symbol.dispose]?.()
      }
    } catch (error) {
      this.log('session summary read failed', sessionId, error)
      return undefined
    }
  }

  /**
   * Create a fresh personal Session for one Bot, used when the user starts a new
   * topic. The Session is durable, linked as personal, and attached to the Bot's
   * Workspace so the shell can open it immediately.
   * @param bot - Bot that owns the conversation.
   * @param title - initial Session title.
   * @returns the new Session and its live Agent.
   */
  async createTopicSession(bot: Bot, title: string): Promise<{ sessionId: string; agent: AgentLike }> {
    const cwd = join(this.store.paths.botWorkspacesDir, bot.id)
    this.ensureDir(cwd)
    const sessionId = `session-${makeId('personal')}`
    const agent = await this.createAgent({ sessionId, bot, cwd, kind: 'personal' })
    this.ensureSessionTitle(agent.session, title)
    await this.attachWorkspaceSession(cwd, `${bot.name} 的个人空间`, sessionId)
    return { sessionId, agent }
  }

  /**
   * Give a live Session a human title when it has none, so the shell shows the
   * Bot or project name instead of the Workspace directory basename.
   *
   * A Session created through `ctx.agents` carries no `session/title` event;
   * the shell then falls back to the cwd basename, which for a project is its
   * opaque id. An existing title is left alone: it may be a user rename or a
   * generated one, and renaming would pin it.
   * @param session - live Session to title.
   * @param title - product-facing title to use.
   */
  private ensureSessionTitle(session: SessionLike, title: string): void {
    try {
      const titles = this.ctx.get?.('sessionTitle') as {
        get?: (session: unknown) => { title?: string } | undefined
        rename?: (session: unknown, title: string) => unknown
      } | undefined
      if (titles?.get === undefined || titles.rename === undefined) return
      const current = titles.get(session)
      if (current?.title !== undefined && current.title.trim() !== '') return
      titles.rename(session, title)
    } catch (error) {
      this.log('session title assignment failed', title, error)
    }
  }

  /**
   * Register the project's directory as a Workspace and record the given
   * project Sessions there.
   *
   * Sessions created through `ctx.agents` bypass the Session Controller, which
   * is what normally records Workspace membership; without the record the shell
   * opens the Session with no Workspace and shows its empty picker.
   * @param project - project whose directory the Workspace represents.
   * @param sessionIds - Sessions to record under that Workspace.
   */
  async attachProjectSessions(project: Project, sessionIds: readonly string[]): Promise<void> {
    if (sessionIds.length === 0) return
    let workspace: WorkspaceLike
    try {
      const registry = this.ctx.get?.('workspaceRegistry') as WorkspaceRegistryLike | undefined
      if (registry === undefined) return
      this.ensureDir(project.workspacePath)
      workspace = await registry.create(project.workspacePath, project.name)
    } catch (error) {
      this.log('project workspace registration failed', project.workspacePath, error)
      return
    }
    for (const sessionId of sessionIds) {
      if (workspace.sessionIds?.includes(sessionId) === true) continue
      try {
        await workspace.attachSession?.(sessionId)
      } catch (error) {
        // One Session whose stored cwd no longer matches the project must not
        // stop the others from being recorded.
        this.log('project session attach to workspace failed', sessionId, error)
      }
    }
  }

  /**
   * Bring a project's own Sessions to the state the shell can open: the lead
   * Session is live and titled (a Session that predates title assignment would
   * otherwise show the project directory id), and every listed Session is
   * recorded under the project Workspace.
   * @param project - project whose Sessions are being listed.
   * @param links - project Session links from the store.
   */
  async prepareProjectSessions(project: Project, links: readonly SessionLink[]): Promise<void> {
    try {
      await this.ensureProjectLead(project)
    } catch (error) {
      this.log('project lead session resume failed', error)
    }
    await this.attachProjectSessions(project, links.map((link) => link.sessionId))
    this.titleLiveProjectSessions(project, links)
  }

  /**
   * Title the project Sessions that are already live; a Session that is not
   * live keeps the cwd basename until it is resumed. Worker Sessions are only
   * live while their task runs or while the shell shows them.
   * @param project - project the Sessions belong to.
   * @param links - project Session links.
   */
  private titleLiveProjectSessions(project: Project, links: readonly SessionLink[]): void {
    const sessions = this.ctx.get?.('sessions') as { get?: (id: string) => SessionLike | undefined } | undefined
    for (const link of links) {
      const title = link.kind === 'lead'
        ? project.name
        : link.taskId === undefined
          ? undefined
          : this.store.getTask(project.id, link.taskId)?.title
      if (title === undefined || title === '') continue
      const session = sessions?.get?.(link.sessionId)
      if (session !== undefined) this.ensureSessionTitle(session, title)
    }
  }

  async ensureProjectLead(project: Project): Promise<{ sessionId: string; agent: AgentLike }> {
    const bot = this.store.getBot(project.leadBotId) ?? this.store.getLeadBot()
    if (!bot) throw new Error('No lead bot configured')
    const existing = this.store.findSessionLink(link => link.kind === 'lead' && link.projectId === project.id)
    const sessionId = existing?.sessionId ?? `session-${makeId('project')}`
    if (existing) {
      const agent = await this.resumeAgent({ sessionId, bot, project, kind: 'lead', cwd: project.workspacePath })
      this.ensureSessionTitle(agent.session, project.name)
      await this.attachProjectSessions(project, [sessionId])
      return { sessionId, agent }
    }
    const agent = await this.createAgent({
      sessionId,
      bot,
      project,
      cwd: project.workspacePath,
      kind: 'lead',
    })
    this.ensureSessionTitle(agent.session, project.name)
    await this.attachProjectSessions(project, [sessionId])
    return { sessionId, agent }
  }

  async ensureWorkerSession(project: Project, task: Task, bot: Bot): Promise<{ sessionId: string; agent: AgentLike }> {
    if (task.sessionId) {
      const agent = await this.resumeAgent({ sessionId: task.sessionId, bot, project, task, kind: 'worker', cwd: task.workspacePath ?? project.workspacePath })
      this.ensureSessionTitle(agent.session, task.title)
      await this.attachProjectSessions(project, [task.sessionId])
      return { sessionId: task.sessionId, agent }
    }
    const sessionId = `session-${makeId('task')}`
    const agent = await this.createAgent({
      sessionId,
      bot,
      project,
      task,
      cwd: task.workspacePath ?? project.workspacePath,
      kind: 'worker',
    })
    this.ensureSessionTitle(agent.session, task.title)
    await this.attachProjectSessions(project, [sessionId])
    return { sessionId, agent }
  }

  private source(kind: string, extra: Record<string, unknown> = {}): MessageSource {
    // Session event sources are persisted as JSON; undefined members are not
    // JSON-serializable and DSH rejects the append.
    const out: MessageSource = { kind }
    for (const [key, value] of Object.entries(extra)) {
      if (value !== undefined) out[key] = value
    }
    return out
  }

  private userMessage(text: string, source: MessageSource): UserMessageInput {
    // DSH's durable user message requires identity and role; omitting them
    // leaves a role-less inbox item that the provider serializer cannot turn
    // into a Messages wire message.
    return { id: makeId('msg'), role: 'user', content: [{ type: 'text', text }], source }
  }

  private upstreamArtifacts(project: Project, task: Task): string[] {
    const paths = new Set<string>()
    for (const id of task.dependsOn) {
      const dependency = this.store.getTask(project.id, id)
      if (dependency === undefined) continue
      for (const path of [...(dependency.result?.artifacts ?? []), ...dependency.artifacts]) {
        paths.add(isAbsolute(path) ? path : resolve(dependency.workspacePath ?? project.workspacePath, path))
      }
    }
    return [...paths]
  }

  async sendTask(project: Project, task: Task): Promise<{ sessionId: string }> {
    const bot = task.assigneeBotId ? this.store.getBot(task.assigneeBotId) : undefined
    if (!bot) throw new Error('Task has no assignable bot')
    const { sessionId, agent } = await this.ensureWorkerSession(project, task, bot)
    const upstream = task.kind === 'integration' ? this.upstreamArtifacts(project, task) : []
    // A flow or lead-written brief may contain the project's absolute artifacts
    // path. Workers run with the task workspace as sandbox root, so translate it
    // to the task-relative path the sandbox can write.
    const brief = task.brief.replaceAll(join(project.workspacePath, 'artifacts') + '/', 'artifacts/')
    const prompt = [
      `[项目任务] ${task.title}`,
      '',
      `任务 ID：${task.id}`,
      `项目：${project.name}`,
      `负责人：${bot.name}`,
      '',
      '## 任务书',
      brief,
      '',
      '## 验收标准',
      ...(task.acceptance.length ? task.acceptance.map(item => `- ${item}`) : ['- （未提供，按任务书交付）']),
      ...(task.expectedOutputs.length > 0 ? [
        '',
        '## 必须交付文档',
        ...task.expectedOutputs.map(output => `- ${output.title}（${output.format}，${output.required ? '必须' : '可选'}）`),
      ] : []),
      '',
      ...(upstream.length > 0 ? [
        '',
        '## 上游产物（集成输入）',
        ...upstream.map(path => `- ${path}`),
        '必须读取并核对以上产物，再完成集成；不要假设内容，不要丢失输入。',
      ] : []),
      '',
      ...(task.status === 'planning' ? [
        '## 任务计划门禁',
        '1. 先提交 task_plan_submit，写清理解、输入、输出、步骤、假设、风险、范围外、验收映射和偏移标记。',
        '2. 计划未获主 Bot 批准前，不要执行实际交付、不要调用 task_complete。',
        '3. 提交计划后结束本轮，不要调用 wait_agent 等批准；批准/退回会作为新消息唤醒你。',
        '4. 发现需求偏移时写入 driftFlags/questions，由主 Bot 处理。',
        '',
      ] : []),
      '## 产物写入位置',
      '当前任务工作区：' + (task.workspacePath ?? project.workspacePath),
      '- 只写当前任务工作区下的相对路径，例如 artifacts/xxx.md。',
      '- 不要写项目根目录或绝对路径；Host 会在 task_complete 后把产物复制到项目 artifacts/。',
      '- 写到工作区外会被沙箱拒绝，提权也不应作为常规路径。',
      '',
      '## 执行要求',
      '1. 先读项目 PROJECT.md 和 MEMORY.md；若任务工作区没有，再读项目工作区，不要修改它们。',
      '2. 任务开始、遇到阻塞、交付、需要评审时，调用 project_feedback 反馈；不要等全部结束才说。',
      '3. 需要主 Bot 或用户决策时，在反馈里标记 requiresAttention=true。',
      '4. 长期共享的事实/决策用 project_memory_write 写入，并带证据。',
      '5. 完成时**必须**调用 task_complete，提交 summary/output/evidence/artifacts；不要只在回复里说完成。',
      '6. 需要外部写操作时先 approval_request；不要伪造执行结果。',
      '7. 独立工具调用尽量合并；写完产物后不要重复读取全文，Host 会在 task_complete 校验并复制。',
      '8. 同一错误或沙箱拒绝连续出现两次时停止重试，写 requiresAttention 反馈，不要无限提权。',
    ].join('\n')
    const generation = (this.taskGenerations.get(task.id) ?? 0) + 1
    this.taskGenerations.set(task.id, generation)
    agent.followup?.(this.userMessage(prompt, this.source('ea-task', { projectId: project.id, taskId: task.id, sessionId })))
    void this.monitorWorker(project, task, agent, generation)
    return { sessionId }
  }

  private async monitorWorker(project: Project, task: Task, agent: AgentLike, generation: number): Promise<void> {
    try {
      await agent.whenIdle?.()
    } catch (error) {
      this.log('worker idle watch failed', error)
      return
    }
    if ((this.taskGenerations.get(task.id) ?? 0) !== generation) return
    const latest = this.store.getTask(project.id, task.id)
    if (!latest || latest.status === 'done' || latest.status === 'failed' || latest.status === 'cancelled') return
    if (latest.status === 'planning' || latest.status === 'running' || latest.status === 'waiting_input') {
      await this.options.onWorkerIdle?.(project, latest)
    }
  }

  async steerTask(project: Project, task: Task, message: string, actor: 'user' | 'lead'): Promise<boolean> {
    const bot = task.assigneeBotId ? this.store.getBot(task.assigneeBotId) : undefined
    if (!bot) return false
    const key = task.id
    const existing = this.steerBuffers.get(key)
    if (existing !== undefined) {
      existing.messages.push({ message, actor })
      return true
    }
    const entry = {
      messages: [{ message, actor }] as Array<{ message: string; actor: 'user' | 'lead' }>,
      timer: setTimeout(() => { void this.flushSteer(key, project, task) }, Number(process.env.EA_STEER_COALESCE_MS ?? 5_000)),
    }
    entry.timer.unref?.()
    this.steerBuffers.set(key, entry)
    return true
  }

  /** Deliver one coalesced steer batch to the worker. */
  private async flushSteer(key: string, project: Project, task: Task): Promise<void> {
    const entry = this.steerBuffers.get(key)
    if (entry === undefined) return
    this.steerBuffers.delete(key)
    const latest = this.store.getTask(project.id, task.id) ?? task
    const bot = latest.assigneeBotId ? this.store.getBot(latest.assigneeBotId) : undefined
    if (!bot) return
    const { agent } = await this.ensureWorkerSession(project, latest, bot)
    this.taskGenerations.set(latest.id, (this.taskGenerations.get(latest.id) ?? 0) + 1)
    const text = entry.messages.map(item => `[${item.actor === 'lead' ? '主 Bot' : '用户'}补充/纠偏]\n${item.message}`).join('\n---\n')
    agent.steer?.(this.userMessage(text, this.source('ea-steer', { projectId: project.id, taskId: latest.id, actor: entry.messages[0]?.actor ?? 'lead' })))
    latest.sessionId && this.store.setSessionLink({
      sessionId: latest.sessionId,
      botId: bot.id,
      projectId: project.id,
      taskId: latest.id,
      kind: 'worker',
      policyVersion: CURRENT_POLICY_VERSION,
      createdAt: nowIso(),
    })
  }

  async interruptTask(_project: Project, task: Task): Promise<boolean> {
    const sessionId = task.sessionId
    if (!sessionId) return false
    const handle = this.handles.get(sessionId)
    if (!handle) return false
    handle.agent.cancel?.({ kind: 'user' }, { keepInbox: false })
    return true
  }

  /** Deliver a project user message to the lead only. */
  async deliverUserMessage(project: Project, message: { id: string; content: string }, replyToFeedbackId?: string, taskId?: string): Promise<{ delivered: boolean; sessionId?: string; error?: string }> {
    try {
      const { sessionId, agent } = await this.ensureProjectLead(project)
      const task = taskId === undefined ? undefined : this.store.getTask(project.id, taskId)
      const taskLabel = task === undefined ? (taskId ?? '') : `${task.id}「${task.title}」`
      const followUpRule = '先判断用户是在澄清交付，还是改变范围/验收标准：澄清用 task_steer，范围或验收变化用 task_revise；保持原任务，不要直接新开 Worker 或新任务。'
      const text = replyToFeedbackId
        ? [
          `[项目用户消息，回复反馈 ${replyToFeedbackId}${taskId === undefined ? '' : `；涉及任务 ${taskLabel}`}]`,
          message.content,
          followUpRule,
        ].join('\n')
        : taskId === undefined
          ? message.content
          : [
            `[项目用户消息，涉及任务 ${taskLabel}]`,
            message.content,
            followUpRule,
          ].join('\n')
      const input = this.userMessage(text, this.source('ea-project-user', {
        projectId: project.id,
        messageId: message.id,
        replyToFeedbackId,
        taskId,
      }))
      if (agent.status === 'running') {
        agent.steer?.(input)
      } else {
        agent.followup?.(input)
      }
      this.log('project user message delivered', sessionId, 'status=', agent.status, 'followup=', typeof agent.followup, 'steer=', typeof agent.steer)
      return { delivered: true, sessionId }
    } catch (error) {
      return { delivered: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  /** Wake the lead for feedback that requests attention; otherwise park context. */
  async notifyLead(project: Project, text: string, options: { wake: boolean; source?: string } = { wake: false }): Promise<void> {
    try {
      if (options.wake) {
        this.enqueueLeadWake(project, text, options.source ?? 'ea-feedback')
        return
      }
      const { agent } = await this.ensureProjectLead(project)
      agent.inject?.(this.userMessage(text, this.source(options.source ?? 'ea-feedback', { projectId: project.id })))
    } catch (error) {
      this.log('lead notification failed', error)
    }
  }

  /**
   * Merge rapid lead wakeups into one turn.
   *
   * Different project events (plan review, batch review, stage acceptance) are
   * allowed to arrive together; replaying the full lead context once per event
   * is the dominant token cost. The buffer only delays delivery, never drops an
   * event.
   */
  private enqueueLeadWake(project: Project, text: string, source: string): void {
    const current = this.leadWakeBuffer.get(project.id)
    if (current !== undefined) {
      if (!current.messages.includes(text)) current.messages.push(text)
      current.sources.add(source)
      return
    }
    const buffer = {
      messages: [text],
      sources: new Set([source]),
      timer: setTimeout(() => { void this.flushLeadWake(project) }, AgentOrchestrator.LEAD_WAKE_WINDOW_MS),
    }
    buffer.timer.unref?.()
    this.leadWakeBuffer.set(project.id, buffer)
  }

  private async flushLeadWake(project: Project): Promise<void> {
    const buffer = this.leadWakeBuffer.get(project.id)
    if (buffer === undefined) return
    this.leadWakeBuffer.delete(project.id)
    try {
      const { agent } = await this.ensureProjectLead(project)
      const sources = [...buffer.sources].join('+')
      const text = buffer.messages.join('\n\n')
      agent.followup?.(this.userMessage(text, this.source('ea-coalesced:' + sources, { projectId: project.id })))
    } catch (error) {
      this.log('lead coalesced wake failed', error)
    }
  }

  /**
   * Record one Bot handoff on the project lead Session.
   *
   * The record is durable and purely informational: readers that do not know it
   * skip it, so a handoff never changes what the model sees. A project whose
   * lead Session cannot be reached loses the card, never the task.
   * @param project - project the handoff belongs to.
   * @param payload - handoff stage, parties, summary, and artifacts.
   */
  async recordHandoff(project: Project, payload: Omit<EaHandoffData, 'at'> & { at?: string }): Promise<void> {
    try {
      const { agent } = await this.ensureProjectLead(project)
      appendHandoff(agent.session, { ...payload, at: payload.at ?? nowIso() })
    } catch (error) {
      this.log('handoff record failed', error)
    }
  }

  /** Deliver a peer/worker notice without waking it when possible. */
  /**
   * Fold a worker Session at a rework boundary. The task brief, current review
   * feedback and artifact paths remain the next turn's anchors; only completed
   * attempt history is compacted.
   * @param project - project owning the task.
   * @param task - task being returned for rework.
   * @returns whether compaction ran.
   */
  async foldWorkerTask(project: Project, task: Task): Promise<boolean> {
    if (task.sessionId === undefined) return false
    const agent = this.agentForSession(task.sessionId)
    if (agent === undefined) return false
    const agentCtx = (agent as unknown as { ctx?: { get?: (name: string) => unknown } }).ctx
    const rootCtx = this.ctx as unknown as { get?: (name: string) => unknown }
    const presets = rootCtx.get?.('agentPresets') as {
      serviceFor?: (agent: unknown, name: 'compaction') => unknown
    } | undefined
    const compaction = (presets?.serviceFor?.(agent, 'compaction') ?? agentCtx?.get?.('compaction') ?? rootCtx.get?.('compaction')) as {
      compactNow?: (agent: unknown, signal: AbortSignal) => Promise<unknown>
    } | undefined
    if (compaction?.compactNow === undefined) {
      this.log('worker fold skipped: compaction service unavailable', project.id, task.id)
      return false
    }
    try {
      await agent.whenIdle?.()
      await compaction.compactNow(agent, AbortSignal.timeout(180_000))
      return true
    } catch (error) {
      this.log('worker fold failed', project.id, task.id, error)
      return false
    }
  }

  async notifySession(sessionId: string, project: Project, text: string, wake: boolean): Promise<void> {
    const link = this.store.getSessionLink(sessionId)
    if (!link) return
    const bot = this.store.getBot(link.botId)
    if (!bot) return
    const agent = link.kind === 'lead'
      ? (await this.ensureProjectLead(project)).agent
      : (await this.resumeAgent({ sessionId, bot, project, kind: link.kind, cwd: project.workspacePath }))
    const input = this.userMessage(text, this.source('ea-peernote', { projectId: project.id }))
    if (wake) agent.followup?.(input)
    else agent.inject?.(input)
  }

  /**
   * Fold a completed stage into a durable project-memory summary and compact the
   * lead's model-visible history at the stage boundary.
   *
   * Compaction is DSH-owned: the original Session log and PLAN.md remain the
   * source of truth; only the next request's history is reduced.
   * @param project - project whose lead history is folded.
   * @param stage - accepted stage.
   * @param plan - accepted project plan.
   * @returns whether a compaction ran.
   */
  async foldCompletedStage(project: Project, stage: ProjectPlanStage, plan: ProjectExecutionPlan): Promise<boolean> {
    const { agent } = await this.ensureProjectLead(project)
    const tasks = plan.stages.find(item => item.id === stage.id)?.taskIds ?? []
    const results = tasks.map(id => this.store.getTask(project.id, id)).filter((task): task is NonNullable<typeof task> => task !== undefined)
    const summary = [
      '已完成阶段：' + stage.title,
      '验收日期：' + (stage.acceptanceDate ?? '未设置'),
      ...results.flatMap(task => ['- ' + task.title + '：' + (task.result?.summary ?? '已完成'), ...(task.result?.artifacts?.length ? ['  产物：' + task.result.artifacts.join('、')] : [])]),
      '完整计划：项目目录 PLAN.md',
    ].join('\n')
    try {
      this.memory.add(project, {
        kind: 'handoff',
        content: summary,
        ...(stage.taskIds[0] === undefined ? {} : { taskId: stage.taskIds[0] }),
      }, { botId: project.leadBotId })
    } catch (error) {
      this.log('stage summary memory failed', error)
    }
    const agentCtx = (agent as unknown as { ctx?: { get?: (name: string) => unknown } }).ctx
    const rootCtx = this.ctx as unknown as { get?: (name: string) => unknown }
    // Cordis throws when a missing injected service is read as a property.
    // Use get() only: an unavailable service must degrade to a visible message,
    // never reject the stage-accept request or exit the host.
    const presets = rootCtx.get?.('agentPresets') as {
      serviceFor?: (agent: unknown, name: 'compaction') => unknown
    } | undefined
    const compaction = (presets?.serviceFor?.(agent, 'compaction') ?? agentCtx?.get?.('compaction') ?? rootCtx.get?.('compaction')) as {
      compactNow?: (agent: unknown, signal: AbortSignal) => Promise<unknown>
    } | undefined
    if (compaction?.compactNow === undefined) {
      this.log('stage context fold skipped: compaction service unavailable', project.id)
      this.store.appendMessage({
        id: makeId('msg'), projectId: project.id, authorType: 'system',
        content: '阶段「' + stage.title + '」摘要已写入项目记忆，但上下文折叠未执行：compaction 服务不可用。计划、验收和原始会话仍可回查。',
        createdAt: nowIso(), updatedAt: nowIso(),
      })
      return false
    }
    try {
      await agent.whenIdle?.()
      await compaction.compactNow(agent, AbortSignal.timeout(180_000))
      this.store.appendMessage({
        id: makeId('msg'), projectId: project.id, authorType: 'system',
        content: '阶段「' + stage.title + '」上下文已折叠，阶段摘要已写入项目记忆；原始会话日志与 PLAN.md 仍可回查。',
        createdAt: nowIso(), updatedAt: nowIso(),
      })
      return true
    } catch (error) {
      this.log('stage context fold failed', project.id, error)
      this.store.appendMessage({
        id: makeId('msg'), projectId: project.id, authorType: 'system',
        content: '阶段「' + stage.title + '」摘要已写入项目记忆，但上下文折叠失败；本阶段继续推进，完整历史未删除。',
        createdAt: nowIso(), updatedAt: nowIso(),
      })
      return false
    }
  }

  async wakeLeadWithInstruction(project: Project, text: string): Promise<void> {
    const { agent } = await this.ensureProjectLead(project)
    agent.followup?.(this.userMessage(text, this.source('ea-system', { projectId: project.id })))
  }

  listLiveSessions(): string[] {
    return [...this.handles.keys()]
  }

  debugLive(): Array<Record<string, unknown>> {
    return [...this.handles.entries()].map(([sessionId, handle]) => ({
      sessionId,
      status: handle.agent.status,
      link: this.store.getSessionLink(sessionId),
      hasFollowup: typeof handle.agent.followup === 'function',
      hasSteer: typeof handle.agent.steer === 'function',
      model: handle.agent.model?.current?.(),
      events: (() => {
        try {
          const session = handle.agent.session as unknown as { snapshotEvents?: () => ReadonlyArray<{ seq: number; type: string; data?: unknown }> }
          const events = session.snapshotEvents?.() ?? []
          return events.slice(-25).map(event => ({
            seq: event.seq,
            type: event.type,
            data: JSON.stringify(event.data ?? {}).slice(0, 500),
          }))
        } catch (error) {
          return [{ type: 'debug-error', data: String(error) }]
        }
      })(),
    }))
  }
}

export { nowTurnId }
