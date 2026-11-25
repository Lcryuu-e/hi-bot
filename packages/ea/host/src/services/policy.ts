/**
 * Effective tool and approval policy for one Bot.
 *
 * The role floor ships with the product and cannot be lifted by a Bot: a lead
 * never gets shell/file tools and a worker never gets project-level authority.
 * A Bot may add denials or constrain itself to an allowlist.
 */
import {
  LEAD_DENIED_TOOLS,
  LEAD_ROUTER_TOOLS,
  WORKER_DENIED_TOOLS,
  type Bot,
  type BotKind,
  type RiskLevel,
  type WorkspaceDefaults,
} from '@ea/shared'

/** Effective restriction handed to `tools.restrict` for one agent. */
export interface EffectiveToolPolicy {
  allow?: string[]
  deny: string[]
}

/**
 * System floor for a Bot role.
 * @param kind - lead or worker.
 * @returns the tool names the role may never call.
 */
export function toolPolicyFloor(kind: BotKind): readonly string[] {
  return kind === 'lead' ? LEAD_DENIED_TOOLS : WORKER_DENIED_TOOLS
}

/**
 * Merge the role floor with the Bot's own policy.
 * @param bot - the Bot whose Session is starting.
 * @returns the deny list and, when the Bot named one, the allowlist.
 */
export function resolveToolPolicy(bot: Bot, projectScoped = false): EffectiveToolPolicy {
  const deny = new Set<string>([...toolPolicyFloor(bot.kind), ...bot.toolPolicy.deny])
  if (projectScoped && bot.kind === 'lead') {
    for (const name of ['bot_dispatch', 'bot_delegations', 'bot_delegation_cancel', 'delegation_revise', 'delegation_review']) {
      deny.add(name)
    }
  }
  const requested = bot.toolPolicy.allow
  if (bot.kind === 'lead') {
    // A Router is a fixed role, not a generalist Bot. Keep only the router
    // surface even when a Bot policy names a broader allowlist.
    const allowed = new Set<string>(LEAD_ROUTER_TOOLS)
    const narrowed = Array.isArray(requested) && requested.length > 0
      ? requested.filter(name => allowed.has(name) && !deny.has(name))
      : [...allowed].filter(name => !deny.has(name))
    return { allow: narrowed, deny: [...deny] }
  }
  const allow = Array.isArray(requested) && requested.length > 0
    ? requested.filter(name => !deny.has(name))
    : undefined
  return allow === undefined ? { deny: [...deny] } : { allow, deny: [...deny] }
}

/**
 * Lowest risk that still requires human approval for this Bot.
 * @param bot - the Bot acting.
 * @param defaults - workspace defaults (`inherit` reads the workspace threshold).
 * @returns the risk floor; `deny` policy rules always win over it.
 */
export function approvalFloor(bot: Bot, defaults: Pick<WorkspaceDefaults, 'approval'>): RiskLevel {
  if (bot.approvalPolicy === 'strict') return 'low'
  if (bot.approvalPolicy === 'auto') return 'high'
  return defaults.approval.minRiskForApproval
}
