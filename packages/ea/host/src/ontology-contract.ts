/**
 * Structural contract between the Host and the ontology runtime module.
 * The ontology implementation lives in src/ontology and is wired at boot when
 * available; this file keeps the Host compilable while that module evolves.
 */
import type { AuditEvent, OntologyDomainSummary, RiskLevel } from '@ea/shared';

export interface OntologyActor {
  botId?: string;
  botRole?: string;
  projectId?: string;
}

export interface OntologyExecuteInput {
  domainId: string;
  action: string;
  params: Record<string, unknown>;
  actor: OntologyActor;
  approvalGranted?: boolean;
}

export interface OntologyDecision {
  decision: 'allow' | 'require_approval' | 'deny';
  risk: RiskLevel;
  reason?: string;
}

export interface OntologyExecuteResult {
  ok: boolean;
  decision: OntologyDecision;
  approvalRequired?: boolean;
  result?: unknown;
  receipt?: Record<string, unknown>;
  error?: string;
}

export interface OntologyRuntimeLike {
  listDomains(): Promise<OntologyDomainSummary[]>;
  getSchema(domainId: string): Promise<Record<string, unknown>>;
  validate(domainId: string, schema?: Record<string, unknown>): Promise<{ ok: boolean; errors: string[] }>;
  publish(domainId: string, schema?: Record<string, unknown>): Promise<{ ok: boolean; version: number; errors?: string[] }>;
  search(domainId: string, type: string, query: string, limit?: number): Promise<unknown[]>;
  get(domainId: string, type: string, id: string): Promise<unknown | undefined>;
  execute(input: OntologyExecuteInput): Promise<OntologyExecuteResult>;
}

export type OntologyAuditInput = Omit<AuditEvent, 'id' | 'at'> & { at?: string; id?: string };
