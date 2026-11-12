/**
 * Policy engine.
 *
 * Decision layers (all must pass):
 * 1. Built-in project-scope invariant — project-scoped actions require an actor
 *    bound to a project and may never target another project.
 * 2. Built-in risk invariant — high/critical actions are denied unless the
 *    actor is the project lead, even if policies.yaml is edited.
 * 3. YAML rules — matched rules aggregate by deny > require_approval > allow;
 *    no match falls back to `defaultDecision` (deny).
 */
import { riskRank } from './schema.ts';
import type {
  OntologyActionDef,
  OntologyActor,
  OntologyPolicyDecision,
  OntologyPolicyRule,
  OntologySchemaBundle,
} from './types.ts';

export interface PolicyEvaluation {
  decision: OntologyPolicyDecision;
  reason: string;
  matchedRuleIds: string[];
  scopeViolation?: boolean;
}

const DEFAULT_ROLE = 'worker';

const DECISION_PRIORITY: Record<OntologyPolicyDecision, number> = {
  deny: 3,
  require_approval: 2,
  allow: 1,
};

export function actorRole(actor: OntologyActor | undefined): string {
  const role = actor?.botRole?.trim();
  return role && role.length > 0 ? role : DEFAULT_ROLE;
}

/**
 * Resolve the project an action executes in. Returns an error string when the
 * action would cross project boundaries.
 */
export function resolveActionProject(
  action: OntologyActionDef,
  actor: OntologyActor | undefined,
  requestedProjectId: string | undefined,
): { projectId?: string; error?: string } {
  if (!action.projectScoped) return {};
  const actorProjectId = actor?.projectId;
  if (!actorProjectId) {
    return { error: `project scope required: actor is not bound to a project (action ${action.id})` };
  }
  if (requestedProjectId !== undefined && requestedProjectId !== actorProjectId) {
    return {
      error: `cross-project action denied: actor project ${JSON.stringify(actorProjectId)} does not match requested project ${JSON.stringify(requestedProjectId)}`,
    };
  }
  return { projectId: actorProjectId };
}

function matchesRule(rule: OntologyPolicyRule, action: OntologyActionDef, role: string): boolean {
  if (rule.actions && !rule.actions.some((pattern) => pattern === '*' || pattern === action.id)) return false;
  if (rule.kinds && !rule.kinds.includes(action.kind)) return false;
  if (rule.risks && !rule.risks.includes(action.risk)) return false;
  if (rule.riskAtLeast && !(riskRank(action.risk) >= riskRank(rule.riskAtLeast))) return false;
  if (rule.roles && !rule.roles.includes(role)) return false;
  if (rule.rolesExclude && rule.rolesExclude.includes(role)) return false;
  return true;
}

export function evaluatePolicy(
  schema: OntologySchemaBundle,
  action: OntologyActionDef,
  actor: OntologyActor | undefined,
  requestedProjectId: string | undefined,
): PolicyEvaluation {
  // Layer 1: hard project-scope invariant.
  const scope = resolveActionProject(action, actor, requestedProjectId);
  if (scope.error) {
    return { decision: 'deny', reason: scope.error, matchedRuleIds: ['builtin:project-scope'], scopeViolation: true };
  }

  // Layer 2: hard high-risk role invariant.
  const role = actorRole(actor);
  if (riskRank(action.risk) >= riskRank('high') && role !== 'lead') {
    return {
      decision: 'deny',
      reason: `high-risk action "${action.id}" requires the lead role (actor role: ${role})`,
      matchedRuleIds: ['builtin:high-risk-role'],
    };
  }

  // Layer 3: YAML policy rules.
  const matched = schema.policies.rules.filter((rule) => matchesRule(rule, action, role));
  if (matched.length === 0) {
    const fallback = schema.policies.defaultDecision;
    return { decision: fallback, reason: `default policy: ${fallback}`, matchedRuleIds: ['default'] };
  }

  let winner: OntologyPolicyRule | undefined;
  for (const rule of matched) {
    if (!winner || DECISION_PRIORITY[rule.decision] > DECISION_PRIORITY[winner.decision]) winner = rule;
  }
  if (!winner) {
    return { decision: schema.policies.defaultDecision, reason: `default policy: ${schema.policies.defaultDecision}`, matchedRuleIds: ['default'] };
  }
  const samePriority = matched.filter((rule) => rule.decision === winner?.decision).map((rule) => rule.id);
  const reason = winner.reason ?? winner.description ?? `policy rule ${winner.id}: ${winner.decision}`;
  return { decision: winner.decision, reason, matchedRuleIds: samePriority };
}
