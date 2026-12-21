/**
 * Typed client for the enterprise host API (`/enterprise/api/**`).
 *
 * Everything goes through `request()`, which:
 * - always resolves relative to the current origin (DSH web shell),
 * - normalises the `{ code, message, details }` error envelope into `ApiError`,
 * - never throws a raw `TypeError` for offline hosts.
 */
import type {
  Approval,
  ApprovalDecision,
  ApprovalStatus,
  AuditEvent,
  Bot,
  BotCreate,
  BotLibraryFile,
  BotRoutine,
  BotPatch,
  BotSkill,
  BotSkillSource,
  Feedback,
  FeedItem,
  MemoryCreate,
  MemoryEntry,
  MessageReceipt,
  BackupInfo,
  BusinessFlow,
  BusinessFlowCreate,
  BusinessFlowUpdate,
  ConfigBundle,
  ConfigImportReport,
  Attention,
  CalendarEvent,
  Delegation,
  DelegationDecision,
  DelegationIntent,
  DelegationPlan,
  ResultEnvelope,
  ImBinding,
  OntologyDomainSummary,
  OntologyInstanceImportRecord,
  OntologyInstanceImportResult,
  WorkspaceDefaults,
  WorkspaceDefaultsPatch,
  Project,
  ProjectCreate,
  ProjectExecutionPlan,
  ProjectMessage,
  ProjectPlanPatch,
  ProjectPatch,
  Task,
  TaskCreate,
  TaskInterrupt,
  TaskPatch,
  TaskDecision,
  TaskExecutionPlan,
  TaskPlanReview,
  TaskReviewDecision,
  TaskRevise,
  TaskSteer,
  Trigger,
  TriggerCreate,
  UserMessageCreate,
} from '@ea/shared'

export const API_BASE = '/enterprise'

/** One recent external-IM delivery outcome. */
export interface ImDeliveryRecord {
  key: string
  title: string
  delivered: boolean
  reason?: string
  sentFiles: number
  attempts: number
  at: string
  channel?: string
}

/** Authenticated same-origin URL for a recorded task/delegation artifact. */
export function artifactUrl(path: string): string {
  return `${API_BASE}/api/artifacts/file?path=${encodeURIComponent(path)}`
}

/** Open a recorded artifact only after the file route confirms it exists. */
export async function openArtifactFile(path: string): Promise<void> {
  const url = artifactUrl(path)
  const response = await fetch(url)
  if (!response.ok) {
    let message = response.status === 404 ? '产物文件不存在' : '产物不可访问'
    try {
      const body = await response.json() as { message?: string }
      if (body.message) message = body.message
    } catch { /* keep the status message */ }
    window.alert(message)
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}

export interface HealthResponse {
  ok: boolean
  service: string
  version: string
  startedAt: string
  uptimeSeconds: number
}

export interface ListResponse<T> {
  items: T[]
  total?: number
  limit?: number
  offset?: number
  hasMore?: boolean
}

export interface MessagePostResponse {
  message: ProjectMessage
  receipt: MessageReceipt
}

export interface BotImportPreview {
  name: string
  kind: 'worker'
  role: string
  persona: string
  library: BotLibraryFile[]
  warnings: string[]
}

export interface BotSessionResponse {
  sessionId: string
  created?: boolean
}

export interface BotSessionListResponse {
  items: Array<{ sessionId: string; createdAt?: string; title?: string }>
}

export interface TriggerRunResponse {
  ok: boolean
  result?: unknown
}

export interface OntologyValidateResponse {
  ok: boolean
  errors: string[]
}

export interface OntologyPublishResponse {
  ok: boolean
  version: number
  errors?: string[]
}

export interface OntologySchemaResponse {
  domain: string
  version: number
  schema: Record<string, unknown>
}

export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly details?: unknown

  constructor(code: string, message: string, status = 0, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

/** A 404/405 means the host predates this route (M0 host), not that the caller broke. */
export function isMissingEndpoint(error: unknown): boolean {
  if (!isApiError(error)) return true // network / non-JSON failures degrade the same way
  return error.status === 404 || error.status === 405 || error.code === 'NOT_FOUND' || error.status === 0
}

export function errorText(error: unknown): string {
  if (isApiError(error)) {
    if (error.status === 0) return `无法连接 Host：${error.message}`
    return error.message
  }
  if (error instanceof Error) return error.message
  return String(error)
}

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

interface RequestOptions {
  query?: Record<string, string | number | boolean | undefined | null>
  signal?: AbortSignal
  timeoutMs?: number
}

function buildQuery(query: RequestOptions['query']): string {
  if (!query) return ''
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    params.set(key, String(value))
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}

async function request<T>(method: HttpMethod, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
  const controller = new AbortController()
  const timeoutMs = options.timeoutMs ?? 15000
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onAbort = () => controller.abort()
  options.signal?.addEventListener('abort', onAbort)

  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}${buildQuery(options.query)}`, {
      method,
      headers: {
        accept: 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })
  } catch (cause) {
    if (options.signal?.aborted) throw new ApiError('ABORTED', '请求已取消', 0)
    const detail = cause instanceof Error ? cause.message : String(cause)
    throw new ApiError('NETWORK_ERROR', detail || '网络请求失败', 0)
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
  }

  const text = await response.text().catch(() => '')
  let payload: unknown
  if (text.trim()) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = undefined
    }
  }

  if (!response.ok) {
    const envelope = (payload ?? {}) as { code?: string; message?: string; details?: unknown }
    const message =
      typeof envelope.message === 'string' && envelope.message
        ? envelope.message
        : `请求失败（HTTP ${response.status}）`
    throw new ApiError(
      typeof envelope.code === 'string' && envelope.code ? envelope.code : `HTTP_${response.status}`,
      message,
      response.status,
      envelope.details,
    )
  }

  return payload as T
}

const get = <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, options)
const post = <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('POST', path, body ?? {}, options)
const patch = <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('PATCH', path, body ?? {}, options)
const del = <T>(path: string, options?: RequestOptions) => request<T>('DELETE', path, undefined, options)

const enc = encodeURIComponent
const LIST_PAGE_SIZE = 1000

/**
 * Load every server page for a paginated list endpoint. A caller-supplied total
 * limit wins; otherwise the first page size is the server maximum and remaining
 * pages are read until the server reports no more rows.
 * @param path - enterprise API path.
 * @param query - endpoint filters copied onto every page request.
 * @param totalLimit - optional maximum number of rows to return.
 * @returns rows across the requested pages.
 */
async function getAllPages<T>(
  path: string,
  query: Record<string, string | number | boolean | undefined | null> = {},
  totalLimit?: number,
): Promise<T[]> {
  const rows: T[] = []
  let offset = 0
  for (;;) {
    const remaining = totalLimit === undefined ? undefined : totalLimit - rows.length
    if (remaining !== undefined && remaining <= 0) return rows
    const limit = remaining === undefined ? LIST_PAGE_SIZE : Math.min(LIST_PAGE_SIZE, remaining)
    const page = await get<ListResponse<T>>(path, { query: { ...query, limit, offset } })
    const items = Array.isArray(page.items) ? page.items : []
    rows.push(...items)
    if (page.hasMore !== true || items.length === 0) return rows
    offset += items.length
  }
}

function normalizeList<T>(value: ListResponse<T> | T[]): T[] {
  if (Array.isArray(value)) return value
  if (value && Array.isArray((value as ListResponse<T>).items)) return (value as ListResponse<T>).items
  return []
}

/* ------------------------------------------------------------------ */
/* health & ping                                                       */
/* ------------------------------------------------------------------ */

export const getHealth = () => get<HealthResponse>('/api/health', { timeoutMs: 8000 })
export const getPing = () => get<{ ok: boolean; pong: string }>('/api/ping', { timeoutMs: 8000 })

/* ------------------------------------------------------------------ */
/* bots                                                                */
/* ------------------------------------------------------------------ */

/** Latest conversation preview attached to Bot list responses only. */
export interface BotConversationPreview {
  title: string
  lastMessage?: string
  summary?: string
  lastAt: string
}

export interface BotWithConversation extends Bot {
  conversation?: BotConversationPreview
}

export const botsApi = {
  list: async () => normalizeList(await get<ListResponse<BotWithConversation>>('/api/bots')),
  get: (id: string) => get<Bot>(`/api/bots/${enc(id)}`),
  create: (input: BotCreate) => post<Bot>('/api/bots', input),
  importTemplate: () => get<{ filename: string; content: string }>('/api/bots/import/template'),
  importDesignSpec: () => get<{ filename: string; content: string }>('/api/bots/import/design-spec'),
  previewImport: (markdown: string) => post<BotImportPreview>('/api/bots/import/preview', { markdown }, { timeoutMs: 30000 }),
  importMarkdown: (markdown: string) => post<Bot>('/api/bots/import', { markdown }, { timeoutMs: 30000 }),
  patch: (id: string, input: BotPatch) => patch<Bot>(`/api/bots/${enc(id)}`, input),
  remove: (id: string) => del<{ ok: true }>(`/api/bots/${enc(id)}`),
  /** CREATE-or-reuse the personal conversation for one bot (host creates on first call). */
  openPersonalSession: (id: string) =>
    post<BotSessionResponse>(`/api/bots/${enc(id)}/session`, {}, { timeoutMs: 30000 }),
  /** List the personal sessions already created for one bot. */
  personalSessions: async (id: string) =>
    normalizeList(await get<BotSessionListResponse>(`/api/bots/${enc(id)}/sessions`)),
  /** dsh-im bots available to bind (botId + channel). */
  imBots: async () => normalizeList(await get<{ items: Array<{ botId: string; channel: string }> }>('/api/im-bots')),
  /** IM chats dsh-im already reports for this Bot's personal Session. */
  discoveredImBindings: async (id: string) =>
    normalizeList(await get<{ items: Array<{ channel: string; imBotId: string; conversationKey: string }> }>(`/api/bots/${enc(id)}/im-discovered`)),
  /** All IM bindings, used by the unified Settings › External IM page. */
  imBindingsAll: async () => normalizeList(await get<{ items: ImBinding[] }>('/api/im-bindings')),
  imDeliveries: async (limit = 20) => normalizeList(await get<{ items: ImDeliveryRecord[] }>('/api/im-deliveries', { query: { limit } })),
  /** IM chats currently bound to this Bot. */
  imBindings: async (id: string) =>
    normalizeList(await get<{ items: ImBinding[] }>(`/api/bots/${enc(id)}/im-bindings`)),
  /** Register one IM chat binding for this Bot. */
  createImBinding: (id: string, input: Omit<ImBinding, 'id' | 'createdAt' | 'updatedAt'>) =>
    post<ImBinding>(`/api/bots/${enc(id)}/im-bindings`, input),
  /** Change one IM binding. */
  updateImBinding: (bindingId: string, input: Partial<ImBinding>) =>
    patch<ImBinding>(`/api/im-bindings/${enc(bindingId)}`, input),
  /** Remove one IM binding. */
  removeImBinding: (bindingId: string) =>
    del<{ ok: true }>(`/api/im-bindings/${enc(bindingId)}`),
  /** Session→Bot links the right Sidebar uses to resolve the on-screen Bot. */
  sessionLinks: async () => {
    const response = await get<{ items: Array<{ sessionId: string; botId: string; kind: string; projectId?: string | null }> }>('/api/bots/session-links')
    return response.items
  },
  /** Read one Bot's cross-session memory overview (profile, scratch, log files). */
  memory: (id: string) =>
    get<{ botId: string; botName: string; version: number; profile: string; scratch: string; scratchUpdatedAt?: string; files: string[] }>(
      `/api/bots/${enc(id)}/memory`,
    ),
  /** Start a new topic Session for one Bot and carry the previous conclusion over. */
  newTopic: (id: string, fromSessionId: string) =>
    post<{ botId: string; sessionId: string; title: string; summary?: string }>(
      `/api/bots/${enc(id)}/sessions/new-topic`,
      { fromSessionId },
    ),
  /** Create a real routine backed by a TriggerService trigger. */
  createRoutine: (id: string, input: { title: string; type: 'cron' | 'event'; cron?: string; event?: string; prompt?: string; deliveryChannel?: string; confirmBeforeMinutes?: number; captureArtifacts?: boolean }) =>
    post<BotRoutine>(`/api/bots/${enc(id)}/routines`, input),
  /** Toggle one routine on or off. */
  updateRoutine: (id: string, routineId: string, input: { enabled: boolean }) =>
    patch<Bot>(`/api/bots/${enc(id)}/routines/${enc(routineId)}`, input),
  /** Delete a routine and its trigger. */
  deleteRoutine: (id: string, routineId: string) =>
    del<{ ok: true }>(`/api/bots/${enc(id)}/routines/${enc(routineId)}`),
}

/* ------------------------------------------------------------------ */
/* projects                                                            */
/* ------------------------------------------------------------------ */

export const projectsApi = {
  list: async () => normalizeList(await get<ListResponse<Project>>('/api/projects')),
  get: (id: string) => get<Project>(`/api/projects/${enc(id)}`),
  create: (input: ProjectCreate) => post<Project>('/api/projects', input),
  patch: (id: string, input: ProjectPatch) => patch<Project>(`/api/projects/${enc(id)}`, input),
  /** Reopen a delivered project so more work can be dispatched into it. */
  reopen: (id: string) => post<Project>(`/api/projects/${enc(id)}/reopen`, {}),
  members: async (id: string) => normalizeList(await get<ListResponse<Bot>>(`/api/projects/${enc(id)}/members`)),
  plan: (id: string) => get<ProjectExecutionPlan | null>(`/api/projects/${enc(id)}/plan`),
  patchPlan: (id: string, input: ProjectPlanPatch) => patch<ProjectExecutionPlan>(`/api/projects/${enc(id)}/plan`, input),
  approvePlan: (id: string) => post<ProjectExecutionPlan>(`/api/projects/${enc(id)}/plan/approve`, {}),
  acceptStage: (id: string, stageId: string) => post<ProjectExecutionPlan>(`/api/projects/${enc(id)}/plan/stages/${enc(stageId)}/accept`, {}),
  tasks: async (id: string) => normalizeList(await get<ListResponse<Task>>(`/api/projects/${enc(id)}/tasks`)),
  taskCreate: (id: string, input: TaskCreate) => post<Task>(`/api/projects/${enc(id)}/tasks`, input),
  feed: async (id: string, query?: { limit?: number; before?: string }) =>
    normalizeList(await get<ListResponse<FeedItem>>(`/api/projects/${enc(id)}/feed`, { query })),
  receipts: async (id: string) =>
    normalizeList(await get<ListResponse<MessageReceipt>>(`/api/projects/${enc(id)}/receipts`, { query: { limit: 100 } })),
  memory: async (id: string, query?: { limit?: number }) =>
    normalizeList(await get<ListResponse<MemoryEntry>>(`/api/projects/${enc(id)}/memory`, { query })),
  memoryCreate: (id: string, input: MemoryCreate) => post<MemoryEntry>(`/api/projects/${enc(id)}/memory`, input),
  message: (id: string, input: UserMessageCreate) =>
    post<MessagePostResponse>(`/api/projects/${enc(id)}/messages`, input, { timeoutMs: 30000 }),
  ackFeedback: (id: string, feedbackId: string) =>
    post<Feedback>(`/api/projects/${enc(id)}/feedback/${enc(feedbackId)}/ack`, {}),
  approvals: async (id: string) => normalizeList(await get<ListResponse<Approval>>(`/api/projects/${enc(id)}/approvals`)),
  /** Sessions that belong to one project, newest last, for the project tree. */
  sessions: async (id: string) => {
    const response = await get<{ items: Array<{ sessionId: string; botId: string; kind: string; taskId: string | null; createdAt: string }> }>(
      `/api/projects/${enc(id)}/sessions`,
    );
    return response.items;
  },
}

/* ------------------------------------------------------------------ */
/* tasks                                                               */
/* ------------------------------------------------------------------ */

export const tasksApi = {
  get: (id: string) => get<Task>(`/api/tasks/${enc(id)}`),
  plan: (id: string) => get<TaskExecutionPlan | null>(`/api/tasks/${enc(id)}/plan`),
  decisions: async (id: string) => normalizeList(await get<{ items: TaskDecision[] }>(`/api/tasks/${enc(id)}/decisions`)),
  usage: (id: string) => get<{ requests: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; hitRate: number; cacheWriteSupported?: boolean; totalTokens: number; sources: string[] }>(`/api/tasks/${enc(id)}/usage`),
  planReview: (id: string, input: TaskPlanReview) => post<TaskExecutionPlan>(`/api/tasks/${enc(id)}/plan-review`, input),
  patch: (id: string, input: TaskPatch) => patch<Task>(`/api/tasks/${enc(id)}`, input),
  interrupt: (id: string, input: TaskInterrupt) => post<Task>(`/api/tasks/${enc(id)}/interrupt`, input),
  steer: (id: string, input: TaskSteer) => post<{ ok: true }>(`/api/tasks/${enc(id)}/steer`, input),
  revise: (id: string, input: TaskRevise) => post<Task>(`/api/tasks/${enc(id)}/revise`, input),
  review: (id: string, input: {
    decision: TaskReviewDecision
    summary?: string
    criteria?: readonly { index: number; met: boolean; note?: string }[]
  }) => post<Task>(`/api/tasks/${enc(id)}/review`, input),
  reassign: (id: string, assigneeBotId: string) =>
    post<Task>(`/api/tasks/${enc(id)}/reassign`, { assigneeBotId }),
}

/** Aggregated single-page board payload. */
export interface BoardOverview {
  from: string
  to: string
  projects: { total: number; active: number; completed?: number }
  tasks: { current: number; completed7d: number }
  tokenTrend: Array<{ date: string; tokens: number }>
  tokenTotal: number
  tokenTotal7d?: number
  tokenTotalAll?: number
  tokenScope?: string
  timeline: Array<{
    id: string
    name: string
    status: string
    startDate: string
    endDate: string
    progress: number
    completedNodes: number
    nodeTotal: number
    lastActivityAt: string
  }>
  updatedAt: string
}

export const boardApi = {
  overview: (query?: { from?: string; to?: string }) =>
    get<BoardOverview>('/api/board', { query }),
}

export const calendarApi = {
  list: async (query: { from?: string; to?: string; projectId?: string } = {}) =>
    normalizeList(await get<{ items: CalendarEvent[] }>('/api/calendar', { query })),
}

/* ------------------------------------------------------------------ */
/* approvals                                                           */
/* ------------------------------------------------------------------ */

export const attentionApi = {
  list: async (query?: { projectId?: string; status?: Attention['status']; parentSessionId?: string }) =>
    getAllPages<Attention>('/api/attention', query),
  answer: (id: string, input: { answer: string; optionId?: string }) =>
    post<Attention>(`/api/attention/${enc(id)}/answer`, input),
  cancel: (id: string) => post<Attention>(`/api/attention/${enc(id)}/cancel`, {}),
  /** Retry delivery of an answer that was recorded but not received. */
  deliver: (id: string) => post<Attention>(`/api/attention/${enc(id)}/deliver`, {}),
}

export const resultsApi = {
  list: async (query?: { botId?: string; parentSessionId?: string }) =>
    getAllPages<ResultEnvelope>('/api/results', query),
}

export const delegationsApi = {
  list: async (query?: { parentSessionId?: string; status?: Delegation['status'] }) =>
    normalizeList(await get<{ items: Array<Delegation & { botName?: string }> }>('/api/delegations', { query })),
  get: (id: string) => get<Delegation>(`/api/delegations/${enc(id)}`),
  review: (id: string, input: { decision: 'accepted' | 'rework' | 'escalated'; summary?: string }) =>
    post<Delegation>(`/api/delegations/${enc(id)}/review`, input),
  plan: (id: string) => get<DelegationPlan | null>(`/api/delegations/${enc(id)}/plan`),
  planReview: (id: string, input: { decision: 'approved' | 'rejected'; feedback?: string }) =>
    post<DelegationPlan>(`/api/delegations/${enc(id)}/plan-review`, input),
  updateIntent: (id: string, input: Partial<DelegationIntent>) =>
    patch<Delegation>(`/api/delegations/${enc(id)}/intent`, input),
  decisions: async (id: string) =>
    normalizeList(await get<{ items: DelegationDecision[] }>(`/api/delegations/${enc(id)}/decisions`)),
  timeline: async (parentSessionId: string) =>
    normalizeList(await get<{ items: Array<{ at: string; delegationId: string; title: string; kind: string; label: string }> }>('/api/delegations/timeline', { query: { parentSessionId } })),
}

/** Preview returned before importing a GitHub skill directory. */
export interface GithubSkillPreview {
  previewId: string
  expiresAt: number
  skill: {
    name: string
    description: string
    content: string
    enabled: boolean
    modelInvocable: boolean
    userInvocable: boolean
  }
  files: { path: string; size: number; kind: 'markdown' | 'text' | 'binary' }[]
  source: BotSkillSource
  warnings: string[]
}

export const skillsApi = {
  previewGithub: (url: string) => post<GithubSkillPreview>('/api/skills/github/preview', { url }, { timeoutMs: 60000 }),
  previewLocal: (path: string) => post<GithubSkillPreview>('/api/skills/local/preview', { path }, { timeoutMs: 60000 }),
  importGithub: (botId: string, previewId: string) => post<Bot>('/api/skills/github/import', { botId, previewId }, { timeoutMs: 60000 }),
  importLocal: (botId: string, previewId: string) => post<Bot>('/api/skills/local/import', { botId, previewId }, { timeoutMs: 60000 }),
}

export const approvalsApi = {
  list: async (query?: { projectId?: string; status?: ApprovalStatus }) =>
    normalizeList(await get<ListResponse<Approval>>('/api/approvals', { query })),
  get: (id: string) => get<Approval>(`/api/approvals/${enc(id)}`),
  decide: (id: string, input: ApprovalDecision) => post<Approval>(`/api/approvals/${enc(id)}/decide`, input),
}

/* ------------------------------------------------------------------ */
/* ontology                                                            */
/* ------------------------------------------------------------------ */

export const ontologyApi = {
  list: async () => normalizeList(await get<ListResponse<OntologyDomainSummary>>('/api/ontology')),
  get: (domain: string) => get<OntologySchemaResponse>(`/api/ontology/${enc(domain)}`),
  validate: (domain: string, schema?: Record<string, unknown>) =>
    post<OntologyValidateResponse>(`/api/ontology/${enc(domain)}/validate`, schema ? { schema } : {}),
  publish: (domain: string, schema?: Record<string, unknown>) =>
    post<OntologyPublishResponse>(`/api/ontology/${enc(domain)}/publish`, schema ? { schema } : {}),
  instances: async (domain: string, query?: { type?: string; q?: string; limit?: number }) =>
    normalizeList(await get<ListResponse<unknown>>(`/api/ontology/${enc(domain)}/instances`, { query })),
  importInstances: (domain: string, records: OntologyInstanceImportRecord[]) =>
    post<OntologyInstanceImportResult>(`/api/ontology/${enc(domain)}/instances/import`, { records }),
}

/* ------------------------------------------------------------------ */
/* business flows                                                      */
/* ------------------------------------------------------------------ */

export const flowsApi = {
  list: async () => normalizeList(await get<ListResponse<BusinessFlow>>('/api/flows')),
  get: (id: string) => get<BusinessFlow>(`/api/flows/${enc(id)}`),
  create: (input: BusinessFlowCreate) => post<BusinessFlow>('/api/flows', input),
  update: (id: string, input: BusinessFlowUpdate) => request<BusinessFlow>('PUT', `/api/flows/${enc(id)}`, input),
  remove: (id: string) => del<{ ok: true }>(`/api/flows/${enc(id)}`),
}

/* ------------------------------------------------------------------ */
/* workspace settings                                                  */
/* ------------------------------------------------------------------ */

export const settingsApi = {
  defaults: () => get<WorkspaceDefaults>('/api/settings/defaults'),
  updateDefaults: (input: WorkspaceDefaultsPatch) => patch<WorkspaceDefaults>('/api/settings/defaults', input),
  exportConfig: () => get<ConfigBundle>('/api/settings/config'),
  importConfig: (bundle: ConfigBundle) => post<ConfigImportReport>('/api/settings/config/import', bundle, { timeoutMs: 60000 }),
  backup: () => post<BackupInfo>('/api/settings/backup', {}, { timeoutMs: 120000 }),
  backups: async () => normalizeList(await get<{ items: BackupInfo[] }>('/api/settings/backup')),
}

/* ------------------------------------------------------------------ */
/* triggers & audit                                                    */
/* ------------------------------------------------------------------ */

export const triggersApi = {
  list: async () => normalizeList(await get<ListResponse<Trigger>>('/api/triggers')),
  create: (input: TriggerCreate) => post<Trigger>('/api/triggers', input),
  patch: (id: string, input: Partial<Trigger>) => patch<Trigger>(`/api/triggers/${enc(id)}`, input),
  run: (id: string) => post<TriggerRunResponse>(`/api/triggers/${enc(id)}/run`, {}),
}

export const auditApi = {
  list: async (query?: { projectId?: string; limit?: number }) => {
    const { limit, ...filters } = query ?? {}
    return getAllPages<AuditEvent>('/api/audit', filters, limit)
  },
}
