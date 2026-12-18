/**
 * @ea/host — enterprise host plugin for DeepSeek Harness.
 *
 * Wires the M1 product core: bots, projects, tasks, project conversation,
 * worker feedback, project memory, approvals, audit, model-facing tools and
 * the /enterprise HTTP API.
 */
import {
  type Attention,
  type AttentionAnswer,
  type Project,
} from '@ea/shared'
import { getLogger, type CordisContextLike, type Disposer } from './dsh.ts'
import { createStore, defaultDataDir, makeId, nowIso } from './store.ts'
import { resolveAppVersion } from './version.ts'
import { registerEaTools } from './tools.ts'
import { ImDeliveryService } from './services/im-delivery.ts'
import { StageReminderService } from './services/stage-reminders.ts'
import { installEnterpriseApi } from './api.ts'
import { AgentOrchestrator } from './services/agents.ts'
import { ApprovalService } from './services/approvals.ts'
import { ProjectConversationService } from './services/conversation.ts'
import { FeedbackService } from './services/feedback.ts'
import { AttentionService } from './services/attention.ts'
import { ImBindingService } from './services/im-bindings.ts'
import { ImBindingDiscovery } from './services/im-binding-discovery.ts'
import { WorkspaceService } from './services/workspaces.ts'
import { AuditService, ProjectMemoryService } from './services/memory.ts'
import { ProjectService } from './services/projects.ts'
import { TaskService } from './services/tasks.ts'
import { DelegationsService } from './services/delegations.ts'
import { BotMemoryService } from './services/bot-memory.ts'
import { TopicService } from './services/topics.ts'
import { ProjectProposalService } from './services/project-proposals.ts'
import { TriggerService } from './services/triggers.ts'
import { RoutineService } from './services/routines.ts'
import { RouterService } from './services/router.ts'
import { DefaultsService } from './services/defaults.ts'
import { BackupService } from './services/backup.ts'
import { ConfigBundleService } from './services/config-bundle.ts'
import { FlowService } from './services/flows.ts'
import { SkillImportService } from './services/skill-import.ts'
import { CalendarService } from './services/calendar.ts'
import type { OntologyRuntimeLike } from './ontology-contract.ts'
import { createOntologyRuntime, resolveOntologyRoot } from './ontology/index.ts'

export const name = '@ea/host'
export const inject = ['tools', 'agents']

export interface EaHostConfig {
  dataDir?: string
  /** Optional ontology root override; defaults to <repo>/ontology/domains. */
  ontologyRoot?: string
}

export function apply(ctx: CordisContextLike, rawConfig: EaHostConfig = {}): void {
  const logger = getLogger(ctx)
  const startedAt = nowIso()
  const version = resolveAppVersion()
  const dataDir = String(rawConfig.dataDir ?? process.env.EA_DATA_DIR ?? defaultDataDir())

  logger.info(`enterprise host starting (dataDir=${dataDir})`)

  const effect = ctx.effect ?? ((fn: () => Disposer | void) => {
    const dispose = fn()
    if (typeof dispose === 'function') process.once('exit', dispose)
  })

  let tasksRef: TaskService | undefined
  let triggers: TriggerService | undefined
  let ontology: OntologyRuntimeLike | undefined

  const store = createStore(dataDir)
  const audit = new AuditService(store)
  const calendar = new CalendarService(store, audit)
  const imBindings = new ImBindingService({ store })
  const imDiscovery = new ImBindingDiscovery()
  const listImBots = async (): Promise<Array<{ botId: string; channel: string }>> => {
    try {
      const service = ctx.get?.('dshIm') as { listBots?: () => Promise<Array<{ botId: string; channel: string }>> } | undefined
      return await service?.listBots?.() ?? []
    } catch (error) {
      logger.warn('list IM bots failed', error)
      return []
    }
  }
  const defaults = new DefaultsService({ store, audit, log: (...args) => logger.warn(...args) })
  const backup = new BackupService({ store, appVersion: version, log: (...args) => logger.warn(...args) })
  const flows = new FlowService({ store, audit, log: (...args) => logger.warn(...args) })
  const skillImport = new SkillImportService({ store })
  const configBundle = new ConfigBundleService({
    store,
    defaults,
    backup,
    audit,
    flows,
    appVersion: version,
    log: (...args) => logger.warn(...args),
  })
  const memory = new ProjectMemoryService(store)
  const workspaces = new WorkspaceService({ log: (...args) => logger.warn(...args) })
  const botMemory = new BotMemoryService({
    botsDir: store.paths.botWorkspacesDir,
    profileMaxBytes: () => defaults.get().memory.profileMaxBytes,
    scratchMaxBytes: () => defaults.get().memory.scratchMaxBytes,
    logMaxBytes: () => defaults.get().memory.logMaxBytes,
    scratchTtlMs: () => defaults.get().memory.scratchTtlHours * 60 * 60 * 1000,
    log: (...args) => logger.warn(...args),
  })

  let topicsRef: TopicService | undefined
  const orchestrator = new AgentOrchestrator({
    ctx,
    store,
    memory,
    botMemory,
    log: (...args) => logger.warn(...args),
    onUserMessage: (input) => { topicsRef?.observe(input) },
    onWorkerIdle: async (project: Project, task) => {
      await tasksRef?.onWorkerIdle(project, task)
    },
  })
  orchestrator.installEventHooks()

  const attention = new AttentionService({
    store,
    // A live wait can be answered; a Session that still exists keeps its card
    // across a Host restart until the next user turn retires it.
    isQuestionAnswerable: (sessionId, callId) =>
      orchestrator.hasAnswerableQuestion(sessionId, callId) || store.getSessionLink(sessionId) !== undefined,
    isQuestionWaiting: (sessionId, callId) => orchestrator.hasPendingQuestion(sessionId, callId),
    deliver: async (item: Attention, answer: AttentionAnswer) => {
      // A live ask_user_question must be resolved through its own call. Posting a
      // new message would queue behind the blocked turn and deadlock both sides.
      if (item.callId !== undefined && item.sessionId !== undefined) {
        const questions = (item.questions ?? []) as Array<{
          id?: string
          options?: Array<{ label?: string }>
        }>
        const picked = answer.answer.split('；').map(part => part.trim()).filter(Boolean)
        const answers = questions.map((question) => {
          const id = String(question.id ?? '')
          const labels = (question.options ?? []).map(option => String(option.label ?? '')).filter(Boolean)
          const selected = picked
            .map(part => labels.find(label => part === label || part.endsWith(' · ' + label)))
            .filter((label): label is string => label !== undefined)
          const custom = picked
            .filter(part => !labels.some(label => part === label || part.endsWith(' · ' + label)))
            .filter(part => !part.startsWith(id + '：'))
            .join('；')
          return { id, selected: [...new Set(selected)], ...(custom === '' ? {} : { custom }) }
        })
        if (orchestrator.hasAnswerableQuestion(item.sessionId, item.callId)
          && orchestrator.answerPendingQuestion(item.sessionId, item.callId, answers)) {
          return { delivered: true }
        }
        // A deadlock needs an actually blocked turn. A question that timed out is
        // a continued card: its answer travels as an ordinary Session message.
        if (orchestrator.hasPendingQuestion(item.sessionId, item.callId)) {
          return {
            delivered: false,
            error: '该问题仍在等待原生提问卡；投递新消息会与会话互相等待，请在会话内的提问卡中提交。',
          }
        }
      }
      const text = [
        '[Attention 回答]',
        `问题：${item.question}`,
        ...(item.context ? [`背景：${item.context}`] : []),
        `人的决定：${answer.answer}`,
        '请根据这个决定继续原任务：验收类用 task_review，澄清/阻塞用 task_steer 或 task_revise；不要自动把任务置为 done。',
      ].join('\n')
      try {
        if (item.projectId !== undefined && item.taskId !== undefined) {
          const project = store.getProject(item.projectId)
          const task = project === undefined ? undefined : store.getTask(project.id, item.taskId)
          const bot = task?.assigneeBotId === undefined ? undefined : store.getBot(task.assigneeBotId)
          if (project !== undefined && task !== undefined && bot !== undefined) {
            const worker = await orchestrator.ensureWorkerSession(project, task, bot)
            const delivered = orchestrator.deliverSessionMessage(
              worker.sessionId,
              text,
              'ea-attention-answer',
              { attentionId: item.id, projectId: project.id, taskId: task.id },
              true,
            )
            return delivered ? { delivered: true } : { delivered: false, error: 'worker 会话不可用' }
          }
        }
        if (item.projectId !== undefined) {
          const project = store.getProject(item.projectId)
          if (project === undefined) return { delivered: false, error: '关联项目不存在' }
          const { sessionId } = await orchestrator.ensureProjectLead(project)
          const delivered = orchestrator.deliverSessionMessage(
            sessionId,
            text,
            'ea-attention-answer',
            { attentionId: item.id, projectId: item.projectId, taskId: item.taskId },
            true,
          )
          return delivered ? { delivered: true } : { delivered: false, error: '主 Bot 会话不可用' }
        }
        // A question asked in a personal or delegated Session goes back to that
        // Session: the parent record is only its scope, not the delivery target.
        if (item.sessionId !== undefined && orchestrator.deliverSessionMessage(
          item.sessionId,
          text,
          'ea-attention-answer',
          { attentionId: item.id, ...(item.delegationId === undefined ? {} : { delegationId: item.delegationId }) },
          true,
        )) {
          return { delivered: true }
        }
        if (item.parentSessionId !== undefined) {
          const delivered = orchestrator.deliverSessionMessage(
            item.parentSessionId,
            text,
            'ea-attention-answer',
            { attentionId: item.id, delegationId: item.delegationId },
            true,
          )
          return delivered ? { delivered: true } : { delivered: false, error: '父会话不可用' }
        }
        return { delivered: false, error: '没有可投递的主 Bot 会话' }
      } catch (error) {
        return { delivered: false, error: error instanceof Error ? error.message : String(error) }
      }
    },
  })

  const approvalSweep = setInterval(() => {
    try {
      approvals.sweepExpired()
    } catch (error) {
      logger.warn('approval sweep failed', error)
    }
  }, 60_000)
  approvalSweep.unref?.()
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => { clearInterval(approvalSweep) }, 'ea-approval-expiry')
  }

  const imDelivery = new ImDeliveryService({
    ctx,
    store,
    log: (...args) => logger.warn(...args),
  })
  const stageReminders = new StageReminderService({
    store,
    orchestrator,
    imDelivery,
    log: (...args) => logger.warn(...args),
  })
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => {
      stageReminders.start()
      return () => stageReminders.stop()
    }, 'ea-stage-reminders')
  }
  const delegations = new DelegationsService({
    store,
    orchestrator,
    attention,
    workspace: workspaces,
    maxActivePerParent: () => defaults.get().delegation.maxActivePerParent,
    imDelivery,
    log: (...args) => logger.warn(...args),
  })
  const topics = new TopicService({
    store,
    orchestrator,
    botMemory,
    log: (...args) => logger.warn(...args),
  })
  topicsRef = topics
  const proposals = new ProjectProposalService({
    store,
    log: (...args) => logger.warn(...args),
  })

  const feedback = new FeedbackService({
    store,
    orchestrator,
    audit,
    onEvent: async (event, project, item) => {
      await triggers?.emit(event, { projectId: project.id, taskId: item.taskId, summary: item.content.slice(0, 200) })
    },
    log: (...args) => logger.warn(...args),
  })
  const projects = new ProjectService({
    ctx,
    store,
    orchestrator,
    memory,
    audit,
    defaults,
    workspace: workspaces,
    getTasks: () => tasksRef,
    log: (...args) => logger.warn(...args),
  })
  const tasks = new TaskService({
    store,
    orchestrator,
    feedback,
    audit,
    defaults,
    attention,
    workspace: workspaces,
    imDelivery,
    maxActiveTasks: () => defaults.get().router.maxActiveTasksPerProject,
    onEvent: async (event, project, task) => {
      await triggers?.emit(event, { projectId: project.id, taskId: task.id, summary: task.result?.summary })
    },
    log: (...args) => logger.warn(...args),
  })
  tasksRef = tasks
  const conversation = new ProjectConversationService({
    store,
    orchestrator,
    audit,
    log: (...args) => logger.warn(...args),
  })
  const approvalWaiters = new Map<string, (outcome: 'allowed-once' | 'rejected' | 'cancelled' | 'unavailable') => void>()
  const approvals = new ApprovalService({
    store,
    audit,
    onExpired: (approval) => {
      attention.create({
        ...(approval.projectId === undefined ? {} : { projectId: approval.projectId }),
        ...(approval.taskId === undefined ? {} : { taskId: approval.taskId }),
        ...(approval.botId === undefined ? {} : { authorBotId: approval.botId }),
        kind: 'blocked',
        question: '审批超过 10 分钟未处理：' + approval.action,
        context: '任务仍在等待该审批。请到审批中心处理，或让主 Bot 改走其他方案。',
        options: [],
        evidence: [approval.id],
      })
    },
    onDecided: async (approval) => {
      // The escalation card exists only while the decision is pending; once the
      // approval is decided it would keep asking for something already settled.
      for (const item of store.listAttention({ status: 'open' })) {
        if (!Array.isArray(item.evidence) || !item.evidence.includes(approval.id)) continue
        attention.expire(item.id, '审批已处理（' + approval.status + '），本条已失效')
      }
      const waiter = approvalWaiters.get(approval.id)
      if (waiter !== undefined) {
        approvalWaiters.delete(approval.id)
        waiter(approval.status === 'approved' ? 'allowed-once' : 'rejected')
      }
      const project = approval.projectId ? store.getProject(approval.projectId) : undefined
      if (approval.status === 'approved' && approval.action.startsWith('ontology:')) {
        if (!ontology) {
          if (project) conversation.systemEvent(project, `审批已通过，但本体运行时未加载，动作 ${approval.action} 未执行。`)
          return
        }
        const payload = approval.payload as { domain?: string; action?: string; params?: Record<string, unknown> }
        try {
          const result = await ontology.execute({
            domainId: String(payload.domain ?? 'project-delivery'),
            action: String(payload.action ?? ''),
            params: payload.params ?? {},
            actor: { botId: approval.botId, botRole: 'lead', projectId: approval.projectId },
            approvalGranted: true,
          })
          audit.append({
            actorType: 'system',
            projectId: approval.projectId,
            taskId: approval.taskId,
            action: approval.action,
            decision: result.ok ? 'executed' : 'failed',
            result: JSON.stringify(result.receipt ?? result.result ?? result.decision).slice(0, 1000),
            risk: approval.risk,
          })
          if (project) {
            conversation.systemEvent(
              project,
              result.ok
                ? `审批通过并已执行 ${approval.action}。回执：${JSON.stringify(result.receipt ?? result.result ?? {}).slice(0, 500)}`
                : `审批通过，但执行失败：${result.error ?? '未知错误'}`,
              { approvalId: approval.id },
            )
          }
        } catch (error) {
          if (project) conversation.systemEvent(project, `审批通过，但执行异常：${error instanceof Error ? error.message : String(error)}`)
        }
        return
      }
      if (project) {
        conversation.systemEvent(
          project,
          approval.status === 'approved'
            ? `审批已通过：${approval.action}。`
            : `审批被拒绝：${approval.action}${approval.comment ? `（${approval.comment}）` : ''}。`,
          { approvalId: approval.id },
        )
      }
    },
  })

  // Bridge native DSH approval requests into EA's approval inbox. Keeping the
  // request promise pending lets the user decide from EA; the native answerer
  // still runs if this listener delegates.
  const approvalHandler = (raw: unknown): Promise<'allowed-once' | 'rejected' | 'cancelled' | 'unavailable'> => {
    const request = raw as {
      agent?: { session?: { id?: string } }
      toolName?: string
      reason?: string
      signal?: AbortSignal
    }
    const sessionId = request.agent?.session?.id
    const link = sessionId === undefined ? undefined : store.getSessionLink(sessionId)
    const project = link?.projectId === undefined ? undefined : store.getProject(link.projectId)
    const task = project !== undefined && link?.taskId !== undefined ? store.getTask(project.id, link.taskId) : undefined
    const approval = approvals.create({
      ...(project === undefined ? {} : { projectId: project.id }),
      ...(task === undefined ? {} : { taskId: task.id }),
      ...(link === undefined ? {} : { botId: link.botId }),
      action: 'tool:' + String(request.toolName ?? 'approval'),
      risk: 'medium',
      payload: { toolName: request.toolName, reason: request.reason, sessionId },
      reason: String(request.reason ?? 'Tool requires approval'),
    })
    if (task !== undefined) {
      store.updateTask(project?.id ?? task.projectId, task.id, {
        approvals: [...task.approvals, approval.id],
      })
    }
    return new Promise<'allowed-once' | 'rejected' | 'cancelled' | 'unavailable'>((resolve) => {
      approvalWaiters.set(approval.id, resolve)
      request.signal?.addEventListener('abort', () => {
        approvalWaiters.delete(approval.id)
        resolve('cancelled')
      }, { once: true })
    })
  }
  orchestrator.setApprovalHandler(approvalHandler)
  orchestrator.setNewUserTurnHandler((sessionId) => {
    const link = store.getSessionLink(sessionId)
    // Only a user-facing Session speaks for the whole project: a Worker turn is
    // an ordinary execution step and must not retire another task's cards.
    const projectId = link?.kind === 'worker' || link?.kind === 'delegated' ? undefined : link?.projectId
    attention.retireForNewTurn({
      sessionId,
      ...(projectId === undefined ? {} : { projectId }),
      isLive: (ownerSessionId, callId) => orchestrator.hasPendingQuestion(ownerSessionId, callId),
    })
  })
  orchestrator.setQuestionRepliedHandler((sessionId, callId) => {
    // A late reply to a continued question already reached the agent as a user
    // message; close the mirror so Todo stops showing it as still answerable.
    const record = store.listAttention({ status: 'open' }).find(item =>
      item.kind === 'decision' && item.sessionId === sessionId && item.callId === callId)
    if (record !== undefined) attention.answer(record.id, { answer: '已在会话内的提问卡回答' })
  })
  orchestrator.setQuestionTimedOutHandler((sessionId, callId) => {
    // The wait expired: nothing can consume a late answer through this call.
    attention.expireQuestion(sessionId, callId, '提问已超时未回答，本条已失效')
  })
  orchestrator.setQuestionResolvedHandler((sessionId, callId, answer) => {
    // The answer already settled the live call in its Session; close the durable
    // record without re-delivering it as a message.
    attention.resolveQuestion(sessionId, callId, answer)
  })
  orchestrator.setQuestionMirror((sessionId, rawQuestions, callId, _onAnswer) => {
    // One live question per turn: a new card supersedes the previous one, and a
    // question whose Session was restarted can never be settled any more.
    for (const older of store.listAttention({ status: 'open' })) {
      if (older.kind !== 'decision' || older.sessionId !== sessionId) continue
      if (older.callId === callId) continue
      attention.expire(older.id, '同一会话已发起新的提问，上一条已失效')
    }
    for (const stale of store.listAttention({ status: 'open' })) {
      if (stale.kind !== 'decision' || stale.callId === undefined) continue
      if (stale.sessionId === sessionId) continue
      if (orchestrator.hasPendingQuestion(stale.sessionId ?? '', stale.callId)) continue
      attention.expire(stale.id, '所属会话已不在等待该提问，本条已失效')
    }
    const link = store.getSessionLink(sessionId)
    const project = link?.projectId === undefined ? undefined : store.getProject(link.projectId)
    const task = project !== undefined && link?.taskId !== undefined ? store.getTask(project.id, link.taskId) : undefined
    const questions = (Array.isArray(rawQuestions) ? rawQuestions : []) as Array<{
      id?: string
      question?: string
      header?: string
      options?: Array<{ label?: string; description?: string }>
    }>
    if (questions.length === 0) return undefined
    const record = attention.create({
      ...(project === undefined ? {} : { projectId: project.id }),
      ...(task === undefined ? {} : { taskId: task.id }),
      ...(task === undefined ? { parentSessionId: sessionId } : {}),
      ...(link === undefined ? {} : { authorBotId: link.botId }),
      kind: 'decision',
      question: questions.map(item => (item.header === undefined ? '' : item.header + '：') + String(item.question ?? '')).join('\n'),
      context: '该问题已持久保存；Host 重启后仍可从待办回答。',
      options: questions.flatMap(item => (item.options ?? []).filter(option => option.label !== undefined).map(option => ({
        id: String(item.id ?? '') + ':' + String(option.label),
        label: (item.header ?? String(item.question ?? '')) + ' · ' + String(option.label),
        description: option.description ?? '',
      }))),
      evidence: ['ask_user_question'],
      ...(callId === undefined || callId === '' ? {} : { callId }),
      sessionId,
      questions: questions as Array<Record<string, unknown>>,
    })
    return {
      id: record.id,
      settle: (answer: string) => {
        attention.answer(record.id, { answer })
        void attention.deliver(record.id)
      },
    }
  })

  let routines: RoutineService | undefined
  triggers = new TriggerService({
    store,
    projects,
    tasks,
    conversation,
    approvals,
    orchestrator,
    audit,
    defaults,
    get ontology() {
      return ontology
    },
    runRoutine: async (trigger, phase) => {
      if (routines === undefined) throw new Error('Routine service is not ready')
      return routines.execute(trigger, phase)
    },
    log: (...args) => logger.warn(...args),
  })
  triggers.start()
  routines = new RoutineService({
    store,
    triggers,
    orchestrator,
    tasks,
    conversation,
    imDelivery,
    attention,
    log: (...args) => logger.warn(...args),
  })
  effect(() => () => triggers?.stop(), 'ea-host: triggers')

  const router = new RouterService({
    store,
    projects,
    tasks,
    feedback,
    attention,
    defaults,
    orchestrator,
    log: (...args) => logger.warn(...args),
  })
  router.start()
  effect(() => () => router.stop(), 'ea-host: router')

  registerEaTools({
    ctx,
    store,
    projects,
    tasks,
    conversation,
    feedback,
    memory,
    botMemory,
    proposals,
    approvals,
    orchestrator,
    delegations,
    attention,
    routines,
    imDelivery,
    calendar,
    audit,
    defaults,
    flows,
    get ontology() {
      return ontology
    },
    log: (...args) => logger.info(...args),
  })

  installEnterpriseApi(ctx, {
    ctx,
    store,
    projects,
    tasks,
    conversation,
    feedback,
    memory,
    botMemory,
    approvals,
    orchestrator,
    delegations,
    calendar,
    attention,
    topics,
    routines,
    imBindings,
    imDiscovery,
    imDelivery,
    listImBots,
    audit,
    defaults,
    backup,
    configBundle,
    flows,
    skillImport,
    get ontology() {
      return ontology
    },
    get triggers() {
      return triggers
    },
    version,
    startedAt,
    log: (...args) => logger.warn(...args),
  })

  // Reap user messages that never reached the lead (model down, host busy).
  const reaper = setInterval(() => {
    try {
      conversation.reapStale(undefined, 5 * 60 * 1000)
    } catch (error) {
      logger.warn('receipt reaper failed', error)
    }
  }, 60_000)
  if (typeof reaper.unref === 'function') reaper.unref()

  effect(() => () => clearInterval(reaper), 'ea-host: receipt reaper')

  audit.append({
    id: makeId('audit'),
    at: startedAt,
    actorType: 'system',
    action: 'host.start',
    decision: 'executed',
    result: dataDir,
  })

  try {
    ontology = loadOntology(dataDir, rawConfig.ontologyRoot, audit)
    if (ontology) {
      logger.info('ontology runtime loaded')
      // Packaged ontology domains take effect without a manual publish step.
      void ontology.syncPublishedDomains?.().then(({ published }) => {
        if (published.length === 0) return
        logger.info('ontology auto-published', published.join(','))
        audit.append({
          id: makeId('audit'),
          at: nowIso(),
          actorType: 'system',
          action: 'ontology.autopublish',
          decision: 'executed',
          result: published.join(','),
        })
      }).catch((error: unknown) => logger.warn('ontology auto-publish failed', error))
    } else {
      logger.warn('ontology runtime not loaded', 'ontology root not found')
    }
  } catch (error) {
    logger.warn('ontology runtime not loaded', error)
  }

  logger.info('enterprise host ready')
}

function loadOntology(dataDir: string, root: string | undefined, audit: AuditService): OntologyRuntimeLike | undefined {
  const ontologyRoot = root ?? resolveOntologyRoot()
  if (!ontologyRoot) return undefined
  return createOntologyRuntime({
    dataDir,
    ontologyRoot,
    onAudit: (event) => { audit.append(event as never) },
  }) as OntologyRuntimeLike
}

export default { name, inject, apply }
