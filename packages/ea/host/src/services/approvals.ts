import {
  ApprovalSchema,
  type Approval,
  type ApprovalDecision,
  type RiskLevel,
} from '@ea/shared'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'
import type { AuditService } from './memory.ts'

export interface ApprovalServiceOptions {
  store: EnterpriseStore
  audit: AuditService
  /** Called after a decision, so the host can resume a gated ontology action. */
  onDecided?: (approval: Approval) => void | Promise<void>
  /** Called once when a pending approval has waited too long. */
  onExpired?: (approval: Approval) => void
}

export class ApprovalService {
  private readonly store: EnterpriseStore
  private readonly audit: AuditService
  private readonly onDecided?: (approval: Approval) => void | Promise<void>
  private readonly onExpired?: (approval: Approval) => void
  private readonly expired = new Set<string>()

  constructor(options: ApprovalServiceOptions) {
    this.store = options.store
    this.audit = options.audit
    this.onDecided = options.onDecided
    this.onExpired = options.onExpired
  }

  /**
   * Escalate approvals nobody decided, whether or not the inbox is open.
   * @param now - current time, injectable for tests.
   */
  sweepExpired(now = Date.now()): void {
    const timeoutMs = 10 * 60_000
    for (const approval of this.store.listApprovals()) {
      if (approval.status !== 'pending') continue
      if (this.expired.has(approval.id)) continue
      if (now - Date.parse(approval.createdAt) < timeoutMs) continue
      this.expired.add(approval.id)
      try { this.onExpired?.(approval) } catch { /* escalation is best-effort */ }
    }
  }

  list(filter: { projectId?: string; status?: string } = {}): Approval[] {
    // A pending approval that no one decides must not sit forever: surface it
    // once as an escalation instead of pretending the task is still working.
    const timeoutMs = 10 * 60_000
    for (const approval of this.store.listApprovals()) {
      if (approval.status !== 'pending') continue
      if (this.expired.has(approval.id)) continue
      if (Date.now() - Date.parse(approval.createdAt) < timeoutMs) continue
      this.expired.add(approval.id)
      try { this.onExpired?.(approval) } catch { /* escalation is best-effort */ }
    }
    return this.store
      .listApprovals()
      .filter(approval => (filter.projectId ? approval.projectId === filter.projectId : true))
      .filter(approval => (filter.status ? approval.status === filter.status : true))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  get(id: string): Approval | undefined {
    return this.store.getApproval(id)
  }

  create(input: {
    projectId?: string
    taskId?: string
    botId?: string
    action: string
    risk?: RiskLevel
    payload?: Record<string, unknown>
    reason?: string
  }): Approval {
    const now = nowIso()
    const approval = ApprovalSchema.parse({
      id: makeId('appr'),
      projectId: input.projectId,
      taskId: input.taskId,
      botId: input.botId,
      action: input.action,
      risk: input.risk ?? 'medium',
      payload: input.payload ?? {},
      reason: input.reason ?? '',
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    })
    this.store.createApproval(approval)
    this.audit.append({
      actorType: 'bot',
      actorId: input.botId,
      projectId: input.projectId,
      taskId: input.taskId,
      action: 'approval.request',
      decision: 'require_approval',
      risk: approval.risk,
      result: approval.action,
    })
    return approval
  }

  async decide(id: string, decision: ApprovalDecision): Promise<Approval> {
    const existing = this.store.getApproval(id)
    if (!existing) throw new Error(`Unknown approval: ${id}`)
    if (existing.status !== 'pending') throw new Error(`Approval is already ${existing.status}`)
    const next = this.store.updateApproval(id, {
      status: decision.decision,
      decidedBy: decision.decidedBy,
      decidedAt: nowIso(),
      comment: decision.comment,
    })
    if (!next) throw new Error('Approval update failed')
    this.audit.append({
      actorType: 'user',
      actorId: decision.decidedBy,
      projectId: next.projectId,
      taskId: next.taskId,
      action: 'approval.decide',
      decision: decision.decision === 'approved' ? 'allow' : 'deny',
      risk: next.risk,
      result: decision.comment,
    })
    await this.onDecided?.(next)
    return next
  }
}
