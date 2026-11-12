/**
 * Mock connector: the only connector M1 supports.
 *
 * read   → instance search (project-filtered when the action is project-scoped)
 * create → validate required object properties, append a JSONL instance
 * update → merge declared property params (plus the action's static `apply` patch)
 * delete → soft-delete (tombstone) so receipts stay auditable
 *
 * Every execution exposes a `verify()` read-back so the runtime can stamp the
 * receipt with `verified: true|false`.
 */
import { createInstanceId, toInstanceView, type OntologyInstanceStore } from './instances.ts';
import type {
  OntologyActionDef,
  OntologyActor,
  OntologyInstanceRecord,
  OntologyInstanceView,
  OntologyObjectDef,
  OntologySchemaBundle,
} from './types.ts';

export type ConnectorErrorCode = 'NOT_FOUND' | 'INVALID_PARAMS' | 'CROSS_PROJECT' | 'EXECUTION_FAILED';

export class ConnectorError extends Error {
  readonly code: ConnectorErrorCode;

  constructor(code: ConnectorErrorCode, message: string) {
    super(message);
    this.name = 'ConnectorError';
    this.code = code;
  }
}

export interface ConnectorContext {
  domainId: string;
  schema: OntologySchemaBundle;
  action: OntologyActionDef;
  object: OntologyObjectDef;
  params: Record<string, unknown>;
  actor: OntologyActor;
  /** Effective project for project-scoped actions (resolved by the policy layer). */
  projectId?: string;
  store: OntologyInstanceStore;
  now?: () => Date;
}

export interface ConnectorExecution {
  result: unknown;
  instanceId?: string;
  projectId?: string;
  /** Simple read-back verification of the write/read. */
  verify: () => boolean;
}

function jsonEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function recordProject(record: OntologyInstanceRecord): string | undefined {
  return record.projectId;
}

function assertProjectAccess(record: OntologyInstanceRecord, ctx: ConnectorContext): void {
  if (!ctx.action.projectScoped) return;
  if (recordProject(record) !== ctx.projectId) {
    throw new ConnectorError(
      'CROSS_PROJECT',
      `cross-project access denied: ${record.type} ${record.id} belongs to project ${JSON.stringify(recordProject(record))}, not ${JSON.stringify(ctx.projectId)}`,
    );
  }
}

function readLimit(params: Record<string, unknown>): number | undefined {
  const limit = params.limit;
  return typeof limit === 'number' && Number.isFinite(limit) ? limit : undefined;
}

function executeRead(ctx: ConnectorContext): ConnectorExecution {
  const { action, params, store } = ctx;
  const query = typeof params.query === 'string' ? params.query : '';
  const projectId = action.projectScoped ? ctx.projectId : undefined;
  const records = store.search(action.object, query, readLimit(params), projectId);
  const items = records.map(toInstanceView);
  const result = {
    type: action.object,
    items,
    count: items.length,
    ...(projectId !== undefined ? { projectId } : {}),
  };
  return {
    result,
    projectId,
    verify: () => {
      const reread = store.search(action.object, query, readLimit(params), projectId);
      if (reread.length !== items.length) return false;
      return reread.every((record) => (projectId === undefined ? true : record.projectId === projectId));
    },
  };
}

function buildCreateData(ctx: ConnectorContext): Record<string, unknown> {
  const { action, object, params } = ctx;
  const data: Record<string, unknown> = {};
  for (const property of object.properties) {
    if (params[property.name] !== undefined) data[property.name] = params[property.name];
  }
  for (const [key, value] of Object.entries(action.apply ?? {})) data[key] = value;
  for (const property of object.properties) {
    if (property.required && data[property.name] === undefined) {
      throw new ConnectorError('INVALID_PARAMS', `missing required ${object.id} property "${property.name}"`);
    }
  }
  return data;
}

function executeCreate(ctx: ConnectorContext): ConnectorExecution {
  const { action, params, store } = ctx;
  const data = buildCreateData(ctx);
  const requestedId = typeof params.id === 'string' && params.id.length > 0 ? params.id : undefined;
  const id = requestedId ?? createInstanceId(action.object);
  const now = (ctx.now?.() ?? new Date()).toISOString();
  const record: OntologyInstanceRecord = {
    id,
    type: action.object,
    ...(ctx.projectId !== undefined ? { projectId: ctx.projectId } : {}),
    data,
    createdAt: now,
    updatedAt: now,
  };
  if (store.find(action.object, id)) {
    throw new ConnectorError('INVALID_PARAMS', `instance already exists: ${action.object} ${id}`);
  }
  store.insert(record);
  return {
    result: toInstanceView(record),
    instanceId: id,
    ...(ctx.projectId !== undefined ? { projectId: ctx.projectId } : {}),
    verify: () => {
      const found = store.find(action.object, id);
      if (!found) return false;
      if (ctx.projectId !== undefined && found.projectId !== ctx.projectId) return false;
      return Object.entries(data).every(([key, value]) => jsonEqual(found.data[key], value));
    },
  };
}

function executeUpdate(ctx: ConnectorContext): ConnectorExecution {
  const { action, object, params, store } = ctx;
  const id = typeof params.id === 'string' ? params.id : '';
  if (id === '') throw new ConnectorError('INVALID_PARAMS', 'update action requires an instance id');
  const patch: Record<string, unknown> = {};
  for (const property of object.properties) {
    if (params[property.name] !== undefined) patch[property.name] = params[property.name];
  }
  for (const [key, value] of Object.entries(action.apply ?? {})) patch[key] = value;
  if (Object.keys(patch).length === 0) {
    throw new ConnectorError('INVALID_PARAMS', `update action ${action.id} produced no properties to update`);
  }
  const existing = store.find(action.object, id);
  if (!existing) throw new ConnectorError('NOT_FOUND', `${action.object} not found: ${id}`);
  assertProjectAccess(existing, ctx);
  const updated = store.update(action.object, id, patch);
  if (!updated) throw new ConnectorError('NOT_FOUND', `${action.object} not found: ${id}`);
  return {
    result: toInstanceView(updated),
    instanceId: id,
    ...(ctx.projectId !== undefined ? { projectId: ctx.projectId } : {}),
    verify: () => {
      const found = store.find(action.object, id);
      if (!found) return false;
      return Object.entries(patch).every(([key, value]) => jsonEqual(found.data[key], value));
    },
  };
}

function executeDelete(ctx: ConnectorContext): ConnectorExecution {
  const { action, params, store } = ctx;
  const id = typeof params.id === 'string' ? params.id : '';
  if (id === '') throw new ConnectorError('INVALID_PARAMS', 'delete action requires an instance id');
  const existing = store.find(action.object, id);
  if (!existing) throw new ConnectorError('NOT_FOUND', `${action.object} not found: ${id}`);
  assertProjectAccess(existing, ctx);
  const deleted = store.softDelete(action.object, id);
  if (!deleted) throw new ConnectorError('NOT_FOUND', `${action.object} not found: ${id}`);
  const result: OntologyInstanceView = { id, type: action.object, deleted: true };
  return {
    result,
    instanceId: id,
    ...(ctx.projectId !== undefined ? { projectId: ctx.projectId } : {}),
    verify: () => store.find(action.object, id) === undefined,
  };
}

/** Execute one M1 mock-connector action. Throws ConnectorError for expected failures. */
export function executeMockConnector(ctx: ConnectorContext): ConnectorExecution {
  switch (ctx.action.kind) {
    case 'read':
      return executeRead(ctx);
    case 'create':
      return executeCreate(ctx);
    case 'update':
      return executeUpdate(ctx);
    case 'delete':
      return executeDelete(ctx);
    default: {
      const exhaustive: never = ctx.action.kind;
      throw new ConnectorError('EXECUTION_FAILED', `unsupported action kind: ${String(exhaustive)}`);
    }
  }
}
