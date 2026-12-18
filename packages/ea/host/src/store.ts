/**
 * Enterprise persistence for M1.
 *
 * Small JSON documents are rewritten atomically; append-only collections use
 * JSONL. This keeps the first milestone dependency-free while leaving a single
 * write path that can be swapped for SQLite/Postgres later.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { seedFlows } from './seed-flows.ts'
import { resolveHibotDataDir } from './product-home.ts'
import {
  BotSchema,
  DEFAULT_ENGINEER_NAME,
  DEFAULT_LEAD_NAME,
  DEFAULT_RESEARCHER_NAME,
  LEAD_DENIED_TOOLS,
  ProjectSchema,
  TaskSchema,
  AttentionSchema,
  ApprovalSchema,
  ImBindingSchema,
  ManagementDecisionSchema,
  ReportStateSchema,
  TriggerSchema,
  WorkspaceDefaultsSchema,
  BusinessFlowSchema,
  CalendarEventSchema,
  CalendarNodeRequestSchema,
  ProjectExecutionPlanSchema,
  TaskExecutionPlanSchema,
  DelegationPlanSchema,
  DelegationDecisionSchema,
  StageReminderSchema,
  TaskDecisionSchema,
  type DelegationDecision,
  type StageReminder,
  type TaskDecision,
  type DelegationPlan,
  type ProjectExecutionPlan,
  type TaskExecutionPlan,
  TokenUsageRecordSchema,
  type BusinessFlow,
  type CalendarEvent,
  type CalendarNodeRequest,
  type TokenUsageRecord,
  type WorkspaceDefaults,
  type Approval,
  type AuditEvent,
  type Attention,
  type Bot,
  type ImBinding,
  type ManagementDecision,
  type ReportState,
  type Delegation,
  type Feedback,
  type MemoryEntry,
  type MessageReceipt,
  type Project,
  type ProjectMessage,
  type ProjectProposal,
  type Task,
  type Trigger,
} from '@ea/shared'

export interface EnterprisePaths {
  root: string
  bots: string
  projects: string
  proposals: string
  tasksDir: string
  feedDir: string
  memoryDir: string
  receipts: string
  approvals: string
  attention: string
  imBindings: string
  managementDecisions: string
  reportStates: string
  topics: string
  triggers: string
  audit: string
  sessions: string
  delegations: string
  projectsDir: string
  ontologyDir: string
  botWorkspacesDir: string
  defaults: string
  backups: string
  flows: string
  calendarEvents: string
  calendarRequests: string
  projectPlans: string
  taskPlans: string
  delegationPlans: string
  delegationDecisions: string
  stageReminders: string
  taskDecisions: string
  tokenUsage: string
}

/** One invisible segment of a Bot's continuous personal conversation. */
export interface TopicSegment {
  id: string
  sessionId: string
  botId: string
  title: string
  startedAt: string
  lastAt: string
  turnCount: number
  status: 'active' | 'closed'
  /** Latest user text in the active segment, used as a compact list preview. */
  lastMessage?: string
  summary?: string
}

export interface SessionLink {
  sessionId: string
  botId: string
  projectId?: string
  taskId?: string
  /** Session that delegated this one, for a `delegated` child. */
  parentSessionId?: string
  kind: 'personal' | 'project' | 'worker' | 'lead' | 'delegated'
  /** Router/Worker policy generation this Session was prepared with. */
  policyVersion?: number
  createdAt: string
}

export interface TaskEvent {
  id: string
  taskId: string
  at: string
  type: string
  actor: string
  payload?: Record<string, unknown>
}

export type StoredFeedback = Feedback
export type StoredMessage = ProjectMessage

export function defaultDataDir(): string {
  return resolveHibotDataDir()
}

export function enterprisePaths(root: string): EnterprisePaths {
  return {
    root,
    bots: join(root, 'bots.json'),
    projects: join(root, 'projects.json'),
    proposals: join(root, 'proposals.json'),
    tasksDir: join(root, 'tasks'),
    feedDir: join(root, 'feed'),
    memoryDir: join(root, 'memory'),
    receipts: join(root, 'receipts.jsonl'),
    approvals: join(root, 'approvals.json'),
    attention: join(root, 'attention.jsonl'),
    imBindings: join(root, 'im-bindings.json'),
    managementDecisions: join(root, 'management-decisions.jsonl'),
    reportStates: join(root, 'report-states.jsonl'),
    topics: join(root, 'topics.json'),
    triggers: join(root, 'triggers.json'),
    audit: join(root, 'audit.jsonl'),
    sessions: join(root, 'sessions.json'),
    delegations: join(root, 'delegations.jsonl'),
    projectsDir: join(root, 'projects'),
    ontologyDir: join(root, 'ontology'),
    botWorkspacesDir: join(root, 'bots'),
    defaults: join(root, 'defaults.json'),
    backups: join(root, 'backups'),
    flows: join(root, 'flows.json'),
    calendarEvents: join(root, 'calendar-events.jsonl'),
    calendarRequests: join(root, 'calendar-requests.jsonl'),
    projectPlans: join(root, 'project-plans.jsonl'),
    taskPlans: join(root, 'task-plans.jsonl'),
    delegationPlans: join(root, 'delegation-plans.jsonl'),
    delegationDecisions: join(root, 'delegation-decisions.jsonl'),
    stageReminders: join(root, 'stage-reminders.jsonl'),
    taskDecisions: join(root, 'task-decisions.jsonl'),
    tokenUsage: join(root, 'token-usage.jsonl'),
  }
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function makeId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll('-', '').slice(0, 20)}`
}

function ensureDir(path: string): void {
  mkdirSync(path, { recursive: true })
}

function readJson<T>(path: string, fallback: T): T {
  try {
    if (!existsSync(path)) return fallback
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch {
    return fallback
  }
}

function writeJsonAtomic(path: string, value: unknown): void {
  ensureDir(dirname(path))
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`
  writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8')
  renameSync(tmp, path)
}

function appendJsonl(path: string, value: unknown): void {
  ensureDir(dirname(path))
  appendFileSync(path, `${JSON.stringify(value)}\n`, 'utf8')
}

function readJsonl<T>(path: string): T[] {
  try {
    if (!existsSync(path)) return []
    const text = readFileSync(path, 'utf8')
    const rows: T[] = []
    for (const line of text.split('\n')) {
      const trimmed = line.trim()
      if (!trimmed) continue
      try {
        rows.push(JSON.parse(trimmed) as T)
      } catch {
        // Ignore torn last line; a JSONL append can be interrupted by a crash.
      }
    }
    return rows
  } catch {
    return []
  }
}

function seedBots(at: string, defaults: WorkspaceDefaults): Bot[] {
  const base = {
    avatar: undefined,
    toolPolicy: { allow: '*' as const, deny: [] as string[] },
    knowledgeScopes: [],
    approvalPolicy: 'inherit' as const,
    maxStepsPerTask: 40,
    enabled: true,
    createdAt: at,
    updatedAt: at,
  }
  return [
    BotSchema.parse({
      ...base,
      id: 'bot_lead',
      name: DEFAULT_LEAD_NAME,
      kind: 'lead',
      role: '主 Bot · 需求澄清 / 立项 / 派活 / 汇总',
      persona: [
        '你是企业项目团队的主 Bot「bot主管」。',
        '你负责承接用户的每一次项目对话：澄清目标、建立项目、拆分任务、选择工作 Bot、验收和汇总。',
        '你不亲自执行重活（不写代码、不跑终端、不做大段检索），把执行交给工作 Bot。',
        '工作 Bot 的阶段反馈会直接出现在项目动态里，你不必逐条转述；但用户发给项目的每条消息都必须由你处理。',
        '派发任务前必须先用 task_list 查看现有任务，按任务 ID 派发；不要重复创建同名任务。',
        '不要编造工作 Bot 的产出；需要细节时用任务/反馈查询或让工作 Bot 补充。',
        '高风险动作必须先走审批。',
      ].join('\n'),
      avatarColor: '#2ee59d',
      activity: '统筹全部执行 Bot 的排期、质检与交付',
      profile: [
        '总调度。只承接用户对话、立项、派活、验收与汇总，不亲自执行重活。',
        '工作 Bot 的阶段反馈直接进入项目动态，不需要主 Bot 转述。',
        '项目内所有用户消息都由主 Bot 承接；高风险动作必须先走审批。',
      ].join('\n'),
      routines: [
        { id: 'routine_lead_daily', title: '全员巡检', schedule: '工作日 09:51', source: 'bot', enabled: true },
        { id: 'routine_lead_competitor', title: '竞品发布会跟进', schedule: '事件触发 · 竞品账号发布新内容', source: 'bot', enabled: true },
        { id: 'routine_lead_weekly', title: '每周五输出周报', schedule: '每周五 18:00', source: 'admin', enabled: false },
      ],
      library: [
        { id: 'lib_lead_role', group: 'role', title: '总调度岗位说明书', updatedAt: '2026-11-08T02:00:00.000Z', source: '后台配置', body: '负责项目立项、任务拆分、Bot 选择、验收与汇总。' },
        { id: 'lib_lead_accept', group: 'role', title: '交付标准与验收口径', updatedAt: '2026-11-02T02:00:00.000Z', source: '后台配置', body: '每个任务必须带证据与产物；无法确认的事项标记为待确认。' },
        { id: 'lib_lead_weekly', group: 'work', title: '每周汇报流程', updatedAt: '2026-10-28T02:00:00.000Z', source: '后台配置', body: '周五汇总本周项目进展、风险与下周计划。' },
        { id: 'lib_lead_crossbot', group: 'work', title: '跨 Bot 协作手册', updatedAt: '2026-10-21T02:00:00.000Z', source: '后台配置', body: '派活前先查任务板；不要重复创建同名任务；交接必须留下记录。' },
        { id: 'lib_lead_speak', group: 'constraint', title: '不得对外直接发言', updatedAt: '2026-10-18T02:00:00.000Z', source: '后台配置', body: '对外沟通一律由用户确认后由用户发出。' },
        { id: 'lib_lead_budget', group: 'constraint', title: '月度预算上限 ¥2,000', updatedAt: '2026-10-12T02:00:00.000Z', source: '后台配置', body: '单月模型与外部服务支出不得超过该额度。' },
      ],
      model: { ...defaults.model },
      toolPolicy: { allow: '*', deny: [...LEAD_DENIED_TOOLS] },
      maxStepsPerTask: 40,
    }),
    BotSchema.parse({
      ...base,
      id: 'bot_researcher',
      name: DEFAULT_RESEARCHER_NAME,
      kind: 'worker',
      role: '工作 Bot · 调研 / 写作 / 文档',
      persona: [
        '你是企业项目团队的工作 Bot「研究员」。',
        '你只处理主 Bot 分配给你的任务，负责资料检索、竞品分析、需求梳理、文档与报告产出。',
        '在任务开始、遇到阻塞、交付和需要评审时，用 project_feedback 向项目反馈；不要直接回复项目用户。',
        '你可以读取项目共享记忆，但不要越过项目边界。',
        '结论要带来源和证据；没有证据时明确说无法确认。',
      ].join('\n'),
      avatarColor: '#7b61ff',
      activity: '专注信息检索与结论提炼',
      profile: [
        '负责资料检索、竞品分析、需求梳理与文档产出。',
        '只处理主 Bot 分配的任务；在任务节点用 project_feedback 反馈。',
        '结论必须带来源与证据。',
      ].join('\n'),
      routines: [
        { id: 'routine_res_scan', title: '每日行业快讯', schedule: '每日 08:30', source: 'bot', enabled: true },
      ],
      library: [
        { id: 'lib_res_role', group: 'role', title: '研究员岗位说明书', updatedAt: '2026-11-06T02:00:00.000Z', source: '后台配置', body: '资料检索与结构化输出。' },
        { id: 'lib_res_evidence', group: 'work', title: '证据标准', updatedAt: '2026-10-30T02:00:00.000Z', source: '后台配置', body: '事实与推测分开写；每条结论附来源。' },
        { id: 'lib_res_scope', group: 'constraint', title: '不越过项目边界', updatedAt: '2026-10-20T02:00:00.000Z', source: '后台配置', body: '不得读取其他项目的记忆与文件。' },
      ],
      model: { ...defaults.model },
      toolPolicy: { allow: '*', deny: [] },
      maxStepsPerTask: 60,
    }),
    BotSchema.parse({
      ...base,
      id: 'bot_engineer',
      name: DEFAULT_ENGINEER_NAME,
      kind: 'worker',
      role: '工作 Bot · 实现 / 自动化 / 交付',
      persona: [
        '你是企业项目团队的工作 Bot「执行工程师」。',
        '你只处理主 Bot 分配给你的任务，负责代码、文件、终端、自动化和可运行交付物。',
        '复杂任务可以自建 subagent；在任务开始、阻塞、交付和需要评审时用 project_feedback 反馈。',
        '不要直接回复项目用户；不要伪造执行结果；涉及外部写操作先申请审批。',
      ].join('\n'),
      avatarColor: '#3d8bff',
      activity: '负责代码、文件与自动化落地',
      profile: [
        '负责代码、文件、终端与可运行交付物。',
        '复杂任务可自建 subagent；交付节点主动反馈。',
      ].join('\n'),
      routines: [
        { id: 'routine_eng_build', title: '每日构建健康检查', schedule: '工作日 10:00', source: 'bot', enabled: true },
      ],
      library: [
        { id: 'lib_eng_role', group: 'role', title: '执行工程师岗位说明书', updatedAt: '2026-11-05T02:00:00.000Z', source: '后台配置', body: '实现、自动化与交付。' },
        { id: 'lib_eng_quality', group: 'work', title: '交付前自检清单', updatedAt: '2026-10-29T02:00:00.000Z', source: '后台配置', body: '构建通过、产物落盘、附校验和。' },
        { id: 'lib_eng_write', group: 'constraint', title: '外部写操作先审批', updatedAt: '2026-10-19T02:00:00.000Z', source: '后台配置', body: '不得绕过审批直接修改外部系统。' },
      ],
      model: { ...defaults.model },
      toolPolicy: { allow: '*', deny: [] },
      maxStepsPerTask: 80,
    }),
  ]
}

export class EnterpriseStore {
  readonly paths: EnterprisePaths
  private bots: Bot[] = []
  private defaults: WorkspaceDefaults = WorkspaceDefaultsSchema.parse({})
  private projects: Project[] = []
  private proposals = new Map<string, ProjectProposal>()
  private approvals: Approval[] = []
  private triggers: Trigger[] = []
  private flows: BusinessFlow[] = []
  private sessionLinks = new Map<string, SessionLink>()
  private topicSegments = new Map<string, TopicSegment>()
  private tasks = new Map<string, Task[]>()
  private feed = new Map<string, Array<StoredMessage | StoredFeedback>>()
  private memory = new Map<string, MemoryEntry[]>()
  private receipts: MessageReceipt[] = []
  private delegations = new Map<string, Delegation>()
  private attentions = new Map<string, Attention>()
  private imBindings = new Map<string, ImBinding>()
  private managementDecisions: ManagementDecision[] = []
  private reportStates = new Map<string, ReportState>()
  private calendarEvents = new Map<string, CalendarEvent>()
  private calendarRequests = new Map<string, CalendarNodeRequest>()
  private projectPlans = new Map<string, ProjectExecutionPlan>()
  private taskPlans = new Map<string, TaskExecutionPlan>()
  private delegationPlans = new Map<string, DelegationPlan>()
  private delegationDecisions = new Map<string, DelegationDecision>()
  private stageReminders = new Map<string, StageReminder>()
  private taskDecisions = new Map<string, TaskDecision>()
  private tokenUsage: TokenUsageRecord[] = []
  private tokenUsageKeys = new Set<string>()
  private initialized = false

  constructor(root = defaultDataDir()) {
    this.paths = enterprisePaths(root)
  }

  init(): void {
    if (this.initialized) return
    ensureDir(this.paths.root)
    ensureDir(this.paths.tasksDir)
    ensureDir(this.paths.feedDir)
    ensureDir(this.paths.memoryDir)
    ensureDir(this.paths.projectsDir)
    ensureDir(this.paths.botWorkspacesDir)
    ensureDir(this.paths.ontologyDir)
    ensureDir(this.paths.backups)

    // Defaults ship with the product: a missing file is written from the
    // built-in baseline, and an older file is normalized to the current shape.
    const storedDefaults = readJson<Partial<WorkspaceDefaults> | undefined>(this.paths.defaults, undefined)
    this.defaults = WorkspaceDefaultsSchema.parse(storedDefaults ?? {})
    if (storedDefaults === undefined || JSON.stringify(storedDefaults) !== JSON.stringify(this.defaults)) {
      writeJsonAtomic(this.paths.defaults, this.defaults)
    }

    this.bots = readJson<Bot[]>(this.paths.bots, [])
    if (this.bots.length === 0) {
      this.bots = seedBots(nowIso(), this.defaults)
      this.saveBots()
    } else {
      // Bots written by an earlier build lack the profile fields the panels read.
      // Seeded identities inherit their current seed content; other Bots only get
      // schema defaults. Either way the file is rewritten so the next boot reads
      // the current shape.
      const seeds = new Map(seedBots(nowIso(), this.defaults).map(bot => [bot.id, bot]))
      const normalized = this.bots.map((bot) => {
        const parsed = BotSchema.parse(bot)
        const seed = seeds.get(parsed.id)
        if (seed === undefined) return parsed
        return {
          ...seed,
          createdAt: parsed.createdAt,
          updatedAt: parsed.updatedAt,
          persona: parsed.persona,
          model: parsed.model,
          toolPolicy: parsed.toolPolicy,
          maxStepsPerTask: parsed.maxStepsPerTask,
          enabled: parsed.enabled,
          skills: parsed.skills,
        }
      })
      if (JSON.stringify(normalized) !== JSON.stringify(this.bots)) {
        this.bots = normalized
        this.saveBots()
      }
    }
    this.projects = readJson<Project[]>(this.paths.projects, [])
    const proposals = readJson<Record<string, ProjectProposal>>(this.paths.proposals, {})
    for (const [id, proposal] of Object.entries(proposals)) this.proposals.set(id, { ...proposal, id: proposal.id ?? id })
    this.approvals = readJson<Approval[]>(this.paths.approvals, [])
    this.triggers = readJson<Trigger[]>(this.paths.triggers, [])
    if (existsSync(this.paths.flows)) {
      this.flows = readJson<BusinessFlow[]>(this.paths.flows, []).map(flow => BusinessFlowSchema.parse(flow))
    } else {
      // Built-in flows ship with the product; the file is only seeded once so
      // edits and deletions survive restarts.
      this.flows = seedFlows(nowIso())
      this.saveFlows()
    }
    this.receipts = readJsonl<MessageReceipt>(this.paths.receipts)
    for (const segment of readJson<TopicSegment[]>(this.paths.topics, [])) this.topicSegments.set(segment.id, segment)
    const sessions = readJson<Record<string, SessionLink>>(this.paths.sessions, {})
    for (const [id, link] of Object.entries(sessions)) this.sessionLinks.set(id, { ...link, sessionId: link.sessionId ?? id })
    // Delegations are an append-only log folded last-write-wins on boot.
    for (const delegation of readJsonl<Delegation>(this.paths.delegations)) {
      this.delegations.set(delegation.id, delegation)
    }
    for (const attention of readJsonl<Attention>(this.paths.attention)) {
      this.attentions.set(attention.id, attention)
    }
    for (const binding of readJson<ImBinding[]>(this.paths.imBindings, [])) {
      this.imBindings.set(binding.id, ImBindingSchema.parse(binding))
    }
    this.managementDecisions = readJsonl<ManagementDecision>(this.paths.managementDecisions)
      .map(item => ManagementDecisionSchema.parse(item))
    for (const state of readJsonl<ReportState>(this.paths.reportStates)) {
      this.reportStates.set(state.resultId, ReportStateSchema.parse(state))
    }
    for (const event of readJsonl<CalendarEvent>(this.paths.calendarEvents)) {
      const parsed = CalendarEventSchema.parse(event)
      this.calendarEvents.set(parsed.id, parsed)
    }
    for (const request of readJsonl<CalendarNodeRequest>(this.paths.calendarRequests)) {
      const parsed = CalendarNodeRequestSchema.parse(request)
      this.calendarRequests.set(parsed.id, parsed)
    }
    for (const plan of readJsonl<ProjectExecutionPlan>(this.paths.projectPlans)) {
      const parsed = ProjectExecutionPlanSchema.parse(plan)
      this.projectPlans.set(parsed.projectId, parsed)
    }
    for (const plan of readJsonl<TaskExecutionPlan>(this.paths.taskPlans)) {
      const parsed = TaskExecutionPlanSchema.parse(plan)
      this.taskPlans.set(parsed.taskId, parsed)
    }
    for (const plan of readJsonl<DelegationPlan>(this.paths.delegationPlans)) {
      const parsed = DelegationPlanSchema.parse(plan)
      this.delegationPlans.set(parsed.delegationId, parsed)
    }
    for (const decision of readJsonl<DelegationDecision>(this.paths.delegationDecisions)) {
      const parsed = DelegationDecisionSchema.parse(decision)
      this.delegationDecisions.set(parsed.id, parsed)
    }
    for (const reminder of readJsonl<StageReminder>(this.paths.stageReminders)) {
      const parsed = StageReminderSchema.parse(reminder)
      this.stageReminders.set(parsed.key, parsed)
    }
    for (const decision of readJsonl<TaskDecision>(this.paths.taskDecisions)) {
      const parsed = TaskDecisionSchema.parse(decision)
      this.taskDecisions.set(parsed.id, parsed)
    }
    for (const usage of readJsonl<TokenUsageRecord>(this.paths.tokenUsage)) {
      const parsed = TokenUsageRecordSchema.parse(usage)
      const key = `${parsed.sessionId}:${parsed.seq}`
      if (this.tokenUsageKeys.has(key)) continue
      this.tokenUsageKeys.add(key)
      this.tokenUsage.push(parsed)
    }
    this.initialized = true
  }

  /* ------------------------------------------------------------------ */
  /* business flows                                                      */
  /* ------------------------------------------------------------------ */

  /** @returns every stored flow. */
  listFlows(): BusinessFlow[] {
    this.init()
    return [...this.flows]
  }

  /**
   * Read one flow.
   * @param id - flow identity.
   * @returns the flow, or undefined.
   */
  getFlow(id: string): BusinessFlow | undefined {
    this.init()
    return this.flows.find(flow => flow.id === id)
  }

  /**
   * Insert one flow.
   * @param flow - complete flow document.
   * @returns the stored flow.
   */
  createFlow(flow: BusinessFlow): BusinessFlow {
    this.init()
    const parsed = BusinessFlowSchema.parse(flow)
    this.flows.push(parsed)
    this.saveFlows()
    return parsed
  }

  /**
   * Replace one flow.
   * @param flow - complete flow document carrying the same id.
   * @returns the stored flow, or undefined when the id is unknown.
   */
  updateFlow(flow: BusinessFlow): BusinessFlow | undefined {
    this.init()
    const parsed = BusinessFlowSchema.parse(flow)
    const index = this.flows.findIndex(item => item.id === parsed.id)
    if (index < 0) return undefined
    this.flows[index] = parsed
    this.saveFlows()
    return parsed
  }

  /**
   * Remove one flow.
   * @param id - flow identity.
   * @returns whether a flow was removed.
   */
  deleteFlow(id: string): boolean {
    this.init()
    const index = this.flows.findIndex(flow => flow.id === id)
    if (index < 0) return false
    this.flows.splice(index, 1)
    this.saveFlows()
    return true
  }

  /**
   * Upsert a flow with its file identity preserved (config import).
   * @param flow - complete flow document.
   * @returns the stored flow.
   */
  importFlow(flow: BusinessFlow): BusinessFlow {
    this.init()
    const parsed = BusinessFlowSchema.parse(flow)
    const index = this.flows.findIndex(item => item.id === parsed.id)
    if (index >= 0) {
      const merged = BusinessFlowSchema.parse({ ...parsed, createdAt: this.flows[index]!.createdAt })
      this.flows[index] = merged
      this.saveFlows()
      return merged
    }
    this.flows.push(parsed)
    this.saveFlows()
    return parsed
  }

  private saveFlows(): void {
    writeJsonAtomic(this.paths.flows, this.flows)
  }

  /* ------------------------------------------------------------------ */
  /* workspace defaults                                                  */
  /* ------------------------------------------------------------------ */

  /** Read the workspace defaults (a defensive copy). */
  getDefaults(): WorkspaceDefaults {
    this.init()
    return structuredClone(this.defaults)
  }

  /**
   * Replace the workspace defaults.
   * @param next - complete defaults document; the schema clamps every field.
   * @returns the stored document.
   */
  setDefaults(next: WorkspaceDefaults): WorkspaceDefaults {
    this.init()
    const parsed = WorkspaceDefaultsSchema.parse(next)
    writeJsonAtomic(this.paths.defaults, parsed)
    this.defaults = parsed
    return structuredClone(parsed)
  }

  /* ------------------------------------------------------------------ */
  /* bots                                                                */
  /* ------------------------------------------------------------------ */

  listBots(): Bot[] {
    this.init()
    return this.bots.filter(bot => bot.enabled)
  }

  allBots(): Bot[] {
    this.init()
    return [...this.bots]
  }

  getBot(id: string): Bot | undefined {
    return this.allBots().find(bot => bot.id === id)
  }

  getLeadBot(): Bot | undefined {
    return this.allBots().find(bot => bot.kind === 'lead')
  }

  createBot(
    input: Omit<Bot, 'id' | 'createdAt' | 'updatedAt' | 'profile' | 'routines' | 'library'>
      & Partial<Pick<Bot, 'profile' | 'routines' | 'library'>>,
  ): Bot {
    const at = nowIso()
    // Schema defaults supply the profile fields a caller omits, so an older
    // caller keeps working without restating the whole Bot.
    const bot = BotSchema.parse({ ...input, id: makeId('bot'), createdAt: at, updatedAt: at })
    this.bots.push(bot)
    this.saveBots()
    return bot
  }

  updateBot(id: string, patch: Partial<Bot>): Bot | undefined {
    const index = this.bots.findIndex(bot => bot.id === id)
    if (index < 0) return undefined
    const next = BotSchema.parse({ ...this.bots[index], ...patch, id, updatedAt: nowIso() })
    this.bots[index] = next
    this.saveBots()
    return next
  }

  /**
   * Upsert one Bot with its file identity preserved (config import).
   * @param bot - complete Bot document from a config bundle.
   * @returns the stored Bot.
   */
  importBot(bot: Bot): Bot {
    this.init()
    const parsed = BotSchema.parse(bot)
    const index = this.bots.findIndex(item => item.id === parsed.id)
    if (index >= 0) {
      const merged = BotSchema.parse({ ...parsed, createdAt: this.bots[index]!.createdAt })
      this.bots[index] = merged
      this.saveBots()
      return merged
    }
    this.bots.push(parsed)
    this.saveBots()
    return parsed
  }

  private saveBots(): void {
    writeJsonAtomic(this.paths.bots, this.bots)
  }

  /* ------------------------------------------------------------------ */
  /* projects                                                            */
  /* ------------------------------------------------------------------ */

  listProjects(): Project[] {
    this.init()
    return [...this.projects]
  }

  getProject(id: string): Project | undefined {
    return this.projects.find(project => project.id === id)
  }

  createProject(project: Omit<Project, 'createdAt' | 'updatedAt'>): Project {
    const at = nowIso()
    const next = ProjectSchema.parse({ ...project, createdAt: at, updatedAt: at })
    this.projects.push(next)
    this.saveProjects()
    return next
  }

  updateProject(id: string, patch: Partial<Project>): Project | undefined {
    const index = this.projects.findIndex(project => project.id === id)
    if (index < 0) return undefined
    const next = ProjectSchema.parse({ ...this.projects[index], ...patch, id, updatedAt: nowIso() })
    this.projects[index] = next
    this.saveProjects()
    return next
  }

  private saveProjects(): void {
    writeJsonAtomic(this.paths.projects, this.projects)
  }

  /* ------------------------------------------------------------------ */
  /* tasks                                                               */
  /* ------------------------------------------------------------------ */

  private tasksFile(projectId: string): string {
    return join(this.paths.tasksDir, `${projectId}.jsonl`)
  }

  listTasks(projectId: string): Task[] {
    this.init()
    if (!this.tasks.has(projectId)) {
      // The task file is an append-only fact log: updates append a new row, so
      // the loaded list keeps only the last record per task id.
      const latest = new Map<string, Task>()
      for (const row of readJsonl<Task>(this.tasksFile(projectId))) latest.set(row.id, row)
      this.tasks.set(projectId, [...latest.values()])
    }
    return [...(this.tasks.get(projectId) ?? [])]
  }

  getTask(projectId: string, taskId: string): Task | undefined {
    return this.listTasks(projectId).find(task => task.id === taskId)
  }

  createTask(projectId: string, task: Task): Task {
    const rows = this.listTasks(projectId)
    rows.push(task)
    this.tasks.set(projectId, rows)
    appendJsonl(this.tasksFile(projectId), task)
    this.refreshProjectSummary(projectId)
    return task
  }

  updateTask(projectId: string, taskId: string, patch: Partial<Task>): Task | undefined {
    const rows = this.listTasks(projectId)
    const index = rows.findIndex(task => task.id === taskId)
    if (index < 0) return undefined
    const next = TaskSchema.parse({ ...rows[index], ...patch, id: taskId, updatedAt: nowIso() })
    rows[index] = next
    this.tasks.set(projectId, rows)
    // Task updates are append-only facts; the latest record wins on reload.
    appendJsonl(this.tasksFile(projectId), next)
    this.refreshProjectSummary(projectId)
    return next
  }

  private refreshProjectSummary(projectId: string): void {
    const project = this.getProject(projectId)
    if (!project) return
    const tasks = this.tasks.get(projectId) ?? []
    const work = tasks.filter(task => task.kind !== 'gate' && task.kind !== 'integration')
    const integration = tasks.filter(task => task.kind === 'integration')
    const gates = tasks.filter(task => task.kind === 'gate')
    project.summaries = {
      ...project.summaries,
      taskCount: work.length + integration.length,
      doneCount: [...work, ...integration].filter(task => task.status === 'done').length,
      workCount: work.length,
      integrationCount: integration.length,
      gateCount: gates.length,
      gateDoneCount: gates.filter(task => task.status === 'done').length,
      lastActivityAt: nowIso(),
    }
    this.saveProjects()
  }

  /* ------------------------------------------------------------------ */
  /* feed: project messages + worker feedback                            */
  /* ------------------------------------------------------------------ */

  private feedFile(projectId: string): string {
    return join(this.paths.feedDir, `${projectId}.jsonl`)
  }

  listFeed(projectId: string): Array<StoredMessage | StoredFeedback> {
    this.init()
    if (!this.feed.has(projectId)) {
      this.feed.set(projectId, readJsonl<StoredMessage | StoredFeedback>(this.feedFile(projectId)))
    }
    return [...(this.feed.get(projectId) ?? [])]
  }

  appendMessage(message: ProjectMessage): ProjectMessage {
    const rows = this.listFeed(message.projectId)
    rows.push(message)
    this.feed.set(message.projectId, rows)
    appendJsonl(this.feedFile(message.projectId), message)
    return message
  }

  appendFeedback(feedback: Feedback): Feedback {
    const rows = this.listFeed(feedback.projectId)
    rows.push(feedback)
    this.feed.set(feedback.projectId, rows)
    appendJsonl(this.feedFile(feedback.projectId), feedback)
    return feedback
  }

  updateFeedback(projectId: string, feedbackId: string, patch: Partial<Feedback>): Feedback | undefined {
    const rows = this.listFeed(projectId)
    const index = rows.findIndex(row => 'kind' in row && row.id === feedbackId && 'authorBotId' in row)
    if (index < 0) return undefined
    const current = rows[index] as Feedback
    const next = { ...current, ...patch, id: feedbackId, updatedAt: nowIso() } as Feedback
    rows[index] = next
    this.feed.set(projectId, rows)
    appendJsonl(this.feedFile(projectId), next)
    return next
  }

  /* ------------------------------------------------------------------ */
  /* memory                                                              */
  /* ------------------------------------------------------------------ */

  private memoryFile(projectId: string): string {
    return join(this.paths.memoryDir, `${projectId}.jsonl`)
  }

  listMemory(projectId: string): MemoryEntry[] {
    this.init()
    if (!this.memory.has(projectId)) {
      this.memory.set(projectId, readJsonl<MemoryEntry>(this.memoryFile(projectId)))
    }
    return [...(this.memory.get(projectId) ?? [])]
  }

  appendMemory(entry: MemoryEntry): MemoryEntry {
    const rows = this.listMemory(entry.projectId)
    rows.push(entry)
    this.memory.set(entry.projectId, rows)
    appendJsonl(this.memoryFile(entry.projectId), entry)
    return entry
  }

  /* ------------------------------------------------------------------ */
  /* receipts                                                            */
  /* ------------------------------------------------------------------ */

  listReceipts(): MessageReceipt[] {
    this.init()
    return [...this.receipts]
  }

  createReceipt(receipt: MessageReceipt): MessageReceipt {
    this.receipts.push(receipt)
    appendJsonl(this.paths.receipts, receipt)
    return receipt
  }

  updateReceipt(id: string, patch: Partial<MessageReceipt>): MessageReceipt | undefined {
    const index = this.receipts.findIndex(receipt => receipt.id === id)
    if (index < 0) return undefined
    const next = { ...this.receipts[index], ...patch, id, updatedAt: nowIso() } as MessageReceipt
    this.receipts[index] = next
    appendJsonl(this.paths.receipts, next)
    return next
  }

  /* ------------------------------------------------------------------ */
  /* approvals                                                           */
  /* ------------------------------------------------------------------ */

  listApprovals(): Approval[] {
    this.init()
    return [...this.approvals]
  }

  getApproval(id: string): Approval | undefined {
    return this.listApprovals().find(approval => approval.id === id)
  }

  createApproval(approval: Approval): Approval {
    this.approvals.push(approval)
    writeJsonAtomic(this.paths.approvals, this.approvals)
    return approval
  }

  updateApproval(id: string, patch: Partial<Approval>): Approval | undefined {
    const index = this.approvals.findIndex(approval => approval.id === id)
    if (index < 0) return undefined
    const next = ApprovalSchema.parse({ ...this.approvals[index], ...patch, id, updatedAt: nowIso() })
    this.approvals[index] = next
    writeJsonAtomic(this.paths.approvals, this.approvals)
    return next
  }

  /* ------------------------------------------------------------------ */
  /* triggers                                                            */
  /* ------------------------------------------------------------------ */

  listTriggers(): Trigger[] {
    this.init()
    return [...this.triggers]
  }

  createTrigger(trigger: Trigger): Trigger {
    this.triggers.push(trigger)
    writeJsonAtomic(this.paths.triggers, this.triggers)
    return trigger
  }

  updateTrigger(id: string, patch: Partial<Trigger>): Trigger | undefined {
    const index = this.triggers.findIndex(trigger => trigger.id === id)
    if (index < 0) return undefined
    const next = TriggerSchema.parse({ ...this.triggers[index], ...patch, id, updatedAt: nowIso() })
    this.triggers[index] = next
    writeJsonAtomic(this.paths.triggers, this.triggers)
    return next
  }

  /**
   * Remove one trigger.
   * @param id - trigger identity.
   * @returns whether a trigger was removed.
   */
  deleteTrigger(id: string): boolean {
    const index = this.triggers.findIndex(trigger => trigger.id === id)
    if (index < 0) return false
    this.triggers.splice(index, 1)
    writeJsonAtomic(this.paths.triggers, this.triggers)
    return true
  }

  /**
   * Upsert one trigger with its file identity preserved (config import).
   * @param trigger - complete trigger document from a config bundle.
   * @returns the stored trigger.
   */
  importTrigger(trigger: Trigger): Trigger {
    this.init()
    const parsed = TriggerSchema.parse(trigger)
    const index = this.triggers.findIndex(item => item.id === parsed.id)
    if (index >= 0) {
      const merged = TriggerSchema.parse({ ...parsed, createdAt: this.triggers[index]!.createdAt })
      this.triggers[index] = merged
      writeJsonAtomic(this.paths.triggers, this.triggers)
      return merged
    }
    this.triggers.push(parsed)
    writeJsonAtomic(this.paths.triggers, this.triggers)
    return parsed
  }

  /* ------------------------------------------------------------------ */
  /* audit                                                               */
  /* ------------------------------------------------------------------ */

  appendAudit(event: AuditEvent): AuditEvent {
    appendJsonl(this.paths.audit, event)
    return event
  }

  listAuditAll(): AuditEvent[] {
    return readJsonl<AuditEvent>(this.paths.audit).reverse()
  }

  listAudit(limit = 200): AuditEvent[] {
    return this.listAuditAll().slice(0, limit)
  }

  /* ------------------------------------------------------------------ */
  /* project proposals                                                   */
  /* ------------------------------------------------------------------ */

  private saveProposals(): void {
    const object: Record<string, ProjectProposal> = {}
    for (const [id, proposal] of this.proposals) object[id] = proposal
    writeJsonAtomic(this.paths.proposals, object)
  }

  setProposal(proposal: ProjectProposal): ProjectProposal {
    this.proposals.set(proposal.id, proposal)
    this.saveProposals()
    return proposal
  }

  getProposal(id: string): ProjectProposal | undefined {
    return this.proposals.get(id)
  }

  findProposal(predicate: (proposal: ProjectProposal) => boolean): ProjectProposal | undefined {
    for (const proposal of this.proposals.values()) {
      if (predicate(proposal)) return proposal
    }
    return undefined
  }

  listProposals(filter: { sessionId?: string; status?: ProjectProposal['status'] } = {}): ProjectProposal[] {
    return [...this.proposals.values()].filter(proposal =>
      (filter.sessionId === undefined || proposal.sessionId === filter.sessionId)
      && (filter.status === undefined || proposal.status === filter.status),
    )
  }

  /* ------------------------------------------------------------------ */
  /* session links                                                       */
  /* ------------------------------------------------------------------ */

  private saveSessions(): void {
    const object: Record<string, SessionLink> = {}
    for (const [id, link] of this.sessionLinks) object[id] = link
    writeJsonAtomic(this.paths.sessions, object)
  }

  setSessionLink(link: SessionLink): SessionLink {
    this.sessionLinks.set(link.sessionId, link)
    this.saveSessions()
    return link
  }

  setTopicSegment(segment: TopicSegment): TopicSegment {
    this.topicSegments.set(segment.id, segment)
    writeJsonAtomic(this.paths.topics, [...this.topicSegments.values()])
    return segment
  }

  listTopicSegments(sessionId: string): TopicSegment[] {
    return [...this.topicSegments.values()]
      .filter(segment => segment.sessionId === sessionId)
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  }

  activeTopicSegment(sessionId: string): TopicSegment | undefined {
    return this.listTopicSegments(sessionId).find(segment => segment.status === 'active')
  }

  latestTopicForBot(botId: string): TopicSegment | undefined {
    return [...this.topicSegments.values()]
      .filter(segment => segment.botId === botId)
      .sort((a, b) => b.lastAt.localeCompare(a.lastAt))[0]
  }

  getSessionLink(sessionId: string): SessionLink | undefined {
    return this.sessionLinks.get(sessionId)
  }

  listSessionLinks(): SessionLink[] {
    return [...this.sessionLinks.values()]
  }

  findSessionLink(predicate: (link: SessionLink) => boolean): SessionLink | undefined {
    for (const link of this.sessionLinks.values()) {
      if (predicate(link)) return link
    }
    return undefined
  }

  /* ------------------------------------------------------------------ */
  /* IM bindings                                                         */
  /* ------------------------------------------------------------------ */

  private saveImBindings(): void {
    this.init()
    writeJsonAtomic(this.paths.imBindings, [...this.imBindings.values()])
  }

  /**
   * Insert or replace one IM binding.
   * @param binding - complete binding document.
   * @returns the stored binding.
   */
  setImBinding(binding: ImBinding): ImBinding {
    this.init()
    const parsed = ImBindingSchema.parse(binding)
    this.imBindings.set(parsed.id, parsed)
    this.saveImBindings()
    return parsed
  }

  /**
   * Read one IM binding by id.
   * @param id - binding identity.
   * @returns the binding, or undefined.
   */
  getImBinding(id: string): ImBinding | undefined {
    this.init()
    return this.imBindings.get(id)
  }

  /**
   * List IM bindings, optionally for one EA Bot or Session.
   * @param filter - optional Bot/session/scope filter.
   * @returns matching bindings.
   */
  listImBindings(filter: { botId?: string; sessionId?: string; scope?: 'personal' | 'project' } = {}): ImBinding[] {
    this.init()
    return [...this.imBindings.values()].filter(binding =>
      (filter.botId === undefined || binding.botId === filter.botId)
      && (filter.sessionId === undefined || binding.sessionId === filter.sessionId)
      && (filter.scope === undefined || binding.scope === filter.scope),
    )
  }

  /**
   * Update one IM binding.
   * @param id - binding identity.
   * @param patch - fields to replace.
   * @returns the updated binding, or undefined.
   */
  updateImBinding(id: string, patch: Partial<Omit<ImBinding, 'id' | 'createdAt'>>): ImBinding | undefined {
    const current = this.getImBinding(id)
    if (current === undefined) return undefined
    return this.setImBinding({ ...current, ...patch, id: current.id, createdAt: current.createdAt, updatedAt: nowIso() })
  }

  /**
   * Remove one IM binding.
   * @param id - binding identity.
   * @returns whether a binding was removed.
   */
  removeImBinding(id: string): boolean {
    this.init()
    if (!this.imBindings.delete(id)) return false
    this.saveImBindings()
    return true
  }

  /* ------------------------------------------------------------------ */
  /* management decisions                                                */
  /* ------------------------------------------------------------------ */

  /**
   * Append one supervisor decision.
   * @param decision - durable decision record.
   * @returns the stored record.
   */
  appendManagementDecision(decision: ManagementDecision): ManagementDecision {
    this.init()
    const parsed = ManagementDecisionSchema.parse(decision)
    this.managementDecisions.push(parsed)
    appendJsonl(this.paths.managementDecisions, parsed)
    return parsed
  }

  /**
   * List recent supervisor decisions.
   * @param limit - maximum records, newest first.
   * @returns decision records.
   */
  listManagementDecisions(limit = 20): ManagementDecision[] {
    this.init()
    return [...this.managementDecisions].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit)
  }

  /**
   * Mark one result as communicated to the user.
   * @param resultId - ResultEnvelope id.
   * @param channel - chat or IM channel.
   * @param note - optional report summary.
   * @returns the stored state.
   */
  markResultReported(resultId: string, channel = 'chat', note?: string): ReportState {
    this.init()
    const state = ReportStateSchema.parse({
      id: makeId('report'),
      resultId,
      reportedAt: nowIso(),
      channel,
      ...(note === undefined ? {} : { note }),
    })
    this.reportStates.set(resultId, state)
    appendJsonl(this.paths.reportStates, state)
    return state
  }

  /**
   * Whether a result has already been communicated.
   * @param resultId - ResultEnvelope id.
   * @returns whether it was reported.
   */
  isResultReported(resultId: string): boolean {
    this.init()
    return this.reportStates.has(resultId)
  }

  /* ------------------------------------------------------------------ */
  /* session-level delegations                                           */
  /* ------------------------------------------------------------------ */

  setDelegation(delegation: Delegation): Delegation {
    this.delegations.set(delegation.id, delegation)
    appendJsonl(this.paths.delegations, delegation)
    return delegation
  }

  updateDelegation(id: string, patch: Partial<Omit<Delegation, 'id' | 'createdAt'>>): Delegation | undefined {
    const current = this.delegations.get(id)
    if (!current) return undefined
    const next: Delegation = { ...current, ...patch, updatedAt: nowIso() }
    return this.setDelegation(next)
  }

  getDelegation(id: string): Delegation | undefined {
    return this.delegations.get(id)
  }

  findDelegation(predicate: (delegation: Delegation) => boolean): Delegation | undefined {
    for (const delegation of this.delegations.values()) {
      if (predicate(delegation)) return delegation
    }
    return undefined
  }

  listDelegations(filter: { parentSessionId?: string; childSessionId?: string; status?: Delegation['status'] } = {}): Delegation[] {
    return [...this.delegations.values()].filter(delegation =>
      (filter.parentSessionId === undefined || delegation.parentSessionId === filter.parentSessionId)
      && (filter.childSessionId === undefined || delegation.childSessionId === filter.childSessionId)
      && (filter.status === undefined || delegation.status === filter.status),
    )
  }

  /* ------------------------------------------------------------------ */
  /* attention                                                           */
  /* ------------------------------------------------------------------ */

  setAttention(attention: Attention): Attention {
    const parsed = AttentionSchema.parse(attention)
    this.attentions.set(parsed.id, parsed)
    appendJsonl(this.paths.attention, parsed)
    return parsed
  }

  updateAttention(id: string, patch: Partial<Omit<Attention, 'id' | 'createdAt'>>): Attention | undefined {
    const current = this.attentions.get(id)
    if (!current) return undefined
    return this.setAttention({ ...current, ...patch, updatedAt: nowIso() })
  }

  getAttention(id: string): Attention | undefined {
    return this.attentions.get(id)
  }

  listAttention(filter: { projectId?: string; status?: Attention['status']; parentSessionId?: string } = {}): Attention[] {
    return [...this.attentions.values()]
      .filter(item => filter.projectId === undefined || item.projectId === filter.projectId)
      .filter(item => filter.status === undefined || item.status === filter.status)
      .filter(item => filter.parentSessionId === undefined || item.parentSessionId === filter.parentSessionId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }


  /* ------------------------------------------------------------------ */
  /* calendar                                                           */
  /* ------------------------------------------------------------------ */

  setCalendarEvent(event: CalendarEvent): CalendarEvent {
    const parsed = CalendarEventSchema.parse(event)
    this.calendarEvents.set(parsed.id, parsed)
    appendJsonl(this.paths.calendarEvents, parsed)
    return parsed
  }

  getCalendarEvent(id: string): CalendarEvent | undefined {
    return this.calendarEvents.get(id)
  }

  listCalendarEvents(filter: { projectId?: string; from?: string; to?: string; projectIds?: readonly string[] } = {}): CalendarEvent[] {
    return [...this.calendarEvents.values()]
      .filter(event => filter.projectId === undefined || event.projectId === filter.projectId)
      .filter(event => filter.projectIds === undefined || filter.projectIds.includes(event.projectId))
      .filter(event => filter.from === undefined || event.date >= filter.from)
      .filter(event => filter.to === undefined || event.date <= filter.to)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title))
  }

  setCalendarNodeRequest(request: CalendarNodeRequest): CalendarNodeRequest {
    const parsed = CalendarNodeRequestSchema.parse(request)
    this.calendarRequests.set(parsed.id, parsed)
    appendJsonl(this.paths.calendarRequests, parsed)
    return parsed
  }

  getCalendarNodeRequest(id: string): CalendarNodeRequest | undefined {
    return this.calendarRequests.get(id)
  }

  listCalendarNodeRequests(filter: { projectId?: string; status?: CalendarNodeRequest['status']; nodeKey?: string } = {}): CalendarNodeRequest[] {
    return [...this.calendarRequests.values()]
      .filter(item => filter.projectId === undefined || item.projectId === filter.projectId)
      .filter(item => filter.status === undefined || item.status === filter.status)
      .filter(item => filter.nodeKey === undefined || item.nodeKey === filter.nodeKey)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  appendTokenUsage(record: TokenUsageRecord): TokenUsageRecord {
    const parsed = TokenUsageRecordSchema.parse(record)
    const key = `${parsed.sessionId}:${parsed.seq}`
    if (this.tokenUsageKeys.has(key)) {
      return this.tokenUsage.find(item => item.sessionId === parsed.sessionId && item.seq === parsed.seq) ?? parsed
    }
    this.tokenUsageKeys.add(key)
    this.tokenUsage.push(parsed)
    appendJsonl(this.paths.tokenUsage, parsed)
    return parsed
  }

  listTokenUsage(filter: { from?: string; to?: string; projectId?: string; botId?: string } = {}): TokenUsageRecord[] {
    return this.tokenUsage.filter(item =>
      (filter.from === undefined || item.date >= filter.from)
      && (filter.to === undefined || item.date <= filter.to)
      && (filter.projectId === undefined || item.projectId === filter.projectId)
      && (filter.botId === undefined || item.botId === filter.botId),
    )
  }

  /* ------------------------------------------------------------------ */
  /* project execution plans                                             */
  /* ------------------------------------------------------------------ */

  setProjectPlan(plan: ProjectExecutionPlan): ProjectExecutionPlan {
    const parsed = ProjectExecutionPlanSchema.parse(plan)
    this.projectPlans.set(parsed.projectId, parsed)
    appendJsonl(this.paths.projectPlans, parsed)
    return parsed
  }

  getProjectPlan(projectId: string): ProjectExecutionPlan | undefined {
    this.init()
    return this.projectPlans.get(projectId)
  }

  setTaskPlan(plan: TaskExecutionPlan): TaskExecutionPlan {
    const parsed = TaskExecutionPlanSchema.parse(plan)
    this.taskPlans.set(parsed.taskId, parsed)
    appendJsonl(this.paths.taskPlans, parsed)
    return parsed
  }

  getTaskPlan(taskId: string): TaskExecutionPlan | undefined {
    this.init()
    return this.taskPlans.get(taskId)
  }

  setDelegationPlan(plan: DelegationPlan): DelegationPlan {
    const parsed = DelegationPlanSchema.parse(plan)
    this.delegationPlans.set(parsed.delegationId, parsed)
    appendJsonl(this.paths.delegationPlans, parsed)
    return parsed
  }

  getDelegationPlan(delegationId: string): DelegationPlan | undefined {
    this.init()
    return this.delegationPlans.get(delegationId)
  }

  setDelegationDecision(decision: DelegationDecision): DelegationDecision {
    const parsed = DelegationDecisionSchema.parse(decision)
    this.delegationDecisions.set(parsed.id, parsed)
    appendJsonl(this.paths.delegationDecisions, parsed)
    return parsed
  }

  setTaskDecision(decision: TaskDecision): TaskDecision {
    const parsed = TaskDecisionSchema.parse(decision)
    this.taskDecisions.set(parsed.id, parsed)
    appendJsonl(this.paths.taskDecisions, parsed)
    return parsed
  }

  listTaskDecisions(taskId: string): TaskDecision[] {
    this.init()
    return [...this.taskDecisions.values()].filter(item => item.taskId === taskId)
  }

  listStageReminders(projectId?: string): StageReminder[] {
    this.init()
    return [...this.stageReminders.values()]
      .filter(item => projectId === undefined || item.projectId === projectId)
  }

  getStageReminder(key: string): StageReminder | undefined {
    this.init()
    return this.stageReminders.get(key)
  }

  setStageReminder(reminder: StageReminder): StageReminder {
    const parsed = StageReminderSchema.parse(reminder)
    this.stageReminders.set(parsed.key, parsed)
    appendJsonl(this.paths.stageReminders, parsed)
    return parsed
  }

  listDelegationDecisions(delegationId: string): DelegationDecision[] {
    this.init()
    return [...this.delegationDecisions.values()]
      .filter(item => item.delegationId === delegationId)
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
  }

  /* ------------------------------------------------------------------ */
  /* task events                                                         */
  /* ------------------------------------------------------------------ */

  private taskEventsFile(projectId: string): string {
    return join(this.paths.tasksDir, `${projectId}.events.jsonl`)
  }

  appendTaskEvent(projectId: string, event: TaskEvent): TaskEvent {
    appendJsonl(this.taskEventsFile(projectId), event)
    return event
  }

  listTaskEvents(projectId: string): TaskEvent[] {
    return readJsonl<TaskEvent>(this.taskEventsFile(projectId))
  }
}

export function createStore(root?: string): EnterpriseStore {
  const store = new EnterpriseStore(root)
  store.init()
  return store
}
