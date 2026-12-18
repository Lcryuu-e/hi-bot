/**
 * @ea/shared — domain schemas and wire types shared by the Cordis host plugin
 * and the DSH client plugin.
 *
 * The host is the single writer for every entity here. The client only sends
 * validated API requests and renders responses. Keep this module free of Node
 * and browser imports so both bundles can use it.
 */
import { z } from 'zod'

/* ------------------------------------------------------------------ */
/* primitives                                                          */
/* ------------------------------------------------------------------ */

export const IsoDate = z.string().min(1)
export const Id = z.string().min(1).max(200)

export const ApiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
})
export type ApiError = z.infer<typeof ApiErrorSchema>

export const EntityMeta = {
  id: Id,
  createdAt: IsoDate,
  updatedAt: IsoDate,
}

/* ------------------------------------------------------------------ */
/* business flows                                                      */
/* ------------------------------------------------------------------ */

/** One document a flow node must produce. */
export const ArtifactRuleSchema = z.object({
  minBytes: z.number().int().nonnegative().optional(),
  maxBytes: z.number().int().nonnegative().optional(),
  minLines: z.number().int().nonnegative().optional(),
  maxLines: z.number().int().nonnegative().optional(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
})
export type ArtifactRule = z.infer<typeof ArtifactRuleSchema>

export const FlowOutputSchema = z.object({
  id: Id,
  title: z.string().min(1).max(120),
  /** Expected format label, e.g. markdown / docx / xlsx. */
  format: z.string().max(40).default('markdown'),
  required: z.boolean().default(true),
  /** Structure and content requirements. */
  spec: z.string().max(4000).default(''),
  /** Optional deterministic validation rules. */
  rules: ArtifactRuleSchema.optional(),
})
export type FlowOutput = z.infer<typeof FlowOutputSchema>

/** One step of a flow: what to do, what to deliver, how it is accepted. */
export const FlowNodeSchema = z.object({
  id: Id,
  title: z.string().min(1).max(120),
  brief: z.string().max(4000).default(''),
  outputs: z.array(FlowOutputSchema).default([]),
  acceptance: z.array(z.string()).default([]),
  /** Whether completing this step needs human approval. */
  approval: z.boolean().default(false),
  position: z.object({ x: z.number(), y: z.number() }),
})
export type FlowNode = z.infer<typeof FlowNodeSchema>

export const FlowEdgeSchema = z.object({
  id: Id,
  from: Id,
  to: Id,
})
export type FlowEdge = z.infer<typeof FlowEdgeSchema>

export const FlowGraphSchema = z.object({
  nodes: z.array(FlowNodeSchema).default([]),
  edges: z.array(FlowEdgeSchema).default([]),
  viewport: z.object({ x: z.number(), y: z.number(), zoom: z.number() }).optional(),
})
export type FlowGraph = z.infer<typeof FlowGraphSchema>

/** The graph copy a project keeps so later preset edits cannot rewrite it. */
export const ProjectFlowSnapshotSchema = z.object({
  id: Id,
  name: z.string().min(1).max(120),
  nodes: z.array(z.object({
    id: Id,
    title: z.string().min(1).max(120),
    position: z.object({ x: z.number(), y: z.number() }),
    outputCount: z.number().int().nonnegative().default(0),
    acceptanceCount: z.number().int().nonnegative().default(0),
    approval: z.boolean().default(false),
  })).default([]),
  edges: z.array(z.object({ from: Id, to: Id })).default([]),
})
export type ProjectFlowSnapshot = z.infer<typeof ProjectFlowSnapshotSchema>

/** A reusable business flow: project defaults plus a graph of nodes. */
export const BusinessFlowSchema = z.object({
  ...EntityMeta,
  name: z.string().min(1).max(120),
  description: z.string().max(2000).default(''),
  enabled: z.boolean().default(true),
  ontologyDomain: z.string().min(1).max(120).default('project-delivery'),
  project: z.object({
    goal: z.string().default(''),
    scope: z.string().default(''),
    successCriteria: z.array(z.string()).default([]),
  }).default({ goal: '', scope: '', successCriteria: [] }),
  /** Workspace-wide document rules applied to every node. */
  docPolicy: z.string().max(4000).default(''),
  graph: FlowGraphSchema.default({ nodes: [], edges: [] }),
  /** Optimistic-concurrency counter for the editor. */
  version: z.number().int().positive().default(1),
})
export type BusinessFlow = z.infer<typeof BusinessFlowSchema>

export const BusinessFlowCreateSchema = BusinessFlowSchema.omit({ id: true, createdAt: true, updatedAt: true }).partial({
  description: true,
  enabled: true,
  ontologyDomain: true,
  project: true,
  docPolicy: true,
  graph: true,
  version: true,
})
export type BusinessFlowCreate = z.infer<typeof BusinessFlowCreateSchema>

export const BusinessFlowUpdateSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
  enabled: z.boolean().optional(),
  ontologyDomain: z.string().min(1).max(120).optional(),
  project: z.object({
    goal: z.string().optional(),
    scope: z.string().optional(),
    successCriteria: z.array(z.string()).optional(),
  }).optional(),
  docPolicy: z.string().max(4000).optional(),
  graph: FlowGraphSchema.optional(),
  /** Version the editor loaded; a mismatch is a conflict. */
  version: z.number().int().positive(),
})
export type BusinessFlowUpdate = z.infer<typeof BusinessFlowUpdateSchema>

/**
 * Order flow nodes so every dependency is created before its dependents.
 * @param graph - flow graph; a cycle is reported instead of thrown.
 * @returns the ordered nodes and whether the remaining nodes form a cycle.
 */
export function analyzeFlowGraph(graph: FlowGraph): { order: FlowNode[]; cycle: boolean } {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const pending = new Map<string, number>()
  const dependents = new Map<string, string[]>()
  for (const node of graph.nodes) pending.set(node.id, 0)
  for (const edge of graph.edges) {
    if (!byId.has(edge.from) || !byId.has(edge.to)) continue
    pending.set(edge.to, (pending.get(edge.to) ?? 0) + 1)
    const list = dependents.get(edge.from) ?? []
    list.push(edge.to)
    dependents.set(edge.from, list)
  }
  const queue = graph.nodes.filter(node => (pending.get(node.id) ?? 0) === 0).map(node => node.id)
  const order: FlowNode[] = []
  while (queue.length > 0) {
    const id = queue.shift()!
    const node = byId.get(id)
    if (node !== undefined) order.push(node)
    for (const next of dependents.get(id) ?? []) {
      const count = (pending.get(next) ?? 0) - 1
      pending.set(next, count)
      if (count === 0) queue.push(next)
    }
  }
  return { order, cycle: order.length !== graph.nodes.length }
}

/**
 * Validate a flow graph before it is saved or instantiated.
 * @param graph - candidate graph.
 * @returns human-readable problems; empty when the graph is usable.
 */
export function validateFlowGraph(graph: FlowGraph): string[] {
  const errors: string[] = []
  if (graph.nodes.length === 0) errors.push('流程至少需要一个节点')
  if (graph.nodes.length > 50) errors.push('节点不能超过 50 个')
  if (graph.edges.length > 100) errors.push('连线不能超过 100 条')
  const ids = new Set<string>()
  for (const node of graph.nodes) {
    if (node.id.trim() === '') errors.push('节点缺少 ID')
    else if (ids.has(node.id)) errors.push(`节点 ID 重复：${node.id}`)
    ids.add(node.id)
    if (node.title.trim() === '') errors.push(`节点「${node.id}」缺少标题`)
  }
  const pairs = new Set<string>()
  const edgeIds = new Set<string>()
  for (const edge of graph.edges) {
    if (edgeIds.has(edge.id)) errors.push(`连线 ID 重复：${edge.id}`)
    edgeIds.add(edge.id)
    if (!ids.has(edge.from) || !ids.has(edge.to)) errors.push(`连线指向不存在的节点：${edge.from} → ${edge.to}`)
    if (edge.from === edge.to) errors.push('节点不能连向自己')
    const pair = `${edge.from}:${edge.to}`
    if (pairs.has(pair)) errors.push(`重复连线：${pair}`)
    pairs.add(pair)
  }
  if (analyzeFlowGraph(graph).cycle) errors.push('流程存在循环依赖，请断开一条箭头')
  return errors
}

/**
 * Compose the task brief a flow node produces: the node text, the workspace
 * document policy, and the required output documents.
 * @param flow - flow supplying the document policy.
 * @param node - node being instantiated.
 * @returns markdown-ish task brief.
 */
export function buildFlowTaskBrief(flow: Pick<BusinessFlow, 'docPolicy'>, node: FlowNode): string {
  const lines: string[] = []
  if (node.brief.trim() !== '') lines.push(node.brief.trim(), '')
  if (flow.docPolicy.trim() !== '') lines.push('## 文档通用规范', flow.docPolicy.trim(), '')
  if (node.outputs.length > 0) {
    lines.push('## 本节点必须交付的文档')
    for (const output of node.outputs) {
      const required = output.required ? '必须' : '可选'
      const spec = output.spec.trim() === '' ? '' : `：${output.spec.trim()}`
      lines.push(`- ${output.title}（${output.format}，${required}）${spec}`)
    }
    lines.push('')
  }
  if (node.acceptance.length > 0) {
    lines.push('## 验收标准', ...node.acceptance.map(item => `- ${item}`))
  }
  return lines.join('\n').trim() === '' ? node.title : lines.join('\n').trim()
}

/* ------------------------------------------------------------------ */
/* bots                                                                */
/* ------------------------------------------------------------------ */

export const BotKind = z.enum(['lead', 'worker'])
export type BotKind = z.infer<typeof BotKind>

export const ModelConfig = z.object({
  provider: z.string().min(1).default('deepseek-account'),
  model: z.string().min(1).default('deepseek-flash'),
  reasoningEffort: z.string().optional(),
})
export type ModelConfig = z.infer<typeof ModelConfig>

export const ToolPolicy = z.object({
  /** `*` means every globally visible tool; an array is an allowlist by name. */
  allow: z.union([z.literal('*'), z.array(z.string())]).default('*'),
  deny: z.array(z.string()).default([]),
})
export type ToolPolicy = z.infer<typeof ToolPolicy>

export const ApprovalPolicy = z.enum(['inherit', 'strict', 'auto'])
export type ApprovalPolicy = z.infer<typeof ApprovalPolicy>

/** How proactively the lead may report task outcomes to the user. */
export const ReportingPolicySchema = z.object({
  mode: z.enum(['quiet', 'milestones', 'verbose']).default('milestones'),
  /** Coalesce low-priority outcomes inside this window. */
  batchWindowMinutes: z.number().int().positive().max(1440).default(15),
  /** Local quiet hours; decisions and failures may still be reported. */
  quietHours: z.object({
    start: z.string().default('22:00'),
    end: z.string().default('08:00'),
  }).default({ start: '22:00', end: '08:00' }),
  /** Event classes the lead may proactively report. */
  reportOn: z.array(z.enum(['decision', 'final', 'failed', 'blocked', 'risk'])).default(['decision', 'final', 'failed', 'blocked', 'risk']),
})
export type ReportingPolicy = z.infer<typeof ReportingPolicySchema>

/** One result that has already been communicated to the user. */
export const ReportStateSchema = z.object({
  id: Id,
  resultId: z.string().min(1),
  reportedAt: IsoDate,
  channel: z.string().default('chat'),
  note: z.string().optional(),
})
export type ReportState = z.infer<typeof ReportStateSchema>

/** One supervisor decision recorded for audit and later judgment. */
export const ManagementDecisionSchema = z.object({
  id: Id,
  botId: Id,
  decision: z.string().min(1).max(120),
  rationale: z.string().min(1).max(2000),
  relatedDelegationId: z.string().optional(),
  nextStep: z.string().max(500).optional(),
  createdAt: IsoDate,
})
export type ManagementDecision = z.infer<typeof ManagementDecisionSchema>

/** One normalized result from a delegation or project task. */
export const ResultEnvelopeSchema = z.object({
  id: Id,
  source: z.enum(['delegation', 'task']),
  sourceId: z.string().min(1),
  audience: z.enum(['user', 'internal']).optional(),
  parentSessionId: z.string().optional(),
  executionSessionId: z.string().optional(),
  botId: Id,
  botName: z.string().optional(),
  projectId: Id.optional(),
  taskId: Id.optional(),
  title: z.string().min(1),
  status: z.enum(['running', 'review', 'done', 'failed', 'cancelled']),
  /** Human-readable current stage, e.g. 执行中 / 返工中 / 待验收. */
  stage: z.string().optional(),
  reworkCount: z.number().int().nonnegative().optional(),
  dependencies: z.array(z.string()).optional(),
  summary: z.string().default(''),
  artifacts: z.array(z.object({
    name: z.string(),
    path: z.string().optional(),
    sizeLabel: z.string().optional(),
    note: z.string().optional(),
  })).default([]),
  evidence: z.array(z.string()).default([]),
  verification: z.string().optional(),
  memoryCandidates: z.array(z.string()).default([]),
  error: z.string().optional(),
  createdAt: IsoDate,
  updatedAt: IsoDate,
})
export type ResultEnvelope = z.infer<typeof ResultEnvelopeSchema>

/** One IM chat bound to an EA Bot Session. */
export const ImBindingSchema = z.object({
  ...EntityMeta,
  botId: Id,
  channel: z.enum(['feishu', 'dingtalk', 'wecom', 'wecom-app', 'weixin']),
  /** dsh-im bot id, not the EA Bot id. */
  imBotId: z.string().min(1).max(160),
  sessionId: z.string().min(1),
  /** Saved proactive-delivery target, when one exists. */
  targetId: z.string().min(1).max(160).optional(),
  /** Channel conversation key, when known. */
  conversationKey: z.string().min(1).optional(),
  direction: z.enum(['inbound', 'outbound', 'both']).default('both'),
  /** Project bindings may only point at the project lead. */
  scope: z.enum(['personal', 'project']).default('personal'),
  enabled: z.boolean().default(true),
})
export type ImBinding = z.infer<typeof ImBindingSchema>

/** Action a real routine performs when its Trigger fires. */
export const RoutineActionSchema = z.object({
  kind: z.enum(['wake_session', 'create_task', 'notify']).default('wake_session'),
  sessionId: z.string().optional(),
  projectId: Id.optional(),
  prompt: z.string().default(''),
  title: z.string().optional(),
  brief: z.string().optional(),
})
export type RoutineAction = z.infer<typeof RoutineActionSchema>

/** One recurring routine shown on the Bot profile panel. */
export const BotRoutineSchema = z.object({
  id: Id,
  title: z.string().min(1).max(160),
  /** Trigger line rendered under the title, e.g. "工作日 09:51". */
  schedule: z.string().default(''),
  type: z.enum(['cron', 'event']).default('cron'),
  cron: z.string().default(''),
  event: z.string().default(''),
  timezone: z.string().default('Asia/Shanghai'),
  action: RoutineActionSchema.optional(),
  /** IM channel that receives the routine outcome. */
  delivery: z.object({
    channel: z.enum(['feishu', 'dingtalk', 'wecom', 'wecom-app', 'weixin']),
  }).optional(),
  /** Trigger created by RoutineService; absent on legacy prompt-only rows. */
  triggerId: z.string().optional(),
  /** Prepare trigger for two-phase confirmation. */
  prepareTriggerId: z.string().optional(),
  /** Minutes before the dispatch time to prepare and ask for confirmation. */
  confirmBeforeMinutes: z.number().int().positive().max(1440).optional(),
  /** Scan the Bot workspace after the run and deliver newly created artifacts. */
  captureArtifacts: z.boolean().default(false),
  /** Who created it; the panel shows the label verbatim. */
  source: z.enum(['bot', 'admin']).default('bot'),
  enabled: z.boolean().default(true),
  lastRunAt: IsoDate.optional(),
  nextRunAt: IsoDate.optional(),
  lastResult: z.string().optional(),
})
export type BotRoutine = z.infer<typeof BotRoutineSchema>

/** One library file on the Bot profile panel; editable through the Bot patch route. */
export const BotLibraryFileSchema = z.object({
  id: Id,
  group: z.enum(['role', 'work', 'constraint']),
  title: z.string().min(1).max(200),
  /** ISO date shown as the file's "updated" line. */
  updatedAt: IsoDate.optional(),
  /** Where the content is maintained. */
  source: z.string().default('后台配置'),
  body: z.string().default(''),
})
export type BotLibraryFile = z.infer<typeof BotLibraryFileSchema>

/** One file inside an imported skill directory. */
export const BotSkillFileSchema = z.object({
  path: z.string().min(1),
  size: z.number().int().nonnegative(),
  sha256: z.string().min(1),
  kind: z.enum(['markdown', 'text', 'binary']),
})
export type BotSkillFile = z.infer<typeof BotSkillFileSchema>

/** Provenance for a GitHub-imported skill. */
export const GithubSkillSourceSchema = z.object({
  kind: z.literal('github'),
  url: z.string().min(1),
  repo: z.string().min(1),
  path: z.string().min(1),
  ref: z.string().min(1),
  commit: z.string().min(1),
  license: z.string().optional(),
  contentHash: z.string().min(1),
  importMode: z.enum(['directory', 'file']),
})

/** Provenance for a skill imported from a local directory. */
export const LocalSkillSourceSchema = z.object({
  kind: z.literal('local'),
  path: z.string().min(1),
  license: z.string().optional(),
  contentHash: z.string().min(1),
  importMode: z.enum(['directory', 'file']),
})

export const BotSkillSourceSchema = z.discriminatedUnion('kind', [GithubSkillSourceSchema, LocalSkillSourceSchema])
export type BotSkillSource = z.infer<typeof BotSkillSourceSchema>

/** One Bot-scoped skill loaded through the native DSH skill catalog. */
export const BotSkillSchema = z.object({
  id: Id,
  /** Kebab-case skill name used by the model and /name invocation. */
  name: z.string().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: z.string().min(1).max(2000),
  /** Markdown instructions loaded on demand. */
  content: z.string().min(1),
  enabled: z.boolean().default(true),
  modelInvocable: z.boolean().default(true),
  userInvocable: z.boolean().default(true),
  /** Files stored under the Bot's private skill directory. */
  files: z.array(BotSkillFileSchema).default([]),
  /** Absolute private resource directory, when the skill was imported. */
  resourceRoot: z.string().optional(),
  source: BotSkillSourceSchema.optional(),
  updatedAt: IsoDate.optional(),
})
export type BotSkill = z.infer<typeof BotSkillSchema>

export const BotSchema = z.object({
  ...EntityMeta,
  name: z.string().min(1).max(80),
  kind: BotKind,
  role: z.string().min(1).max(200),
  persona: z.string().min(1),
  avatar: z.string().optional(),
  model: ModelConfig,
  toolPolicy: ToolPolicy,
  knowledgeScopes: z.array(z.string()).default([]),
  approvalPolicy: ApprovalPolicy.default('inherit'),
  maxStepsPerTask: z.number().int().positive().max(500).default(40),
  enabled: z.boolean().default(true),
  /** Avatar fill used by the sidebar, cards and handoff rows. */
  avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** One-line recent activity rendered under the Bot's name. */
  activity: z.string().max(200).optional(),
  /** Long-form job description shown on the profile panel. */
  profile: z.string().default(''),
  /** Recurring routines listed on the profile panel. */
  routines: z.array(BotRoutineSchema).default([]),
  /** Library files grouped on the 「资料库」 tab. */
  library: z.array(BotLibraryFileSchema).default([]),
  /** Bot-scoped skills; only these are registered into the Bot's agent scope. */
  skills: z.array(BotSkillSchema).optional(),
})
export type Bot = z.infer<typeof BotSchema>

export const BotCreateSchema = BotSchema.omit({ id: true, createdAt: true, updatedAt: true }).partial({
  avatar: true,
  knowledgeScopes: true,
  approvalPolicy: true,
  maxStepsPerTask: true,
  enabled: true,
  toolPolicy: true,
  avatarColor: true,
  activity: true,
  profile: true,
  routines: true,
  library: true,
  skills: true,
})
export type BotCreate = z.infer<typeof BotCreateSchema>
export const BotPatchSchema = BotCreateSchema.partial()
export type BotPatch = z.infer<typeof BotPatchSchema>

/* ------------------------------------------------------------------ */
/* projects                                                            */
/* ------------------------------------------------------------------ */

export const ProjectStatus = z.enum(['planning', 'active', 'paused', 'completed', 'archived'])
export type ProjectStatus = z.infer<typeof ProjectStatus>

export const ProjectSchema = z.object({
  ...EntityMeta,
  name: z.string().min(1).max(160),
  goal: z.string().min(1),
  scope: z.string().default(''),
  successCriteria: z.array(z.string()).default([]),
  status: ProjectStatus.default('planning'),
  leadBotId: Id,
  memberBotIds: z.array(Id).default([]),
  workspacePath: z.string().min(1),
  ontologyDomain: z.string().default('project-delivery'),
  /** Flow the project was created from (absent for ad-hoc projects). */
  flowId: Id.optional(),
  /** Frozen graph copy used by the project's read-only flow view. */
  flow: ProjectFlowSnapshotSchema.optional(),
  createdBy: z.enum(['user', 'lead']).default('lead'),
  /** When the project reached completed; set with the transition. */
  deliveredAt: IsoDate.optional(),
  summaries: z
    .object({
      taskCount: z.number().int().nonnegative().default(0),
      doneCount: z.number().int().nonnegative().default(0),
      workCount: z.number().int().nonnegative().optional(),
      integrationCount: z.number().int().nonnegative().optional(),
      gateCount: z.number().int().nonnegative().optional(),
      gateDoneCount: z.number().int().nonnegative().optional(),
      openApprovals: z.number().int().nonnegative().default(0),
      lastActivityAt: IsoDate.optional(),
    })
    .default({ taskCount: 0, doneCount: 0, openApprovals: 0 }),
})
export type Project = z.infer<typeof ProjectSchema>

export const ProjectCreateSchema = z.object({
  name: z.string().min(1).max(160),
  goal: z.string().min(1),
  scope: z.string().optional(),
  successCriteria: z.array(z.string()).optional(),
  memberBotIds: z.array(Id).optional(),
  ontologyDomain: z.string().optional(),
  /** Seed the project from this business flow. */
  flowId: Id.optional(),
  createdBy: z.enum(['user', 'lead']).optional(),
})
export type ProjectCreate = z.infer<typeof ProjectCreateSchema>

/* ------------------------------------------------------------------ */
/* project calendar + token usage                                      */
/* ------------------------------------------------------------------ */

export const CalendarDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
export const CalendarTimeSchema = z.string().regex(/^\d{2}:\d{2}$/)
export const CalendarEventKind = z.enum(['milestone', 'delivery', 'review', 'meeting', 'reminder'])
export type CalendarEventKind = z.infer<typeof CalendarEventKind>
export const CalendarEventStatus = z.enum(['planned', 'done', 'cancelled'])
export type CalendarEventStatus = z.infer<typeof CalendarEventStatus>

export const CalendarEventSchema = z.object({
  id: Id,
  projectId: Id,
  title: z.string().min(1).max(160),
  date: CalendarDateSchema,
  time: CalendarTimeSchema.optional(),
  kind: CalendarEventKind.default('milestone'),
  status: CalendarEventStatus.default('planned'),
  taskId: Id.optional(),
  nodeKey: z.string().min(1).max(160).optional(),
  note: z.string().max(1000).optional(),
  planId: Id.optional(),
  stageId: Id.optional(),
  role: z.enum(['stage_acceptance', 'stage_start', 'review_hold']).optional(),
  createdByType: z.enum(['bot', 'user']).default('bot'),
  createdByBotId: Id.optional(),
  createdBySessionId: z.string().min(1).optional(),
  updatedByBotId: Id.optional(),
  updatedBySessionId: z.string().min(1).optional(),
  version: z.number().int().nonnegative().default(1),
  createdAt: IsoDate,
  updatedAt: IsoDate,
  cancelledAt: IsoDate.optional(),
})
export type CalendarEvent = z.infer<typeof CalendarEventSchema>

export const CalendarEventCreateSchema = z.object({
  projectId: Id,
  title: z.string().min(1).max(160),
  date: CalendarDateSchema,
  time: CalendarTimeSchema.optional(),
  kind: CalendarEventKind.optional(),
  status: CalendarEventStatus.optional(),
  taskId: Id.optional(),
  nodeKey: z.string().min(1).max(160).optional(),
  note: z.string().max(1000).optional(),
  planId: Id.optional(),
  stageId: Id.optional(),
  role: z.enum(['stage_acceptance', 'stage_start', 'review_hold']).optional(),
  idempotencyKey: z.string().min(1).max(160).optional(),
})
export type CalendarEventCreate = z.infer<typeof CalendarEventCreateSchema>

export const CalendarEventPatchSchema = z.object({
  title: z.string().min(1).max(160).optional(),
  date: CalendarDateSchema.optional(),
  time: CalendarTimeSchema.optional(),
  kind: CalendarEventKind.optional(),
  status: CalendarEventStatus.optional(),
  note: z.string().max(1000).optional(),
  expectedVersion: z.number().int().nonnegative().optional(),
  reason: z.string().max(500).optional(),
})
export type CalendarEventPatch = z.infer<typeof CalendarEventPatchSchema>

export const CalendarNodeRequestStatus = z.enum(['pending', 'relayed', 'answered', 'confirmed', 'skipped'])
export type CalendarNodeRequestStatus = z.infer<typeof CalendarNodeRequestStatus>

export const CalendarNodeRequestSchema = z.object({
  id: Id,
  projectId: Id,
  nodeKey: z.string().min(1).max(160),
  title: z.string().min(1).max(160),
  kind: CalendarEventKind.default('milestone'),
  status: CalendarNodeRequestStatus.default('pending'),
  originSessionId: z.string().min(1).optional(),
  relaySessionId: z.string().min(1).optional(),
  requestedByBotId: Id.optional(),
  relayedByBotId: Id.optional(),
  question: z.string().min(1).max(500),
  answerText: z.string().max(500).optional(),
  confirmedDate: CalendarDateSchema.optional(),
  confirmedTime: CalendarTimeSchema.optional(),
  confirmedEventId: Id.optional(),
  version: z.number().int().nonnegative().default(1),
  createdAt: IsoDate,
  updatedAt: IsoDate,
})
export type CalendarNodeRequest = z.infer<typeof CalendarNodeRequestSchema>

export const CalendarNodeRequestCreateSchema = z.object({
  projectId: Id,
  nodeKey: z.string().min(1).max(160),
  title: z.string().min(1).max(160),
  kind: CalendarEventKind.optional(),
  question: z.string().min(1).max(500),
})
export type CalendarNodeRequestCreate = z.infer<typeof CalendarNodeRequestCreateSchema>

/** One provider-usage sample attributed to the Session's project and Bot. */
export const TokenUsageRecordSchema = z.object({
  id: Id,
  projectId: Id.optional(),
  botId: Id.optional(),
  sessionId: z.string().min(1),
  seq: z.number().int().nonnegative(),
  date: CalendarDateSchema,
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cacheReadTokens: z.number().int().nonnegative().default(0),
  cacheWriteTokens: z.number().int().nonnegative().default(0),
  totalTokens: z.number().int().nonnegative(),
  source: z.string().max(160).optional(),
  createdAt: IsoDate,
})
export type TokenUsageRecord = z.infer<typeof TokenUsageRecordSchema>
export const ProjectProposalStatus = z.enum(['pending', 'accepted', 'declined'])
export type ProjectProposalStatus = z.infer<typeof ProjectProposalStatus>

export const ProjectProposalSchema = z.object({
  id: Id,
  sessionId: z.string().min(1),
  name: z.string().min(1).max(160),
  goal: z.string().min(1),
  scope: z.string().default(''),
  successCriteria: z.array(z.string()).default([]),
  memberBotIds: z.array(Id).default([]),
  status: ProjectProposalStatus.default('pending'),
  createdAt: IsoDate,
  updatedAt: IsoDate,
})
export type ProjectProposal = z.infer<typeof ProjectProposalSchema>

export const ProjectPatchSchema = z.object({
  name: z.string().min(1).max(160).optional(),
  goal: z.string().min(1).optional(),
  scope: z.string().optional(),
  successCriteria: z.array(z.string()).optional(),
  status: ProjectStatus.optional(),
  memberBotIds: z.array(Id).optional(),
  ontologyDomain: z.string().optional(),
  /** Apply or change the business flow; applying instantiates its tasks once. */
  flowId: Id.optional(),
  /** Optimistic concurrency guard: the updatedAt the edit was based on. */
  expectedUpdatedAt: z.string().optional(),
})
export type ProjectPatch = z.infer<typeof ProjectPatchSchema>

/* ------------------------------------------------------------------ */
/* tasks                                                               */
/* ------------------------------------------------------------------ */

export const TaskStatus = z.enum([
  'todo',
  'ready',
  'planning',
  'running',
  'waiting_input',
  'review',
  'done',
  'failed',
  'cancelled',
])
export type TaskStatus = z.infer<typeof TaskStatus>

export const TaskPriority = z.enum(['low', 'normal', 'high', 'urgent'])
export type TaskPriority = z.infer<typeof TaskPriority>

/** Work executes; gate accepts its upstream work and is the report node. */
export const TaskKind = z.enum(['work', 'integration', 'gate'])
export type TaskKind = z.infer<typeof TaskKind>

export const TaskResultSchema = z.object({
  summary: z.string().default(''),
  output: z.string().default(''),
  evidence: z.array(z.string()).default([]),
  artifacts: z.array(z.string()).default([]),
  status: z.enum(['completed', 'blocked', 'failed']).default('completed'),
  completedAt: IsoDate.optional(),
})
export type TaskResult = z.infer<typeof TaskResultSchema>

export const TaskRevisionSchema = z.object({
  id: Id,
  brief: z.string(),
  acceptance: z.array(z.string()).default([]),
  actor: z.enum(['user', 'lead']),
  createdAt: IsoDate,
})
export type TaskRevision = z.infer<typeof TaskRevisionSchema>

/** Host-enforced checks for a gate's upstream artifact set. */
export const GateRulesSchema = z.object({
  /** Required artifact path or basename; missing any one rejects the gate. */
  requiredArtifacts: z.array(z.string()).default([]),
  /** Allowed file extensions, lower-case without the dot. */
  allowedExtensions: z.array(z.string()).default([]),
  /** Minimum byte size for every artifact. */
  minBytes: z.number().int().nonnegative().default(0),
})
export type GateRules = z.infer<typeof GateRulesSchema>

export const TaskReviewDecision = z.enum(['accepted', 'rework', 'escalated'])
export type TaskReviewDecision = z.infer<typeof TaskReviewDecision>

export const TaskReviewCriterionSchema = z.object({
  index: z.number().int().nonnegative(),
  met: z.boolean(),
  note: z.string().default(''),
})
export type TaskReviewCriterion = z.infer<typeof TaskReviewCriterionSchema>

export const TaskReviewSchema = z.object({
  decision: TaskReviewDecision,
  summary: z.string().default(''),
  criteria: z.array(TaskReviewCriterionSchema).default([]),
  reviewer: z.enum(['user', 'lead']).default('lead'),
  createdAt: IsoDate,
})
export type TaskReview = z.infer<typeof TaskReviewSchema>

export const ExpectedOutputSchema = z.object({
  title: z.string().min(1).max(200),
  format: z.string().max(32).default('md'),
  required: z.boolean().default(true),
  rules: ArtifactRuleSchema.optional(),
})
export type ExpectedOutput = z.infer<typeof ExpectedOutputSchema>

export const TaskSchema = z.object({
  ...EntityMeta,
  projectId: Id,
  kind: TaskKind.optional(),
  title: z.string().min(1).max(200),
  brief: z.string().min(1),
  acceptance: z.array(z.string()).default([]),
  expectedOutputs: z.array(ExpectedOutputSchema).default([]),
  assigneeBotId: Id.optional(),
  status: TaskStatus.default('todo'),
  priority: TaskPriority.default('normal'),
  dependsOn: z.array(Id).default([]),
  /** Flow node this task instantiates, for the project's flow view. */
  flowNodeId: Id.optional(),
  sessionId: z.string().optional(),
  workspacePath: z.string().optional(),
  result: TaskResultSchema.optional(),
  /** Gate-only validation rules. */
  gateRules: GateRulesSchema.optional(),
  review: TaskReviewSchema.optional(),
  reviewState: z.enum(['pending', 'accepted', 'rework', 'escalated']).optional(),
  artifacts: z.array(z.string()).default([]),
  approvals: z.array(Id).default([]),
  revisions: z.array(TaskRevisionSchema).default([]),
  maxRework: z.number().int().nonnegative().default(3),
  reworkCount: z.number().int().nonnegative().default(0),
  /** Automatic reassignments already spent on this task. */
  autoReassignCount: z.number().int().nonnegative().optional(),
  createdBy: z.enum(['user', 'lead']).default('lead'),
})
export type Task = z.infer<typeof TaskSchema>

export const TaskCreateSchema = z.object({
  kind: TaskKind.optional(),
  title: z.string().min(1).max(200),
  brief: z.string().min(1),
  acceptance: z.array(z.string()).optional(),
  expectedOutputs: z.array(ExpectedOutputSchema).optional(),
  gateRules: GateRulesSchema.optional(),
  assigneeBotId: Id.optional(),
  priority: TaskPriority.optional(),
  dependsOn: z.array(Id).optional(),
  flowNodeId: Id.optional(),
  createdBy: z.enum(['user', 'lead']).optional(),
})
export type TaskCreate = z.infer<typeof TaskCreateSchema>

export const TaskPatchSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  brief: z.string().min(1).optional(),
  acceptance: z.array(z.string()).optional(),
  assigneeBotId: Id.optional(),
  status: TaskStatus.optional(),
  priority: TaskPriority.optional(),
  dependsOn: z.array(Id).optional(),
  result: TaskResultSchema.optional(),
  artifacts: z.array(z.string()).optional(),
})
export type TaskPatch = z.infer<typeof TaskPatchSchema>

export const TaskInterruptSchema = z.object({
  reason: z.string().default('user requested stop'),
  clearInbox: z.boolean().default(false),
})

/* ------------------------------------------------------------------ */
/* session-level Bot delegation                                        */
/* ------------------------------------------------------------------ */

export const DelegationStatus = z.enum(['planning', 'running', 'review', 'done', 'failed', 'cancelled'])
export type DelegationStatus = z.infer<typeof DelegationStatus>

/** The lightweight baseline for a task that has no project flow. */
export const DelegationIntentSchema = z.object({
  goal: z.string().default(''),
  deliverable: z.string().default(''),
  scope: z.string().default(''),
  nonGoals: z.array(z.string()).default([]),
  assumptions: z.array(z.string()).default([]),
  constraints: z.array(z.string()).default([]),
})
export type DelegationIntent = z.infer<typeof DelegationIntentSchema>

export const DelegationArtifactSchema = z.object({
  name: z.string().min(1),
  path: z.string().optional(),
  sizeLabel: z.string().optional(),
  note: z.string().optional(),
})
export type DelegationArtifact = z.infer<typeof DelegationArtifactSchema>

export const DelegationSchema = z.object({
  id: Id,
  parentSessionId: z.string().min(1),
  childSessionId: z.string().min(1),
  botId: Id,
  title: z.string().min(1).max(200),
  brief: z.string().min(1),
  /** User-facing deliveries may go to IM; internal verification stays in the lead. */
  audience: z.enum(['user', 'internal']).optional(),
  /** Only an explicit IM request or an IM-origin command enables this. */
  deliverToIm: z.boolean().optional(),
  acceptance: z.array(z.string()).optional(),
  intent: DelegationIntentSchema.optional(),
  planState: z.enum(['planning', 'approved', 'rejected']).optional(),
  workspacePath: z.string().optional(),
  status: DelegationStatus.default('planning'),
  summary: z.string().optional(),
  /** Worker's own check, for the supervisor's judgment (not a required gate). */
  selfCheck: z.string().optional(),
  confidence: z.enum(['low', 'medium', 'high']).optional(),
  limitations: z.array(z.string()).optional(),
  review: TaskReviewSchema.optional(),
  reviewState: z.enum(['pending', 'accepted', 'rework', 'escalated']).optional(),
  reworkCount: z.number().int().nonnegative().optional(),
  maxRework: z.number().int().nonnegative().optional(),
  artifacts: z.array(DelegationArtifactSchema).default([]),
  error: z.string().optional(),
  createdAt: IsoDate,
  updatedAt: IsoDate,
})
export type Delegation = z.infer<typeof DelegationSchema>
export type TaskInterrupt = z.infer<typeof TaskInterruptSchema>

export const TaskSteerSchema = z.object({
  message: z.string().min(1),
  actor: z.enum(['user', 'lead']).default('user'),
})
export type TaskSteer = z.infer<typeof TaskSteerSchema>

export const TaskReviseSchema = z.object({
  brief: z.string().min(1).optional(),
  acceptance: z.array(z.string()).optional(),
  message: z.string().optional(),
  actor: z.enum(['user', 'lead']).default('user'),
})
export type TaskRevise = z.infer<typeof TaskReviseSchema>

/* ------------------------------------------------------------------ */
/* project conversation, events, feedback                              */
/* ------------------------------------------------------------------ */

export const FeedAuthorType = z.enum(['user', 'lead', 'worker', 'system'])
export type FeedAuthorType = z.infer<typeof FeedAuthorType>

export const FeedbackKind = z.enum([
  'progress',
  'blocker',
  'delivery',
  'review_request',
  'handoff',
  'peer_review',
])
export type FeedbackKind = z.infer<typeof FeedbackKind>

export const FeedbackStatus = z.enum(['new', 'seen', 'handled', 'closed'])
export type FeedbackStatus = z.infer<typeof FeedbackStatus>

export const FeedbackSchema = z.object({
  ...EntityMeta,
  projectId: Id,
  taskId: Id.optional(),
  authorBotId: Id,
  authorType: FeedAuthorType.default('worker'),
  kind: FeedbackKind,
  content: z.string().min(1),
  evidence: z.array(z.string()).default([]),
  targetBotId: Id.optional(),
  targetTaskId: Id.optional(),
  requiresAttention: z.boolean().default(false),
  status: FeedbackStatus.default('new'),
  handledBy: Id.optional(),
  handledAt: IsoDate.optional(),
})
export type Feedback = z.infer<typeof FeedbackSchema>

export const FeedbackCreateSchema = z.object({
  taskId: Id.optional(),
  kind: FeedbackKind,
  content: z.string().min(1),
  evidence: z.array(z.string()).optional(),
  targetBotId: Id.optional(),
  targetTaskId: Id.optional(),
  requiresAttention: z.boolean().optional(),
})
export type FeedbackCreate = z.infer<typeof FeedbackCreateSchema>

export const AttentionKind = z.enum(['decision', 'blocked', 'acceptance', 'risk', 'stalled', 'budget'])
export type AttentionKind = z.infer<typeof AttentionKind>

export const AttentionStatus = z.enum(['open', 'answered', 'cancelled'])
export type AttentionStatus = z.infer<typeof AttentionStatus>

export const AttentionOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().default(''),
})
export type AttentionOption = z.infer<typeof AttentionOptionSchema>

export const AttentionSchema = z.object({
  ...EntityMeta,
  projectId: Id.optional(),
  taskId: Id.optional(),
  delegationId: Id.optional(),
  parentSessionId: z.string().optional(),
  routineId: z.string().optional(),
  authorBotId: Id.optional(),
  kind: AttentionKind,
  question: z.string().min(1),
  context: z.string().default(''),
  options: z.array(AttentionOptionSchema).default([]),
  evidence: z.array(z.string()).default([]),
  /** Tool call that produced this question, when it came from ask_user_question. */
  callId: z.string().optional(),
  /** Session that asked the question. */
  sessionId: z.string().optional(),
  /** Original question batch, so a durable card can answer with real ids. */
  questions: z.array(z.record(z.string(), z.unknown())).optional(),
  status: AttentionStatus.default('open'),
  answer: z.string().optional(),
  answeredBy: z.string().optional(),
  answeredAt: IsoDate.optional(),
  deliveryStatus: z.enum(['delivered', 'failed']).optional(),
  deliveryError: z.string().optional(),
  deliveredAt: IsoDate.optional(),
})
export type Attention = z.infer<typeof AttentionSchema>

export const AttentionAnswerSchema = z.object({
  answer: z.string().min(1),
  optionId: z.string().optional(),
})
export type AttentionAnswer = z.infer<typeof AttentionAnswerSchema>

export const ProjectMessageSchema = z.object({
  ...EntityMeta,
  projectId: Id,
  authorType: FeedAuthorType,
  authorId: z.string().optional(),
  content: z.string().min(1),
  taskId: Id.optional(),
  replyToFeedbackId: Id.optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
})
export type ProjectMessage = z.infer<typeof ProjectMessageSchema>

export const UserMessageCreateSchema = z.object({
  content: z.string().min(1),
  taskId: Id.optional(),
  replyToFeedbackId: Id.optional(),
})
export type UserMessageCreate = z.infer<typeof UserMessageCreateSchema>

export const MessageReceiptStatus = z.enum(['queued', 'delivered', 'handled', 'failed'])
export type MessageReceiptStatus = z.infer<typeof MessageReceiptStatus>

export const MessageReceiptSchema = z.object({
  ...EntityMeta,
  projectId: Id,
  messageId: Id,
  leadSessionId: z.string().optional(),
  status: MessageReceiptStatus,
  attempts: z.number().int().nonnegative().default(0),
  error: z.string().optional(),
  handledAt: IsoDate.optional(),
})
export type MessageReceipt = z.infer<typeof MessageReceiptSchema>

/** One row of the project timeline: user message, lead reply, feedback card or system event. */
export const FeedItemSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message'), message: ProjectMessageSchema }),
  z.object({ type: z.literal('feedback'), feedback: FeedbackSchema }),
  z.object({ type: z.literal('system'), event: z.record(z.string(), z.unknown()) }),
])
export type FeedItem = z.infer<typeof FeedItemSchema>

/* ------------------------------------------------------------------ */
/* project memory                                                      */
/* ------------------------------------------------------------------ */

export const MemoryKind = z.enum(['fact', 'decision', 'artifact', 'handoff', 'status'])
export type MemoryKind = z.infer<typeof MemoryKind>

export const MemoryEntrySchema = z.object({
  ...EntityMeta,
  projectId: Id,
  kind: MemoryKind,
  content: z.string().min(1),
  evidence: z.array(z.string()).default([]),
  sourceBotId: Id.optional(),
  sourceSessionId: z.string().optional(),
  taskId: Id.optional(),
})
export type MemoryEntry = z.infer<typeof MemoryEntrySchema>

export const MemoryCreateSchema = z.object({
  kind: MemoryKind,
  content: z.string().min(1),
  evidence: z.array(z.string()).optional(),
  taskId: Id.optional(),
})
export type MemoryCreate = z.infer<typeof MemoryCreateSchema>

/* ------------------------------------------------------------------ */
/* ontology summaries                                                  */
/* ------------------------------------------------------------------ */

export const OntologyDomainSummarySchema = z.object({
  id: z.string(),
  label: z.string(),
  version: z.number().int().positive(),
  status: z.enum(['draft', 'published']),
  objectCount: z.number().int().nonnegative().default(0),
  actionCount: z.number().int().nonnegative().default(0),
  updatedAt: IsoDate.optional(),
})
export type OntologyDomainSummary = z.infer<typeof OntologyDomainSummarySchema>

/* ------------------------------------------------------------------ */
/* approvals                                                           */
/* ------------------------------------------------------------------ */

export const ApprovalStatus = z.enum(['pending', 'approved', 'rejected', 'expired'])
export type ApprovalStatus = z.infer<typeof ApprovalStatus>

export const RiskLevel = z.enum(['low', 'medium', 'high', 'critical'])
export type RiskLevel = z.infer<typeof RiskLevel>

export const ApprovalSchema = z.object({
  ...EntityMeta,
  projectId: Id.optional(),
  taskId: Id.optional(),
  botId: Id.optional(),
  action: z.string().min(1),
  risk: RiskLevel.default('medium'),
  payload: z.record(z.string(), z.unknown()).default({}),
  reason: z.string().default(''),
  status: ApprovalStatus.default('pending'),
  decidedBy: z.string().optional(),
  decidedAt: IsoDate.optional(),
  comment: z.string().optional(),
})
export type Approval = z.infer<typeof ApprovalSchema>

export const ApprovalDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  comment: z.string().optional(),
  decidedBy: z.string().default('local-user'),
})
export type ApprovalDecision = z.infer<typeof ApprovalDecisionSchema>

/* ------------------------------------------------------------------ */
/* triggers                                                            */
/* ------------------------------------------------------------------ */

export const TriggerType = z.enum(['cron', 'event', 'webhook', 'manual'])
export type TriggerType = z.infer<typeof TriggerType>

export const TriggerActionSchema = z.object({
  kind: z.enum(['create_task', 'wake_bot', 'run_action', 'notify', 'run_routine']),
  routineId: z.string().optional(),
  phase: z.enum(['prepare', 'dispatch']).optional(),
  projectId: Id.optional(),
  botId: Id.optional(),
  title: z.string().optional(),
  prompt: z.string().optional(),
  ontologyAction: z.string().optional(),
  params: z.record(z.string(), z.unknown()).optional(),
})
export type TriggerAction = z.infer<typeof TriggerActionSchema>

export const TriggerSchema = z.object({
  ...EntityMeta,
  name: z.string().min(1).max(120),
  scope: z.enum(['bot', 'project', 'org']).default('project'),
  projectId: Id.optional(),
  botId: Id.optional(),
  type: TriggerType,
  /** cron expression for `cron`; event name for `event`. */
  expression: z.string().default(''),
  timezone: z.string().default('Asia/Shanghai'),
  action: TriggerActionSchema,
  enabled: z.boolean().default(true),
  dedupeKey: z.string().optional(),
  cooldownSeconds: z.number().int().nonnegative().default(60),
  maxRunsPerHour: z.number().int().positive().default(20),
  lastRunAt: IsoDate.optional(),
  lastResult: z.string().optional(),
})
export type Trigger = z.infer<typeof TriggerSchema>

export const TriggerCreateSchema = TriggerSchema.omit({ id: true, createdAt: true, updatedAt: true }).partial({
  scope: true,
  projectId: true,
  botId: true,
  timezone: true,
  dedupeKey: true,
  cooldownSeconds: true,
  maxRunsPerHour: true,
  enabled: true,
})
export type TriggerCreate = z.infer<typeof TriggerCreateSchema>

/* ------------------------------------------------------------------ */
/* audit                                                               */
/* ------------------------------------------------------------------ */

export const AuditEventSchema = z.object({
  id: Id,
  at: IsoDate,
  actorType: z.enum(['bot', 'user', 'system']),
  actorId: z.string().optional(),
  projectId: Id.optional(),
  taskId: Id.optional(),
  action: z.string(),
  decision: z.enum(['allow', 'deny', 'require_approval', 'executed', 'failed']).optional(),
  paramsHash: z.string().optional(),
  result: z.string().optional(),
  receipt: z.record(z.string(), z.unknown()).optional(),
  risk: RiskLevel.optional(),
})
export type AuditEvent = z.infer<typeof AuditEventSchema>

/* ------------------------------------------------------------------ */
/* startup seed defaults                                              */
/* ------------------------------------------------------------------ */

export const DEFAULT_LEAD_NAME = 'bot主管'
export const DEFAULT_RESEARCHER_NAME = '研究员'
export const DEFAULT_ENGINEER_NAME = '执行工程师'

/** Tools a worker Bot may never call (project-level authority stays with the lead). */
export const WORKER_DENIED_TOOLS = [
  'project_create',
  'project_update',
  'bot_dispatch',
  'bot_delegation_cancel',
  'management_snapshot',
  'task_create',
  'task_assign',
  'task_interrupt',
  'task_steer',
  'task_revise',
  'task_reassign',
  'project_feedback_read',
  'project_feedback_ack',
  'notify_user',
] as const

export const LEAD_DENIED_TOOLS = [
  'subagent',
  'list_agents',
  'send_message',
  'interrupt_agent',
  'workflow',
  'terminal',
  'bash',
  'pwsh',
  'write',
  'edit',
  'str_replace_editor',
  'read',
  'grep',
  'glob',
  'web_search',
  'web_fetch',
  'ontology_action',
  'task_claim',
  'task_complete',
  'task_report',
  'delegation_complete',
] as const

/**
 * The tools a Router may use. A lead is a coordinator: it may plan, dispatch,
 * read enterprise context, review delivered work and escalate, but it cannot
 * execute file, shell or ontology writes itself.
 */
export const LEAD_ROUTER_TOOLS = [
  'task_decision_ask',
  'project_propose',
  'project_create',
  'project_start_plan',
  'project_list',
  'project_get',
  'project_update',
  'flow_list',
  'calendar_list',
  'calendar_create',
  'calendar_update',
  'calendar_cancel',
  'calendar_request_date',
  'calendar_pending_nodes',
  'calendar_answer_node',
  'calendar_confirm_node',
  'plan_get',
  'plan_document',
  'plan_submit',
  'plan_set_stage_date',
  'plan_accept_stage',
  'task_create',
  'task_list',
  'task_assign',
  'task_update',
  'task_revise',
  'task_interrupt',
  'task_steer',
  'task_review',
  'task_plan_get',
  'task_plan_review',
  'delegation_plan_get',
  'delegation_plan_review',
  'delegation_intent_update',
  'delegation_decision_ask',
  'management_snapshot',
  'request_verification',
  'record_management_decision',
  'mark_results_reported',
  'reporting_digest',
  'project_artifact_deliver',
  'bot_list',
  'bot_dispatch',
  'bot_delegations',
  'bot_delegation_cancel',
  'delegation_revise',
  'delegation_review',
  'routine_create',
  'routine_list',
  'routine_toggle',
  'routine_delete',
  'project_memory_read',
  'project_memory_search',
  'project_memory_write',
  'project_feedback',
  'project_feedback_read',
  'project_feedback_ack',
  'bot_memory_read',
  'bot_memory_write',
  'bot_memory_search',
  'bot_skill',
  'ontology_schema',
  'ontology_search',
  'ontology_get',
  'org_directory',
  'approval_request',
  'notify_user',
  'ask_user_question',
  'dsh_im_return_file',
  'todo_write',
] as const

export const ONTOLOGY_DOMAIN_PROJECT_DELIVERY = 'project-delivery'

/* ------------------------------------------------------------------ */
/* workspace defaults                                                  */
/* ------------------------------------------------------------------ */

/** Per-Bot memory caps; the host reads them on every write. */
export const MemoryDefaultsSchema = z.object({
  profileMaxBytes: z.number().int().positive().max(1_048_576).default(8 * 1024),
  scratchMaxBytes: z.number().int().positive().max(1_048_576).default(2 * 1024),
  logMaxBytes: z.number().int().positive().max(16 * 1024 * 1024).default(256 * 1024),
  scratchTtlHours: z.number().positive().max(168).default(2),
})
export type MemoryDefaults = z.infer<typeof MemoryDefaultsSchema>

/**
 * Workspace-wide defaults every Bot and service falls back to. The file is
 * owned by the host (`defaults.json`) and seeded from the constants below, so a
 * fresh install already carries a usable baseline.
 */
export const WorkspaceDefaultsSchema = z.object({
  version: z.literal(1).default(1),
  /** Model a new Bot starts with; the seeded Bots keep their own. */
  model: ModelConfig.default({ provider: 'deepseek-official', model: 'deepseek-flash' }),
  approval: z.object({ minRiskForApproval: RiskLevel.default('medium') }).default({ minRiskForApproval: 'medium' }),
  tasks: z.object({ maxRework: z.number().int().min(0).max(10).default(3) }).default({ maxRework: 3 }),
  delegation: z.object({ maxActivePerParent: z.number().int().min(1).max(20).default(4) }).default({ maxActivePerParent: 4 }),
  router: z.object({
    intervalMs: z.number().int().min(5_000).max(300_000).default(20_000),
    staleMs: z.number().int().min(60_000).max(86_400_000).default(1_800_000),
    maxTaskRuntimeMs: z.number().int().min(60_000).max(86_400_000).default(7_200_000),
    maxActiveTasksPerProject: z.number().int().min(1).max(50).default(8),
    autoReplan: z.boolean().default(true),
    maxAutoReassign: z.number().int().min(0).max(10).default(1),
  }).default({ intervalMs: 20_000, staleMs: 1_800_000, maxTaskRuntimeMs: 7_200_000, maxActiveTasksPerProject: 8, autoReplan: true, maxAutoReassign: 1 }),
  memory: MemoryDefaultsSchema.default({ profileMaxBytes: 8 * 1024, scratchMaxBytes: 2 * 1024, logMaxBytes: 256 * 1024, scratchTtlHours: 2 }),
  reporting: ReportingPolicySchema.default({ mode: 'milestones', batchWindowMinutes: 15, quietHours: { start: '22:00', end: '08:00' }, reportOn: ['decision', 'final', 'failed', 'blocked', 'risk'] }),
  ontology: z.object({ defaultDomain: z.string().min(1).max(120).default('project-delivery') }).default({ defaultDomain: 'project-delivery' }),
})
export type WorkspaceDefaults = z.infer<typeof WorkspaceDefaultsSchema>

/** Package baseline: what a fresh workspace starts with. */
export const WORKSPACE_DEFAULTS_BASELINE: WorkspaceDefaults = WorkspaceDefaultsSchema.parse({})

/** Patch accepted by `PATCH /api/settings/defaults`: any subset, deep-merged. */
export const WorkspaceDefaultsPatchSchema = z.object({
  model: ModelConfig.partial().optional(),
  approval: z.object({ minRiskForApproval: RiskLevel }).partial().optional(),
  tasks: z.object({ maxRework: z.number().int().min(0).max(10) }).partial().optional(),
  delegation: z.object({ maxActivePerParent: z.number().int().min(1).max(20) }).partial().optional(),
  router: z.object({
    intervalMs: z.number().int().min(5_000).max(300_000),
    staleMs: z.number().int().min(60_000).max(86_400_000),
    maxTaskRuntimeMs: z.number().int().min(60_000).max(86_400_000),
    maxActiveTasksPerProject: z.number().int().min(1).max(50),
    /** Allow the Router to reassign a failed/stalled task inside the retry budget. */
    autoReplan: z.boolean().optional(),
    /** Automatic reassignments per task before escalation. */
    maxAutoReassign: z.number().int().min(0).max(10).optional(),
  }).partial().optional(),
  memory: MemoryDefaultsSchema.partial().optional(),
  ontology: z.object({ defaultDomain: z.string().min(1).max(120) }).partial().optional(),
})
export type WorkspaceDefaultsPatch = z.infer<typeof WorkspaceDefaultsPatchSchema>

/* ------------------------------------------------------------------ */
/* config bundle (export / import)                                     */
/* ------------------------------------------------------------------ */

/**
 * Portable configuration: Bots, defaults and triggers. Projects travel in the
 * file for reference, but an import never creates them (the product owns
 * project workspaces); the report lists them as skipped.
 */
export const ConfigBundleSchema = z.object({
  kind: z.literal('ea-config'),
  version: z.literal(1),
  exportedAt: IsoDate,
  appVersion: z.string().optional(),
  defaults: WorkspaceDefaultsSchema.optional(),
  bots: z.array(BotSchema).default([]),
  projects: z.array(ProjectSchema).default([]),
  triggers: z.array(TriggerSchema).default([]),
  /** Reusable business flows (canvas presets). */
  flows: z.array(BusinessFlowSchema).default([]),
  counts: z.record(z.string(), z.number()).optional(),
})
export type ConfigBundle = z.infer<typeof ConfigBundleSchema>

export const ImportCountsSchema = z.object({
  created: z.number().int().nonnegative().default(0),
  updated: z.number().int().nonnegative().default(0),
  skipped: z.number().int().nonnegative().default(0),
})
export type ImportCounts = z.infer<typeof ImportCountsSchema>

export const ConfigImportReportSchema = z.object({
  ok: z.boolean(),
  bots: ImportCountsSchema,
  projects: ImportCountsSchema,
  triggers: ImportCountsSchema,
  flows: ImportCountsSchema,
  warnings: z.array(z.string()).default([]),
  backupPath: z.string().optional(),
})
export type ConfigImportReport = z.infer<typeof ConfigImportReportSchema>

/** One data-directory backup as the API reports it. */
export const BackupInfoSchema = z.object({
  /** Absolute backup directory. */
  path: z.string().min(1),
  createdAt: IsoDate,
  bytes: z.number().int().nonnegative(),
  counts: z.object({
    bots: z.number().int().nonnegative(),
    projects: z.number().int().nonnegative(),
    triggers: z.number().int().nonnegative(),
  }),
})
export type BackupInfo = z.infer<typeof BackupInfoSchema>

/* ------------------------------------------------------------------ */
/* ontology instance import                                            */
/* ------------------------------------------------------------------ */

/** One instance row accepted by the ontology import endpoint. */
export const OntologyInstanceImportRecordSchema = z.object({
  type: z.string().min(1).max(80),
  id: Id,
  data: z.record(z.string(), z.unknown()).default({}),
})
export type OntologyInstanceImportRecord = z.infer<typeof OntologyInstanceImportRecordSchema>

export const OntologyInstanceImportSchema = z.object({
  records: z.array(OntologyInstanceImportRecordSchema).min(1).max(2000),
})
export type OntologyInstanceImport = z.infer<typeof OntologyInstanceImportSchema>

export const OntologyInstanceImportResultSchema = z.object({
  imported: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  errors: z.array(z.string()).default([]),
})
export type OntologyInstanceImportResult = z.infer<typeof OntologyInstanceImportResultSchema>

/** Public tool names owned by @ea/host. Keep in sync with the host registry. */
export const EA_TOOL_NAMES = [
  'task_decision_ask',
  'project_start_plan',
  'task_plan_submit',
  'delegation_plan_submit',
  'delegation_plan_get',
  'delegation_plan_review',
  'delegation_intent_update',
  'delegation_decision_ask',
  'task_plan_get',
  'task_plan_review',
  'flow_list',
  'calendar_list',
  'calendar_create',
  'calendar_update',
  'calendar_cancel',
  'calendar_request_date',
  'calendar_pending_nodes',
  'calendar_answer_node',
  'calendar_confirm_node',
  'plan_get',
  'plan_document',
  'plan_submit',
  'plan_set_stage_date',
  'plan_accept_stage',
  'project_propose',
  'project_create',
  'project_list',
  'project_get',
  'project_update',
  'task_create',
  'task_list',
  'task_assign',
  'task_update',
  'task_revise',
  'task_interrupt',
  'task_steer',
  'task_claim',
  'task_complete',
  'task_report',
  'project_artifact_deliver',
  'project_memory_read',
  'project_memory_search',
  'project_memory_write',
  'project_feedback',
  'project_feedback_read',
  'project_feedback_ack',
  'project_message',
  'bot_list',
  'bot_memory_read',
  'bot_memory_write',
  'bot_memory_search',
  'bot_skill',
  'bot_dispatch',
  'bot_delegations',
  'bot_delegation_cancel',
  'management_snapshot',
  'request_verification',
  'record_management_decision',
  'mark_results_reported',
  'reporting_digest',
  'delegation_complete',
  'routine_create',
  'routine_list',
  'routine_toggle',
  'routine_delete',
  'ontology_schema',
  'ontology_search',
  'ontology_get',
  'org_directory',
  'ontology_action',
  'approval_request',
  'notify_user',
] as const
export type EaToolName = (typeof EA_TOOL_NAMES)[number]

/* ------------------------------------------------------------------ */
/* project execution plans                                             */
/* ------------------------------------------------------------------ */

export const ProjectPlanStatus = z.enum(['draft', 'pending', 'approved', 'superseded'])
export type ProjectPlanStatus = z.infer<typeof ProjectPlanStatus>
export const ProjectPlanStageStatus = z.enum(['planned', 'ready', 'running', 'awaiting_acceptance', 'accepted', 'blocked'])
export type ProjectPlanStageStatus = z.infer<typeof ProjectPlanStageStatus>

export const ProjectPlanBaselineSchema = z.object({
  goal: z.string().default(''),
  scope: z.string().default(''),
  nonGoals: z.array(z.string()).default([]),
  successCriteria: z.array(z.string()).default([]),
  assumptions: z.array(z.string()).default([]),
})
export type ProjectPlanBaseline = z.infer<typeof ProjectPlanBaselineSchema>

export const ProjectPlanStageSchema = z.object({
  id: Id,
  title: z.string().min(1).max(200),
  order: z.number().int().nonnegative(),
  flowNodeId: Id.optional(),
  taskIds: z.array(Id).default([]),
  dependsOn: z.array(Id).default([]),
  requiredCapabilities: z.array(z.string()).default([]),
  deliverables: z.array(z.string()).default([]),
  acceptance: z.array(z.string()).default([]),
  acceptanceBy: z.enum(['user', 'lead']).default('user'),
  acceptanceDate: CalendarDateSchema.optional(),
  earliestStartDate: CalendarDateSchema.optional(),
  holdUntil: CalendarDateSchema.optional(),
  reportRequired: z.boolean().default(true),
  status: ProjectPlanStageStatus.default('planned'),
  acceptedAt: IsoDate.optional(),
  acceptedBy: z.string().optional(),
  reportSentAt: IsoDate.optional(),
  calendarEventId: Id.optional(),
})
export type ProjectPlanStage = z.infer<typeof ProjectPlanStageSchema>

export const ProjectExecutionPlanSchema = z.object({
  id: Id,
  projectId: Id,
  flowId: Id.optional(),
  flowVersion: z.number().int().positive().optional(),
  version: z.number().int().positive().default(1),
  status: ProjectPlanStatus.default('pending'),
  baseline: ProjectPlanBaselineSchema,
  stages: z.array(ProjectPlanStageSchema).default([]),
  createdAt: IsoDate,
  updatedAt: IsoDate,
  approvedAt: IsoDate.optional(),
  plannedByBotId: Id.optional(),
  approvedBy: z.string().optional(),
})
export type ProjectExecutionPlan = z.infer<typeof ProjectExecutionPlanSchema>

export const ProjectPlanStagePatchSchema = z.object({
  id: Id,
  acceptanceDate: CalendarDateSchema.optional(),
  earliestStartDate: CalendarDateSchema.optional(),
  holdUntil: CalendarDateSchema.optional(),
  acceptanceBy: z.enum(['user', 'lead']).optional(),
  reportRequired: z.boolean().optional(),
})
export type ProjectPlanStagePatch = z.infer<typeof ProjectPlanStagePatchSchema>

export const ProjectPlanPatchSchema = z.object({
  baseline: ProjectPlanBaselineSchema.partial().optional(),
  stages: z.array(ProjectPlanStagePatchSchema).optional(),
  /** Version the patch was based on; a stale version is refused. */
  version: z.number().int().positive().optional(),
})
export type ProjectPlanPatch = z.infer<typeof ProjectPlanPatchSchema>

/* ------------------------------------------------------------------ */
/* task execution plans                                                */
/* ------------------------------------------------------------------ */

export const TaskPlanStatus = z.enum(['draft', 'pending', 'approved', 'rejected', 'superseded'])
export type TaskPlanStatus = z.infer<typeof TaskPlanStatus>

export const TaskExecutionPlanSchema = z.object({
  id: Id,
  projectId: Id,
  taskId: Id,
  projectPlanId: Id.optional(),
  projectPlanVersion: z.number().int().positive().optional(),
  stageId: Id.optional(),
  status: TaskPlanStatus.default('pending'),
  understanding: z.string().default(''),
  inputs: z.array(z.string()).default([]),
  outputs: z.array(z.string()).default([]),
  steps: z.array(z.string()).default([]),
  assumptions: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  outOfScope: z.array(z.string()).default([]),
  acceptanceMapping: z.array(z.string()).default([]),
  driftFlags: z.array(z.string()).default([]),
  questions: z.array(z.string()).default([]),
  submittedByBotId: Id.optional(),
  reviewedByBotId: Id.optional(),
  feedback: z.string().default(''),
  createdAt: IsoDate,
  updatedAt: IsoDate,
  approvedAt: IsoDate.optional(),
})
export type TaskExecutionPlan = z.infer<typeof TaskExecutionPlanSchema>

export const TaskPlanSubmitSchema = z.object({
  understanding: z.string().min(1),
  inputs: z.array(z.string()).default([]),
  outputs: z.array(z.string()).default([]),
  steps: z.array(z.string()).default([]),
  assumptions: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  outOfScope: z.array(z.string()).default([]),
  acceptanceMapping: z.array(z.string()).default([]),
  driftFlags: z.array(z.string()).default([]),
  questions: z.array(z.string()).default([]),
})
export type TaskPlanSubmit = z.infer<typeof TaskPlanSubmitSchema>

export const TaskPlanReviewSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  feedback: z.string().default(''),
})
export type TaskPlanReview = z.infer<typeof TaskPlanReviewSchema>

/* ------------------------------------------------------------------ */
/* delegation task plans                                               */
/* ------------------------------------------------------------------ */

export const DelegationPlanSchema = z.object({
  id: Id,
  delegationId: Id,
  intentVersion: z.number().int().positive().default(1),
  status: TaskPlanStatus.default('pending'),
  understanding: z.string().default(''),
  inputs: z.array(z.string()).default([]),
  outputs: z.array(z.string()).default([]),
  steps: z.array(z.string()).default([]),
  assumptions: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  outOfScope: z.array(z.string()).default([]),
  acceptanceMapping: z.array(z.string()).default([]),
  driftFlags: z.array(z.string()).default([]),
  questions: z.array(z.string()).default([]),
  submittedByBotId: Id.optional(),
  reviewedByBotId: Id.optional(),
  feedback: z.string().default(''),
  createdAt: IsoDate,
  updatedAt: IsoDate,
  approvedAt: IsoDate.optional(),
})
export type DelegationPlan = z.infer<typeof DelegationPlanSchema>

/* ------------------------------------------------------------------ */
/* delegation decisions                                                */
/* ------------------------------------------------------------------ */

export const DelegationDecisionSchema = z.object({
  id: Id,
  delegationId: Id,
  question: z.string().min(1),
  context: z.string().default(''),
  options: z.array(z.object({ label: z.string(), description: z.string().optional() })).default([]),
  applyTo: z.enum(['none', 'intent.goal', 'intent.deliverable', 'intent.scope', 'intent.nonGoals', 'intent.assumptions', 'intent.constraints']).default('none'),
  status: z.enum(['pending', 'answered', 'cancelled']).default('pending'),
  selected: z.array(z.string()).default([]),
  custom: z.string().optional(),
  createdAt: IsoDate,
  answeredAt: IsoDate.optional(),
})
export type DelegationDecision = z.infer<typeof DelegationDecisionSchema>

/* ------------------------------------------------------------------ */
/* stage reminders                                                     */
/* ------------------------------------------------------------------ */

export const StageReminderSchema = z.object({
  key: z.string().min(1),
  projectId: Id,
  stageId: Id,
  acceptanceDate: CalendarDateSchema,
  daysBefore: z.number().int().nonnegative(),
  sentAt: IsoDate,
})
export type StageReminder = z.infer<typeof StageReminderSchema>

/* ------------------------------------------------------------------ */
/* project task decisions                                              */
/* ------------------------------------------------------------------ */

export const TaskDecisionSchema = z.object({
  id: Id,
  projectId: Id,
  taskId: Id,
  question: z.string().min(1),
  context: z.string().default(''),
  options: z.array(z.object({ label: z.string(), description: z.string().optional() })).default([]),
  status: z.enum(['pending', 'answered', 'cancelled']).default('pending'),
  selected: z.array(z.string()).default([]),
  custom: z.string().optional(),
  createdAt: IsoDate,
  answeredAt: IsoDate.optional(),
})
export type TaskDecision = z.infer<typeof TaskDecisionSchema>
