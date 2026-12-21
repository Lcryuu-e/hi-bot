/**
 * /enterprise HTTP API. Routes follow docs/CONTRACTS.md. Requests pass the
 * connection layer's browser cookie and Host/Origin fence; liveness is public.
 */
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, extname, isAbsolute, join, resolve, sep } from 'node:path'
import {
  ApprovalDecisionSchema,
  BotCreateSchema,
  BusinessFlowCreateSchema,
  BusinessFlowUpdateSchema,
  CalendarEventCreateSchema,
  CalendarEventPatchSchema,
  ProjectPlanPatchSchema,
  BotPatchSchema,
  MemoryCreateSchema,
  ProjectCreateSchema,
  ProjectPatchSchema,
  TaskCreateSchema,
  TaskInterruptSchema,
  DelegationIntentSchema,
  TaskPatchSchema,
  TaskPlanReviewSchema,
  TaskReviseSchema,
  TaskSteerSchema,
  TriggerCreateSchema,
  TriggerSchema,
  UserMessageCreateSchema,
  WorkspaceDefaultsPatchSchema,
  OntologyInstanceImportSchema,
  type CalendarEventCreate,
  type CalendarEventPatch,
  type Project,
  type Task,
  type Trigger,
} from '@ea/shared'
import type { CordisContextLike, Disposer, HttpRequestLike, HttpResponseLike } from './dsh.ts'
import { makeId, nowIso, type EnterpriseStore } from './store.ts'
import type { AgentOrchestrator } from './services/agents.ts'
import type { ApprovalService } from './services/approvals.ts'
import type { ProjectConversationService } from './services/conversation.ts'
import type { FeedbackService } from './services/feedback.ts'
import type { AuditService, ProjectMemoryService } from './services/memory.ts'
import { ProjectStateError, type ProjectService } from './services/projects.ts'
import type { TaskService } from './services/tasks.ts'
import type { TriggerService } from './services/triggers.ts'
import type { DelegationsService } from './services/delegations.ts'
import type { CalendarService } from './services/calendar.ts'
import { BOT_DESIGN_DOC_FILENAME, readBotDesignDoc } from './services/bot-design-doc.ts'
import { BOT_IMPORT_TEMPLATE, BotImportError, importBotMarkdown, parseBotMarkdown } from './services/bot-import.ts'
import { acceptProjectStage, approveProjectPlan, PlanStateError, refreshProjectPlan } from './services/project-plan.ts'
import { SteerInputError, TaskStateError } from './services/tasks.ts'
import { writeProjectPlanDocument } from './services/project-plan-document.ts'
import { syncPlanCalendar } from './services/project-plan-calendar.ts'
import type { AttentionService } from './services/attention.ts'
import { DelegationError } from './services/delegations.ts'
import type { BotMemoryService } from './services/bot-memory.ts'
import type { TopicService } from './services/topics.ts'
import type { RoutineService } from './services/routines.ts'
import { ImBindingError, type ImBindingService } from './services/im-bindings.ts'
import type { ImBindingDiscovery } from './services/im-binding-discovery.ts'
import type { OntologyRuntimeLike } from './ontology-contract.ts'
import type { DefaultsService } from './services/defaults.ts'
import type { BackupService } from './services/backup.ts'
import { ConfigBundleError, type ConfigBundleService } from './services/config-bundle.ts'
import { FlowError, type FlowService } from './services/flows.ts'
import { SkillImportError, type SkillImportService } from './services/skill-import.ts'

export interface ApiDeps {
  ctx: CordisContextLike
  store: EnterpriseStore
  projects: ProjectService
  tasks: TaskService
  conversation: ProjectConversationService
  feedback: FeedbackService
  memory: ProjectMemoryService
  approvals: ApprovalService
  orchestrator: AgentOrchestrator
  delegations: DelegationsService
  calendar: CalendarService
  attention: AttentionService
  topics: TopicService
  routines: RoutineService
  imBindings: ImBindingService
  imDiscovery: ImBindingDiscovery
  imDelivery?: { records: (limit?: number) => unknown[] }
  listImBots?: () => Promise<Array<{ botId: string; channel: string }>>
  botMemory: BotMemoryService
  audit: AuditService
  ontology?: OntologyRuntimeLike
  triggers?: TriggerService
  defaults?: DefaultsService
  backup?: BackupService
  configBundle?: ConfigBundleService
  flows?: FlowService
  skillImport?: SkillImportService
  version: string
  startedAt: string
  log?: (...args: unknown[]) => void
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

function sendJson(res: HttpResponseLike, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

async function readBody(req: HttpRequestLike): Promise<Record<string, unknown>> {
  const stream = req as unknown as AsyncIterable<Uint8Array>
  const chunks: Uint8Array[] = []
  let total = 0
  for await (const chunk of stream) {
    total += chunk.byteLength
    if (total > 2 * 1024 * 1024) throw new HttpError(413, 'PAYLOAD_TOO_LARGE', '请求内容过大（上限 2 MB）。')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  const text = Buffer.concat(chunks.map(chunk => Buffer.from(chunk))).toString('utf8')
  if (!text.trim()) return {}
  try {
    const parsed = JSON.parse(text) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('body must be a JSON object')
    }
    return parsed as Record<string, unknown>
  } catch {
    throw new HttpError(400, 'INVALID_JSON', '请求体不是合法的 JSON。')
  }
}


function localDate(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function addDays(value: string, days: number): string {
  const date = new Date(`${value}T12:00:00`)
  date.setDate(date.getDate() + days)
  return localDate(date)
}

function lastSevenDays(): { from: string; to: string; dates: string[] } {
  const to = localDate(new Date())
  return {
    from: addDays(to, -6),
    to,
    dates: Array.from({ length: 7 }, (_, index) => addDays(to, index - 6)),
  }
}

/**
 * Read an offset/limit page from a query with a hard cap on page size.
 * @param query - request query.
 * @param fallbackLimit - page size when no limit is supplied.
 * @returns zero-based offset and bounded limit.
 */
function pageOf(query: URLSearchParams, fallbackLimit: number): { offset: number; limit: number } {
  const rawLimit = Number(query.get('limit') ?? fallbackLimit)
  const rawOffset = Number(query.get('offset') ?? 0)
  const limit = Number.isFinite(rawLimit) ? Math.min(1000, Math.max(1, Math.floor(rawLimit))) : fallbackLimit
  const offset = Number.isFinite(rawOffset) ? Math.min(1_000_000, Math.max(0, Math.floor(rawOffset))) : 0
  return { offset, limit }
}

function parse(schema: { safeParse: (value: unknown) => { success: boolean; data?: unknown; error?: { issues: unknown } } }, value: unknown): unknown {
  const result = schema.safeParse(value)
  if (!result.success) {
    throw new HttpError(400, 'VALIDATION_ERROR', '请求参数校验失败。')
  }
  return result.data
}

export function installEnterpriseApi(ctx: CordisContextLike, deps: ApiDeps): Disposer | undefined {
  if (typeof ctx.inject === 'function') {
    // The webServer seam may not be ready when this plugin loads.
    ctx.inject(['webServer'], (webCtx: CordisContextLike) => {
      if (typeof webCtx.effect === 'function') {
        webCtx.effect(() => registerRoutes(webCtx, deps), 'ea-host: enterprise api')
      } else {
        registerRoutes(webCtx, deps)
      }
    })
    return undefined
  }
  return registerRoutes(ctx, deps)
}

function registerRoutes(ctx: CordisContextLike, deps: ApiDeps): Disposer | undefined {
  const webServer = ctx.webServer
  if (!webServer) return undefined
  /** Same browser/host trust fence the product's /api transport enforces. */
  const connectionOf = (): { requestRejection?: (request: { headers: HttpRequestLike['headers'] }) => 401 | 403 | undefined } | undefined =>
    typeof ctx.get === 'function'
      ? ctx.get('connection') as { requestRejection?: (request: { headers: HttpRequestLike['headers'] }) => 401 | 403 | undefined } | undefined
      : undefined
  const handler = async (req: HttpRequestLike, res: HttpResponseLike): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const path = url.pathname.startsWith('/enterprise') ? url.pathname.slice('/enterprise'.length) : url.pathname
    const method = (req.method ?? 'GET').toUpperCase()
    // Liveness is deliberately anonymous: it reveals only service identity and
    // uptime, and the UI/ops probe must work with an expired login cookie.
    const liveness = method === 'GET' && path === '/api/health'
    const connection = connectionOf()
    if (!liveness && connection?.requestRejection === undefined) {
      deps.log?.('enterprise api: connection service unavailable; refusing request')
      res.statusCode = 503
      res.setHeader('content-type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({ code: 'NOT_READY', message: '鉴权服务尚未就绪，请稍后重试。' }))
      return
    }
    if (!liveness && connection?.requestRejection !== undefined) {
      const rejection = connection.requestRejection(req)
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.setHeader('content-type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ code: rejection === 401 ? 'UNAUTHENTICATED' : 'FORBIDDEN', message: rejection === 401 ? '未认证：请从应用入口重新打开。' : '拒绝访问。' }))
        return
      }
    }
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
      const declared = req.headers['content-type']
      const type = Array.isArray(declared) ? declared.join(',') : String(declared ?? '')
      const mediaType = type.split(';')[0]?.trim().toLowerCase() ?? ''
      const length = Number(req.headers['content-length'] ?? '0')
      const chunked = req.headers['transfer-encoding'] !== undefined
      if ((mediaType !== '' && mediaType !== 'application/json') || (mediaType === '' && (length > 0 || chunked))) {
        res.statusCode = 415
        res.setHeader('content-type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ code: 'UNSUPPORTED_MEDIA_TYPE', message: '请求体必须是 application/json。' }))
        return
      }
    }
    try {
      await route(method, path, url, req, res, deps)
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(res, error.status, { code: error.code, message: error.message })
      } else if (error instanceof DelegationError) {
        const status = error.code === 'E_NOT_FOUND' ? 404 : error.code === 'E_STATE' ? 409 : 400
        sendJson(res, status, { code: error.code, message: error.message })
      } else {
        deps.log?.('enterprise api error', error)
        sendJson(res, 500, { code: 'INTERNAL_ERROR', message: '服务内部错误，请稍后重试。' })
      }
    }
  }
  return webServer.register({ kind: 'prefix', path: '/enterprise', handler })
}

function findProject(deps: ApiDeps, id: string): Project {
  const project = deps.store.getProject(id)
  if (!project) throw new HttpError(404, 'PROJECT_NOT_FOUND', `未知项目：${id}`)
  return project
}

function findTask(deps: ApiDeps, taskId: string): { project: Project; task: Task } {
  for (const project of deps.store.listProjects()) {
    const task = deps.store.getTask(project.id, taskId)
    if (task) return { project, task }
  }
  throw new HttpError(404, 'TASK_NOT_FOUND', `未知任务：${taskId}`)
}

async function route(
  method: string,
  path: string,
  url: URL,
  req: HttpRequestLike,
  res: HttpResponseLike,
  deps: ApiDeps,
): Promise<void> {
  const segments = path.split('/').filter(Boolean)
  const query = url.searchParams

  /* debug (explicitly enabled for development only) */
  if (process.env.EA_DEBUG === '1' && method === 'GET' && path === '/api/debug/agents') {
    sendJson(res, 200, { items: deps.orchestrator.debugLive() })
    return
  }

  /* health */
  if (method === 'GET' && path === '/api/health') {
    sendJson(res, 200, {
      ok: true,
      service: '@ea/host',
      version: deps.version,
      startedAt: deps.startedAt,
      uptimeSeconds: Math.round((Date.now() - Date.parse(deps.startedAt)) / 1000),
    })
    return
  }
  if (method === 'GET' && path === '/api/ping') {
    sendJson(res, 200, { ok: true, pong: nowIso() })
    return
  }

  /* bots */

  /* bot preset import */
  if (segments[0] === 'api' && segments[1] === 'bots' && segments[2] === 'import') {
    if (segments.length === 4 && segments[3] === 'template' && method === 'GET') {
      if (query.get('download') === '1') {
        res.statusCode = 200
        res.setHeader('content-type', 'text/markdown; charset=utf-8')
        res.setHeader('content-disposition', 'attachment; filename="bot-template.md"')
        res.setHeader('cache-control', 'no-store')
        res.end(BOT_IMPORT_TEMPLATE)
        return
      }
      sendJson(res, 200, { filename: 'bot-template.md', content: BOT_IMPORT_TEMPLATE })
      return
    }
    if (segments.length === 4 && segments[3] === 'design-spec' && method === 'GET') {
      let content: string
      try {
        content = readBotDesignDoc()
      } catch {
        throw new HttpError(503, 'BOT_DESIGN_UNAVAILABLE', 'Bot 设计规范文件不可用，请重新安装 Hi Bot。')
      }
      if (query.get('download') === '1') {
        res.statusCode = 200
        res.setHeader('content-type', 'text/markdown; charset=utf-8')
        res.setHeader('content-disposition', `attachment; filename="${BOT_DESIGN_DOC_FILENAME}"`)
        res.setHeader('cache-control', 'no-store')
        res.end(content)
        return
      }
      sendJson(res, 200, { filename: BOT_DESIGN_DOC_FILENAME, content })
      return
    }
    if (segments.length === 4 && segments[3] === 'preview' && method === 'POST') {
      const body = await readBody(req)
      try {
        sendJson(res, 200, parseBotMarkdown(String(body.markdown ?? '')))
      } catch (error) {
        if (error instanceof BotImportError) throw new HttpError(400, error.code, error.message)
        throw error
      }
      return
    }
    if (segments.length === 3 && method === 'POST') {
      const body = await readBody(req)
      try {
        const bot = importBotMarkdown(deps.store, String(body.markdown ?? ''))
        sendJson(res, 201, bot)
      } catch (error) {
        if (error instanceof BotImportError) throw new HttpError(400, error.code, error.message)
        throw error
      }
      return
    }
  }

  if (segments[0] === 'api' && segments[1] === 'bots') {
    // Session→Bot links resolve the on-screen Bot for the right Sidebar; they
    // must precede the single-bot route, which would read `session-links` as an id.
    if (segments.length === 3 && segments[2] === 'session-links' && method === 'GET') {
      sendJson(res, 200, {
        items: deps.store.listSessionLinks().map(link => ({
          sessionId: link.sessionId,
          botId: link.botId,
          kind: link.kind,
          projectId: link.projectId ?? null,
        })),
      })
      return
    }
    if (segments.length === 5 && segments[2] && segments[3] === 'sessions' && segments[4] === 'new-topic' && method === 'POST') {
      const bot = deps.store.getBot(segments[2])
      if (!bot) throw new HttpError(404, 'BOT_NOT_FOUND', '未找到该 Bot。')
      const body = await readBody(req)
      const fromSessionId = typeof body.fromSessionId === 'string' ? body.fromSessionId : ''
      if (fromSessionId === '') throw new HttpError(400, 'FROM_SESSION_REQUIRED', '缺少 fromSessionId。')
      try {
        const result = await deps.topics.start({
          botId: bot.id,
          fromSessionId,
          ...(typeof body.title === 'string' ? { title: body.title } : {}),
        })
        sendJson(res, 200, { botId: bot.id, ...result })
      } catch (error) {
        if (error instanceof Error && 'code' in error) {
          throw new HttpError(400, String((error as { code: unknown }).code), error.message)
        }
        throw error
      }
      return
    }
    if (segments.length >= 4 && segments[2] && segments[3] === 'memory') {
      const bot = deps.store.getBot(segments[2])
      if (!bot) throw new HttpError(404, 'BOT_NOT_FOUND', '未找到该 Bot。')
      if (segments.length === 4 && method === 'GET') {
        if (query.get('layer') === 'logs') {
          sendJson(res, 200, { botId: bot.id, ...deps.botMemory.readLog(bot.id, query.get('file') ?? undefined) })
          return
        }
        sendJson(res, 200, { botId: bot.id, botName: bot.name, ...deps.botMemory.snapshot(bot.id) })
        return
      }
      if (segments.length === 4 && (method === 'PATCH' || method === 'POST')) {
        const body = await readBody(req)
        const layer = String(body.layer ?? 'profile')
        if (layer !== 'profile' && layer !== 'scratch' && layer !== 'logs') {
          throw new HttpError(400, 'INVALID_LAYER', 'layer 只能是 profile、scratch 或 logs。')
        }
        if (typeof body.content !== 'string') {
          throw new HttpError(400, 'INVALID_CONTENT', 'content 必须是字符串。')
        }
        try {
          const result = await deps.botMemory.write(bot.id, {
            layer,
            content: body.content,
            ...(body.mode === 'append' || body.mode === 'replace' ? { mode: body.mode } : {}),
            ...(typeof body.ifVersion === 'number' ? { ifVersion: body.ifVersion } : {}),
            ...(typeof body.file === 'string' ? { file: body.file } : {}),
          })
          sendJson(res, 200, { botId: bot.id, ...result })
        } catch (error) {
          if (error instanceof Error && 'code' in error) {
            throw new HttpError(400, String((error as { code: unknown }).code), error.message)
          }
          throw error
        }
        return
      }
    }
    if (segments.length === 2 && method === 'GET') {
      sendJson(res, 200, {
        items: deps.store.allBots().map((bot) => {
          const topic = deps.store.latestTopicForBot(bot.id)
          return {
            ...bot,
            ...(topic === undefined ? {} : {
              conversation: {
                title: topic.title,
                ...(topic.lastMessage === undefined ? {} : { lastMessage: topic.lastMessage }),
                ...(topic.summary === undefined ? {} : { summary: topic.summary }),
                lastAt: topic.lastAt,
              },
            }),
          }
        }),
      })
      return
    }
    if (segments.length === 2 && method === 'POST') {
      const input = parse(BotCreateSchema, await readBody(req)) as Record<string, unknown>
      const bot = deps.store.createBot({
        name: String(input.name ?? '未命名 Bot'),
        kind: (input.kind as 'lead' | 'worker') ?? 'worker',
        role: String(input.role ?? '工作 Bot'),
        persona: String(input.persona ?? '你是一个企业工作 Bot。'),
        avatar: input.avatar ? String(input.avatar) : undefined,
        model: (input.model as never) ?? { provider: 'deepseek-official', model: 'deepseek-chat' },
        toolPolicy: (input.toolPolicy as never) ?? { allow: '*', deny: [] },
        knowledgeScopes: (input.knowledgeScopes as string[]) ?? [],
        approvalPolicy: (input.approvalPolicy as never) ?? 'inherit',
        maxStepsPerTask: Number(input.maxStepsPerTask ?? 40),
        enabled: input.enabled !== false,
        ...(typeof input.avatarColor === 'string' ? { avatarColor: input.avatarColor } : {}),
        ...(typeof input.activity === 'string' ? { activity: input.activity } : {}),
        ...(typeof input.profile === 'string' ? { profile: input.profile } : {}),
        ...(Array.isArray(input.routines) ? { routines: input.routines as never } : {}),
        ...(Array.isArray(input.library) ? { library: input.library as never } : {}),
      })
      sendJson(res, 200, bot)
      return
    }
    if (segments.length === 3 && (method === 'GET' || method === 'PATCH' || method === 'DELETE')) {
      const bot = deps.store.getBot(segments[2]!)
      if (!bot) throw new HttpError(404, 'BOT_NOT_FOUND', '未找到该 Bot。')
      if (method === 'GET') {
        sendJson(res, 200, bot)
        return
      }
      if (method === 'DELETE') {
        const next = deps.store.updateBot(bot.id, { enabled: false })
        sendJson(res, 200, { ok: true, bot: next })
        return
      }
      const patch = parse(BotPatchSchema, await readBody(req)) as Record<string, unknown>
      const next = deps.store.updateBot(bot.id, patch as never)
      sendJson(res, 200, next)
      return
    }
    if (segments.length === 4 && segments[2] && segments[3] === 'im-discovered' && method === 'GET') {
      const existing = deps.store
        .listSessionLinks()
        .filter(link => link.kind === 'personal' && link.botId === segments[2])
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
      sendJson(res, 200, { items: existing === undefined ? [] : deps.imDiscovery.discover(existing.sessionId) })
      return
    }
    if (segments.length === 4 && segments[2] && segments[3] === 'im-bindings' && method === 'GET') {
      sendJson(res, 200, { items: deps.imBindings.list(segments[2]!) })
      return
    }
    if (segments.length === 4 && segments[2] && segments[3] === 'im-bindings' && method === 'POST') {
      const body = await readBody(req)
      try {
        const binding = deps.imBindings.create({
          botId: segments[2]!,
          channel: String(body.channel ?? '') as never,
          imBotId: String(body.imBotId ?? ''),
          sessionId: String(body.sessionId ?? ''),
          ...(body.targetId === undefined ? {} : { targetId: String(body.targetId) }),
          ...(body.conversationKey === undefined ? {} : { conversationKey: String(body.conversationKey) }),
          direction: body.direction as never,
          scope: body.scope as never,
          enabled: body.enabled === undefined ? undefined : Boolean(body.enabled),
        })
        sendJson(res, 201, binding)
      } catch (error) {
        if (error instanceof ImBindingError) throw new HttpError(400, error.code, error.message)
        throw error
      }
      return
    }
    if (segments.length === 4 && segments[2] && segments[3] === 'session' && method === 'GET') {
      const bot = deps.store.getBot(segments[2]!)
      if (!bot) throw new HttpError(404, 'BOT_NOT_FOUND', '未找到该 Bot。')
      const existing = deps.store
        .listSessionLinks()
        .filter(link => link.kind === 'personal' && link.botId === bot.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
      sendJson(res, 200, existing === undefined ? { sessionId: null } : { sessionId: existing.sessionId })
      return
    }
    if (segments.length === 4 && segments[2] && segments[3] === 'session' && method === 'POST') {
      const bot = deps.store.getBot(segments[2]!)
      if (!bot) throw new HttpError(404, 'BOT_NOT_FOUND', '未找到该 Bot。')
      const existing = deps.store.listSessionLinks().filter(link => link.kind === 'personal' && link.botId === bot.id)
      const { sessionId } = await deps.orchestrator.ensurePersonalSession(bot)
      sendJson(res, 200, { sessionId, created: existing.length === 0 })
      return
    }
    if (segments.length === 4 && segments[2] && segments[3] === 'routines' && method === 'POST') {
      const body = await readBody(req)
      const created = await deps.routines.create({
        botId: segments[2]!,
        title: String(body.title ?? ''),
        type: body.type === 'event' ? 'event' : 'cron',
        ...(body.cron === undefined ? {} : { cron: String(body.cron) }),
        ...(body.event === undefined ? {} : { event: String(body.event) }),
        ...(body.prompt === undefined ? {} : { action: { kind: 'wake_session', prompt: String(body.prompt) } }),
        ...(body.deliveryChannel === undefined ? {} : { delivery: { channel: body.deliveryChannel as never } }),
        ...(body.confirmBeforeMinutes === undefined ? {} : { confirmBeforeMinutes: Number(body.confirmBeforeMinutes) }),
        captureArtifacts: body.captureArtifacts === true,
      })
      sendJson(res, 201, created)
      return
    }
    if (segments.length === 5 && segments[2] && segments[3] === 'routines' && segments[4] && method === 'DELETE') {
      deps.routines.delete(segments[2]!, segments[4]!)
      sendJson(res, 200, { ok: true })
      return
    }
    if (segments.length === 5 && segments[2] && segments[3] === 'routines' && segments[4] && method === 'PATCH') {
      const bot = deps.store.getBot(segments[2]!)
      if (!bot) throw new HttpError(404, 'BOT_NOT_FOUND', '未找到该 Bot。')
      const routineId = segments[4]!
      const body = await readBody(req)
      deps.routines.toggle(bot.id, routineId, body.enabled === true)
      sendJson(res, 200, deps.store.getBot(bot.id))
      return
    }
    if (segments.length === 4 && segments[2] && segments[3] === 'sessions' && method === 'GET') {
      sendJson(res, 200, {
        items: deps.store
          .listSessionLinks()
          .filter(link => link.botId === segments[2] && link.kind === 'personal')
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      })
      return
    }
  }

  /* attention */
  if (segments[0] === 'api' && segments[1] === 'attention') {
    if (segments.length === 2 && method === 'GET') {
      const projectId = query.get('projectId') ?? undefined
      const status = query.get('status')
      const parentSessionId = query.get('parentSessionId') ?? undefined
      const all = deps.attention.list({
        ...(projectId === undefined ? {} : { projectId }),
        ...(parentSessionId === undefined ? {} : { parentSessionId }),
        ...(status === null ? {} : { status: status as 'open' | 'answered' | 'cancelled' }),
      })
      const { offset, limit } = pageOf(query, 200)
      const items = all.slice(offset, offset + limit)
      sendJson(res, 200, { items, total: all.length, limit, offset, hasMore: offset + items.length < all.length })
      return
    }
    if (segments.length === 4 && segments[3] === 'answer' && method === 'POST') {
      const body = await readBody(req)
      const updated = deps.attention.answer(segments[2]!, {
        answer: String(body.answer ?? ''),
        ...(body.optionId === undefined ? {} : { optionId: String(body.optionId) }),
      })
      if (updated === undefined) throw new HttpError(404, 'ATTENTION_NOT_FOUND', '待处理事项不存在或已处理。')
      const delivered = await deps.attention.deliver(updated.id) ?? updated
      sendJson(res, 200, delivered)
      return
    }
    if (segments.length === 4 && segments[3] === 'deliver' && method === 'POST') {
      // Retry a recorded answer whose delivery failed; a question card is
      // read-only in Todo, so this is the only way back to the Session.
      const delivered = await deps.attention.deliver(segments[2]!)
      if (delivered === undefined) throw new HttpError(404, 'ATTENTION_NOT_FOUND', '待处理事项不存在。')
      sendJson(res, 200, delivered)
      return
    }
    if (segments.length === 4 && segments[3] === 'cancel' && method === 'POST') {
      const updated = deps.attention.cancel(segments[2]!)
      if (updated === undefined) throw new HttpError(404, 'ATTENTION_NOT_FOUND', '待处理事项不存在。')
      sendJson(res, 200, updated)
      return
    }
  }

  if (segments[0] === 'api' && segments[1] === 'im-bots' && segments.length === 2 && method === 'GET') {
    const items = await deps.listImBots?.() ?? []
    sendJson(res, 200, { items })
    return
  }

  /* IM delivery status */
  if (segments[0] === 'api' && segments[1] === 'im-deliveries' && segments.length === 2 && method === 'GET') {
    const limit = Math.min(100, Math.max(1, Number(query.get('limit') ?? 20)))
    sendJson(res, 200, { items: deps.imDelivery?.records(limit) ?? [] })
    return
  }

  /* Skill import */
  if (segments[0] === 'api' && segments[1] === 'skills' && segments[2] === 'github' && method === 'POST') {
    if (segments[3] === 'preview' && segments.length === 4) {
      const body = await readBody(req)
      if (typeof body.url !== 'string' || body.url.trim() === '') throw new HttpError(400, 'URL_REQUIRED', '缺少 url。')
      try {
        const preview = await deps.skillImport?.preview(body.url)
        sendJson(res, 200, preview === undefined ? undefined : { ...preview, previewId: preview.id })
      } catch (error) {
        if (error instanceof SkillImportError) throw new HttpError(error.status, error.code, error.message)
        throw error
      }
      return
    }
    if (segments[3] === 'import' && segments.length === 4) {
      const body = await readBody(req)
      if (typeof body.botId !== 'string' || typeof body.previewId !== 'string') {
        throw new HttpError(400, 'BOT_AND_PREVIEW_REQUIRED', '缺少 botId 或 previewId。')
      }
      try {
        sendJson(res, 200, deps.skillImport?.commit(body.botId, body.previewId))
      } catch (error) {
        if (error instanceof SkillImportError) throw new HttpError(error.status, error.code, error.message)
        throw error
      }
      return
    }
  }
  if (segments[0] === 'api' && segments[1] === 'skills' && segments[2] === 'local' && method === 'POST') {
    if (segments[3] === 'preview' && segments.length === 4) {
      const body = await readBody(req)
      if (typeof body.path !== 'string' || body.path.trim() === '') throw new HttpError(400, 'PATH_REQUIRED', '缺少文件路径。')
      try {
        const preview = await deps.skillImport?.previewLocal(body.path)
        sendJson(res, 200, preview === undefined ? undefined : { ...preview, previewId: preview.id })
      } catch (error) {
        if (error instanceof SkillImportError) throw new HttpError(error.status, error.code, error.message)
        throw error
      }
      return
    }
    if (segments[3] === 'import' && segments.length === 4) {
      const body = await readBody(req)
      if (typeof body.botId !== 'string' || typeof body.previewId !== 'string') {
        throw new HttpError(400, 'BOT_AND_PREVIEW_REQUIRED', '缺少 botId 或 previewId。')
      }
      try {
        sendJson(res, 200, deps.skillImport?.commit(body.botId, body.previewId))
      } catch (error) {
        if (error instanceof SkillImportError) throw new HttpError(error.status, error.code, error.message)
        throw error
      }
      return
    }
  }

  /* IM bindings */
  if (segments[0] === 'api' && segments[1] === 'im-bindings' && segments.length === 2 && method === 'GET') {
    sendJson(res, 200, { items: deps.store.listImBindings() })
    return
  }
  if (segments[0] === 'api' && segments[1] === 'im-bindings' && segments[2] !== undefined) {
    if (segments.length === 3 && method === 'PATCH') {
      const body = await readBody(req)
      try {
        const binding = deps.imBindings.update(segments[2]!, {
          ...(body.channel === undefined ? {} : { channel: body.channel as never }),
          ...(body.imBotId === undefined ? {} : { imBotId: String(body.imBotId) }),
          ...(body.sessionId === undefined ? {} : { sessionId: String(body.sessionId) }),
          ...(body.targetId === undefined ? {} : { targetId: body.targetId === null ? undefined : String(body.targetId) }),
          ...(body.conversationKey === undefined ? {} : { conversationKey: body.conversationKey === null ? undefined : String(body.conversationKey) }),
          ...(body.direction === undefined ? {} : { direction: body.direction as never }),
          ...(body.scope === undefined ? {} : { scope: body.scope as never }),
          ...(body.enabled === undefined ? {} : { enabled: Boolean(body.enabled) }),
        })
        sendJson(res, 200, binding)
      } catch (error) {
        if (error instanceof ImBindingError) throw new HttpError(400, error.code, error.message)
        throw error
      }
      return
    }
    if (segments.length === 3 && method === 'DELETE') {
      sendJson(res, deps.imBindings.remove(segments[2]!) ? 200 : 404, { ok: true })
      return
    }
  }

  /* Artifact streaming: only files recorded on a task or delegation. */
  if (segments[0] === 'api' && segments[1] === 'artifacts' && segments[2] === 'file' && method === 'GET') {
    const raw = query.get('path') ?? ''
    if (raw === '') throw new HttpError(400, 'PATH_REQUIRED', '缺少文件路径。')
    const canonical = (value: string): string => {
      try { return resolve(value) } catch { return value }
    }
    const requested = canonical(isAbsolute(raw) ? raw : resolve(process.cwd(), raw))
    let allowed = false
    for (const delegation of deps.store.listDelegations()) {
      for (const artifact of delegation.artifacts) {
        if (artifact.path !== undefined && canonical(artifact.path) === requested) allowed = true
      }
    }
    for (const project of deps.store.listProjects()) {
      for (const task of deps.store.listTasks(project.id)) {
        for (const artifact of task.result?.artifacts ?? []) {
          const candidate = isAbsolute(artifact) ? artifact : resolve(task.workspacePath ?? project.workspacePath, artifact)
          if (canonical(candidate) === requested) allowed = true
        }
      }
    }
    if (!allowed) throw new HttpError(404, 'ARTIFACT_NOT_FOUND', '产物文件未登记或已不存在')
    // A registered path must still live inside a project or delegation
    // workspace: a stale or forged record cannot read files elsewhere.
    const roots = [
      ...deps.store.listProjects().map(project => resolve(project.workspacePath)),
      ...deps.store.listDelegations().flatMap(delegation => delegation.workspacePath === undefined ? [] : [resolve(delegation.workspacePath)]),
    ].flatMap(root => {
      try { return [realpathSync(root)] } catch { return [root] }
    })
    let realRequested = requested
    try { realRequested = realpathSync(requested) } catch { throw new HttpError(404, 'ARTIFACT_NOT_FOUND', '产物文件不存在') }
    const inside = roots.some(root => realRequested === root || realRequested.startsWith(root + sep))
    if (!inside) throw new HttpError(404, 'ARTIFACT_NOT_FOUND', '产物文件未登记或已不存在')
    let size = 0
    try { size = statSync(realRequested).size } catch { throw new HttpError(404, 'ARTIFACT_NOT_FOUND', '产物文件不存在') }
    if (size > 20 * 1024 * 1024) throw new HttpError(413, 'ARTIFACT_TOO_LARGE', '产物文件超过 20 MB 限制。')
    const extension = extname(realRequested).toLowerCase()
    const type = extension === '.png' ? 'image/png'
      : extension === '.jpg' || extension === '.jpeg' ? 'image/jpeg'
        : extension === '.webp' ? 'image/webp'
          : extension === '.pdf' ? 'application/pdf'
            : extension === '.json' ? 'application/json; charset=utf-8'
              : extension === '.md' || extension === '.txt' || extension === '.log' || extension === '.csv' ? 'text/plain; charset=utf-8'
                : 'application/octet-stream'
    res.statusCode = 200
    res.setHeader('content-type', type)
    res.setHeader('content-length', String(size))
    const filename = basename(requested)
    const asciiName = filename.replace(/[^\x20-\x7e]/g, '_').replaceAll('"', '')
    res.setHeader('content-disposition', `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(filename)}`)
    res.setHeader('cache-control', 'private, max-age=60')
    res.setHeader('x-content-type-options', 'nosniff')
    res.setHeader('content-security-policy', "default-src 'none'; sandbox")
    res.end(readFileSync(realRequested))
    return
  }

  /* projects */
  if (segments[0] === 'api' && segments[1] === 'results' && segments.length === 2 && method === 'GET') {
    const botId = query.get('botId') ?? undefined
    const parentSessionId = query.get('parentSessionId') ?? undefined
    const delegations = deps.store.listDelegations({
      ...(parentSessionId === undefined ? {} : { parentSessionId }),
    }).filter(item => botId === undefined || item.botId === botId)
    const delegationResults = delegations.map(item => ({
      id: `deleg:${item.id}`,
      source: 'delegation' as const,
      sourceId: item.id,
      ...(item.audience === undefined ? {} : { audience: item.audience }),
      parentSessionId: item.parentSessionId,
      executionSessionId: item.childSessionId,
      botId: item.botId,
      botName: deps.store.getBot(item.botId)?.name,
      title: item.title,
      status: item.status,
      stage: item.status === 'running'
        ? ((item.reworkCount ?? 0) > 0 ? '返工中' : '执行中')
        : item.status === 'review' ? '待验收' : item.status === 'done' ? '已完成' : item.status === 'failed' ? '失败' : '已取消',
      ...(item.reworkCount === undefined ? {} : { reworkCount: item.reworkCount }),
      summary: item.summary ?? '',
      artifacts: item.artifacts,
      evidence: [],
      memoryCandidates: [],
      ...(item.error === undefined ? {} : { error: item.error }),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    }))
    const taskResults = deps.store.listProjects().flatMap(project => deps.store.listTasks(project.id)
      .filter(task => botId === undefined || task.assigneeBotId === botId)
      .filter(task => task.status !== 'cancelled')
      .map(task => ({
        id: `task:${task.id}`,
        source: 'task' as const,
        sourceId: task.id,
        audience: 'user' as const,
        executionSessionId: task.sessionId,
        botId: task.assigneeBotId ?? '',
        botName: task.assigneeBotId === undefined ? undefined : deps.store.getBot(task.assigneeBotId)?.name,
        projectId: project.id,
        taskId: task.id,
        title: task.title,
        status: task.status === 'done' ? 'done' as const : task.status === 'failed' ? 'failed' as const : task.status === 'review' ? 'review' as const : task.status === 'cancelled' ? 'cancelled' as const : 'running' as const,
        stage: task.status === 'done' ? '已完成' : task.status === 'failed' ? '失败' : task.status === 'review' ? '待验收' : task.status === 'waiting_input' ? '等待输入' : task.status === 'todo' || task.status === 'ready' ? '待开始' : '执行中',
        dependencies: task.dependsOn ?? [],
        summary: task.result?.summary ?? '',
        artifacts: (task.result?.artifacts ?? []).map(path => ({ name: path.split('/').pop() ?? path, path })),
        evidence: task.result?.evidence ?? [],
        memoryCandidates: [],
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
      })))
    const all = [...delegationResults, ...taskResults].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    const { offset, limit } = pageOf(query, 200)
    const items = all.slice(offset, offset + limit)
    sendJson(res, 200, { items, total: all.length, limit, offset, hasMore: offset + items.length < all.length })
    return
  }

  if (segments[0] === 'api' && segments[1] === 'delegations') {
    if (segments.length === 2 && method === 'GET') {
      const parentSessionId = query.get('parentSessionId') ?? undefined
      const status = query.get('status')
      const items = deps.delegations.list({
        ...(parentSessionId === undefined ? {} : { parentSessionId }),
        ...(status === null ? {} : { status: status as 'planning' | 'running' | 'review' | 'done' | 'failed' | 'cancelled' }),
      })
      sendJson(res, 200, {
        items: items.map(item => ({ ...item, botName: deps.store.getBot(item.botId)?.name ?? item.botId })),
      })
      return
    }
    if (segments.length === 3 && segments[2] === 'timeline' && method === 'GET') {
      const parentSessionId = query.get('parentSessionId') ?? ''
      sendJson(res, 200, { items: deps.delegations.timeline(parentSessionId) })
      return
    }
    if (segments.length === 3 && method === 'GET') {
      const item = deps.delegations.list({ delegationId: segments[2] })[0]
      if (item === undefined) throw new HttpError(404, 'DELEGATION_NOT_FOUND', '未找到该分派。')
      sendJson(res, 200, { ...item, botName: deps.store.getBot(item.botId)?.name ?? item.botId })
      return
    }
    if (segments.length === 4 && segments[3] === 'decisions' && method === 'GET') {
      sendJson(res, 200, { items: deps.store.listDelegationDecisions(segments[2]!) })
      return
    }
    if (segments.length === 4 && segments[3] === 'intent' && method === 'PATCH') {
      const patch = DelegationIntentSchema.partial().parse(await readBody(req))
      const updated = deps.delegations.updateIntent(segments[2]!, patch)
      sendJson(res, 200, { ...updated, botName: deps.store.getBot(updated.botId)?.name ?? updated.botId })
      return
    }
    if (segments.length === 4 && segments[3] === 'plan' && method === 'GET') {
      sendJson(res, 200, deps.delegations.plan(segments[2]!) ?? null)
      return
    }
    if (segments.length === 4 && segments[3] === 'plan-review' && method === 'POST') {
      const input = parse(TaskPlanReviewSchema, await readBody(req)) as never
      sendJson(res, 200, await deps.delegations.reviewPlan(segments[2]!, input, 'user'))
      return
    }
    if (segments.length === 4 && segments[3] === 'review' && method === 'POST') {
      const body = await readBody(req)
      const decision = String(body.decision ?? '')
      if (decision !== 'accepted' && decision !== 'rework' && decision !== 'escalated') {
        throw new HttpError(400, 'INVALID_DECISION', '决定只能是 accepted、rework 或 escalated。')
      }
      const updated = await deps.delegations.review(segments[2]!, {
        decision,
        ...(body.summary === undefined ? {} : { summary: String(body.summary) }),
        reviewer: 'user',
      })
      sendJson(res, 200, { ...updated, botName: deps.store.getBot(updated.botId)?.name ?? updated.botId })
      return
    }
  }


  /* board aggregation */
  if (segments[0] === 'api' && segments[1] === 'board' && segments.length === 2 && method === 'GET') {
    const range = lastSevenDays()
    const from = query.get('from') ?? range.from
    const to = query.get('to') ?? range.to
    const projects = deps.store.listProjects()
    const active = projects.filter(project => project.status === 'active')
    const visible = projects.filter(project => project.status !== 'archived')
    const today = localDate(new Date())
    const taskRows = visible.flatMap(project => deps.store.listTasks(project.id).map(task => ({ project, task })))
    const completedCutoff = new Date(`${from}T00:00:00`).toISOString()
    const usageAll = deps.store.listTokenUsage({ from, to })
    const usage = usageAll.filter(item => item.projectId !== undefined)
    const byDate = new Map<string, number>()
    for (const item of usage) byDate.set(item.date, (byDate.get(item.date) ?? 0) + item.totalTokens)
    const tokenTrend = Array.from({ length: 7 }, (_, index) => {
      const date = addDays(to, index - 6)
      return { date, tokens: byDate.get(date) ?? 0 }
    })
    const timeline = visible.map(project => {
      const tasks = deps.store.listTasks(project.id)
      const done = tasks.filter(task => task.status === 'done')
      const eventDates = deps.calendar.listEvents({ projectId: project.id })
        .map(event => event.date)
        .sort()
      const startDate = project.createdAt.slice(0, 10)
      const candidates = [
        project.updatedAt.slice(0, 10),
        ...tasks.map(task => task.updatedAt.slice(0, 10)),
        ...eventDates,
        today,
      ].sort()
      const endDate = candidates.at(-1) ?? startDate
      return {
        id: project.id,
        name: project.name,
        status: project.status,
        startDate,
        endDate: endDate < startDate ? startDate : endDate,
        // A delivered project is 100% complete; a reopened project's ad-hoc
        // task must not make a completed delivery look unfinished.
        progress: project.status === 'completed' ? 100 : tasks.length === 0 ? 0 : Math.round((done.length / tasks.length) * 100),
        completedNodes: project.status === 'completed' ? tasks.length : done.length,
        nodeTotal: tasks.length,
        lastActivityAt: project.updatedAt,
      }
    })
    sendJson(res, 200, {
      from,
      to,
      projects: {
        total: projects.length,
        active: active.length,
        completed: visible.filter(project => project.status === 'completed').length,
      },
      tasks: {
        current: taskRows.filter(row => row.task.status === 'running' || row.task.status === 'waiting_input').length,
        completed7d: taskRows.filter(row => row.task.status === 'done' && (row.task.result?.completedAt ?? row.task.updatedAt) >= completedCutoff).length,
      },
      tokenTrend,
      tokenTotal: tokenTrend.reduce((sum, item) => sum + item.tokens, 0),
      // Token figures differ by scope; expose every scope the dashboard talks
      // about instead of one unexplained number.
      tokenScope: 'tokenTotal = 所选区间内已关联项目的用量；tokenTotal7d = 同区间全部来源；tokenTotalAll = 全部历史记录',
      tokenTotal7d: usageAll.reduce((sum, item) => sum + item.totalTokens, 0),
      tokenTotalAll: deps.store.listTokenUsage().reduce((sum, item) => sum + item.totalTokens, 0),
      timeline,
      updatedAt: nowIso(),
    })
    return
  }

  /* calendar */
  if (segments[0] === 'api' && segments[1] === 'calendar' && segments.length === 2 && method === 'GET') {
    const from = query.get('from') ?? lastSevenDays().from
    const to = query.get('to') ?? lastSevenDays().to
    const projectId = query.get('projectId') ?? undefined
    sendJson(res, 200, {
      items: deps.calendar.listEvents({
        from,
        to,
        ...(projectId === undefined ? {} : { projectId }),
      }),
    })
    return
  }

  /* project calendar */
  if (segments[0] === 'api' && segments[1] === 'projects' && segments[2] && segments[3] === 'calendar') {
    const project = findProject(deps, segments[2])
    if (segments.length === 4 && method === 'GET') {
      sendJson(res, 200, {
        items: deps.calendar.listEvents({
          projectId: project.id,
          ...(query.get('from') === null ? {} : { from: query.get('from')! }),
          ...(query.get('to') === null ? {} : { to: query.get('to')! }),
        }),
      })
      return
    }
    if (segments.length === 4 && method === 'POST') {
      const body = parse(CalendarEventCreateSchema, await readBody(req)) as CalendarEventCreate
      const event = deps.calendar.create({ ...body, projectId: project.id }, { type: 'user' })
      sendJson(res, 201, event)
      return
    }
  }

  if (segments[0] === 'api' && segments[1] === 'calendar' && segments[2] && method === 'PATCH') {
    const body = parse(CalendarEventPatchSchema, await readBody(req)) as CalendarEventPatch
    const event = deps.calendar.update(segments[2], body, { type: 'user' })
    sendJson(res, 200, event)
    return
  }

  if (segments[0] === 'api' && segments[1] === 'projects') {
    if (segments.length === 2 && method === 'GET') {
      sendJson(res, 200, { items: deps.projects.list() })
      return
    }
    if (segments.length === 2 && method === 'POST') {
      const input = parse(ProjectCreateSchema, await readBody(req)) as never
      const project = await deps.projects.create(input, 'user')
      // API-created projects need the same lead Session/workspace entry as the
      // UI flow; otherwise the sidebar has a project row with no Session.
      try {
        await deps.orchestrator.ensureProjectLead(project)
      } catch (error) {
        deps.log?.('project lead creation failed', error)
      }
      sendJson(res, 200, project)
      return
    }
    if (segments.length >= 3 && segments[2]) {
      const project = findProject(deps, segments[2])

      if (segments.length === 5 && segments[3] === 'plan' && segments[4] === 'document' && method === 'GET') {
        const plan = refreshProjectPlan(deps.store, project.id)
        if (plan === undefined) throw new HttpError(404, 'PLAN_NOT_FOUND', '项目还没有执行计划。')
        writeProjectPlanDocument(project, plan, deps.store.listTasks(project.id))
        res.statusCode = 200
        res.setHeader('content-type', 'text/markdown; charset=utf-8')
        res.setHeader('cache-control', 'no-store')
        res.end(readFileSync(join(project.workspacePath, 'PLAN.md'), 'utf8'))
        return
      }
      if (segments.length === 4 && segments[3] === 'plan' && method === 'GET') {
        const refreshed = refreshProjectPlan(deps.store, project.id)
        if (refreshed !== undefined && refreshed.baseline.goal.endsWith('（待配置）')) {
          const migrated = deps.store.setProjectPlan({
            ...refreshed,
            baseline: { ...refreshed.baseline, goal: project.name },
            updatedAt: nowIso(),
          })
          sendJson(res, 200, migrated)
          return
        }
        sendJson(res, 200, refreshed ?? null)
        return
      }
      if (segments.length === 4 && segments[3] === 'plan' && method === 'PATCH') {
        const body = parse(ProjectPlanPatchSchema, await readBody(req)) as Record<string, unknown>
        const current = deps.store.getProjectPlan(project.id)
        if (current === undefined) throw new HttpError(404, 'PLAN_NOT_FOUND', '项目还没有执行计划。')
        // A delivered project is frozen: approve and task creation already
        // refuse, so editing dates here would leave the state machine split.
        if (project.status === 'completed') {
          throw new HttpError(409, 'E_STATE', '项目已完成，执行计划不能再修改；如需继续请先重新开启项目。')
        }
        const patch = body as { baseline?: Record<string, unknown>; stages?: Array<Record<string, unknown>>; version?: number }
        if (patch.version !== undefined && patch.version !== current.version) {
          throw new HttpError(409, 'E_STATE', '记录已被其他操作修改，请刷新后重试。')
        }
        for (const update of patch.stages ?? []) {
          if (!current.stages.some(stage => stage.id === update.id)) {
            throw new HttpError(400, 'E_INPUT', '未知阶段：' + String(update.id ?? ''))
          }
        }
        const nextBaseline = patch.baseline === undefined ? current.baseline : { ...current.baseline, ...patch.baseline } as never
        const nextStages = current.stages.map(stage => {
          const update = patch.stages?.find(item => item.id === stage.id)
          if (update === undefined) return stage
          // Changing the owner of a stage that is already accepted would
          // rewrite who signed it; the acceptance record stays as delivered.
          if (update.acceptanceBy !== undefined && stage.acceptedAt !== undefined && update.acceptanceBy !== stage.acceptanceBy) {
            throw new HttpError(409, 'E_STATE', '阶段「' + stage.title + '」已验收，不能再改验收人。')
          }
          // Final delivery and Gate stages belong to the user: the lead must
          // never be able to sign off the project's own delivery.
          const protectedFinal = current.stages.at(-1)?.id === stage.id
            || stage.taskIds.some(id => deps.store.getTask(project.id, id)?.kind === 'gate')
          if (update.acceptanceBy === 'lead' && protectedFinal && stage.acceptanceBy !== 'lead') {
            throw new HttpError(409, 'E_STATE', '最终阶段或含 Gate 的阶段必须由用户验收，不能改为主 Bot。')
          }
          return {
            ...stage,
            ...(update.acceptanceDate === undefined ? {} : { acceptanceDate: String(update.acceptanceDate) }),
            ...(update.earliestStartDate === undefined ? {} : { earliestStartDate: String(update.earliestStartDate) }),
            ...(update.holdUntil === undefined ? {} : { holdUntil: String(update.holdUntil) }),
            ...(update.acceptanceBy === undefined ? {} : { acceptanceBy: update.acceptanceBy as 'user' | 'lead' }),
            ...(update.reportRequired === undefined ? {} : { reportRequired: Boolean(update.reportRequired) }),
          }
        })
        const unchanged = JSON.stringify(nextBaseline) === JSON.stringify(current.baseline)
          && JSON.stringify(nextStages) === JSON.stringify(current.stages)
        if (unchanged) {
          sendJson(res, 200, current)
          return
        }
        const next = deps.store.setProjectPlan({
          ...current,
          baseline: nextBaseline,
          stages: nextStages,
          version: current.version + 1,
          // Editing dates is a plan adjustment, not a new approval request:
          // keep an approved plan approved so stage execution and reminders
          // do not silently stop.
          updatedAt: nowIso(),
        })
        const refreshed = refreshProjectPlan(deps.store, project.id) ?? next
        writeProjectPlanDocument(project, refreshed, deps.store.listTasks(project.id))
        syncPlanCalendar(deps.store, project, refreshed)
        sendJson(res, 200, refreshed)
        return
      }
      if (segments.length === 5 && segments[3] === 'plan' && segments[4] === 'approve' && method === 'POST') {
        try {
          sendJson(res, 200, approveProjectPlan(deps.store, project.id))
        } catch (error) {
          if (error instanceof PlanStateError) throw new HttpError(409, 'E_STATE', error.message)
          throw error
        }
        return
      }
      if (segments.length === 7 && segments[3] === 'plan' && segments[4] === 'stages' && segments[5] && segments[6] === 'accept' && method === 'POST') {
        const before = deps.store.getProjectPlan(project.id)
        const pendingStage = before?.stages.find(item => item.id === segments[5])
        if (pendingStage?.acceptanceBy === 'user') {
          const own = pendingStage.taskIds.map(id => deps.store.getTask(project.id, id)).filter((task): task is NonNullable<typeof task> => task !== undefined)
          const gate = own.find(task => task.kind === 'gate' && task.status === 'ready')
          const workDone = own.filter(task => task.kind !== 'gate').every(task => task.status === 'done')
          if (gate !== undefined && workDone) {
            await deps.tasks.review(project, gate.id, { decision: 'accepted', summary: '用户阶段验收通过', reviewer: 'user' })
          }
        }
        let accepted: ReturnType<typeof acceptProjectStage>
        try {
          accepted = acceptProjectStage(deps.store, project.id, segments[5])
        } catch (error) {
          if (error instanceof PlanStateError) throw new HttpError(409, 'E_STATE', error.message)
          throw error
        }
        const stage = accepted.stages.find(item => item.id === segments[5])
        deps.audit.append({
          actorType: 'user',
          projectId: project.id,
          action: 'project.stage.accept',
          decision: 'executed',
          result: stage?.title ?? String(segments[5]),
        })
        deps.projects.completeIfDone(project.id)
        sendJson(res, 200, accepted)
        if (stage !== undefined) {
          void (async () => {
            await deps.orchestrator.notifyLead(project, '[阶段验收通过] 阶段「' + stage.title + '」已通过，请继续派发下一阶段任务；日期到点不会自动派发。', { wake: true, source: 'ea-stage-accepted' })
            await deps.orchestrator.foldCompletedStage(project, stage, accepted)
          })().catch((error: unknown) => {
            console.error('[ea] stage acceptance follow-up failed', error)
          })
        }
        return
      }
      if (segments.length === 4 && segments[3] === 'reopen' && method === 'POST') {
        try {
          sendJson(res, 200, deps.projects.reopen(project.id))
        } catch (error) {
          if (error instanceof ProjectStateError) throw new HttpError(409, 'E_STATE', error.message)
          throw error
        }
        return
      }
      if (segments.length === 4 && segments[3] === 'attention' && method === 'GET') {
        sendJson(res, 200, { items: deps.attention.list({ projectId: project.id }) })
        return
      }
      if (segments.length === 3 && method === 'GET') {
        deps.projects.completeIfDone(project.id)
        sendJson(res, 200, deps.store.getProject(project.id) ?? project)
        return
      }
      if (segments.length === 3 && method === 'PATCH') {
        const parsed = parse(ProjectPatchSchema, await readBody(req)) as Record<string, unknown>
        const expected = parsed.expectedUpdatedAt
        delete parsed.expectedUpdatedAt
        // Re-read after the body await: the route's first lookup may be stale by
        // the time a second writer's body has arrived.
        const fresh = deps.store.getProject(project.id) ?? project
        if (expected !== undefined && String(expected) !== fresh.updatedAt) {
          throw new HttpError(409, 'E_STATE', '项目已被其他操作修改，请刷新后重试。')
        }
        sendJson(res, 200, await deps.projects.update(fresh, parsed as never))
        return
      }
      if (segments.length === 4 && segments[3] === 'members' && method === 'GET') {
        sendJson(res, 200, { items: deps.projects.members(project) })
        return
      }
      // The project tree lists the project's own Sessions with their timestamps;
      // the sidebar renders them under the project instead of a flat Session list.
      // Listing also registers each Session under the project Workspace, because
      // a Session created outside the Session Controller has no Workspace record
      // and the shell would open it on its empty picker.
      if (segments.length === 4 && segments[3] === 'sessions' && method === 'GET') {
        const links = deps.store
          .listSessionLinks()
          .filter((link) => link.projectId === project.id)
        await deps.orchestrator.prepareProjectSessions(project, links)
        sendJson(res, 200, {
          items: links.map((link) => ({
            sessionId: link.sessionId,
            botId: link.botId,
            kind: link.kind,
            taskId: link.taskId ?? null,
            createdAt: link.createdAt,
          })),
        })
        return
      }
      if (segments.length === 4 && segments[3] === 'tasks') {
        if (method === 'GET') {
          sendJson(res, 200, { items: deps.tasks.list(project) })
          return
        }
        if (method === 'POST') {
          const input = parse(TaskCreateSchema, await readBody(req)) as never
          let task: ReturnType<typeof deps.tasks.create>
          try {
            task = deps.tasks.create(project, input, 'lead')
          } catch (error) {
            if (error instanceof TaskStateError) throw new HttpError(409, 'E_STATE', error.message)
            throw error
          }
          if ((input as { assigneeBotId?: string }).assigneeBotId) {
            const assigned = await deps.tasks.assign(project, task.id, (input as { assigneeBotId: string }).assigneeBotId, 'lead')
            sendJson(res, 200, assigned)
            return
          }
          sendJson(res, 200, task)
          return
        }
      }
      if (segments.length === 4 && segments[3] === 'feed' && method === 'GET') {
        sendJson(res, 200, {
          items: deps.conversation.listFeed(project.id, {
            limit: Number(query.get('limit') ?? 100),
            before: query.get('before') ?? undefined,
          }),
        })
        return
      }
      if (segments.length === 4 && segments[3] === 'receipts' && method === 'GET') {
        sendJson(res, 200, {
          items: deps.conversation.listReceipts(project.id).slice(0, Number(query.get('limit') ?? 100)),
        })
        return
      }
      if (segments.length === 4 && segments[3] === 'memory') {
        if (method === 'GET') {
          sendJson(res, 200, { items: deps.memory.list(project.id, Number(query.get('limit') ?? 100)) })
          return
        }
        if (method === 'POST') {
          const input = parse(MemoryCreateSchema, await readBody(req)) as never
          sendJson(res, 200, deps.memory.add(project, input, {}))
          return
        }
      }
      if (segments.length === 4 && segments[3] === 'messages' && method === 'POST') {
        const input = parse(UserMessageCreateSchema, await readBody(req)) as never
        sendJson(res, 200, await deps.conversation.postUserMessage(project, input))
        return
      }
      if (segments.length === 6 && segments[3] === 'feedback' && segments[5] === 'ack' && method === 'POST') {
        const feedback = deps.feedback.ack(project.id, segments[4]!)
        if (!feedback) throw new HttpError(404, 'FEEDBACK_NOT_FOUND', '未找到该反馈。')
        sendJson(res, 200, feedback)
        return
      }
      if (segments.length === 4 && segments[3] === 'approvals' && method === 'GET') {
        sendJson(res, 200, { items: deps.approvals.list({ projectId: project.id }) })
        return
      }
    }
  }

  /* tasks by id */
  if (segments[0] === 'api' && segments[1] === 'tasks' && segments[2]) {
    const { project, task } = findTask(deps, segments[2])
    if (segments.length === 3 && method === 'GET') {
      // Reconcile the task-side approval list from the approval table so a
      // missed bridge write cannot permanently hide the audit link.
      const linked = deps.approvals.list({ projectId: project.id })
        .filter(item => item.taskId === task.id)
        .map(item => item.id)
      const approvals = [...new Set([...task.approvals, ...linked])]
      sendJson(res, 200, approvals.length === task.approvals.length ? task : { ...task, approvals })
      return
    }
    if (segments.length === 3 && method === 'PATCH') {
      const patch = parse(TaskPatchSchema, await readBody(req)) as never
      sendJson(res, 200, await deps.tasks.update(project, task.id, patch, 'lead'))
      return
    }
    if (segments.length === 4) {
      const action = segments[3]
      if (action === 'usage' && method === 'GET') {
        const rows = deps.store.listTokenUsage({ projectId: project.id })
          .filter(item => task.sessionId !== undefined && item.sessionId === task.sessionId)
        const inputTokens = rows.reduce((sum, item) => sum + item.inputTokens, 0)
        const cacheReadTokens = rows.reduce((sum, item) => sum + item.cacheReadTokens, 0)
        const cacheWriteTokens = rows.reduce((sum, item) => sum + item.cacheWriteTokens, 0)
        sendJson(res, 200, {
          requests: rows.length,
          inputTokens,
          outputTokens: rows.reduce((sum, item) => sum + item.outputTokens, 0),
          cacheReadTokens,
          cacheWriteTokens,
          // Kept on the R19 denominator (total tokens) so the number is comparable
          // across rounds; cacheWrite is reported separately and marked unsupported
          // when the upstream usage event never carries it.
          hitRate: rows.reduce((sum, item) => sum + item.totalTokens, 0) === 0
            ? 0
            : cacheReadTokens / rows.reduce((sum, item) => sum + item.totalTokens, 0),
          cacheWriteSupported: rows.some(item => item.cacheWriteTokens > 0),
          totalTokens: rows.reduce((sum, item) => sum + item.totalTokens, 0),
          sources: [...new Set(rows.map(item => item.source).filter((value): value is string => value !== undefined))],
        })
        return
      }
      if (action === 'decisions' && method === 'GET') {
        sendJson(res, 200, { items: deps.store.listTaskDecisions(task.id) })
        return
      }
      if (action === 'plan' && method === 'GET') {
        sendJson(res, 200, deps.tasks.taskPlan(task.id) ?? null)
        return
      }
      if (action === 'plan-review' && method === 'POST') {
        const input = parse(TaskPlanReviewSchema, await readBody(req)) as never
        sendJson(res, 200, await deps.tasks.reviewTaskPlan(project, task, input, 'user'))
        return
      }
      if (action === 'interrupt' && method === 'POST') {
        const input = parse(TaskInterruptSchema, await readBody(req)) as never
        sendJson(res, 200, await deps.tasks.interrupt(project, task.id, input, 'user'))
        return
      }
      if (action === 'steer' && method === 'POST') {
        const input = parse(TaskSteerSchema, await readBody(req)) as never
        try {
          sendJson(res, 200, await deps.tasks.steer(project, task.id, input))
        } catch (error) {
          if (error instanceof SteerInputError) throw new HttpError(400, 'E_INPUT', error.message)
          if (error instanceof TaskStateError) throw new HttpError(409, 'E_STATE', error.message)
          throw error
        }
        return
      }
      if (action === 'revise' && method === 'POST') {
        const input = parse(TaskReviseSchema, await readBody(req)) as never
        sendJson(res, 200, await deps.tasks.revise(project, task.id, input))
        return
      }
      if (action === 'review' && method === 'POST') {
        const body = await readBody(req)
        const decision = String(body.decision ?? '')
        if (decision !== 'accepted' && decision !== 'rework' && decision !== 'escalated') {
          throw new HttpError(400, 'INVALID_DECISION', '决定只能是 accepted、rework 或 escalated。')
        }
        sendJson(res, 200, await deps.tasks.review(project, task.id, {
          decision,
          ...(body.reviewer === 'lead' ? { reviewer: 'lead' as const } : { reviewer: 'user' as const }),
          ...(body.summary === undefined ? {} : { summary: String(body.summary) }),
          ...(Array.isArray(body.criteria) ? {
            criteria: body.criteria.map((item) => {
              const record = item as { index?: unknown; met?: unknown; note?: unknown }
              return {
                index: Number(record.index ?? 0),
                met: record.met === true,
                ...(record.note === undefined ? {} : { note: String(record.note) }),
              }
            }),
          } : {}),
        }))
        return
      }
      if (action === 'reassign' && method === 'POST') {
        const body = await readBody(req)
        const botId = String(body.assigneeBotId ?? '')
        if (!botId) throw new HttpError(400, 'ASSIGNEE_REQUIRED', '缺少 assigneeBotId。')
        sendJson(res, 200, await deps.tasks.reassign(project, task.id, botId, 'user'))
        return
      }
    }
  }

  /* approvals */
  if (segments[0] === 'api' && segments[1] === 'approvals') {
    if (segments.length === 2 && method === 'GET') {
      sendJson(res, 200, {
        items: deps.approvals.list({
          projectId: query.get('projectId') ?? undefined,
          status: query.get('status') ?? undefined,
        }),
      })
      return
    }
    if (segments.length === 3 && method === 'GET') {
      const approval = deps.approvals.get(segments[2]!)
      if (!approval) throw new HttpError(404, 'APPROVAL_NOT_FOUND', '未找到该审批。')
      sendJson(res, 200, approval)
      return
    }
    if (segments.length === 4 && segments[3] === 'decide' && method === 'POST') {
      const input = parse(ApprovalDecisionSchema, await readBody(req)) as never
      const current = deps.approvals.get(segments[2]!)
      if (current === undefined) throw new HttpError(404, 'APPROVAL_NOT_FOUND', '未找到该审批。')
      if (current.status !== 'pending') {
        throw new HttpError(409, 'E_STATE', '审批已处理（' + current.status + '），不能重复决定。')
      }
      sendJson(res, 200, await deps.approvals.decide(segments[2]!, input))
      return
    }
  }

  /* ontology */
  if (segments[0] === 'api' && segments[1] === 'ontology') {
    if (!deps.ontology) throw new HttpError(503, 'ONTOLOGY_UNAVAILABLE', '本体运行时尚未加载。')
    if (segments.length === 2 && method === 'GET') {
      sendJson(res, 200, { items: await deps.ontology.listDomains() })
      return
    }
    if (segments.length >= 3 && segments[2]) {
      const domain = segments[2]
      if (segments.length === 3 && method === 'GET') {
        const schema = await deps.ontology.getSchema(domain)
        const domains = await deps.ontology.listDomains()
        const summary = domains.find(item => item.id === domain)
        sendJson(res, 200, { domain, version: summary?.version ?? 1, schema })
        return
      }
      if (segments.length === 4 && segments[3] === 'validate' && method === 'POST') {
        const body = await readBody(req)
        sendJson(res, 200, await deps.ontology.validate(domain, body.schema as Record<string, unknown> | undefined))
        return
      }
      if (segments.length === 4 && segments[3] === 'publish' && method === 'POST') {
        const body = await readBody(req)
        sendJson(res, 200, await deps.ontology.publish(domain, body.schema as Record<string, unknown> | undefined))
        return
      }
      if (segments.length === 5 && segments[3] === 'instances' && segments[4] === 'import' && method === 'POST') {
        const input = parse(OntologyInstanceImportSchema, await readBody(req)) as { records: { type: string; id: string; data: Record<string, unknown> }[] }
        sendJson(res, 200, await deps.ontology.importInstances(domain, input.records))
        return
      }
      if (segments.length === 4 && segments[3] === 'instances' && method === 'GET') {
        sendJson(res, 200, {
          items: await deps.ontology.search(
            domain,
            query.get('type') ?? '*',
            query.get('q') ?? '',
            Number(query.get('limit') ?? 50),
          ),
        })
        return
      }
    }
  }

  /* triggers */
  if (segments[0] === 'api' && segments[1] === 'triggers') {
    if (segments.length === 2 && method === 'GET') {
      sendJson(res, 200, { items: deps.store.listTriggers() })
      return
    }
    if (segments.length === 2 && method === 'POST') {
      const input = parse(TriggerCreateSchema, await readBody(req)) as Record<string, unknown>
      const now = nowIso()
      const trigger = TriggerSchema.parse({
        ...input,
        id: makeId('trg'),
        createdAt: now,
        updatedAt: now,
      })
      sendJson(res, 200, deps.store.createTrigger(trigger))
      return
    }
    if (segments.length === 3 && (method === 'PATCH' || method === 'GET')) {
      const trigger = deps.store.listTriggers().find(item => item.id === segments[2])
      if (!trigger) throw new HttpError(404, 'TRIGGER_NOT_FOUND', '未找到该触发器。')
      if (method === 'GET') {
        sendJson(res, 200, trigger)
        return
      }
      const patch = await readBody(req)
      sendJson(res, 200, deps.store.updateTrigger(trigger.id, patch as never))
      return
    }
    if (segments.length === 4 && segments[3] === 'run' && method === 'POST') {
      const trigger = deps.store.listTriggers().find(item => item.id === segments[2])
      if (!trigger) throw new HttpError(404, 'TRIGGER_NOT_FOUND', '未找到该触发器。')
      const result = deps.triggers ? await deps.triggers.run(trigger, 'manual') : await runTrigger(deps, trigger)
      deps.store.updateTrigger(trigger.id, { lastRunAt: nowIso(), lastResult: JSON.stringify(result).slice(0, 1000) })
      sendJson(res, 200, { ok: true, result })
      return
    }
  }

  /* receipts retry */
  if (segments[0] === 'api' && segments[1] === 'receipts' && segments[3] === 'retry' && method === 'POST') {
    const receipt = deps.store.listReceipts().find(item => item.id === segments[2])
    if (!receipt) throw new HttpError(404, 'RECEIPT_NOT_FOUND', '未找到该回执。')
    const project = findProject(deps, receipt.projectId)
    sendJson(res, 200, await deps.conversation.retryReceipt(project, receipt))
    return
  }

  /* business flow presets */
  if (segments[0] === 'api' && segments[1] === 'flows') {
    if (!deps.flows) throw new HttpError(503, 'FLOWS_UNAVAILABLE', '业务流服务尚未加载。')
    try {
      if (segments.length === 2 && method === 'GET') {
        sendJson(res, 200, { items: deps.flows.list() })
        return
      }
      if (segments.length === 2 && method === 'POST') {
        const input = parse(BusinessFlowCreateSchema, await readBody(req)) as never
        sendJson(res, 200, deps.flows.create(input))
        return
      }
      if (segments.length === 3 && segments[2]) {
        const flow = deps.flows.get(segments[2])
        if (!flow) throw new HttpError(404, 'FLOW_NOT_FOUND', '未找到该业务流。')
        if (method === 'GET') {
          sendJson(res, 200, flow)
          return
        }
        if (method === 'PUT') {
          const input = parse(BusinessFlowUpdateSchema, await readBody(req)) as never
          sendJson(res, 200, deps.flows.update(segments[2], input))
          return
        }
        if (method === 'DELETE') {
          deps.flows.remove(segments[2])
          sendJson(res, 200, { ok: true })
          return
        }
      }
    } catch (error) {
      if (error instanceof FlowError) {
        throw new HttpError(error.code === 'FLOW_CONFLICT' ? 409 : 400, error.code, error.message)
      }
      throw error
    }
  }

  /* workspace settings */
  if (segments[0] === 'api' && segments[1] === 'settings') {
    if (segments[2] === 'defaults' && method === 'GET') {
      if (!deps.defaults) throw new HttpError(503, 'DEFAULTS_UNAVAILABLE', '默认值服务尚未加载。')
      sendJson(res, 200, deps.defaults.get())
      return
    }
    if (segments[2] === 'defaults' && (method === 'PATCH' || method === 'PUT')) {
      if (!deps.defaults) throw new HttpError(503, 'DEFAULTS_UNAVAILABLE', '默认值服务尚未加载。')
      const patch = parse(WorkspaceDefaultsPatchSchema, await readBody(req)) as never
      sendJson(res, 200, deps.defaults.update(patch))
      return
    }
    if (segments[2] === 'config' && segments.length === 3 && method === 'GET') {
      if (!deps.configBundle) throw new HttpError(503, 'CONFIG_UNAVAILABLE', '配置包服务尚未加载。')
      sendJson(res, 200, deps.configBundle.exportBundle())
      return
    }
    if (segments[2] === 'config' && segments[3] === 'import' && method === 'POST') {
      if (!deps.configBundle) throw new HttpError(503, 'CONFIG_UNAVAILABLE', '配置包服务尚未加载。')
      try {
        sendJson(res, 200, await deps.configBundle.importBundle(await readBody(req)))
      } catch (error) {
        if (error instanceof ConfigBundleError) throw new HttpError(400, error.code, error.message)
        throw error
      }
      return
    }
    if (segments[2] === 'backup' && method === 'POST') {
      if (!deps.backup) throw new HttpError(503, 'BACKUP_UNAVAILABLE', '备份服务尚未加载。')
      sendJson(res, 200, await deps.backup.backupNow())
      return
    }
    if (segments[2] === 'backup' && method === 'GET') {
      if (!deps.backup) throw new HttpError(503, 'BACKUP_UNAVAILABLE', '备份服务尚未加载。')
      sendJson(res, 200, { items: await deps.backup.listBackups() })
      return
    }
  }

  /* audit */
  if (method === 'GET' && segments[0] === 'api' && segments[1] === 'audit') {
    const { offset, limit } = pageOf(query, 200)
    const all = deps.store.listAuditAll()
    const items = all.slice(offset, offset + limit)
    sendJson(res, 200, { items, total: all.length, limit, offset, hasMore: offset + items.length < all.length })
    return
  }

  throw new HttpError(404, 'NOT_FOUND', `未知的企业 API 路由：${method} ${path}`)
}

async function runTrigger(deps: ApiDeps, trigger: Trigger): Promise<unknown> {
  const action = trigger.action
  const project = action.projectId ? deps.store.getProject(action.projectId) : trigger.projectId ? deps.store.getProject(trigger.projectId) : undefined
  if (action.kind === 'create_task') {
    if (!project) throw new HttpError(400, 'PROJECT_REQUIRED', 'Trigger create_task needs a project')
    const task = deps.tasks.create(project, {
      title: action.title ?? trigger.name,
      brief: action.prompt ?? trigger.name,
      createdBy: 'lead',
    }, 'lead')
    return { taskId: task.id }
  }
  if (action.kind === 'wake_bot') {
    if (!project) throw new HttpError(400, 'PROJECT_REQUIRED', 'Trigger wake_bot needs a project')
    await deps.orchestrator.wakeLeadWithInstruction(project, action.prompt ?? `[自动化] ${trigger.name}`)
    return { woke: true }
  }
  if (action.kind === 'run_action') {
    if (!deps.ontology) throw new HttpError(503, 'ONTOLOGY_UNAVAILABLE', '本体运行时尚未加载。')
    const defaults = deps.defaults?.get()
    const result = await deps.ontology.execute({
      domainId: action.ontologyAction?.split(':')[0] ?? defaults?.ontology.defaultDomain ?? 'project-delivery',
      action: action.ontologyAction?.split(':').slice(1).join(':') ?? action.ontologyAction ?? '',
      params: action.params ?? {},
      actor: { botId: action.botId, projectId: trigger.projectId ?? action.projectId },
      ...(defaults === undefined ? {} : { approvalFloor: defaults.approval.minRiskForApproval }),
    })
    return result
  }
  return { notified: true }
}
