/**
 * Session-level Bot delegation.
 *
 * A lead Bot's own conversation can hand a small job to another Bot without
 * creating a project. The child runs in its own Session and context; the
 * parent receives one durable handoff card plus a completion notice, so its
 * transcript keeps only the outcome instead of the child's tool trace.
 * @module @deepseek-ai/dsh-ea-host/delegations
 */
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { isAbsolute, join, resolve, sep } from 'node:path'
import { DelegationPlanSchema, TaskPlanSubmitSchema, type Bot, type Delegation, type DelegationArtifact, type DelegationIntent, type TaskPlanReview, type TaskPlanSubmit, type TaskReview } from '@ea/shared'
import type { AttentionService } from './attention.ts'
import type { WorkspaceService } from './workspaces.ts'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'
import type { EaHandoffData } from '../handoff.ts'

/** Maximum running delegations one parent conversation may hold. */
const DEFAULT_MAX_ACTIVE = 4

/** Card-length excerpt of a task brief; the child Session keeps the full text. */
function handoffSummary(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > 240 ? `${flat.slice(0, 240)}…` : flat
}

/** Failure with a stable code the tool layer can return to the model. */
export class DelegationError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'DelegationError'
  }
}

/** Orchestrator operations the delegation service needs. */
export interface DelegationOrchestrator {
  createDelegatedSession: (params: { parentSessionId: string; bot: Bot; title: string; workspacePath?: string }) => Promise<{ sessionId: string; agent: unknown }>
  resumeDelegatedSession?: (delegation: Delegation) => Promise<unknown>
  recordSessionHandoff: (sessionId: string, payload: Omit<EaHandoffData, 'at'> & { at?: string }) => Promise<void>
  deliverSessionMessage: (sessionId: string, text: string, sourceKind: string, extra?: Record<string, unknown>, wake?: boolean) => boolean
  whenSessionIdle: (sessionId: string) => Promise<boolean>
  cancelSession: (sessionId: string) => boolean
  presentArtifacts?: (sessionId: string, artifacts: ReadonlyArray<{ path?: string; name: string; note?: string }>) => Promise<boolean>
}

/** Service options. */
export interface DelegationsOptions {
  store: EnterpriseStore
  orchestrator: DelegationOrchestrator
  maxActivePerParent?: number | (() => number)
  attention?: AttentionService
  workspace?: WorkspaceService
  imDelivery?: { deliverDelegation: (delegation: Delegation) => Promise<{ delivered: boolean }> }
  log?: (...args: unknown[]) => void
}

/** One completion report from a delegated child. */
export interface DelegationCompletion {
  summary: string
  artifacts?: readonly DelegationArtifact[]
  status?: 'done' | 'failed'
  error?: string
  selfCheck?: string
  confidence?: 'low' | 'medium' | 'high'
  limitations?: readonly string[]
}

/**
 * Create, complete, cancel, and list delegations.
 */
export class DelegationsService {
  private readonly store: EnterpriseStore
  private readonly orchestrator: DelegationOrchestrator
  private readonly maxActive: () => number
  private readonly attention?: AttentionService
  private readonly workspaceService?: WorkspaceService
  private readonly imDelivery?: DelegationsOptions['imDelivery']
  private readonly log: (...args: unknown[]) => void
  private readonly generations = new Map<string, number>()
  private readonly completionQueue = new Map<string, { texts: Array<{ delegationId: string; key: string; text: string }>; timer?: ReturnType<typeof setTimeout> }>()
  private readonly completionNotified = new Set<string>()

  constructor(options: DelegationsOptions) {
    this.store = options.store
    this.orchestrator = options.orchestrator
    const limit = options.maxActivePerParent
    this.maxActive = typeof limit === 'function' ? limit : () => limit ?? DEFAULT_MAX_ACTIVE
    this.attention = options.attention
    this.workspaceService = options.workspace
    this.imDelivery = options.imDelivery
    this.log = options.log ?? (() => {})
  }

  /**
   * Hand one small job to a Bot from the caller's own conversation.
   * @param input - parent Session, receiving Bot, title, and brief.
   * @returns the delegation id and the child Session it opened.
   */
  async dispatch(input: { parentSessionId: string; botId: string; title: string; brief: string; acceptance?: readonly string[]; intent?: Record<string, unknown>; audience?: 'user' | 'internal'; deliverToIm?: boolean }): Promise<{ delegationId: string; childSessionId: string }> {
    const parent = this.store.getSessionLink(input.parentSessionId)
    if (parent === undefined) {
      throw new DelegationError('E_SESSION_LINK', '当前会话未登记为产品会话，无法分派。')
    }
    if (parent.kind !== 'lead' && parent.kind !== 'personal') {
      throw new DelegationError('E_SCOPE', '只有主 Bot 的会话可以直接分派子 Bot。')
    }
    const bot = this.store.getBot(input.botId)
    if (bot === undefined || !bot.enabled) {
      throw new DelegationError('E_BOT_NOT_FOUND', `找不到可用的 Bot：${input.botId}`)
    }
    if (parent.botId === bot.id) {
      throw new DelegationError('E_SELF_DISPATCH', '不能把任务分派给当前会话自己。')
    }
    const title = input.title.trim()
    const brief = input.brief.trim()
    if (title === '' || brief === '') {
      throw new DelegationError('E_INPUT', 'title 与 brief 不能为空。')
    }
    const active = this.store.listDelegations({ parentSessionId: input.parentSessionId })
      .filter(item => item.status === 'planning' || item.status === 'running')
    if (active.length >= this.maxActive()) {
      throw new DelegationError('E_TOO_MANY', `该会话已有 ${active.length} 个进行中的分派，先等待或取消再试。`)
    }

    const id = makeId('deleg')
    const now = nowIso()
    const botWorkspace = join(this.store.paths.botWorkspacesDir, bot.id)
    let workspacePath: string | undefined
    if (this.workspaceService !== undefined) {
      mkdirSync(botWorkspace, { recursive: true })
      workspacePath = this.workspaceService.prepareDelegation(botWorkspace, id).path
    }
    const pending: Delegation = {
      id,
      parentSessionId: input.parentSessionId,
      childSessionId: '',
      botId: bot.id,
      title,
      brief,
      ...(input.audience === undefined ? {} : { audience: input.audience }),
      ...(input.deliverToIm === undefined ? {} : { deliverToIm: input.deliverToIm }),
      ...(input.acceptance !== undefined && input.acceptance.length > 0 ? { acceptance: [...input.acceptance] } : {}),
      ...(input.intent === undefined ? {} : { intent: input.intent as never }),
      ...(workspacePath === undefined ? {} : { workspacePath }),
      status: 'planning',
      planState: 'planning',
      reworkCount: 0,
      maxRework: 3,
      artifacts: [],
      createdAt: now,
      updatedAt: now,
    }
    // The child Session id is only known after creation; record the intent
    // first so a crash during creation still leaves an auditable row.
    this.store.setDelegation(pending)

    let childSessionId: string
    try {
      const child = await this.orchestrator.createDelegatedSession({
        parentSessionId: input.parentSessionId,
        bot,
        title,
        ...(workspacePath === undefined ? {} : { workspacePath }),
      })
      childSessionId = child.sessionId
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.store.updateDelegation(id, { status: 'failed', error: message })
      throw new DelegationError('E_CHILD_SESSION', `子 Bot 会话创建失败：${message}`)
    }

    const delegation = this.store.updateDelegation(id, { childSessionId }) ?? pending
    const generation = this.bump(id)
    const parentBot = this.store.getBot(parent.botId)
    await this.orchestrator.recordSessionHandoff(input.parentSessionId, {
      id: `${id}-dispatch`,
      kind: 'dispatch',
      fromBotId: parent.botId,
      fromBotName: parentBot?.name,
      toBotId: bot.id,
      agentName: bot.name,
      agentRole: bot.role,
      title,
      summary: handoffSummary(brief),
      status: 'running',
      childSessionId,
      delegationId: id,
      dispatchedCount: 1,
      stepCount: 1,
    })
    await this.orchestrator.recordSessionHandoff(input.parentSessionId, {
      id: `${id}-accepted`,
      kind: 'accepted',
      fromBotId: parent.botId,
      fromBotName: parentBot?.name,
      toBotId: bot.id,
      agentName: bot.name,
      agentRole: bot.role,
      title,
      summary: `${bot.name} 已接棒「${title}」`,
      status: 'running',
      childSessionId,
      delegationId: id,
    })
    this.deliverBrief(delegation, bot)
    void this.monitor(delegation.id, childSessionId, generation)
    return { delegationId: delegation.id, childSessionId }
  }

  /**
   * Record a child's completion report and notify the parent.
   * @param childSessionId - the delegated child Session reporting.
   * @param completion - summary, artifacts, and terminal status.
   * @returns the updated delegation, or undefined when the Session is not delegated.
   */
  private artifactMetadata(delegation: Delegation, artifacts: readonly DelegationArtifact[] | undefined): DelegationArtifact[] {
    const root = resolve(delegation.workspacePath ?? join(this.store.paths.botWorkspacesDir, delegation.botId))
    return (artifacts ?? []).map(artifact => {
      if (artifact.path === undefined) return artifact
      const path = resolve(isAbsolute(artifact.path) ? artifact.path : resolve(root, artifact.path))
      // A child report may only register files inside its own workspace: an
      // arbitrary absolute path would turn the artifact endpoint into a reader.
      if (path !== root && !path.startsWith(root + sep)) {
        throw new DelegationError('E_INPUT', '产物必须位于当前任务的工作区内：' + artifact.name)
      }
      if (!existsSync(path)) return { ...artifact, path }
      const size = statSync(path).size
      const sizeLabel = size < 1024 ? size + ' B' : size < 1024 * 1024 ? (size / 1024).toFixed(1) + ' KB' : (size / 1024 / 1024).toFixed(1) + ' MB'
      return { ...artifact, path, sizeLabel }
    })
  }

  async complete(childSessionId: string, completion: DelegationCompletion): Promise<Delegation | undefined> {
    const planning = this.store.findDelegation(item => item.childSessionId === childSessionId && item.status === 'planning')
    if (planning !== undefined) throw new DelegationError('E_PLAN_REQUIRED', '任务计划尚未获主 Bot 批准，不能提交完成。')
    const delegation = this.store.findDelegation(item => item.childSessionId === childSessionId && item.status === 'running')
    if (delegation === undefined) return undefined
    const status = completion.status ?? 'done'
    const needsReview = status === 'done' && (delegation.acceptance?.length ?? 0) > 0
    const artifacts = this.artifactMetadata(delegation, completion.artifacts)
    const updated = this.store.updateDelegation(delegation.id, {
      status: needsReview ? 'review' : status,
      ...(needsReview ? { reviewState: 'pending' as const } : {}),
      ...(completion.summary === '' ? {} : { summary: completion.summary }),
      artifacts,
      ...(completion.error === undefined ? {} : { error: completion.error }),
      ...(completion.selfCheck === undefined ? {} : { selfCheck: completion.selfCheck }),
      ...(completion.confidence === undefined ? {} : { confidence: completion.confidence }),
      ...(completion.limitations === undefined ? {} : { limitations: [...completion.limitations] }),
    })
    this.bump(delegation.id)
    await this.publishResult(updated ?? delegation, status === 'done' ? 'done' : 'failed', completion.summary, artifacts)
    if (updated !== undefined && this.imDelivery !== undefined) {
      void this.imDelivery.deliverDelegation(updated).then(result => {
        if (result.delivered) this.store.markResultReported(`deleg:${updated.id}`, 'im')
      }).catch((error: unknown) => {
        this.log('async IM delivery failed', updated.id, error)
      })
    }
    return updated
  }

  /**
   * Edit the lightweight intent while the child is still planning.
   * @param delegationId - delegation whose baseline is being revised.
   * @param patch - changed intent fields.
   * @returns the updated delegation.
   */
  updateIntent(delegationId: string, patch: Partial<DelegationIntent>): Delegation {
    const delegation = this.store.getDelegation(delegationId)
    if (delegation === undefined) throw new DelegationError('E_NOT_FOUND', '找不到该分派。')
    if (delegation.status !== 'planning') throw new DelegationError('E_STATE', '计划已批准或已开始执行，不能再改 Intent。')
    const current = delegation.intent ?? { goal: '', deliverable: '', scope: '', nonGoals: [], assumptions: [], constraints: [] }
    const updated = this.store.updateDelegation(delegationId, {
      intent: { ...current, ...patch },
    }) ?? delegation
    this.orchestrator.deliverSessionMessage(
      delegation.childSessionId,
      '[Intent 已更新] 主 Bot 更新了这次委派的需求基线，请按最新 Intent 重新核对任务计划；计划未批准前不要执行。',
      'ea-delegation-intent',
      { delegationId },
      true,
    )
    return updated
  }

  /**
   * Merge delegation, plan and decision milestones for one parent Session.
   * @param parentSessionId - parent conversation whose delegations are shown.
   * @returns entries sorted oldest first.
   */
  timeline(parentSessionId: string): Array<{ at: string; delegationId: string; title: string; kind: string; label: string }> {
    const entries: Array<{ at: string; delegationId: string; title: string; kind: string; label: string }> = []
    for (const delegation of this.store.listDelegations({ parentSessionId })) {
      entries.push({ at: delegation.createdAt, delegationId: delegation.id, title: delegation.title, kind: 'dispatch', label: '已派出' })
      const plan = this.store.getDelegationPlan(delegation.id)
      if (plan !== undefined) {
        entries.push({ at: plan.createdAt, delegationId: delegation.id, title: delegation.title, kind: 'plan', label: '提交任务计划' })
        if (plan.approvedAt !== undefined) entries.push({ at: plan.approvedAt, delegationId: delegation.id, title: delegation.title, kind: 'approved', label: '计划已批准' })
      }
      for (const decision of this.store.listDelegationDecisions(delegation.id)) {
        if (decision.status !== 'answered' || decision.answeredAt === undefined) continue
        entries.push({ at: decision.answeredAt, delegationId: delegation.id, title: delegation.title, kind: 'decision', label: '用户裁决：' + (decision.selected.join('、') || decision.custom || '已回答') })
      }
      if (delegation.status === 'done') entries.push({ at: delegation.updatedAt, delegationId: delegation.id, title: delegation.title, kind: 'done', label: '已交付' })
      if (delegation.status === 'review') entries.push({ at: delegation.updatedAt, delegationId: delegation.id, title: delegation.title, kind: 'review', label: '待验收' })
      if (delegation.status === 'failed') entries.push({ at: delegation.updatedAt, delegationId: delegation.id, title: delegation.title, kind: 'failed', label: '失败' })
    }
    const seen = new Set<string>()
    return entries
      .sort((left, right) => left.at.localeCompare(right.at))
      .filter(entry => {
        const key = entry.delegationId + '|' + entry.kind + '|' + entry.label + '|' + entry.at
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
  }

  /** Latest plan for a delegation, if the child has submitted one. */
  plan(delegationId: string) {
    return this.store.getDelegationPlan(delegationId)
  }

  /**
   * Record the child's task plan before it starts the work.
   * @param delegationId - parent-created delegation.
   * @param input - structured task plan.
   * @param botId - child Bot submitting it.
   * @returns the pending plan.
   */
  async submitPlan(delegationId: string, input: TaskPlanSubmit, botId: string) {
    const delegation = this.store.getDelegation(delegationId)
    if (delegation === undefined) throw new DelegationError('E_NOT_FOUND', '找不到该分派。')
    if (delegation.botId !== botId) throw new DelegationError('E_BOT_SCOPE', '只能提交自己收到的分派计划。')
    if (delegation.status !== 'planning') throw new DelegationError('E_STATE', '该分派当前不在计划阶段。')
    const parsed = TaskPlanSubmitSchema.parse(input)
    const at = nowIso()
    const plan = this.store.setDelegationPlan(DelegationPlanSchema.parse({
      id: makeId('dplan'),
      delegationId,
      intentVersion: 1,
      status: 'pending',
      ...parsed,
      submittedByBotId: botId,
      feedback: '',
      createdAt: at,
      updatedAt: at,
    }))
    this.store.updateDelegation(delegationId, { planState: 'planning' })
    this.notifyParent(delegation, '[任务计划待审核] ' + delegation.title + '：' + parsed.understanding + (parsed.driftFlags.length === 0 ? '' : '；偏移：' + parsed.driftFlags.join('；')), true)
    return plan
  }

  /**
   * Approve or reject a delegated child's task plan.
   * @param delegationId - delegation under review.
   * @param review - lead decision and feedback.
   * @param reviewerBotId - reviewing lead Bot.
   * @returns the updated plan.
   */
  async reviewPlan(delegationId: string, review: TaskPlanReview, reviewerBotId: string) {
    const delegation = this.store.getDelegation(delegationId)
    if (delegation === undefined) throw new DelegationError('E_NOT_FOUND', '找不到该分派。')
    const current = this.store.getDelegationPlan(delegationId)
    if (current === undefined) throw new DelegationError('E_PLAN_NOT_FOUND', '该分派还没有提交任务计划。')
    if (current.status !== 'pending') throw new DelegationError('E_STATE', '任务计划不在待审核状态。')
    const at = nowIso()
    const saved = this.store.setDelegationPlan({
      ...current,
      status: review.decision,
      feedback: review.feedback,
      reviewedByBotId: reviewerBotId,
      updatedAt: at,
      ...(review.decision === 'approved' ? { approvedAt: at } : {}),
    })
    if (review.decision === 'approved') {
      this.store.updateDelegation(delegationId, { status: 'running', planState: 'approved' })
      this.orchestrator.deliverSessionMessage(delegation.childSessionId, '[任务计划已批准] 现在按计划执行；完成时调用 delegation_complete。', 'ea-delegation-plan', { delegationId }, true)
      const generation = this.bump(delegationId)
      void this.monitor(delegationId, delegation.childSessionId, generation)
    } else {
      this.store.updateDelegation(delegationId, { status: 'planning', planState: 'rejected' })
      this.orchestrator.deliverSessionMessage(delegation.childSessionId, '[任务计划未通过] ' + (review.feedback || '请修正计划后重新提交 delegation_plan_submit。'), 'ea-delegation-plan', { delegationId }, true)
    }
    return saved
  }

  /**
   * Accept, rework, or escalate a delegation that was delivered with acceptance
   * criteria. A delegation without criteria never enters this state.
   * @param delegationId - delegation to review.
   * @param input - decision and optional summary.
   * @returns the updated delegation.
   */
  async review(
    delegationId: string,
    input: { decision: 'accepted' | 'rework' | 'escalated'; summary?: string; reviewer?: 'user' | 'lead' },
  ): Promise<Delegation> {
    const delegation = this.store.getDelegation(delegationId)
    if (delegation === undefined) throw new DelegationError('E_NOT_FOUND', `找不到分派：${delegationId}`)
    if (delegation.status !== 'review') throw new DelegationError('E_STATE', '只有待验收的分派可以验收。')
    const review: TaskReview = {
      decision: input.decision,
      summary: input.summary ?? '',
      criteria: [],
      reviewer: input.reviewer ?? 'lead',
      createdAt: nowIso(),
    }
    if (input.decision === 'accepted') {
      const updated = this.store.updateDelegation(delegationId, {
        status: 'done',
        review,
        reviewState: 'accepted',
      }) ?? delegation
      await this.recordReviewState(updated, 'accepted', review.summary)
      this.notifyParent(updated, `[验收通过：${updated.title}]${review.summary ? `\n${review.summary}` : ''}`)
      return updated
    }
    if (input.decision === 'escalated') {
      const updated = this.store.updateDelegation(delegationId, { review, reviewState: 'escalated' }) ?? delegation
      this.attention?.create({
        parentSessionId: updated.parentSessionId,
        delegationId: updated.id,
        authorBotId: updated.botId,
        kind: 'acceptance',
        question: review.summary || `个人委派「${updated.title}」需要人工决定。`,
        context: updated.summary ?? updated.brief,
        options: [
          { id: 'accept', label: '通过', description: '接受当前交付' },
          { id: 'rework', label: '返工', description: '退回 Worker 继续修改' },
        ],
      })
      await this.recordReviewState(updated, 'escalated', review.summary)
      this.notifyParent(updated, `[需要人工决定：${updated.title}]${review.summary ? `\n${review.summary}` : ''}`, true)
      return updated
    }
    const reworkCount = (delegation.reworkCount ?? 0) + 1
    if (reworkCount > (delegation.maxRework ?? 3)) {
      return this.review(delegationId, {
        decision: 'escalated',
        summary: `已达到最大返工次数 ${delegation.maxRework ?? 3}，需要人工决定。`,
        reviewer: input.reviewer,
      })
    }
    const updated = this.store.updateDelegation(delegationId, {
      status: 'running',
      review,
      reviewState: 'rework',
      reworkCount,
    }) ?? delegation
    await this.recordReviewState(updated, 'rework', review.summary)
    this.orchestrator.deliverSessionMessage(
      updated.childSessionId,
      [
        '[主 Bot 返工意见]',
        review.summary || '请按验收意见返工。',
      ].join('\n'),
      'ea-delegation-rework',
      { delegationId: updated.id },
      true,
    )
    const generation = this.bump(updated.id)
    void this.monitor(updated.id, updated.childSessionId, generation)
    return updated
  }

  /**
   * Reopen a completed delegation in its original child Session and workspace.
   *
   * A done delegation has no review state, so this path is separate from
   * review rework: it resumes the same child, sends the user's revision, and
   * reuses the existing workspace. Review-state delegations go through their
   * normal rework path.
   * @param delegationId - terminal delegation to reopen.
   * @param input - user's revision and optional updated acceptance criteria.
   * @returns the reopened delegation.
   */
  async revise(delegationId: string, input: { message: string; acceptance?: string[] }): Promise<Delegation> {
    const delegation = this.store.getDelegation(delegationId)
    if (delegation === undefined) throw new DelegationError('E_NOT_FOUND', `找不到分派：${delegationId}`)
    const message = input.message.trim()
    if (message === '') throw new DelegationError('E_MESSAGE_REQUIRED', '修改意见不能为空。')
    if (delegation.status === 'review') {
      return this.review(delegationId, { decision: 'rework', summary: message, reviewer: 'lead' })
    }
    if (delegation.status !== 'done') {
      throw new DelegationError('E_STATE', '只有已完成或待验收的分派可以继续修改。')
    }
    if (delegation.childSessionId === '') throw new DelegationError('E_CHILD_SESSION', '该分派没有子会话。')
    const reworkCount = (delegation.reworkCount ?? 0) + 1
    if (reworkCount > (delegation.maxRework ?? 3)) {
      throw new DelegationError('E_REWORK_LIMIT', `该分派已达到最大修改次数 ${delegation.maxRework ?? 3}。`)
    }
    const agent = await this.orchestrator.resumeDelegatedSession?.(delegation)
    if (agent === undefined) throw new DelegationError('E_CHILD_SESSION', '子 Bot 会话无法恢复，不能原地修改。')
    const delivered = this.orchestrator.deliverSessionMessage(
      delegation.childSessionId,
      [
        '[用户修改意见]',
        message,
        input.acceptance === undefined ? '' : `更新后的验收标准：${input.acceptance.join('；')}`,
        '请继续在原来的任务工作区修改，完成后重新调用 delegation_complete。',
      ].filter(Boolean).join('\n'),
      'ea-delegation-revise',
      { delegationId: delegation.id },
      true,
    )
    if (!delivered) throw new DelegationError('E_CHILD_SESSION', '修改意见未能送达子 Bot。')
    const updated = this.store.updateDelegation(delegation.id, {
      status: 'running',
      reviewState: 'rework',
      reworkCount,
      ...(input.acceptance === undefined ? {} : { acceptance: input.acceptance }),
    }) ?? delegation
    await this.recordReviewState(updated, 'rework', message)
    // Reopening is bookkeeping; the worker is already running. The handoff
    // record is enough; do not inject a message that would start a new turn.
    const generation = this.bump(updated.id)
    void this.monitor(updated.id, updated.childSessionId, generation)
    return updated
  }

  /**
   * Cancel a running delegation and its child work.
   * @param delegationId - delegation to stop.
   * @param reason - short reason recorded on the card.
   * @returns the updated delegation.
   */
  async cancel(delegationId: string, reason = '用户取消'): Promise<Delegation> {
    const delegation = this.store.getDelegation(delegationId)
    if (delegation === undefined) throw new DelegationError('E_NOT_FOUND', `找不到分派：${delegationId}`)
    if (delegation.status !== 'running' && delegation.status !== 'planning') return delegation
    this.bump(delegationId)
    if (delegation.childSessionId !== '') this.orchestrator.cancelSession(delegation.childSessionId)
    const updated = this.store.updateDelegation(delegationId, { status: 'cancelled', summary: reason }) ?? delegation
    await this.publishResult(updated, 'failed', reason, [])
    if (this.workspaceService !== undefined) {
      try {
        this.workspaceService.remove(join(this.store.paths.botWorkspacesDir, delegation.botId), delegation.id)
      } catch (error) {
        this.log('delegation workspace cleanup failed', delegation.id, error)
      }
    }
    return updated
  }

  /**
   * List delegations visible to one caller.
   * @param filter - parent Session, delegation id, or status.
   * @returns matching delegations newest first.
   */
  list(filter: { parentSessionId?: string; delegationId?: string; status?: Delegation['status'] } = {}): Delegation[] {
    if (filter.delegationId !== undefined) {
      const one = this.store.getDelegation(filter.delegationId)
      return one === undefined ? [] : [one]
    }
    return this.store.listDelegations({ parentSessionId: filter.parentSessionId, status: filter.status })
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
  }

  private deliverBrief(delegation: Delegation, bot: Bot): void {
    const instruction = [
      `[主 Bot 分派的任务：${delegation.title}]`,
      `分派 ID：${delegation.id}`,
      delegation.brief,
      '',
      '## 任务计划门禁',
      '1. 先提交 delegation_plan_submit，写清理解、输入、输出、步骤、假设、风险、范围外、验收映射和偏移标记。',
      '2. 计划未获主 Bot 批准前，不要执行实际交付、不要调用 delegation_complete。',
      '3. 提交计划后结束本轮，不要调用 wait_agent 等批准；批准/退回会作为新消息唤醒你。',
      '4. 发现需求偏移时写入 driftFlags/questions，由主 Bot 处理。',
      '',
      '## 交付要求',
      '- 在独立会话中完成，不要直接给项目用户发消息。',
      '- 完成后必须调用 delegation_complete，提交 summary 与产出文件（artifacts），status 取 done 或 failed。',
      '- 需要决策或缺少信息时，在 summary 里说明，不要把半成品当结论。',
      ...(delegation.acceptance !== undefined && delegation.acceptance.length > 0
        ? ['## 验收标准', ...delegation.acceptance.map(item => `- ${item}`), '完成后主 Bot 会对照这些标准验收；验收不通过会返工。']
        : []),
    ].join('\n')
    const delivered = this.orchestrator.deliverSessionMessage(delegation.childSessionId, instruction, 'ea-delegation', {
      delegationId: delegation.id,
      parentSessionId: delegation.parentSessionId,
      botId: bot.id,
    })
    if (!delivered) this.log('delegation brief not delivered', delegation.id, delegation.childSessionId)
  }

  private async recordReviewState(
    delegation: Delegation,
    reviewState: 'accepted' | 'rework' | 'escalated',
    summary: string,
  ): Promise<void> {
    const bot = this.store.getBot(delegation.botId)
    await this.orchestrator.recordSessionHandoff(delegation.parentSessionId, {
      id: `${delegation.id}-delivered`,
      kind: 'delivered',
      toBotId: delegation.botId,
      agentName: bot?.name ?? delegation.botId,
      agentRole: bot?.role,
      title: delegation.title,
      summary: summary || (reviewState === 'accepted' ? '验收通过' : reviewState === 'rework' ? '已退回返工' : '需要人工决定'),
      status: delegation.status === 'done' ? 'done' : 'running',
      childSessionId: delegation.childSessionId,
      delegationId: delegation.id,
      reviewState,
      artifacts: [...(delegation.artifacts ?? [])],
    })
  }

  private queueCompletion(delegation: Delegation, text: string): void {
    const key = `${delegation.id}:${delegation.updatedAt}`
    if (this.completionNotified.has(key)) return
    this.completionNotified.add(key)
    const current = this.completionQueue.get(delegation.parentSessionId) ?? { texts: [] }
    current.texts.push({ delegationId: delegation.id, key, text })
    if (current.timer === undefined) {
      current.timer = setTimeout(() => {
        this.flushCompletion(delegation.parentSessionId)
      }, 3_000)
    }
    this.completionQueue.set(delegation.parentSessionId, current)
  }

  private flushCompletion(parentSessionId: string): void {
    const current = this.completionQueue.get(parentSessionId)
    this.completionQueue.delete(parentSessionId)
    if (current === undefined) return
    const texts = current.texts.map(item => item.text)
    if (texts.length === 0) return
    const ids = new Set(current.texts.map(item => item.delegationId))
    const active = this.store.listDelegations({ parentSessionId })
      .filter(item => ids.has(item.id) && (item.status === 'planning' || item.status === 'running'))
    const rows = current.texts.flatMap(item => {
      const delegation = this.store.getDelegation(item.delegationId)
      return delegation === undefined ? [] : [delegation]
    })
    const statusText = (item: Delegation): string => item.status === 'review' ? '待验收' : item.status === 'failed' ? '失败' : item.status === 'cancelled' ? '已取消' : item.status === 'done' ? '完成' : item.status === 'planning' ? '待计划' : '进行中'
    const summary = rows.map(item => '- ' + statusText(item) + '：' + item.title + (item.summary === undefined || item.summary === '' ? '' : ' — ' + item.summary.split('\n')[0]!.slice(0, 160)) + '（产物 ' + item.artifacts.length + '）').join('\n')
    const header = active.length === 0
      ? '[并行任务汇总] 本轮 ' + texts.length + ' 个委派已结束。'
      : '[并行任务汇总] ' + texts.length + ' 个委派回报，仍有 ' + active.length + ' 个进行中：' + active.map(item => item.title).join('、')
    try {
      const delivered = this.orchestrator.deliverSessionMessage(parentSessionId, header + '\n' + summary + '\n\n' + texts.join('\n\n---\n\n'), 'ea-delegation-result', {}, true)
      if (!delivered) this.log('batched delegation result not delivered', parentSessionId)
    } catch (error) {
      this.log('batched delegation result delivery failed', parentSessionId, error)
    }
  }

  private notifyParent(delegation: Delegation, text: string, wake = false): void {
    try {
      const delivered = this.orchestrator.deliverSessionMessage(
        delegation.parentSessionId,
        text,
        'ea-delegation-review',
        { delegationId: delegation.id, childSessionId: delegation.childSessionId },
        wake,
      )
      if (!delivered) this.log('delegation review notice not delivered', delegation.id)
    } catch (error) {
      this.log('delegation review notice failed', delegation.id, error)
    }
  }

  private async publishResult(delegation: Delegation, status: 'done' | 'failed', summary: string, artifacts: readonly DelegationArtifact[] | undefined): Promise<void> {
    if (status === 'done' && delegation.audience !== 'internal') {
      // Present after the parent settles its final reply; presenting on the
      // worker completion turn puts files before the parent's acceptance text.
      void this.orchestrator.whenSessionIdle(delegation.parentSessionId).then(async (watched) => {
        if (!watched) return
        try {
          await this.orchestrator.presentArtifacts?.(delegation.parentSessionId, artifacts ?? [])
        } catch (error) {
          this.log('native deliverable bridge failed', delegation.id, error)
        }
      })
    }
    await this.orchestrator.recordSessionHandoff(delegation.parentSessionId, {
      id: `${delegation.id}-delivered`,
      kind: 'delivered',
      toBotId: delegation.botId,
      agentName: this.store.getBot(delegation.botId)?.name ?? delegation.botId,
      title: delegation.title,
      summary,
      status,
      childSessionId: delegation.childSessionId,
      delegationId: delegation.id,
      ...(delegation.reviewState === undefined ? {} : { reviewState: delegation.reviewState }),
      artifacts: [...(artifacts ?? [])],
    })
    const reworkContext = (delegation.reworkCount ?? 0) > 0
      ? '\n这是返工后的新结果：不要机械复用上一轮的验证标准；先判断是否出现新的并发问题、回归风险或新的验收点，再决定复验、接受或继续返工。'
      : ''
    const notice = status === 'done'
      ? `[子 Bot 完成：${delegation.title}]\n${summary}\n产物：${(artifacts ?? []).map(item => item.path ?? item.name).join('、') || '无'}${reworkContext}\n先调用 management_snapshot 查看任务、结果信号、限制、风险和 Worker 负载，再自行判断：接受、返工、派验证、拆任务或升级。低风险简单结果可以直接接受；需要时用 record_management_decision 记录判断。多个结果不要逐条打扰；先用 reporting_digest 合并素材，再按汇报偏好决定一次说哪些。决定告知用户后，用 mark_results_reported 标记已汇报。最后给用户简洁结果。`
      : `[子 Bot 未完成：${delegation.title}]\n${summary}\n先调用 management_snapshot 查看上下文，再判断是返工、换人、补验证还是升级；不要只转述错误。`
    const reviewNotice = '[子 Bot 已交付待验收：' + delegation.title + ']\n' + summary + '\n请用 delegation_review 验收。'
    this.queueCompletion(delegation, delegation.status === 'review' ? reviewNotice : notice)
  }

  private async monitor(delegationId: string, childSessionId: string, generation: number): Promise<void> {
    try {
      // The approval/follow-up message is delivered just before this monitor
      // starts. Give the child a short window to open its next turn; otherwise
      // whenIdle can observe the previous idle turn and fail a healthy child.
      await new Promise(resolve => setTimeout(resolve, 2_000))
      // whenIdle follows both the running turn and any work queued behind it,
      // so watching right after the brief is delivered is safe.
      const watched = await this.orchestrator.whenSessionIdle(childSessionId)
      if (!watched) return
    } catch (error) {
      this.log('delegation monitor failed', delegationId, error)
      return
    }
    if ((this.generations.get(delegationId) ?? 0) !== generation) return
    const delegation = this.store.getDelegation(delegationId)
    if (delegation === undefined) return
    if (delegation.status === 'planning') {
      if (this.store.getDelegationPlan(delegationId) !== undefined) return
      const reason = '子 Bot 在计划阶段结束，但没有提交任务计划。请重新派发或恢复子会话。'
      const failed = this.store.updateDelegation(delegationId, { status: 'failed', error: '没有调用 delegation_plan_submit', summary: reason }) ?? delegation
      this.notifyParent(failed, '[分派失败：' + failed.title + '] ' + reason, true)
      return
    }
    if (delegation.status !== 'running') return
    const reason = '执行会话已结束，但没有提交完成报告。可打开子会话检查产出后重试。'
    const updated = this.store.updateDelegation(delegationId, {
      status: 'failed',
      error: '子 Bot 结束前没有调用 delegation_complete',
      summary: reason,
    }) ?? delegation
    try {
      await this.publishResult(updated, 'failed', reason, [])
    } catch (error) {
      this.log('delegation monitor delivery failed', delegationId, error)
    }
  }

  private bump(id: string): number {
    const next = (this.generations.get(id) ?? 0) + 1
    this.generations.set(id, next)
    return next
  }
}
