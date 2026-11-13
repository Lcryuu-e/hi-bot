/**
 * Project intent gate.
 *
 * Small jobs go to `bot_dispatch`; project-scale work must pass through an
 * explicit proposal so the user confirms before a project exists. The proposal
 * is session-owned and single-use, which makes the confirmation auditable and
 * prevents a project from appearing without a recorded intent.
 * @module @deepseek-ai/dsh-ea-host/project-proposals
 */
import type { ProjectProposal } from '@ea/shared'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'

/** Failure with a stable code the tool layer can return. */
export class ProjectProposalError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'ProjectProposalError'
  }
}

/** Options for the gate. */
export interface ProjectProposalOptions {
  store: EnterpriseStore
  log?: (...args: unknown[]) => void
}

/**
 * Create and consume project proposals.
 */
export class ProjectProposalService {
  private readonly store: EnterpriseStore
  private readonly log: (...args: unknown[]) => void

  constructor(options: ProjectProposalOptions) {
    this.store = options.store
    this.log = options.log ?? (() => {})
  }

  /**
   * Record a project the lead wants to create.
   * @param input - owning Session and proposed project fields.
   * @returns the pending proposal.
   */
  propose(input: {
    sessionId: string
    name: string
    goal: string
    scope?: string
    successCriteria?: readonly string[]
    memberBotIds?: readonly string[]
  }): ProjectProposal {
    const name = input.name.trim()
    const goal = input.goal.trim()
    if (name === '' || goal === '') {
      throw new ProjectProposalError('E_INPUT', '项目名称与目标不能为空。')
    }
    const now = nowIso()
    const proposal: ProjectProposal = {
      id: makeId('prop'),
      sessionId: input.sessionId,
      name,
      goal,
      scope: input.scope ?? '',
      successCriteria: [...(input.successCriteria ?? [])],
      memberBotIds: [...(input.memberBotIds ?? [])],
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    }
    return this.store.setProposal(proposal)
  }

  /**
   * Accept one pending proposal owned by the calling Session.
   * @param sessionId - Session asking to create the project.
   * @param proposalId - proposal returned by {@link propose}.
   * @returns the accepted proposal.
   */
  consume(sessionId: string, proposalId: string): ProjectProposal {
    const proposal = this.store.getProposal(proposalId)
    if (proposal === undefined) {
      throw new ProjectProposalError('E_PROPOSAL_NOT_FOUND', '找不到该立项建议；请先调用 project_propose。')
    }
    if (proposal.sessionId !== sessionId) {
      throw new ProjectProposalError('E_PROPOSAL_SCOPE', '这个立项建议不属于当前会话。')
    }
    if (proposal.status !== 'pending') {
      this.log('project proposal reused', proposalId, proposal.status)
      throw new ProjectProposalError('E_PROPOSAL_USED', '该立项建议已被处理，不能重复使用。')
    }
    const updated: ProjectProposal = { ...proposal, status: 'accepted', updatedAt: nowIso() }
    this.store.setProposal(updated)
    return updated
  }

  /**
   * Decline one pending proposal owned by the calling Session.
   * @param sessionId - Session declining it.
   * @param proposalId - proposal identity.
   * @returns the declined proposal, when found and owned.
   */
  decline(sessionId: string, proposalId: string): ProjectProposal | undefined {
    const proposal = this.store.getProposal(proposalId)
    if (proposal === undefined || proposal.sessionId !== sessionId) return undefined
    const updated: ProjectProposal = { ...proposal, status: 'declined', updatedAt: nowIso() }
    return this.store.setProposal(updated)
  }

  /**
   * Proposals created by one Session, newest first.
   * @param sessionId - owning Session.
   * @returns proposals.
   */
  list(sessionId: string): ProjectProposal[] {
    return this.store.listProposals({ sessionId }).sort((left, right) => right.createdAt.localeCompare(left.createdAt))
  }
}
