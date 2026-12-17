/**
 * Model-facing enterprise tools. Every handler resolves the caller from the
 * live agent's session and enforces project/bot scope before touching state.
 */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { scopeTarget } from '@deepseek-ai/dsh-scope'
import {
  EA_TOOL_NAMES,
  ProjectMessageSchema,
  TaskPriority,
  DelegationDecisionSchema,
  DelegationIntentSchema,
  TaskDecisionSchema,
  TaskPlanReviewSchema,
  TaskPlanSubmitSchema,
  TaskResultSchema,
  TaskStatus,
  type Bot,
  type GateRules,
  type Project,
  type Task,
  type TaskKind,
} from '@ea/shared'
import type { CordisContextLike, ToolRunContextLike } from './dsh.ts'
import { defineEaTool } from './dsh.ts'
import { makeId, nowIso, type EnterpriseStore } from './store.ts'
import type { AgentOrchestrator } from './services/agents.ts'
import type { ApprovalService } from './services/approvals.ts'
import type { ProjectConversationService } from './services/conversation.ts'
import type { FeedbackService } from './services/feedback.ts'
import type { AuditService, ProjectMemoryService } from './services/memory.ts'
import type { ProjectService } from './services/projects.ts'
import type { TaskService } from './services/tasks.ts'
import type { DelegationsService } from './services/delegations.ts'
import type { CalendarService } from './services/calendar.ts'
import { acceptProjectStage, approveProjectPlan, refreshProjectPlan } from './services/project-plan.ts'
import { projectPlanPath, writeProjectPlanDocument } from './services/project-plan-document.ts'
import { syncPlanCalendar } from './services/project-plan-calendar.ts'
import type { AttentionService } from './services/attention.ts'
import type { BotMemoryService } from './services/bot-memory.ts'
import { ProjectProposalError, type ProjectProposalService } from './services/project-proposals.ts'
import type { OntologyRuntimeLike } from './ontology-contract.ts'
import { approvalFloor } from './services/policy.ts'
import type { DefaultsService } from './services/defaults.ts'
import type { RoutineService } from './services/routines.ts'
import type { ImDeliveryService } from './services/im-delivery.ts'
import type { FlowService } from './services/flows.ts'
import { buildOrgDirectory } from './services/org-directory.ts'

export interface ToolDeps {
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
  routines?: RoutineService
  imDelivery?: ImDeliveryService
  attention?: AttentionService
  botMemory: BotMemoryService
  proposals: ProjectProposalService
  audit: AuditService
  defaults?: DefaultsService
  flows?: FlowService
  ontology?: OntologyRuntimeLike
  log?: (...args: unknown[]) => void
}

type Args = Record<string, unknown>
type Scope = {
  sessionId: string
  link?: ReturnType<EnterpriseStore['getSessionLink']>
  bot?: Bot
  projectId: string
  taskId: string
}

class EaToolError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

const sv = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra })
const num = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'number', description, ...extra })
const bool = (description: string) => ({ type: 'boolean', description })
const arr = (description: string, items: Record<string, unknown> = { type: 'string' }) => ({ type: 'array', description, items })
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})

function ok<T>(data: T) {
  return { ok: true as const, data }
}

/**
 * Validate one stage's acceptance owner from model input.
 * @param value - raw value supplied by the model.
 * @returns the normalized field, or an empty object when omitted.
 */
function normalizeAcceptanceBy(value: unknown): { acceptanceBy?: 'user' | 'lead' } {
  if (value === undefined || value === null) return {}
  if (value === 'user' || value === 'lead') return { acceptanceBy: value }
  throw new EaToolError('E_INPUT', 'acceptanceBy 只能是 user 或 lead。')
}

async function guard(fn: () => Promise<unknown> | unknown): Promise<Record<string, unknown>> {
  try {
    return { ok: true, data: await fn() }
  } catch (error) {
    if (error instanceof EaToolError) {
      return { ok: false, error: { code: error.code, message: error.message } }
    }
    return {
      ok: false,
      error: {
        code: 'EA_TOOL_ERROR',
        message: error instanceof Error ? error.message : String(error),
      },
    }
  }
}

export function registerEaTools(deps: ToolDeps): void {
  const { ctx, store } = deps
  /**
   * Only artifacts recorded on a task or delegation can be sent to an external
   * IM. dsh_im_return_file accepts arbitrary readable paths; without this
   * guard an external chat could ask the Router to exfiltrate local files.
   */
  const imArtifactGuard = (execution: unknown): string | undefined => {
    const exec = execution as {
      name?: string
      arguments?: { path?: unknown }
      agent?: { session?: { header?: { cwd?: string } } }
    }
    if (exec.name !== 'dsh_im_return_file') return undefined
    const raw = exec.arguments?.path
    if (typeof raw !== 'string' || raw.length === 0) return 'dsh_im_return_file requires a file path'
    const cwd = exec.agent?.session?.header?.cwd
    const absolute = isAbsolute(raw) ? raw : resolve(cwd ?? '.', raw)
    const canonical = (path: string): string => {
      try { return realpathSync(path) } catch { return resolve(path) }
    }
    const allowed = new Set<string>()
    const add = (base: string | undefined, path: string): void => {
      if (path.length === 0) return
      allowed.add(canonical(isAbsolute(path) ? path : resolve(base ?? '.', path)))
    }
    for (const project of store.listProjects()) {
      for (const task of store.listTasks(project.id)) {
        for (const artifact of task.result?.artifacts ?? []) add(task.workspacePath ?? project.workspacePath, artifact)
      }
    }
    for (const delegation of store.listDelegations()) {
      for (const artifact of delegation.artifacts) {
        if (artifact.path !== undefined) add(delegation.workspacePath, artifact.path)
      }
    }
    if (allowed.has(canonical(absolute))) return undefined
    return 'Only files recorded as task or delegation artifacts can be sent to an external IM.'
  }
  if (typeof deps.ctx.tools.guard === 'function') deps.ctx.tools.guard(imArtifactGuard)

  const register = (name: string, description: string, parameters: Record<string, unknown>, handler: (args: Args, exec: ToolRunContextLike) => Promise<unknown>) => {
    const definition = defineEaTool({
      name,
      description,
      parameters,
      execute: async (args, exec) => {
        const started = Date.now()
        const result = await guard(() => handler(args, exec))
        deps.audit.append({
          actorType: 'bot',
          actorId: resolveScope(exec, args).bot?.id,
          action: name,
          decision: result.ok ? 'executed' : 'failed',
          result: result.ok ? `ok in ${Date.now() - started}ms` : String((result as { error?: { message?: string } }).error?.message ?? 'failed'),
        })
        return result
      },
    })
    if (typeof ctx.effect === 'function') {
      ctx.effect(() => ctx.tools.register(definition), `ea-tool:${name}`)
    } else {
      ctx.tools.register(definition)
    }
  }

  {
    register('ask_user_question', 'Ask the user a concise question when you need confirmation, a choice, or missing information before proceeding.', obj({
      questions: {
        type: 'array',
        description: 'Questions to ask the user before continuing.',
        items: obj({
          id: sv('Stable id for this question; echoed in the answer.'),
          question: sv('The specific question to ask the user.'),
          header: sv('Optional short heading for the question.'),
          detail: sv('Optional supporting detail.'),
          multi_select: { type: 'boolean', description: 'Allow more than one option.' },
          options: {
            type: 'array',
            description: 'Optional choices to show the user.',
            items: obj({ label: sv('Option label'), description: sv('Optional context') }, ['label']),
          },
        }, ['id', 'question']),
      },
      timeout: {
        type: 'number',
        description: '可选：等待秒数。超时后该提问失效、工具返回 pending；默认 120，传 -1 表示永不超时。',
      },
    }, ['questions']), async (args, exec) => {
      if (exec.agent === undefined) throw new EaToolError('E_NO_AGENT', 'ask_user_question requires a live agent.')
      if (exec.callId === undefined) throw new EaToolError('E_NO_CALL', 'ask_user_question requires a tool call id.')
      const raw = Array.isArray(args.questions) ? args.questions : []
      const questions = raw.map(item => {
        const value = item as Args
        const options = Array.isArray(value.options)
          ? value.options.map(option => {
            const entry = option as Args
            return { label: String(entry.label ?? ''), ...(typeof entry.description === 'string' ? { description: entry.description } : {}) }
          }).filter(option => option.label !== '')
          : undefined
        return {
          id: String(value.id ?? ''), question: String(value.question ?? ''),
          ...(typeof value.header === 'string' ? { header: value.header } : {}),
          ...(typeof value.detail === 'string' ? { detail: value.detail } : {}),
          ...(options === undefined ? {} : { options }),
          ...(value.multi_select === true ? { multiSelect: true } : {}),
        }
      }).filter(item => item.id !== '' && item.question !== '')
      if (questions.length === 0) throw new EaToolError('E_QUESTIONS', 'ask_user_question requires at least one question.')
      const scope = resolveScope(exec, args)
      const projectId = String(args.projectId ?? scope.link?.projectId ?? '')
      if (projectId !== '' && store.getProjectPlan(projectId) !== undefined) {
        const pretendsToConfirmPlan = questions.some(question => question.id === 'plan_confirm'
          || question.question.includes('确认执行计划')
          || (question.options ?? []).some(option => option.label.includes('确认计划') || option.label.includes('同意执行')))
        if (pretendsToConfirmPlan) {
          throw new EaToolError('E_PLAN_REVIEW', '项目计划确认必须调用 plan_submit，不能使用 ask_user_question 伪装成确认。')
        }
      }
      const waterfall = ctx.waterfall
      if (waterfall === undefined) throw new EaToolError('E_NO_QUESTIONS', 'user-questions answerer is unavailable.')
      const rawTimeout = args.timeout
      const timeoutSec = typeof rawTimeout === 'number' ? rawTimeout : 120
      const timed = timeoutSec !== -1
      const questionService = ctx.get?.('userQuestions') as {
        askTimed?: (request: unknown, callId: string, timeoutMs: number) => Promise<
          { answers: Array<{ id: string; selected: string[]; custom?: string }> } | { pending: true; callId: string }
        >
      } | undefined
      if (timed && questionService?.askTimed === undefined) {
        throw new EaToolError('E_NO_QUESTIONS', '定时提问服务不可用；请等待用户回答或改用手动确认。')
      }
      const linkedTask = scope.taskId === '' ? undefined : store.getTask(projectId, scope.taskId)
      const durable = deps.attention?.create({
        ...(projectId === '' ? {} : { projectId }),
        ...(linkedTask === undefined ? {} : { taskId: linkedTask.id }),
        ...(linkedTask === undefined ? { parentSessionId: scope.sessionId } : {}),
        ...(scope.bot === undefined ? {} : { authorBotId: scope.bot.id }),
        kind: 'decision',
        question: questions.map(item => (item.header === undefined ? '' : item.header + '：') + item.question).join('\n'),
        context: '该问题在提问后持久保存；Host 重启后仍可从待办回答。',
        options: questions.flatMap(item => (item.options ?? []).map(option => ({
          id: item.id + ':' + option.label,
          label: (item.header === undefined ? item.question : item.header) + ' · ' + option.label,
          description: option.description ?? '',
        }))),
        evidence: ['ask_user_question'],
        // Scope the record to the asking Session and call so it can be found
        // again, retired at the turn boundary, and answered from Todo.
        ...(exec.callId === undefined ? {} : { callId: String(exec.callId) }),
        sessionId: scope.sessionId,
        questions: questions as unknown as Array<Record<string, unknown>>,
      })
      let answer: { answers: Array<{ id: string; selected: string[]; custom?: string }> } | undefined
      let pending = false
      try {
        if (timed) {
          const result = await questionService!.askTimed!(
            {
              questions,
              agent: exec.agent,
              ...(exec.signal === undefined ? {} : { signal: exec.signal }),
              wait: { callId: String(exec.callId), timed: true },
            },
            String(exec.callId),
            timeoutSec * 1000,
          )
          if ('pending' in result) {
            pending = true
          } else {
            answer = result
          }
        } else {
          answer = await waterfall.call(ctx, scopeTarget(exec.agent, exec.agent), 'user-questions/request', {
            questions, agent: exec.agent, ...(exec.signal === undefined ? {} : { signal: exec.signal }),
            wait: { callId: String(exec.callId) },
          }, () => Promise.reject(new Error('no user-questions answerer accepted the request'))) as { answers: Array<{ id: string; selected: string[]; custom?: string }> }
        }
      } finally {
        if (durable !== undefined && answer !== undefined) {
          // A newer real user message can arrive while this card waits (API/IM
          // path); when the text submitted here only echoes that message, the
          // card is retired rather than settled. A blocking card owns the
          // composer, so a free-text submission with no newer user message is
          // that card's answer by design.
          const record = store.getAttention(durable.id)
          const superseded = record !== undefined
            && deps.orchestrator.isSupersededAnswer(record.sessionId ?? scope.sessionId, answer)
          if (superseded) {
            deps.attention?.expire(durable.id, '用户未回答该提问即开启新一轮对话，本条已失效')
          } else {
            deps.attention?.answer(durable.id, {
              answer: answer.answers.map(item => item.id + '：' + (item.custom ?? item.selected.join('、'))).join('；'),
            })
          }
        }
      }
      if (pending) {
        // The wait expired: the record was retired when the timeout settled,
        // so a late answer has nothing to consume.
        return { pending: true, callId: String(exec.callId), message: '提问已超时，本条已失效；如需继续请重新提问。' }
      }
      return answer
    })
  }

  const resolveScope = (exec: ToolRunContextLike, args: Args): Scope => {
    const sessionId = exec.agent?.session?.id ?? ''
    const link = sessionId ? store.getSessionLink(sessionId) : undefined
    const bot = link ? store.getBot(link.botId) : store.getLeadBot()
    return {
      sessionId,
      link,
      bot,
      projectId: String(args.projectId ?? link?.projectId ?? ''),
      taskId: String(args.taskId ?? link?.taskId ?? ''),
    }
  }

  const latestExternalSource = (execution: unknown): string | undefined => {
    const exec = execution as { agent?: { session?: { events?: readonly unknown[] } } }
    const events = exec.agent?.session?.events ?? []
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index] as { type?: string; data?: { role?: string; source?: { kind?: string } } } | undefined
      if (event?.type !== 'user/message' || event.data?.role !== 'user') continue
      const kind = event.data?.source?.kind
      if (kind === undefined || kind.startsWith('ea-') || kind === 'routine' || kind === 'runtime-context') continue
      return kind
    }
    return undefined
  }

  const requireProject = (scope: Scope): Project => {
    if (!scope.projectId) throw new EaToolError('E_PROJECT_REQUIRED', 'projectId is required; call project_list/project_create first.')
    const project = store.getProject(scope.projectId)
    if (!project) throw new EaToolError('E_PROJECT_NOT_FOUND', `Unknown project: ${scope.projectId}`)
    if (scope.link?.kind === 'personal' && scope.bot?.kind === 'worker') {
      throw new EaToolError('E_PROJECT_SCOPE', '工作 Bot 的个人对话不能访问项目；请在主 Bot 分配的项目任务里操作。')
    }
    return project
  }

  const requireLead = (scope: Scope, _project?: Project): Bot => {
    const bot = scope.bot ?? store.getLeadBot()
    const isProjectLead = scope.link?.kind === 'lead' || (scope.link?.kind === 'personal' && bot?.kind === 'lead')
    if (!isProjectLead) throw new EaToolError('E_LEAD_ONLY', '只有主 Bot 可以执行该操作。')
    if (!bot) throw new EaToolError('E_NO_LEAD', 'No lead bot configured.')
    return bot
  }

  const requireTask = (scope: Scope, project: Project): Task => {
    if (!scope.taskId) throw new EaToolError('E_TASK_REQUIRED', 'taskId is required.')
    const task = store.getTask(project.id, scope.taskId)
    if (!task) throw new EaToolError('E_TASK_NOT_FOUND', `Unknown task: ${scope.taskId}`)
    if (scope.link?.kind === 'worker' && scope.bot?.id && task.assigneeBotId && task.assigneeBotId !== scope.bot.id) {
      throw new EaToolError('E_TASK_SCOPE', '只能操作分配给自己的工作。')
    }
    return task
  }

  const requireWorker = (scope: Scope): Bot => {
    if (!scope.bot || scope.bot.kind !== 'worker') throw new EaToolError('E_WORKER_ONLY', '只有工作 Bot 可以执行该操作。')
    return scope.bot
  }

  const projectArgs = {
    projectId: sv('项目 ID；省略时取当前会话所属项目'),
  }

  /* ------------------------------- projects ------------------------------- */

  register(
    'project_propose',
    '项目级工作先向用户提出立项建议。创建项目必须先调用它，并手动指定参与的子 Bot（memberBotIds），再把返回的 ask 转述给用户；用户同意后再带 proposalId 调 project_create。单人可完成的小任务不要用，直接用 bot_dispatch。',
    obj(
      {
        name: sv('项目名称'),
        goal: sv('项目目标，一句话说明要达成什么'),
        scope: sv('项目范围/边界，可选'),
        successCriteria: arr('验收标准列表，可选'),
        memberBotIds: arr('参与项目的工作 Bot ID；必须由主 Bot 手动选择，可多选'),
      },
      ['name', 'goal', 'memberBotIds'],
    ),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      requireLead(scope, { id: 'new', leadBotId: scope.bot?.id ?? '' } as Project)
      if (!Array.isArray(args.memberBotIds) || args.memberBotIds.length === 0) {
        throw new EaToolError('E_MEMBERS_REQUIRED', '立项时必须手动选择至少一个参与子 Bot。')
      }
      const proposal = deps.proposals.propose({
        sessionId: scope.sessionId,
        name: String(args.name),
        goal: String(args.goal),
        ...(args.scope ? { scope: String(args.scope) } : {}),
        ...(Array.isArray(args.successCriteria) ? { successCriteria: args.successCriteria.map(String) } : {}),
        ...(Array.isArray(args.memberBotIds) ? { memberBotIds: args.memberBotIds.map(String) } : {}),
      })
      return ok({
        proposalId: proposal.id,
        ask: `我把「${proposal.name}」整理成了立项建议：目标是 ${proposal.goal}。要现在立为项目吗？`,
        note: '用户明确同意后，带这个 proposalId 调用 project_create；用户没有同意就不要建项目。',
      })
    },
  )

  register(
    'flow_list',
    '列出可用的业务流预设（节点、交付文档与验收标准）。用户要做项目且涉及固定流程或交付规范时，先查这里再带 flowId 建项目。',
    obj({}),
    async (_args, exec) => {
      resolveScope(exec, _args)
      return ok((deps.flows?.list() ?? []).map(flow => ({
        id: flow.id,
        name: flow.name,
        description: flow.description,
        enabled: flow.enabled,
        nodes: flow.graph.nodes.map(node => ({
          title: node.title,
          outputs: node.outputs.map(output => ({ title: output.title, format: output.format, required: output.required })),
          acceptance: node.acceptance,
          approval: node.approval,
        })),
      })))
    },
  )

  register(
    'project_create',
    '把已经和用户确认过的立项建议落成项目。必须带 project_propose 返回的 proposalId；可带 flowId 套用业务流（自动建节点任务）。项目有独立目录、共享记忆和任务板，项目内用户消息随后只由主 Bot 承接。',
    obj(
      {
        proposalId: sv('project_propose 返回的立项建议 ID'),
        ontologyDomain: sv('本体域，默认 project-delivery，可选'),
        flowId: sv('业务流预设 ID；来自 flow_list，可选'),
      },
      ['proposalId'],
    ),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      requireLead(scope, { id: 'new', leadBotId: scope.bot?.id ?? '' } as Project)
      let proposal
      try {
        proposal = deps.proposals.consume(scope.sessionId, String(args.proposalId ?? ''))
      } catch (error) {
        if (error instanceof ProjectProposalError) throw new EaToolError(error.code, error.message)
        throw error
      }
      const project = await deps.projects.create(
        {
          name: proposal.name,
          goal: proposal.goal,
          scope: proposal.scope === '' ? undefined : proposal.scope,
          successCriteria: [...proposal.successCriteria],
          memberBotIds: [...proposal.memberBotIds],
          ontologyDomain: args.ontologyDomain ? String(args.ontologyDomain) : undefined,
          ...(args.flowId ? { flowId: String(args.flowId) } : {}),
        },
        'lead',
      )
      return ok(project)
    },
  )

  register(
    'project_start_plan',
    '用户已经描述具体需求后启动项目计划。有业务流时按业务流生成；无业务流时必须由主 Bot 按需求传 stages（阶段+任务骨架）。项目刚创建时不要调用；用户未说需求前不要调用。',
    obj({
      ...projectArgs,
      stages: {
        type: 'array',
        description: '无业务流时必填：按用户需求拆出的阶段与任务',
        items: obj({
          title: sv('阶段/任务标题'),
          brief: sv('任务说明：背景、做什么、交付什么、验收口径'),
          requiredCapabilities: arr('职能要求，如内容运营/方案撰写'),
          deliverables: arr('交付物'),
          acceptance: arr('验收标准'),
          dependsOn: { type: 'array', description: '前置阶段下标，从 0 开始', items: { type: 'number' } },
          acceptanceBy: { type: 'string', enum: ['user', 'lead'], description: '验收人，可选：user=用户，lead=主 Bot；缺省中间阶段 lead、最后阶段 user' },
        }, ['title', 'brief']),
      },
    }),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      const raw = Array.isArray(args.stages) ? args.stages : undefined
      const stages = raw?.map(item => {
        const value = item as Record<string, unknown>
        return {
          title: String(value.title ?? ''),
          brief: String(value.brief ?? ''),
          requiredCapabilities: Array.isArray(value.requiredCapabilities) ? value.requiredCapabilities.map(String) : [],
          deliverables: Array.isArray(value.deliverables) ? value.deliverables.map(String) : [],
          acceptance: Array.isArray(value.acceptance) ? value.acceptance.map(String) : [],
          dependsOn: Array.isArray(value.dependsOn) ? value.dependsOn.map(Number) : [],
          ...(normalizeAcceptanceBy(value.acceptanceBy)),
        }
      })
      if (stages !== undefined && stages.at(-1)?.acceptanceBy === 'lead') {
        throw new EaToolError('E_INPUT', '最后一个阶段必须由用户验收，acceptanceBy 不能为 lead。')
      }
      return ok(await deps.projects.startPlan(project, stages))
    },
  )

  register('project_list', '列出当前企业工作台的全部项目。', obj({}), async (_args, exec) => {
    const scope = resolveScope(exec, _args)
    if (scope.link?.kind === 'personal' && scope.bot?.kind === 'worker') {
      throw new EaToolError('E_PROJECT_SCOPE', '工作 Bot 的个人对话不能访问项目；请回主 Bot。')
    }
    return ok(deps.projects.list().map(project => ({
      id: project.id,
      name: project.name,
      goal: project.goal,
      status: project.status,
      leadBotId: project.leadBotId,
      memberBotIds: project.memberBotIds,
      updatedAt: project.updatedAt,
      summaries: project.summaries,
    })))
  })

  register('project_get', '读取一个项目的详情、成员和摘要。', obj(projectArgs), async (args, exec) => {
    const scope = resolveScope(exec, args)
    const project = requireProject(scope)
    return ok({ project, members: deps.projects.members(project), tasks: deps.tasks.list(project) })
  })

  register(
    'project_update',
    '更新项目名称、目标、范围、验收标准、状态或成员。',
    obj({
      ...projectArgs,
      name: sv('新名称，可选'),
      goal: sv('新目标，可选'),
      scope: sv('新范围，可选'),
      successCriteria: arr('新验收标准，可选'),
      status: sv('新状态：planning/active/paused/completed/archived，可选'),
      memberBotIds: arr('新成员 Bot ID，可选'),
    }),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      const next = await deps.projects.update(project, {
        ...(args.name ? { name: String(args.name) } : {}),
        ...(args.goal ? { goal: String(args.goal) } : {}),
        ...(args.scope !== undefined ? { scope: String(args.scope) } : {}),
        ...(Array.isArray(args.successCriteria) ? { successCriteria: args.successCriteria.map(String) } : {}),
        ...(args.status ? { status: String(args.status) as Project['status'] } : {}),
        ...(Array.isArray(args.memberBotIds) ? { memberBotIds: args.memberBotIds.map(String) } : {}),
      })
      return ok(next)
    },
  )


  register(
    'plan_get',
    '读取当前项目的执行计划、阶段、验收日期和阶段状态。',
    obj({ ...projectArgs }),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      return ok(refreshProjectPlan(store, project.id) ?? null)
    },
  )

  register(
    'plan_document',
    '读取项目执行计划的 Markdown 文档全文；上下文压缩或需要核对日期/验收标准时调用。',
    obj({ ...projectArgs }),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      const plan = refreshProjectPlan(store, project.id)
      if (plan === undefined) throw new EaToolError('E_PLAN_NOT_FOUND', '项目还没有执行计划。')
      const path = projectPlanPath(project)
      if (!existsSync(path)) writeProjectPlanDocument(project, plan, store.listTasks(project.id))
      return ok({ path, content: readFileSync(path, 'utf8') })
    },
  )

  register(
    'plan_submit',
    '把完整项目执行计划通过原生 Plan Review 交给用户确认；确认前不要派发任务。用户确认后才返回 approved=true。',
    obj({ ...projectArgs }),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      const plan = refreshProjectPlan(store, project.id)
      if (plan === undefined) throw new EaToolError('E_PLAN_NOT_FOUND', '项目还没有执行计划。')
      if (plan.status === 'approved') return ok({ approved: true, alreadyApproved: true, planId: plan.id, version: plan.version, status: plan.status })
      if (exec.agent === undefined || exec.callId === undefined) throw new EaToolError('E_NO_AGENT', 'plan_submit 需要活跃的主 Bot 会话。')
      const path = writeProjectPlanDocument(project, plan, store.listTasks(project.id))
      const markdown = readFileSync(path, 'utf8')
      const waterfall = ctx.waterfall
      if (waterfall === undefined) throw new EaToolError('E_NO_QUESTIONS', 'user-questions answerer is unavailable.')
      const APPROVE = '确认执行计划'
      const REVISE = '继续修改'
      const controller = new AbortController()
      let timedOut = false
      const timeout = setTimeout(() => { timedOut = true; controller.abort() }, 10 * 60_000)
      const signal = exec.signal === undefined ? controller.signal : AbortSignal.any([exec.signal, controller.signal])
      let answer: { answers: Array<{ id: string; selected: readonly string[]; custom?: string }> }
      try {
        answer = await waterfall.call(ctx, scopeTarget(exec.agent, exec.agent), 'user-questions/request', {
          questions: [{
            id: 'project-plan-review',
            header: '项目执行计划',
            question: '确认这份项目执行计划并开始执行吗？',
            detail: '> 计划快照（提交时）\n>\n> 批准后的实时状态以项目「执行计划」页为准。\n\n' + markdown,
            options: [
              { label: APPROVE, description: '确认计划；随后才允许派发阶段任务。' },
              { label: REVISE, description: '返回修改计划，不启动任务。' },
            ],
            intent: { kind: 'plan-review', approve: APPROVE },
          }],
          agent: exec.agent,
          signal,
          wait: { callId: String(exec.callId) },
        }, () => Promise.reject(new Error('no user-questions answerer accepted the request'))) as typeof answer
      } catch (error) {
        if (timedOut || (error instanceof Error && error.name === 'AbortError')) {
          ;(exec as unknown as { concludeTurn?: () => void }).concludeTurn?.()
          return ok({ approved: false, timedOut: true, planId: plan.id, version: plan.version, status: plan.status })
        }
        if (error instanceof Error && (error as Error & { code?: string }).code === 'ASK_CANCELLED') {
          // Native Plan Review's “discuss” dismisses the question and returns
          // control to the composer. End this turn so the next user message is
          // the revision instruction, not a model guess.
          ;(exec as unknown as { concludeTurn?: () => void }).concludeTurn?.()
          return ok({ approved: false, cancelled: true, planId: plan.id, version: plan.version, status: plan.status })
        }
        throw error
      } finally {
        clearTimeout(timeout)
      }
      const item = answer.answers.find(entry => entry.id === 'project-plan-review')
      if (item?.selected.length !== 1 || item.selected[0] !== APPROVE || item.custom !== undefined) {
        return ok({ approved: false, feedback: item?.custom ?? '', planId: plan.id, version: plan.version, status: plan.status })
      }
      const approved = approveProjectPlan(store, project.id)
      return ok({ approved: true, planId: approved.id, version: approved.version, status: approved.status })
    },
  )

  register(
    'plan_set_stage_date',
    '设置项目计划的阶段验收日期、最早启动日期或等待截止日；不会自动放行阶段。',
    obj({
      ...projectArgs,
      stageId: sv('阶段 ID'),
      acceptanceDate: sv('验收日期 YYYY-MM-DD，可选'),
      earliestStartDate: sv('最早启动日期 YYYY-MM-DD，可选'),
      holdUntil: sv('评审等待截止日期 YYYY-MM-DD，可选'),
    }, ['stageId']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      const current = store.getProjectPlan(project.id)
      if (current === undefined) throw new EaToolError('E_PLAN_NOT_FOUND', '项目还没有执行计划。')
      const stage = current.stages.find(item => item.id === String(args.stageId))
      if (stage === undefined) throw new EaToolError('E_STAGE_NOT_FOUND', '未知阶段。')
      const next = store.setProjectPlan({
        ...current,
        version: current.version + 1,
        updatedAt: nowIso(),
        stages: current.stages.map(item => item.id !== stage.id ? item : {
          ...item,
          ...(args.acceptanceDate === undefined ? {} : { acceptanceDate: String(args.acceptanceDate) }),
          ...(args.earliestStartDate === undefined ? {} : { earliestStartDate: String(args.earliestStartDate) }),
          ...(args.holdUntil === undefined ? {} : { holdUntil: String(args.holdUntil) }),
        }),
      })
      const refreshed = refreshProjectPlan(store, project.id) ?? next
      writeProjectPlanDocument(project, refreshed, store.listTasks(project.id))
      syncPlanCalendar(store, project, refreshed)
      return ok(refreshed)
    },
  )

  register(
    'plan_accept_stage',
    '阶段任务全部完成后，按阶段配置验收并放行下一阶段；仅 acceptanceBy=lead 的阶段可由此工具验收。',
    obj({ ...projectArgs, stageId: sv('阶段 ID') }, ['stageId']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      const plan = store.getProjectPlan(project.id)
      const stage = plan?.stages.find(item => item.id === String(args.stageId))
      if (stage === undefined) throw new EaToolError('E_STAGE_NOT_FOUND', '未知阶段。')
      if (stage.acceptanceBy !== 'lead') throw new EaToolError('E_USER_ACCEPTANCE', '该阶段需要用户在项目执行计划中验收。')
      // A lead-owned stage can settle its own ready gate; otherwise the stage
      // would wait for a separate task_review call forever.
      const own = stage.taskIds.map(id => store.getTask(project.id, id)).filter((task): task is NonNullable<typeof task> => task !== undefined)
      const gate = own.find(task => task.kind === 'gate' && task.status === 'ready')
      const workDone = own.filter(task => task.kind !== 'gate').every(task => task.status === 'done')
      if (gate !== undefined && workDone) {
        await deps.tasks.review(project, gate.id, { decision: 'accepted', summary: '主 Bot 阶段验收通过', reviewer: 'lead' })
      }
      const accepted = acceptProjectStage(store, project.id, stage.id, 'lead')
      deps.projects.completeIfDone(project.id)
      const acceptedStage = accepted.stages.find(item => item.id === stage.id) ?? stage
      await deps.orchestrator.notifyLead(project, '[阶段验收通过] 阶段「' + stage.title + '」已通过，请继续派发下一阶段任务；日期到点不会自动派发。', { wake: true, source: 'ea-stage-accepted' })
      // Folding waits for the agent to become idle; awaiting it inside this
      // tool would deadlock the current turn. Queue it after the tool returns.
      void deps.orchestrator.foldCompletedStage(project, acceptedStage, accepted).catch((error: unknown) => {
        console.error('[ea] stage fold failed', error)
      })
      return ok(accepted)
    },
  )

  /* -------------------------------- tasks --------------------------------- */

  register(
    'task_create',
    '在项目中创建一个任务。可指定负责人；有依赖时任务先进入 todo，依赖完成后再派发。',
    obj(
      {
        ...projectArgs,
        kind: sv('任务类型：work=执行任务（默认）/ integration=多产物集成 / gate=验收门，可选'),
        gateRules: obj({
          requiredArtifacts: arr('必需产物的路径或文件名，可选'),
          allowedExtensions: arr('允许的扩展名，如 pdf/docx，可选'),
          minBytes: num('每个产物的最小字节数，可选'),
        }),
        title: sv('任务标题'),
        brief: sv('任务书：要做什么、约束、输入、期望产出'),
        acceptance: arr('验收标准，可选'),
        expectedOutputs: {
          type: 'array',
          description: '必须交付的文档规则，可选',
          items: obj({
            title: sv('文档标题'),
            format: sv('格式，如 md/txt/pdf'),
            required: { type: 'boolean', description: '是否必须交付，默认 true' },
            rules: obj({
              minBytes: num('最小字节数'),
              maxBytes: num('最大字节数'),
              minLines: num('最小行数'),
              maxLines: num('最大行数'),
              sha256: sv('期望的 SHA-256'),
            }),
          }, ['title']),
        },
        assigneeBotId: sv('负责人 Bot ID，可选'),
        priority: sv('优先级：low/normal/high/urgent，可选'),
        dependsOn: arr('依赖的任务 ID，可选'),
      },
      ['title', 'brief'],
    ),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      const task = deps.tasks.create(
        project,
        {
          kind: (args.kind === undefined ? undefined : String(args.kind)) as TaskKind | undefined,
          title: String(args.title),
          brief: String(args.brief),
          acceptance: Array.isArray(args.acceptance) ? args.acceptance.map(String) : undefined,
          expectedOutputs: Array.isArray(args.expectedOutputs) ? args.expectedOutputs.map(item => {
            const value = item as Record<string, unknown>
            return {
              title: String(value.title ?? ''),
              format: String(value.format ?? 'md'),
              required: value.required === undefined ? true : Boolean(value.required),
              ...(value.rules === undefined ? {} : { rules: value.rules as { minBytes?: number; maxBytes?: number; minLines?: number; maxLines?: number; sha256?: string } }),
            }
          }) : undefined,
          gateRules: args.gateRules === undefined ? undefined : args.gateRules as GateRules,
          assigneeBotId: args.assigneeBotId ? String(args.assigneeBotId) : undefined,
          priority: (args.priority ? String(args.priority) : undefined) as TaskPriority | undefined,
          dependsOn: Array.isArray(args.dependsOn) ? args.dependsOn.map(String) : undefined,
        },
        'lead',
      )
      return ok(task)
    },
  )

  register(
    'task_list',
    '列出项目任务（标题、状态、负责人、依赖、结果摘要）。派发前先查，避免重复建任务。',
    obj({ ...projectArgs, status: sv('可选：按状态过滤'), assigneeBotId: sv('可选：按负责人过滤') }),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      let items = deps.tasks.list(project)
      if (args.status) items = items.filter(task => task.status === String(args.status))
      if (args.assigneeBotId) items = items.filter(task => task.assigneeBotId === String(args.assigneeBotId))
      return ok(items.map(task => ({
        id: task.id,
        kind: task.kind ?? 'work',
        title: task.title,
        status: task.status,
        assigneeBotId: task.assigneeBotId,
        dependsOn: task.dependsOn,
        priority: task.priority,
        result: task.result?.summary,
        artifacts: (task.result?.artifacts ?? []).map(artifact =>
          isAbsolute(artifact)
            ? artifact
            : resolve(task.workspacePath ?? project.workspacePath, artifact),
        ),
      })))
    },
  )

  register(
    'project_artifact_deliver',
    '按需把项目中已登记的任务产物发送到当前 IM 会话。只允许任务/委派产物；不扫描、不镜像项目。',
    obj({ ...projectArgs, taskId: sv('可选：只交付某个任务'), paths: arr('可选：指定 artifact 路径') }),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      if (deps.imDelivery === undefined) throw new EaToolError('E_IM_DELIVERY_UNAVAILABLE', 'IM delivery is unavailable')
      const tasks = args.taskId ? [requireTask(scope, project)] : deps.tasks.list(project)
      const allowed = new Map<string, { path: string; name?: string }>()
      for (const task of tasks) {
        for (const artifact of task.result?.artifacts ?? []) {
          const path = isAbsolute(artifact) ? artifact : resolve(task.workspacePath ?? project.workspacePath, artifact)
          allowed.set(path, { path })
        }
      }
      const requested = Array.isArray(args.paths) ? args.paths.map(String) : undefined
      const selected = requested === undefined
        ? [...allowed.values()].slice(0, 20)
        : requested.map(path => allowed.get(path)).filter((item): item is { path: string } => item !== undefined)
      if (requested !== undefined && selected.length !== requested.length) {
        throw new EaToolError('E_ARTIFACT_NOT_RECORDED', '请求的产物不在该项目已登记的任务产物中')
      }
      if (selected.length === 0) throw new EaToolError('E_ARTIFACT_EMPTY', '项目没有可交付的已登记产物')
      return ok(await deps.imDelivery.deliverArtifacts(scope.sessionId, `项目产物：${project.name}`, `按需交付 ${selected.length} 个文件`, selected))
    },
  )

  register(
    'task_assign',
    '把任务派给一个工作 Bot 并启动执行。派发后主 Bot 不需要等待，工作 Bot 完成后会通知你。',
    obj({ ...projectArgs, taskId: sv('任务 ID'), botId: sv('工作 Bot ID；省略则用任务已有负责人') }, ['taskId']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      const task = requireTask(scope, project)
      const botId = args.botId ? String(args.botId) : task.assigneeBotId
      if (!botId) throw new EaToolError('E_ASSIGNEE_REQUIRED', 'botId is required when the task has no assignee.')
      return ok(await deps.tasks.assign(project, task.id, botId, 'lead'))
    },
  )

  register(
    'task_update',
    '更新任务状态、优先级、摘要或结果。工作 Bot 只能更新自己的任务。',
    obj({
      ...projectArgs,
      taskId: sv('任务 ID'),
      status: sv('新状态：todo/ready/running/waiting_input/review/done/failed/cancelled，可选'),
      priority: sv('优先级，可选'),
      result: obj({ summary: sv('结果摘要'), output: sv('详细输出'), evidence: arr('证据'), artifacts: arr('交付物路径/链接'), status: sv('completed/blocked/failed') }, []),
    }, ['taskId']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      const task = requireTask(scope, project)
      const isWorker = scope.link?.kind === 'worker' || scope.link?.kind === 'delegated'
      if (!isWorker) requireLead(scope, project)
      if (args.result && !isWorker) {
        throw new EaToolError('E_ROLE', '只有工作 Bot 可以写任务结果；主 Bot 请用 task_review 验收。')
      }
      if (!isWorker && args.status === 'done') {
        throw new EaToolError('E_ROLE', '主 Bot 不能直接把任务置为 done；请用 task_review 验收。')
      }
      const patch: Record<string, unknown> = {}
      if (args.status) patch.status = String(args.status) as TaskStatus
      if (args.priority) patch.priority = String(args.priority) as TaskPriority
      if (args.result) patch.result = TaskResultSchema.parse(args.result)
      const next = await deps.tasks.update(project, task.id, patch as never, isWorker ? 'worker' : 'lead')
      return ok(next)
    },
  )

  register(
    'task_review',
    '验收一个待验收任务：逐条对照验收标准，决定通过、返工或升级人工。主 Bot 只能用这个工具验收，不能直接写结果。',
    obj({
      ...projectArgs,
      taskId: sv('任务 ID'),
      decision: sv('accepted=通过 / rework=返工 / escalated=交人工'),
      summary: sv('验收说明，返工时作为返工意见'),
      criteria: arr('逐条验收结果', {
        type: 'object',
        properties: {
          index: num('验收标准序号，从 0 开始'),
          met: bool('是否满足'),
          note: sv('说明，可选'),
        },
        required: ['index', 'met'],
        additionalProperties: false,
      }),
    }, ['taskId', 'decision']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      const task = requireTask(scope, project)
      const decision = String(args.decision)
      if (decision !== 'accepted' && decision !== 'rework' && decision !== 'escalated') {
        throw new EaToolError('E_INPUT', 'decision 必须是 accepted/rework/escalated。')
      }
      return ok(await deps.tasks.review(project, task.id, {
        decision,
        ...(args.summary === undefined ? {} : { summary: String(args.summary) }),
        ...(Array.isArray(args.criteria) ? {
          criteria: args.criteria.map((item) => {
            const record = item as { index?: unknown; met?: unknown; note?: unknown }
            return {
              index: Number(record.index ?? 0),
              met: record.met === true,
              ...(record.note === undefined ? {} : { note: String(record.note) }),
            }
          }),
        } : {}),
        reviewer: 'lead',
      }))
    },
  )

  register(
    'task_revise',
    '修改任务书或验收标准，并把变更同步给正在执行的工作 Bot。',
    obj({ ...projectArgs, taskId: sv('任务 ID'), brief: sv('新任务书，可选'), acceptance: arr('新验收标准，可选'), message: sv('给工作 Bot 的补充说明，可选') }, ['taskId']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      const task = requireTask(scope, project)
      return ok(await deps.tasks.revise(project, task.id, {
        brief: args.brief ? String(args.brief) : undefined,
        acceptance: Array.isArray(args.acceptance) ? args.acceptance.map(String) : undefined,
        message: args.message ? String(args.message) : undefined,
        actor: 'lead',
      }))
    },
  )

  register(
    'task_interrupt',
    '停止任务当前执行。保留会话和输入，可之后继续或重派。',
    obj({ ...projectArgs, taskId: sv('任务 ID'), reason: sv('停止原因，可选'), clearInbox: bool('是否清空未处理输入，默认 false') }, ['taskId']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      const task = requireTask(scope, project)
      return ok(await deps.tasks.interrupt(project, task.id, {
        reason: args.reason ? String(args.reason) : 'lead requested stop',
        clearInbox: args.clearInbox === true,
      }, 'lead'))
    },
  )

  register(
    'task_steer',
    '给正在执行的任务追加指令或纠偏。',
    obj({ ...projectArgs, taskId: sv('任务 ID'), message: sv('补充/纠偏内容') }, ['taskId', 'message']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      const task = requireTask(scope, project)
      return ok(await deps.tasks.steer(project, task.id, { message: String(args.message), actor: 'lead' }))
    },
  )

  register('task_claim', '工作 Bot 领取一个已分配/未分配的任务并开始执行。', obj({ ...projectArgs, taskId: sv('任务 ID') }, ['taskId']), async (args, exec) => {
    const scope = resolveScope(exec, args)
    const project = requireProject(scope)
    const bot = requireWorker(scope)
    const task = requireTask(scope, project)
    return ok(await deps.tasks.claim(project, task.id, bot.id))
  })

  register(
    'task_plan_get',
    '读取当前任务的任务计划；主 Bot 审核和 Worker 修改前使用。',
    obj({ ...projectArgs, taskId: sv('任务 ID') }, ['taskId']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      const task = requireTask(scope, project)
      return ok(deps.tasks.taskPlan(task.id) ?? null)
    },
  )

  register(
    'task_plan_submit',
    '工作 Bot 在执行前提交任务计划，写清理解、步骤、假设、风险、范围外与偏移标记。计划未获主 Bot 批准前不要执行。',
    obj({
      ...projectArgs,
      taskId: sv('任务 ID'),
      understanding: sv('对任务的理解'),
      inputs: arr('输入'),
      outputs: arr('交付物'),
      steps: arr('执行步骤'),
      assumptions: arr('假设'),
      risks: arr('风险'),
      outOfScope: arr('不做的范围'),
      acceptanceMapping: arr('验收标准映射'),
      driftFlags: arr('发现的需求偏移'),
      questions: arr('需要主 Bot/用户澄清的问题'),
    }, ['taskId', 'understanding']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      const bot = requireWorker(scope)
      const task = requireTask(scope, project)
      const input = TaskPlanSubmitSchema.parse({
        understanding: String(args.understanding),
        inputs: Array.isArray(args.inputs) ? args.inputs.map(String) : [],
        outputs: Array.isArray(args.outputs) ? args.outputs.map(String) : [],
        steps: Array.isArray(args.steps) ? args.steps.map(String) : [],
        assumptions: Array.isArray(args.assumptions) ? args.assumptions.map(String) : [],
        risks: Array.isArray(args.risks) ? args.risks.map(String) : [],
        outOfScope: Array.isArray(args.outOfScope) ? args.outOfScope.map(String) : [],
        acceptanceMapping: Array.isArray(args.acceptanceMapping) ? args.acceptanceMapping.map(String) : [],
        driftFlags: Array.isArray(args.driftFlags) ? args.driftFlags.map(String) : [],
        questions: Array.isArray(args.questions) ? args.questions.map(String) : [],
      })
      const plan = await deps.tasks.submitTaskPlan(project, task, input, bot.id)
      ;(exec as unknown as { concludeTurn?: () => void }).concludeTurn?.()
      return ok({ id: plan.id, taskId: plan.taskId, status: plan.status })
    },
  )

  register(
    'task_plan_review',
    '主 Bot 审核工作 Bot 提交的任务计划；批准后才允许执行，拒绝时写清修改意见。',
    obj({ ...projectArgs, taskId: sv('任务 ID'), decision: sv('approved 或 rejected'), feedback: sv('审核意见') }, ['taskId', 'decision']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      const task = requireTask(scope, project)
      const review = TaskPlanReviewSchema.parse({ decision: String(args.decision), feedback: args.feedback === undefined ? '' : String(args.feedback) })
      return ok(await deps.tasks.reviewTaskPlan(project, task, review, scope.bot?.id ?? 'lead'))
    },
  )

  register(
    'task_decision_ask',
    '项目任务计划出现范围/验收歧义时，用原生问题只问一个决策点；自动带当前任务计划上下文，答案写入任务决策记录。',
    obj({
      ...projectArgs,
      taskId: sv('任务 ID'),
      question: sv('需要用户决定的一个问题'),
      context: sv('问题上下文，简述冲突和影响'),
      options: { type: 'array', description: '2–4 个选项', items: obj({ label: sv('选项'), description: sv('影响说明') }, ['label']) },
    }, ['taskId', 'question']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      requireLead(scope, project)
      if (exec.agent === undefined || exec.callId === undefined) throw new EaToolError('E_NO_AGENT', '需要活跃的主 Bot 会话。')
      const task = requireTask(scope, project)
      const plan = store.getTaskPlan(task.id)
      const planLines = plan === undefined ? ['（尚未提交任务计划）'] : ['理解：' + plan.understanding, ...(plan.steps.length === 0 ? [] : ['步骤：' + plan.steps.join('；')]), ...(plan.driftFlags.length === 0 ? [] : ['偏移：' + plan.driftFlags.join('；')])]
      const detail = [String(args.context ?? ''), '', '## 任务计划', ...planLines].join('\n').trim()
      const options = Array.isArray(args.options) ? args.options.map(option => {
        const item = option as { label?: unknown; description?: unknown }
        return { label: String(item.label ?? ''), ...(item.description === undefined ? {} : { description: String(item.description) }) }
      }).filter(option => option.label !== '') : []
      const waterfall = ctx.waterfall
      if (waterfall === undefined) throw new EaToolError('E_NO_QUESTIONS', 'user-questions answerer is unavailable.')
      const at = nowIso()
      const id = makeId('tdecision')
      const base = { id, projectId: project.id, taskId: task.id, question: String(args.question), context: detail, options, status: 'pending' as const, selected: [], createdAt: at }
      store.setTaskDecision(TaskDecisionSchema.parse(base))
      let answer: { answers: Array<{ id: string; selected: readonly string[]; custom?: string }> }
      try {
        answer = await waterfall.call(ctx, scopeTarget(exec.agent, exec.agent), 'user-questions/request', {
          questions: [{ id: 'task-decision', header: '任务决策', question: String(args.question), detail, ...(options.length === 0 ? {} : { options }) }],
          agent: exec.agent,
          ...(exec.signal === undefined ? {} : { signal: exec.signal }),
          wait: { callId: String(exec.callId) },
        }, () => Promise.reject(new Error('no user-questions answerer accepted the request'))) as typeof answer
      } catch (error) {
        if (error instanceof Error && (error as Error & { code?: string }).code === 'ASK_CANCELLED') {
          return ok(store.setTaskDecision(TaskDecisionSchema.parse({ ...base, status: 'cancelled' })))
        }
        throw error
      }
      const item = answer.answers.find(entry => entry.id === 'task-decision')
      return ok(store.setTaskDecision(TaskDecisionSchema.parse({ ...base, status: 'answered', selected: item?.selected ?? [], ...(item?.custom === undefined ? {} : { custom: item.custom }), answeredAt: nowIso() })))
    },
  )

  register(
    'task_complete',
    '工作 Bot 完成任务并提交结果。必须调用，不要只在回复里说完成。',
    obj({
      ...projectArgs,
      taskId: sv('任务 ID'),
      summary: sv('一句话结果摘要'),
      output: sv('详细产出/结论'),
      evidence: arr('证据：文件、链接、查询结果、回执 ID 等'),
      artifacts: arr('交付物路径/链接'),
      status: sv('completed（默认）/blocked/failed'),
    }, ['taskId', 'summary']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      if (scope.link?.kind !== 'worker' && scope.link?.kind !== 'delegated') {
        throw new EaToolError('E_ROLE', 'task_complete 只能由被指派的工作 Bot 调用；主 Bot 请走 task_review。')
      }
      const project = requireProject(scope)
      const task = requireTask(scope, project)
      const bot = scope.bot?.kind === 'worker' ? scope.bot : undefined
      const result = TaskResultSchema.parse({
        summary: String(args.summary),
        output: args.output ? String(args.output) : '',
        evidence: Array.isArray(args.evidence) ? args.evidence.map(String) : [],
        artifacts: Array.isArray(args.artifacts) ? args.artifacts.map(String) : [],
        status: args.status ? String(args.status) : 'completed',
      })
      return ok(await deps.tasks.complete(project, task.id, result, bot?.id))
    },
  )

  register(
    'task_report',
    '工作 Bot 在任务节点发阶段反馈（开始/进度/阻塞/交付/待评审）。反馈直接进项目动态，不需要主 Bot 转述。',
    obj({
      ...projectArgs,
      taskId: sv('任务 ID，可选'),
      kind: sv('类型：progress/blocker/delivery/review_request/handoff/peer_review'),
      content: sv('反馈内容'),
      evidence: arr('证据，可选'),
      requiresAttention: bool('是否需要主 Bot 处理；blocker 默认 true'),
      targetBotId: sv('可选：反馈给哪个 Bot（peer_review）'),
      targetTaskId: sv('可选：针对哪个任务（peer_review）'),
    }, ['kind', 'content']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      const bot = requireWorker(scope)
      const task = scope.taskId ? requireTask(scope, project) : undefined
      return ok(await deps.tasks.report(
        project,
        task?.id ?? '',
        {
          kind: String(args.kind) as never,
          content: String(args.content),
          evidence: Array.isArray(args.evidence) ? args.evidence.map(String) : undefined,
          requiresAttention: args.requiresAttention === true,
          targetBotId: args.targetBotId ? String(args.targetBotId) : undefined,
          targetTaskId: args.targetTaskId ? String(args.targetTaskId) : undefined,
        },
        bot.id,
      ))
    },
  )

  /* ------------------------------ memory --------------------------------- */

  register('project_memory_read', '读取项目共享记忆（事实/决策/交付/交接）。', obj({ ...projectArgs, limit: num('最多返回条数，默认 20') }), async (args, exec) => {
    const scope = resolveScope(exec, args)
    const project = requireProject(scope)
    return ok(deps.memory.list(project.id, typeof args.limit === 'number' ? args.limit : 20))
  })

  register('project_memory_search', '按关键词搜索项目共享记忆。', obj({ ...projectArgs, query: sv('关键词'), limit: num('最多返回条数，默认 20') }, ['query']), async (args, exec) => {
    const scope = resolveScope(exec, args)
    const project = requireProject(scope)
    return ok(deps.memory.search(project.id, String(args.query), typeof args.limit === 'number' ? args.limit : 20))
  })

  register(
    'project_memory_write',
    '把值得跨任务共享的事实/决策/交付/交接写入项目记忆。必须带证据。',
    obj({
      ...projectArgs,
      kind: sv('类型：fact/decision/artifact/handoff/status'),
      content: sv('记忆内容'),
      evidence: arr('证据：来源、文件、链接、回执'),
      taskId: sv('关联任务 ID，可选'),
    }, ['kind', 'content']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      return ok(deps.memory.add(
        project,
        {
          kind: String(args.kind) as never,
          content: String(args.content),
          evidence: Array.isArray(args.evidence) ? args.evidence.map(String) : [],
          taskId: args.taskId ? String(args.taskId) : scope.taskId || undefined,
        },
        { botId: scope.bot?.id, sessionId: scope.sessionId },
      ))
    },
  )

  /* ------------------------------ feedback ------------------------------- */

  register(
    'project_feedback',
    '向项目发阶段反馈。直接进项目动态，用户和其他 Bot 可见；requiresAttention=true 时唤醒主 Bot。',
    obj({
      ...projectArgs,
      taskId: sv('任务 ID，可选'),
      kind: sv('类型：progress/blocker/delivery/review_request/handoff/peer_review'),
      content: sv('反馈内容'),
      evidence: arr('证据，可选'),
      requiresAttention: bool('是否需要主 Bot 处理'),
      targetBotId: sv('可选：反馈给哪个 Bot'),
      targetTaskId: sv('可选：针对哪个任务'),
    }, ['kind', 'content']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      const author = scope.bot
      if (!author || author.kind !== 'worker') throw new EaToolError('E_WORKER_ONLY', '阶段反馈由工作 Bot 发起；主 Bot 请直接回复用户。')
      return ok(await deps.feedback.create(project, {
        taskId: args.taskId ? String(args.taskId) : scope.taskId || undefined,
        kind: String(args.kind) as never,
        content: String(args.content),
        evidence: Array.isArray(args.evidence) ? args.evidence.map(String) : undefined,
        requiresAttention: args.requiresAttention === true,
        targetBotId: args.targetBotId ? String(args.targetBotId) : undefined,
        targetTaskId: args.targetTaskId ? String(args.targetTaskId) : undefined,
      }, author.id))
    },
  )

  register('project_feedback_read', '读取项目阶段反馈；可按状态过滤。', obj({ ...projectArgs, status: sv('状态：new/seen/handled/closed，可选'), limit: num('最多返回条数，默认 50') }), async (args, exec) => {
    const scope = resolveScope(exec, args)
    const project = requireProject(scope)
    let items = deps.feedback.list(project.id)
    if (args.status) items = items.filter(item => item.status === String(args.status))
    if (typeof args.limit === 'number') items = items.slice(-args.limit)
    return ok(items)
  })

  register('project_feedback_ack', '把一条阶段反馈标记为已处理。', obj({ ...projectArgs, feedbackId: sv('反馈 ID') }, ['feedbackId']), async (args, exec) => {
    const scope = resolveScope(exec, args)
    const project = requireProject(scope)
    const feedback = deps.feedback.ack(project.id, String(args.feedbackId), scope.bot?.id)
    if (!feedback) throw new EaToolError('E_FEEDBACK_NOT_FOUND', 'Unknown feedback')
    return ok(feedback)
  })

  register('project_message', '在项目内给另一个 Bot 留言（不经过用户对话入口）。', obj({ ...projectArgs, toBotId: sv('目标 Bot ID'), content: sv('留言内容'), taskId: sv('关联任务 ID，可选') }, ['toBotId', 'content']), async (args, exec) => {
    const scope = resolveScope(exec, args)
    const project = requireProject(scope)
    const author = scope.bot
    if (!author) throw new EaToolError('E_NO_BOT', 'No bot identity')
    const now = nowIso()
    const message = ProjectMessageSchema.parse({
      id: makeId('msg'),
      projectId: project.id,
      authorType: author.kind === 'lead' ? 'lead' : 'worker',
      authorId: author.id,
      content: String(args.content),
      taskId: args.taskId ? String(args.taskId) : undefined,
      createdAt: now,
      updatedAt: now,
    })
    store.appendMessage(message)
    await deps.orchestrator.notifyLead(project, `[项目内留言] ${author.name} → ${args.toBotId}：${args.content}`, {
      wake: false,
      source: 'ea-peer-message',
    })
    return ok(message)
  })

  /* -------------------------------- bots --------------------------------- */

  register('bot_list', '列出可用的主 Bot 和工作 Bot。', obj({ kind: sv('可选：lead/worker') }), async (args, exec) => {
    resolveScope(exec, args)
    const kind = args.kind ? String(args.kind) : undefined
    return ok(store.listBots().filter(bot => (kind ? bot.kind === kind : true)).map(bot => ({
      id: bot.id,
      name: bot.name,
      kind: bot.kind,
      role: bot.role,
      model: bot.model,
    })))
  })

  /* ------------------------------ routines ------------------------------ */

  register('routine_create', '创建一个真实例行任务（cron 或 event）。定时任务到点会唤醒当前 Bot 的个人会话；事件任务按事件名触发。', obj({
    title: sv('任务标题'),
    type: sv('cron 或 event，默认 cron'),
    cron: sv('五段 cron；type=cron 时必填'),
    event: sv('事件名；type=event 时必填'),
    prompt: sv('触发时发给 Bot 的指令，可选'),
    deliveryChannel: sv('可选：feishu/dingtalk/wecom，把执行结果发到该渠道的 IM 绑定'),
    confirmBeforeMinutes: num('可选：提前多少分钟生成待确认项；到点未确认不执行'),
    captureArtifacts: bool('是否在运行结束后扫描 Bot 工作区并把新增产物发到 IM'),
  }, ['title']), async (args, exec) => {
    if (deps.routines === undefined) throw new EaToolError('E_ROUTINE_UNAVAILABLE', 'Routine service is unavailable')
    const scope = resolveScope(exec, args)
    if (scope.bot === undefined) throw new EaToolError('E_BOT_REQUIRED', 'A Bot Session is required')
    if (scope.link?.kind !== 'personal' && scope.link?.kind !== 'lead') {
      throw new EaToolError('E_ROUTINE_SCOPE', 'Routine creation is only available from a Bot personal Session')
    }
    return ok(await deps.routines.create({
      botId: scope.bot.id,
      title: String(args.title),
      type: args.type === 'event' ? 'event' : 'cron',
      ...(args.cron === undefined ? {} : { cron: String(args.cron) }),
      ...(args.event === undefined ? {} : { event: String(args.event) }),
      action: {
        kind: 'wake_session',
        sessionId: scope.sessionId,
        prompt: args.prompt === undefined ? String(args.title) : String(args.prompt),
      },
      ...(args.deliveryChannel === undefined ? {} : { delivery: { channel: String(args.deliveryChannel) as never } }),
      ...(typeof args.confirmBeforeMinutes === 'number' ? { confirmBeforeMinutes: args.confirmBeforeMinutes } : {}),
      captureArtifacts: args.captureArtifacts === true,
    }))
  })

  register('routine_list', '列出当前 Bot 的例行任务。', obj({}), async (_args, exec) => {
    const scope = resolveScope(exec, _args)
    if (scope.bot === undefined) throw new EaToolError('E_BOT_REQUIRED', 'A Bot Session is required')
    return ok(deps.routines?.list(scope.bot.id) ?? scope.bot.routines)
  })

  register('routine_toggle', '开启或关闭一个例行任务，并同步停用它的触发器。', obj({ routineId: sv('例行任务 ID'), enabled: bool('是否启用') }, ['routineId']), async (args, exec) => {
    if (deps.routines === undefined) throw new EaToolError('E_ROUTINE_UNAVAILABLE', 'Routine service is unavailable')
    const scope = resolveScope(exec, args)
    if (scope.bot === undefined) throw new EaToolError('E_BOT_REQUIRED', 'A Bot Session is required')
    return ok(deps.routines.toggle(scope.bot.id, String(args.routineId), args.enabled === true))
  })

  register('routine_delete', '删除一个例行任务及其触发器。', obj({ routineId: sv('例行任务 ID') }, ['routineId']), async (args, exec) => {
    if (deps.routines === undefined) throw new EaToolError('E_ROUTINE_UNAVAILABLE', 'Routine service is unavailable')
    const scope = resolveScope(exec, args)
    if (scope.bot === undefined) throw new EaToolError('E_BOT_REQUIRED', 'A Bot Session is required')
    return ok({ deleted: deps.routines.delete(scope.bot.id, String(args.routineId)) })
  })

  register('management_snapshot', '主 Bot 的管理快照：当前任务、委派、结果信号、未决事项和可用 Worker。用它判断下一步，而不是代替判断。默认返回紧凑摘要；需要完整字段时传 full=true。', obj({
    projectId: sv('可选：只看一个项目'),
    full: bool('可选：返回完整字段和大列表；默认压缩，避免一次上下文过大'),
  }), async (args, exec) => {
    const scope = resolveScope(exec, args)
    requireLead(scope)
    const full = args.full === true
    const clip = (value: string | undefined, limit: number): string | undefined => value === undefined || value.length <= limit ? value : value.slice(0, limit) + '…'
    const projects = args.projectId ? [requireProject(scope)] : store.listProjects()
    const projectNames = new Map(projects.map(project => [project.id, project.name]))
    const allTasks = projects.flatMap(project => deps.tasks.list(project).map(task => ({
      projectId: project.id,
      projectName: project.name,
      id: task.id,
      title: task.title,
      status: task.status,
      assigneeBotId: task.assigneeBotId,
      dependsOn: task.dependsOn,
      result: clip(task.result?.summary, full ? Number.POSITIVE_INFINITY : 240),
      artifacts: (task.result?.artifacts ?? []).slice(0, full ? undefined : 5),
      resultId: `task:${task.id}`,
      reported: store.isResultReported(`task:${task.id}`),
      updatedAt: task.updatedAt,
    })))
    const tasks = allTasks
      .filter(task => full || task.status !== 'done' || !task.reported)
      .slice(0, full ? 80 : 20)
    const delegations = store.listDelegations()
      .filter(item => item.parentSessionId === scope.sessionId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, full ? 30 : 15)
      .map(item => ({
        id: item.id,
        title: item.title,
        botId: item.botId,
        botName: store.getBot(item.botId)?.name ?? item.botId,
        status: item.status,
        reviewState: item.reviewState,
        summary: clip(item.summary, full ? Number.POSITIVE_INFINITY : 240),
        selfCheck: full ? item.selfCheck : undefined,
        confidence: item.confidence,
        limitations: full ? item.limitations : (item.limitations ?? []).slice(0, 3),
        artifacts: (item.artifacts ?? []).slice(0, full ? undefined : 5),
        error: clip(item.error, full ? Number.POSITIVE_INFINITY : 240),
        resultId: `deleg:${item.id}`,
        reported: store.isResultReported(`deleg:${item.id}`),
        updatedAt: item.updatedAt,
      }))
    const activeByBot = new Map<string, number>()
    for (const item of store.listDelegations({ status: 'running' })) activeByBot.set(item.botId, (activeByBot.get(item.botId) ?? 0) + 1)
    return ok({
      projectId: args.projectId ? String(args.projectId) : null,
      projectCount: projects.length,
      projects: projects.slice(0, full ? undefined : 15).map(project => ({ id: project.id, name: project.name, status: project.status })),
      tasks,
      delegations,
      attention: (deps.attention?.list({ status: 'open' }) ?? []).map(item => ({
        id: item.id,
        kind: item.kind,
        question: item.question,
        projectId: item.projectId,
      })),
      workers: store.listBots().filter(bot => bot.kind === 'worker').map(bot => ({
        id: bot.id,
        name: bot.name,
        role: bot.role,
        enabled: bot.enabled,
        active: activeByBot.get(bot.id) ?? 0,
      })),
      projectNames: Object.fromEntries(projectNames),
      risks: [
        ...store.listDelegations({ status: 'failed' }).slice(-10).map(item => ({ level: 'high', kind: 'delegation-failed', id: item.id, message: `委派失败：${item.title}` })),
        ...delegations.filter(item => item.status === 'running' && Date.now() - Date.parse(item.updatedAt) > 30 * 60 * 1000)
          .map(item => ({ level: 'medium', kind: 'delegation-stalled', id: item.id, message: `委派已超过 30 分钟未更新：${item.title}` })),
        ...delegations.filter(item => item.status === 'review' && item.reviewState === 'pending')
          .map(item => ({ level: 'medium', kind: 'review-pending', id: item.id, message: `等待验收：${item.title}` })),
        ...delegations.filter(item => item.confidence === 'low')
          .map(item => ({ level: 'medium', kind: 'low-confidence', id: item.id, message: `Worker 自评低置信：${item.title}` })),
      ].slice(0, 20),
      reporting: deps.defaults?.get().reporting,
      unreported: [
        ...delegations.filter(item => !item.reported).map(item => ({ resultId: item.resultId, title: item.title, status: item.status, confidence: item.confidence, updatedAt: item.updatedAt })),
        ...allTasks.filter(item => !item.reported).map(item => ({ resultId: item.resultId, title: item.title, status: item.status, updatedAt: item.updatedAt })),
      ].slice(0, full ? 50 : 10),
      decisions: store.listManagementDecisions(full ? 10 : 5),
    })
  })

  register('record_management_decision', '记录主 Bot 的管理判断：决定、理由和下一步；用于后续回看，不强制流程。', obj({
    decision: sv('决定，例如：接受 / 返工 / 派验证 / 拆任务 / 升级'),
    rationale: sv('判断依据'),
    relatedDelegationId: sv('可选：关联委派'),
    nextStep: sv('可选：下一步'),
  }, ['decision', 'rationale']), async (args, exec) => {
    const scope = resolveScope(exec, args)
    const bot = requireLead(scope)
    return ok(store.appendManagementDecision({
      id: `mgmt_${Date.now()}`,
      botId: bot.id,
      decision: String(args.decision),
      rationale: String(args.rationale),
      ...(args.relatedDelegationId === undefined ? {} : { relatedDelegationId: String(args.relatedDelegationId) }),
      ...(args.nextStep === undefined ? {} : { nextStep: String(args.nextStep) }),
      createdAt: nowIso(),
    }))
  })

  register('mark_results_reported', '把已经告知用户的结果标记为已汇报，并把该节点全部产物挂到本回合尾部。', obj({
    resultIds: arr('已汇报的结果 ID（ResultEnvelope id）'),
    channel: sv('chat / feishu / dingtalk / wecom，可选'),
    note: sv('可选：本次汇报摘要'),
    allowPartial: bool('是否允许部分汇报，可选；默认要求覆盖当前节点全部未汇报结果'),
    reason: sv('部分汇报原因，allowPartial=true 时必填'),
  }, ['resultIds']), async (args, exec) => {
    const scope = resolveScope(exec, args)
    requireLead(scope)
    const ids = Array.isArray(args.resultIds) ? args.resultIds.map(String) : []
    const readyUnreported = new Set<string>()
    const project = scope.projectId === undefined || scope.projectId === '' ? undefined : store.getProject(scope.projectId)
    if (project !== undefined) {
      for (const task of deps.tasks.list(project)) {
        if (task.kind !== 'gate') continue
        if (task.result !== undefined && (task.status === 'review' || task.status === 'done') && !store.isResultReported(`task:${task.id}`)) readyUnreported.add(`task:${task.id}`)
      }
    } else {
      for (const delegation of store.listDelegations({ parentSessionId: scope.sessionId })) {
        if ((delegation.status === 'review' || delegation.status === 'done') && !store.isResultReported(`deleg:${delegation.id}`)) readyUnreported.add(`deleg:${delegation.id}`)
      }
    }
    const missingReported = [...readyUnreported].filter(id => !ids.includes(id))
    if (missingReported.length > 0 && args.allowPartial !== true) {
      throw new EaToolError('E_REPORT_INCOMPLETE', `本次汇报缺少未汇报结果：${missingReported.join('、')}；请先 reporting_digest 合并，或显式 allowPartial + reason。`)
    }
    if (args.allowPartial === true && (args.reason === undefined || String(args.reason).trim() === '')) {
      throw new EaToolError('E_REPORT_PARTIAL_REASON', '部分汇报必须填写 reason。')
    }
    const marked = ids.map(id => store.markResultReported(id, String(args.channel ?? 'chat'), args.note === undefined ? undefined : String(args.note)).resultId)
    // The report commit point also owns the artifacts: every result marked here
    // is presented on this turn, so the user never has to search for files.
    const paths = new Set<string>()
    for (const project of store.listProjects()) {
      for (const task of deps.tasks.list(project)) {
        if (ids.includes(`task:${task.id}`)) {
          for (const path of task.result?.artifacts ?? []) paths.add(path)
          for (const path of task.artifacts ?? []) paths.add(path)
        }
      }
    }
    for (const id of ids) {
      if (!id.startsWith('deleg:')) continue
      const delegation = store.getDelegation(id.slice('deleg:'.length))
      if (delegation === undefined) continue
      for (const artifact of delegation.artifacts) {
        if (artifact.path !== undefined) paths.add(artifact.path)
      }
    }
    const files = [...paths].map(path => ({ path, name: path.split('/').pop() ?? path }))
    if (files.length > 0) {
      try {
        await deps.orchestrator.presentArtifacts(scope.sessionId, files)
      } catch (error) {
        deps.log?.('report artifact presentation failed', error)
      }
    }
    return ok({ marked, artifacts: files.length })
  })

  register('reporting_digest', '把多个未汇报结果整理成一份汇报素材；用于合并汇报，不替主 Bot 决定说还是不说。', obj({
    resultIds: arr('可选：只整理指定结果'),
    projectId: sv('可选：只看一个项目'),
  }), async (args, exec) => {
    const scope = resolveScope(exec, args)
    requireLead(scope)
    const wanted = Array.isArray(args.resultIds) ? new Set(args.resultIds.map(String)) : undefined
    const projects = args.projectId ? [requireProject(scope)] : store.listProjects()
    const projectNames = new Map(projects.map(project => [project.id, project.name]))
    const tasks = projects.flatMap(project => deps.tasks.list(project)
      .filter(task => task.result !== undefined)
      .map(task => ({
        resultId: `task:${task.id}`,
        title: task.title,
        status: task.status,
        botName: task.assigneeBotId === undefined ? '' : store.getBot(task.assigneeBotId)?.name ?? task.assigneeBotId,
        summary: task.result?.summary ?? '',
        artifacts: task.result?.artifacts ?? [],
        projectId: project.id,
        projectName: project.name,
      })))
    const delegations = store.listDelegations({ parentSessionId: scope.sessionId })
      .map(item => ({
        resultId: `deleg:${item.id}`,
        title: item.title,
        status: item.status,
        botName: store.getBot(item.botId)?.name ?? item.botId,
        summary: item.summary ?? '',
        artifacts: item.artifacts.map(artifact => artifact.path ?? artifact.name),
        confidence: item.confidence,
        limitations: item.limitations,
      }))
    const items = [...delegations, ...tasks].filter(item => wanted === undefined ? !store.isResultReported(item.resultId) : wanted.has(item.resultId))
    const counts: Record<string, number> = {}
    for (const item of items) counts[item.status] = (counts[item.status] ?? 0) + 1
    return ok({
      counts,
      items: items.slice(0, 30),
      projects: Object.fromEntries(projectNames),
      policy: deps.defaults?.get().reporting,
    })
  })

  register('request_verification', '把结果交给独立 Worker 做验证/体验/产品复核；只返回验证结论与证据，不修改原产物。主 Bot 仍自己决定下一步。', obj({
    botId: sv('验证 Worker ID'),
    subject: sv('被验证对象'),
    artifacts: arr('产物路径'),
    criteria: arr('验证维度/标准'),
    kind: sv('test / product / ux / code，可选'),
  }, ['botId', 'subject']), async (args, exec) => {
    const scope = resolveScope(exec, args)
    requireLead(scope)
    const bot = store.getBot(String(args.botId))
    if (bot === undefined || bot.kind !== 'worker') throw new EaToolError('E_BOT_NOT_FOUND', 'Unknown verification Worker')
    const artifacts = Array.isArray(args.artifacts) ? args.artifacts.map(String) : []
    const criteria = Array.isArray(args.criteria) ? args.criteria.map(String) : []
    try {
      return ok(await deps.delegations.dispatch({
        parentSessionId: scope.sessionId,
        botId: bot.id,
        title: `验证：${args.subject}`,
        audience: 'internal',
        brief: [
          `[独立验证任务] ${args.subject}`,
          args.kind === undefined ? '' : `验证类型：${args.kind}`,
          artifacts.length === 0 ? '产物：无' : `产物：\n${artifacts.map(item => `- ${item}`).join('\n')}`,
          criteria.length === 0 ? '验证要求：说明结论、证据、问题和残余风险。' : `验证要求：\n${criteria.map(item => `- ${item}`).join('\n')}`,
          '只做验证，不修改原产物。提交 delegation_complete，summary 必须包含 pass / fail / uncertain 结论、证据和问题。',
        ].join('\n\n'),
        acceptance: ['结论明确', '证据可核对', '指出问题或残余风险'],
      }))
    } catch (error) {
      if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
        throw new EaToolError(error.code, error.message)
      }
      throw error
    }
  })


  /* ------------------------------- calendar ------------------------------- */

  const calendarActor = (scope: Scope): { type: 'bot' | 'user'; botId?: string; sessionId?: string } => ({
    type: 'bot',
    ...(scope.bot === undefined ? {} : { botId: scope.bot.id }),
    ...(scope.sessionId === '' ? {} : { sessionId: scope.sessionId }),
  })

  register(
    'calendar_list',
    '查询项目日历事项。可按日期范围、项目筛选；所有 Bot 都可以读取。',
    obj({
      projectId: sv('项目 ID；省略时取当前会话项目'),
      from: sv('开始日期 YYYY-MM-DD，可选'),
      to: sv('结束日期 YYYY-MM-DD，可选'),
    }),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const events = deps.calendar.listEvents({
        ...(args.projectId === undefined && scope.projectId === '' ? {} : { projectId: String(args.projectId ?? scope.projectId) }),
        ...(args.from === undefined ? {} : { from: String(args.from) }),
        ...(args.to === undefined ? {} : { to: String(args.to) }),
      })
      return ok({ items: events })
    },
  )

  register(
    'calendar_create',
    '创建项目日历事项。已确认日期的节点用这个；未确认日期先用 calendar_request_date。',
    obj({
      ...projectArgs,
      title: sv('事项标题，例如方案交付'),
      date: sv('日期 YYYY-MM-DD'),
      time: sv('时间 HH:mm，可选'),
      kind: sv('类型：milestone / delivery / review / meeting / reminder，可选'),
      note: sv('备注，可选'),
    }, ['title', 'date']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      const event = deps.calendar.create({
        projectId: project.id,
        title: String(args.title ?? ''),
        date: String(args.date ?? ''),
        ...(args.time === undefined ? {} : { time: String(args.time) }),
        ...(args.kind === undefined ? {} : { kind: String(args.kind) as never }),
        ...(args.note === undefined ? {} : { note: String(args.note) }),
      }, calendarActor(scope))
      return ok(event)
    },
  )

  register(
    'calendar_update',
    '修改或标记项目日历事项。必须带 expectedVersion；取消请用 calendar_cancel。',
    obj({
      eventId: sv('日历事项 ID'),
      expectedVersion: num('读取时拿到的版本号'),
      title: sv('标题，可选'),
      date: sv('日期 YYYY-MM-DD，可选'),
      time: sv('时间 HH:mm，可选'),
      status: sv('状态：planned / done，可选'),
      note: sv('备注，可选'),
      reason: sv('修改原因，可选'),
    }, ['eventId', 'expectedVersion']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const event = deps.calendar.update(String(args.eventId), {
        ...(args.title === undefined ? {} : { title: String(args.title) }),
        ...(args.date === undefined ? {} : { date: String(args.date) }),
        ...(args.time === undefined ? {} : { time: String(args.time) }),
        ...(args.status === undefined ? {} : { status: String(args.status) as never }),
        ...(args.note === undefined ? {} : { note: String(args.note) }),
        ...(args.reason === undefined ? {} : { reason: String(args.reason) }),
        expectedVersion: Number(args.expectedVersion),
      }, calendarActor(scope))
      return ok(event)
    },
  )

  register(
    'calendar_cancel',
    '软取消项目日历事项。不会物理删除，历史保留。',
    obj({ eventId: sv('日历事项 ID'), reason: sv('取消原因') }, ['eventId', 'reason']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      return ok(deps.calendar.cancel(String(args.eventId), String(args.reason), calendarActor(scope)))
    },
  )

  register(
    'calendar_request_date',
    '项目拆解后缺少节点日期时使用。所有 Bot 都可以发起；Worker/委派会话会转交给父会话向用户询问。',
    obj({
      ...projectArgs,
      nodeKey: sv('项目内稳定的节点标识'),
      title: sv('节点名称'),
      question: sv('要问用户的问题'),
      kind: sv('类型：milestone / delivery / review，可选'),
    }, ['nodeKey', 'title', 'question']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = requireProject(scope)
      const request = deps.calendar.requestNode({
        projectId: project.id,
        nodeKey: String(args.nodeKey ?? ''),
        title: String(args.title ?? ''),
        question: String(args.question ?? ''),
        ...(args.kind === undefined ? {} : { kind: String(args.kind) as never }),
      }, calendarActor(scope))
      let relay = scope.link?.parentSessionId
      let relayBot = undefined as string | undefined
      if (relay === undefined && (scope.link?.kind === 'worker' || scope.link?.kind === 'delegated')) {
        const leadLink = store.listSessionLinks().find(link => link.kind === 'lead' && link.projectId === project.id)
        relay = leadLink?.sessionId
        relayBot = leadLink?.botId
      }
      if (relay !== undefined && (scope.link?.kind === 'worker' || scope.link?.kind === 'delegated')) {
        const relayed = deps.calendar.relayNodeRequest(request.id, relay, relayBot ?? project.leadBotId)
        deps.orchestrator.deliverSessionMessage(
          relay,
          `[日历日期待确认]\n项目：${project.name}\n节点：${request.title}\n发起：${scope.bot?.name ?? '子 Bot'}\n问题：${request.question}\n确认后调用 calendar_answer_node。`,
          'ea-calendar-request',
          { requestId: request.id, projectId: project.id },
          true,
        )
        return ok(relayed)
      }
      return ok(request)
    },
  )

  register(
    'calendar_pending_nodes',
    '查询尚未确认日期的项目节点获取项。',
    obj({ projectId: sv('项目 ID；省略时取当前会话项目') }),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const projectId = String(args.projectId ?? scope.projectId)
      return ok({ items: deps.calendar.pending(projectId === '' ? undefined : projectId) })
    },
  )

  register(
    'calendar_answer_node',
    '主 Bot 把用户对节点日期的回答写回获取项，并把答案转给发起会话。',
    obj({
      requestId: sv('获取项 ID'),
      answer: sv('用户原始回答'),
      date: sv('确认日期 YYYY-MM-DD'),
      time: sv('时间 HH:mm，可选'),
    }, ['requestId', 'answer', 'date']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const current = deps.calendar.pending().find(item => item.id === String(args.requestId))
      if (current === undefined) throw new EaToolError('E_REQUEST_NOT_FOUND', '获取项不存在或已关闭。')
      if (scope.link?.kind === 'worker') throw new EaToolError('E_LEAD_ONLY', 'Worker 不能直接向用户确认日期。')
      const answered = deps.calendar.answerNode(String(args.requestId), String(args.answer), calendarActor(scope))
      if (answered.originSessionId !== undefined) {
        deps.orchestrator.deliverSessionMessage(
          answered.originSessionId,
          `[日历日期已确认]\n节点：${answered.title}\n日期：${String(args.date)}\n用户回答：${String(args.answer)}\n请调用 calendar_confirm_node。`,
          'ea-calendar-answer',
          { requestId: answered.id },
          true,
        )
      }
      return ok(answered)
    },
  )

  register(
    'calendar_confirm_node',
    '把已获得日期的获取项正式写入项目日历。',
    obj({
      requestId: sv('获取项 ID'),
      date: sv('确认日期 YYYY-MM-DD'),
      time: sv('时间 HH:mm，可选'),
    }, ['requestId', 'date']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      return ok(deps.calendar.confirmNode(String(args.requestId), {
        date: String(args.date),
        ...(args.time === undefined ? {} : { time: String(args.time) }),
        actor: calendarActor(scope),
      }))
    },
  )

  /* ---------------------------- delegation ------------------------------ */

  register(
    'bot_dispatch',
    '把一个小任务直接分派给另一个 Bot，在它自己的独立会话里完成；不需要建项目。完成后会自动把结果和产物带回当前会话。传 acceptance 时分派进入待验收，需用 delegation_review 通过、返工或升级人工。',
    obj({
      botId: sv('接收任务的 Bot ID（与 botName 二选一）'),
      botName: sv('接收任务的 Bot 名称（与 botId 二选一）'),
      title: sv('任务标题，一句话'),
      brief: sv('任务说明：背景、要做什么、交付什么、验收口径'),
      acceptance: arr('可选验收标准；传了则完成后进入 review，需 delegation_review 通过。'),
      goal: sv('委派目标，可选；用于 Delegation Intent'),
      deliverable: sv('要交付什么，可选'),
      scope: sv('范围，可选'),
      nonGoals: arr('不做的范围，可选'),
      assumptions: arr('已确认的假设，可选'),
      constraints: arr('约束，可选'),
      deliverToIm: bool('可选：用户明确要求发到飞书/钉钉/企微时设为 true；IM 来源命令会自动开启'),
    }, ['title', 'brief']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      if (!scope.sessionId) throw new EaToolError('E_SESSION_REQUIRED', '无法确定当前会话。')
      if (scope.link?.kind !== 'personal') {
        throw new EaToolError('E_SCOPE', 'bot_dispatch 只用于个人页；项目内请走 task_create/task_assign，保证任务进入计划和阶段。')
      }
      const requestedId = typeof args.botId === 'string' ? args.botId : ''
      const requestedName = typeof args.botName === 'string' ? args.botName : ''
      const bot = requestedId
        ? store.getBot(requestedId)
        : store.allBots().find(item => item.id === requestedName || item.name === requestedName)
      if (!bot) throw new EaToolError('E_BOT_NOT_FOUND', `找不到 Bot：${requestedId || requestedName}`)
      const result = await deps.delegations.dispatch({
        parentSessionId: scope.sessionId,
        botId: bot.id,
        title: String(args.title),
        brief: String(args.brief),
        ...(Array.isArray(args.acceptance) && args.acceptance.length > 0
          ? { acceptance: args.acceptance.map(String) }
          : {}),
        ...(args.goal === undefined && args.deliverable === undefined && args.scope === undefined && args.nonGoals === undefined && args.assumptions === undefined && args.constraints === undefined
          ? {}
          : {
            intent: {
              goal: args.goal === undefined ? '' : String(args.goal),
              deliverable: args.deliverable === undefined ? '' : String(args.deliverable),
              scope: args.scope === undefined ? '' : String(args.scope),
              nonGoals: Array.isArray(args.nonGoals) ? args.nonGoals.map(String) : [],
              assumptions: Array.isArray(args.assumptions) ? args.assumptions.map(String) : [],
              constraints: Array.isArray(args.constraints) ? args.constraints.map(String) : [],
            },
          }),
        deliverToIm: args.deliverToIm === true || latestExternalSource(exec) === 'plugin:dsh-im',
      })
      return ok({ ...result, botId: bot.id, botName: bot.name, message: '已派出，子 Bot 正在提交任务计划；计划审核通过后才开始执行。请在回复末尾说明：已派出，等待任务计划审核。' })
    },
  )

  register(
    'bot_delegations',
    '查看当前会话派出或接收的分派任务状态。',
    obj({
      delegationId: sv('可选：只看某一个分派'),
      status: sv('可选：running/done/failed/cancelled'),
    }),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const status = typeof args.status === 'string' ? args.status as 'planning' | 'running' | 'review' | 'done' | 'failed' | 'cancelled' : undefined
      const delegatedChild = scope.link?.kind === 'delegated'
      const delegationId = typeof args.delegationId === 'string' ? args.delegationId : undefined
      const items = deps.delegations.list({
        ...(delegatedChild ? {} : { parentSessionId: scope.sessionId }),
        ...(delegationId === undefined ? {} : { delegationId }),
        ...(status === undefined ? {} : { status }),
      })
      if (delegatedChild && delegationId === undefined) {
        const mine = store.findDelegation(item => item.childSessionId === scope.sessionId)
        return ok(mine === undefined ? [] : [mine])
      }
      return ok(items.map(item => ({
        ...item,
        botName: store.getBot(item.botId)?.name ?? item.botId,
      })))
    },
  )

  register(
    'delegation_plan_get',
    '读取个人委派的任务计划；主 Bot 审核或子 Bot 修改前使用。',
    obj({ delegationId: sv('分派 ID') }, ['delegationId']),
    async (args, exec) => {
      resolveScope(exec, args)
      return ok(deps.delegations.plan(String(args.delegationId)) ?? null)
    },
  )

  register(
    'delegation_plan_submit',
    '子 Bot 在执行个人委派前提交任务计划；主 Bot 批准前不要执行或调用 delegation_complete。',
    obj({
      delegationId: sv('分派 ID'),
      understanding: sv('对任务的理解'),
      inputs: arr('输入'),
      outputs: arr('交付物'),
      steps: arr('执行步骤'),
      assumptions: arr('假设'),
      risks: arr('风险'),
      outOfScope: arr('不做的范围'),
      acceptanceMapping: arr('验收标准映射'),
      driftFlags: arr('发现的需求偏移'),
      questions: arr('需要主 Bot/用户澄清的问题'),
    }, ['delegationId', 'understanding']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      if (scope.link?.kind !== 'delegated' || scope.bot === undefined) throw new EaToolError('E_SCOPE', '只有被委派的子 Bot 可以提交计划。')
      const delegation = store.getDelegation(String(args.delegationId))
      if (delegation === undefined) throw new EaToolError('E_NOT_FOUND', '找不到该分派。')
      if (delegation.childSessionId !== scope.sessionId) throw new EaToolError('E_SCOPE', '只能提交自己的分派计划。')
      const input = TaskPlanSubmitSchema.parse({
        understanding: String(args.understanding),
        inputs: Array.isArray(args.inputs) ? args.inputs.map(String) : [],
        outputs: Array.isArray(args.outputs) ? args.outputs.map(String) : [],
        steps: Array.isArray(args.steps) ? args.steps.map(String) : [],
        assumptions: Array.isArray(args.assumptions) ? args.assumptions.map(String) : [],
        risks: Array.isArray(args.risks) ? args.risks.map(String) : [],
        outOfScope: Array.isArray(args.outOfScope) ? args.outOfScope.map(String) : [],
        acceptanceMapping: Array.isArray(args.acceptanceMapping) ? args.acceptanceMapping.map(String) : [],
        driftFlags: Array.isArray(args.driftFlags) ? args.driftFlags.map(String) : [],
        questions: Array.isArray(args.questions) ? args.questions.map(String) : [],
      })
      const plan = await deps.delegations.submitPlan(delegation.id, input, scope.bot.id)
      // The approval arrives as a new turn. Ending this turn prevents the worker
      // from calling wait_agent after the approval message was already queued.
      ;(exec as unknown as { concludeTurn?: () => void }).concludeTurn?.()
      return ok({ id: plan.id, delegationId: plan.delegationId, status: plan.status })
    },
  )

  register(
    'delegation_plan_review',
    '主 Bot 审核个人委派的任务计划；批准后才允许子 Bot 执行。',
    obj({ delegationId: sv('分派 ID'), decision: sv('approved 或 rejected'), feedback: sv('审核意见') }, ['delegationId', 'decision']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      if (scope.bot?.kind !== 'lead') throw new EaToolError('E_ROLE', '只有主 Bot 可以审核任务计划。')
      const delegation = store.getDelegation(String(args.delegationId))
      if (delegation === undefined) throw new EaToolError('E_NOT_FOUND', '找不到该分派。')
      if (delegation.parentSessionId !== scope.sessionId) throw new EaToolError('E_SCOPE', '只能审核自己会话派出的分派。')
      return ok(await deps.delegations.reviewPlan(delegation.id, { decision: String(args.decision) as 'approved' | 'rejected', feedback: args.feedback === undefined ? '' : String(args.feedback) }, scope.bot.id))
    },
  )

  register(
    'delegation_intent_update',
    '主 Bot 在子 Bot 计划阶段修订个人委派的需求基线。计划批准后不可再改。',
    obj({
      delegationId: sv('分派 ID'),
      goal: sv('目标，可选'),
      deliverable: sv('交付物，可选'),
      scope: sv('范围，可选'),
      nonGoals: arr('不做的范围，可选'),
      assumptions: arr('假设，可选'),
      constraints: arr('约束，可选'),
    }, ['delegationId']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      if (scope.bot?.kind !== 'lead') throw new EaToolError('E_ROLE', '只有主 Bot 可以修订 Intent。')
      const delegation = store.getDelegation(String(args.delegationId))
      if (delegation === undefined) throw new EaToolError('E_NOT_FOUND', '找不到该分派。')
      if (delegation.parentSessionId !== scope.sessionId) throw new EaToolError('E_SCOPE', '只能修改自己会话派出的分派。')
      const patch = DelegationIntentSchema.partial().parse({
        ...(args.goal === undefined ? {} : { goal: String(args.goal) }),
        ...(args.deliverable === undefined ? {} : { deliverable: String(args.deliverable) }),
        ...(args.scope === undefined ? {} : { scope: String(args.scope) }),
        ...(Array.isArray(args.nonGoals) ? { nonGoals: args.nonGoals.map(String) } : {}),
        ...(Array.isArray(args.assumptions) ? { assumptions: args.assumptions.map(String) } : {}),
        ...(Array.isArray(args.constraints) ? { constraints: args.constraints.map(String) } : {}),
      })
      return ok(deps.delegations.updateIntent(delegation.id, patch))
    },
  )

  register(
    'delegation_decision_ask',
    '委派计划出现范围/验收歧义时，用原生问题向用户只问一个决策点，并把计划上下文放进 detail。答案会写回委派决策记录。',
    obj({
      delegationId: sv('分派 ID'),
      question: sv('需要用户决定的一个问题'),
      context: sv('问题上下文，简述冲突和影响'),
      applyTo: sv('用户答案写回字段：none / intent.goal / intent.deliverable / intent.scope / intent.nonGoals / intent.assumptions / intent.constraints'),
      options: {
        type: 'array',
        description: '2–4 个选项，带影响说明',
        items: obj({ label: sv('选项'), description: sv('影响说明') }, ['label']),
      },
    }, ['delegationId', 'question']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      if (scope.bot?.kind !== 'lead') throw new EaToolError('E_ROLE', '只有主 Bot 可以发起委派决策。')
      if (exec.agent === undefined || exec.callId === undefined) throw new EaToolError('E_NO_AGENT', '需要活跃的主 Bot 会话。')
      const delegation = store.getDelegation(String(args.delegationId))
      if (delegation === undefined) throw new EaToolError('E_NOT_FOUND', '找不到该分派。')
      if (delegation.parentSessionId !== scope.sessionId) throw new EaToolError('E_SCOPE', '只能处理自己会话派出的分派。')
      const plan = store.getDelegationPlan(delegation.id)
      const planLines = plan === undefined ? ['（子 Bot 尚未提交任务计划）'] : [
        '理解：' + plan.understanding,
        ...(plan.steps.length === 0 ? [] : ['步骤：' + plan.steps.join('；')]),
        ...(plan.driftFlags.length === 0 ? [] : ['偏移：' + plan.driftFlags.join('；')]),
        ...(plan.questions.length === 0 ? [] : ['待澄清：' + plan.questions.join('；')]),
      ]
      const detail = [String(args.context ?? ''), '', '## 当前任务计划', ...planLines].join('\n').trim()
      const options = Array.isArray(args.options) ? args.options.map(option => {
        const item = option as { label?: unknown; description?: unknown }
        return { label: String(item.label ?? ''), ...(item.description === undefined ? {} : { description: String(item.description) }) }
      }).filter(option => option.label !== '') : []
      const waterfall = ctx.waterfall
      if (waterfall === undefined) throw new EaToolError('E_NO_QUESTIONS', 'user-questions answerer is unavailable.')
      const at = nowIso()
      const id = makeId('ddecision')
      const applyTo = (args.applyTo === undefined ? 'none' : String(args.applyTo)) as
        'none' | 'intent.goal' | 'intent.deliverable' | 'intent.scope' | 'intent.nonGoals' | 'intent.assumptions' | 'intent.constraints'
      const base = {
        id, delegationId: delegation.id, question: String(args.question), context: detail, options, applyTo, status: 'pending' as const,
        selected: [], createdAt: at, updatedAt: at,
      }
      store.setDelegationDecision(DelegationDecisionSchema.parse(base))
      let answer: { answers: Array<{ id: string; selected: readonly string[]; custom?: string }> }
      try {
        answer = await waterfall.call(ctx, scopeTarget(exec.agent, exec.agent), 'user-questions/request', {
          questions: [{
            id: 'delegation-decision', header: '委派决策', question: String(args.question), detail,
            ...(options.length === 0 ? {} : { options }),
          }],
          agent: exec.agent,
          ...(exec.signal === undefined ? {} : { signal: exec.signal }),
          wait: { callId: String(exec.callId) },
        }, () => Promise.reject(new Error('no user-questions answerer accepted the request'))) as typeof answer
      } catch (error) {
        if (error instanceof Error && (error as Error & { code?: string }).code === 'ASK_CANCELLED') {
          return ok(store.setDelegationDecision(DelegationDecisionSchema.parse({ ...base, status: 'cancelled', updatedAt: nowIso() })))
        }
        throw error
      }
      const item = answer.answers.find(entry => entry.id === 'delegation-decision')
      const decision = store.setDelegationDecision(DelegationDecisionSchema.parse({
        ...base,
        status: 'answered',
        selected: item?.selected ?? [],
        ...(item?.custom === undefined ? {} : { custom: item.custom }),
        answeredAt: nowIso(),
        updatedAt: nowIso(),
      }))
      let applied: { field: string; value: string } | undefined
      let applyError: string | undefined
      const value = item?.selected.length === 1 ? item.selected[0] : item?.custom
      if (applyTo !== 'none' && value !== undefined && value !== '') {
        const patch: Record<string, unknown> = applyTo.endsWith('nonGoals') || applyTo.endsWith('assumptions') || applyTo.endsWith('constraints')
          ? { [applyTo.slice('intent.'.length)]: [value] }
          : { [applyTo.slice('intent.'.length)]: value }
        try {
          deps.delegations.updateIntent(delegation.id, patch as never)
          applied = { field: applyTo, value }
        } catch (error) {
          applyError = error instanceof Error ? error.message : String(error)
        }
      }
      return ok({ ...decision, ...(applied === undefined ? {} : { applied }), ...(applyError === undefined ? {} : { applyError }) })
    },
  )

  register(
    'delegation_revise',
    '让一个已完成或待验收的个人委派在原工作区继续修改。会恢复原子会话，不新建任务；适合用户对文档提出多轮修改意见。',
    obj({
      delegationId: sv('要修改的分派 ID'),
      message: sv('用户的修改意见'),
      acceptance: arr('可选：更新后的验收标准'),
    }, ['delegationId', 'message']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const delegation = store.getDelegation(String(args.delegationId))
      if (delegation === undefined) throw new EaToolError('E_NOT_FOUND', '找不到该分派。')
      if (delegation.parentSessionId !== scope.sessionId) throw new EaToolError('E_SCOPE', '只能修改自己会话派出的分派。')
      try {
        return ok(await deps.delegations.revise(delegation.id, {
          message: String(args.message),
          ...(Array.isArray(args.acceptance) && args.acceptance.length > 0
            ? { acceptance: args.acceptance.map(String) }
            : {}),
        }))
      } catch (error) {
        if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
          throw new EaToolError(error.code, error.message)
        }
        throw error
      }
    },
  )

  register(
    'bot_delegation_cancel',
    '取消当前会话派出的一个分派任务，并停止子 Bot 的工作。',
    obj({ delegationId: sv('要取消的分派 ID') }, ['delegationId']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const delegation = store.getDelegation(String(args.delegationId))
      if (!delegation) throw new EaToolError('E_NOT_FOUND', '找不到该分派。')
      if (delegation.parentSessionId !== scope.sessionId) {
        throw new EaToolError('E_SCOPE', '只能取消自己会话派出的分派。')
      }
      const updated = await deps.delegations.cancel(delegation.id, typeof args.reason === 'string' ? args.reason : '用户取消')
      return ok({ delegationId: updated.id, status: updated.status })
    },
  )

  register(
    'delegation_review',
    '验收一个待验收的个人页委派：通过、返工或升级人工。只有分派发起会话的主 Bot 可以调用。',
    obj({
      delegationId: sv('分派 ID'),
      decision: sv('accepted=通过 / rework=返工 / escalated=交人工'),
      summary: sv('验收说明；返工时作为返工意见'),
    }, ['delegationId', 'decision']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const delegation = store.getDelegation(String(args.delegationId))
      if (!delegation) throw new EaToolError('E_NOT_FOUND', '找不到该分派。')
      if (delegation.parentSessionId !== scope.sessionId) {
        throw new EaToolError('E_SCOPE', '只能验收自己会话派出的分派。')
      }
      if (scope.link?.kind !== 'lead' && scope.link?.kind !== 'personal') {
        throw new EaToolError('E_ROLE', '只有主 Bot 可以验收分派。')
      }
      const decision = String(args.decision)
      if (decision !== 'accepted' && decision !== 'rework' && decision !== 'escalated') {
        throw new EaToolError('E_INPUT', 'decision 必须是 accepted/rework/escalated。')
      }
      const updated = await deps.delegations.review(delegation.id, {
        decision,
        ...(args.summary === undefined ? {} : { summary: String(args.summary) }),
        reviewer: 'lead',
      })
      return ok(updated)
    },
  )

  register(
    'delegation_complete',
    '只在被分派的子 Bot 会话里使用：提交本次分派任务的结论、产物和状态。必须在结束前调用。',
    obj({
      summary: sv('给主 Bot 的结论摘要：做了什么、结论是什么、有什么风险/未决项'),
      status: sv('done 或 failed，默认 done'),
      artifacts: arr('产出文件列表', {
        type: 'object',
        properties: {
          name: sv('文件名'),
          path: sv('文件的绝对路径'),
          sizeLabel: sv('大小，可选'),
          note: sv('说明，可选'),
        },
        required: ['name'],
        additionalProperties: false,
      }),
      error: sv('失败原因（status=failed 时）'),
      selfCheck: sv('可选：你自己的校验结论'),
      confidence: sv('可选：low/medium/high'),
      limitations: arr('可选：已知限制/残余风险'),
    }, ['summary']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      if (scope.link?.kind !== 'delegated') {
        throw new EaToolError('E_NOT_DELEGATED', '只有被分派的子 Bot 会话可以调用 delegation_complete。')
      }
      const status = args.status === 'failed' ? 'failed' : 'done'
      const artifacts = Array.isArray(args.artifacts)
        ? args.artifacts.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
          .filter(item => typeof item.name === 'string' && item.name !== '')
          .map(item => ({
            name: String(item.name),
            ...(typeof item.path === 'string' ? { path: item.path } : {}),
            ...(typeof item.sizeLabel === 'string' ? { sizeLabel: item.sizeLabel } : {}),
            ...(typeof item.note === 'string' ? { note: item.note } : {}),
          }))
        : []
      const updated = await deps.delegations.complete(scope.sessionId, {
        summary: String(args.summary),
        artifacts,
        status,
        ...(typeof args.error === 'string' ? { error: args.error } : {}),
        ...(typeof args.selfCheck === 'string' ? { selfCheck: args.selfCheck } : {}),
        ...(args.confidence === 'low' || args.confidence === 'medium' || args.confidence === 'high' ? { confidence: args.confidence } : {}),
        ...(Array.isArray(args.limitations) ? { limitations: args.limitations.map(String) } : {}),
      })
      if (updated === undefined) throw new EaToolError('E_NOT_RUNNING', '当前会话没有进行中的分派记录。')
      return ok({ delegationId: updated.id, status: updated.status })
    },
  )

  /* ---------------------------- bot memory ------------------------------- */

  const requireOwnBot = (scope: ReturnType<typeof resolveScope>): Bot => {
    if (!scope.bot) throw new EaToolError('E_BOT_REQUIRED', '无法确定当前 Bot，不能读写记忆。')
    return scope.bot
  }

  const memoryError = (error: unknown): never => {
    if (error instanceof Error && 'code' in error) {
      throw new EaToolError(String((error as { code: unknown }).code), error.message)
    }
    throw error
  }

  register(
    'bot_memory_read',
    '读取你自己的跨会话记忆：profile（长期事实/规则）、scratch（临时便签）或 logs（按日期日志）。',
    obj({
      layer: sv('profile / scratch / logs'),
      file: sv('logs 的文件名（可选，缺省最新一份）'),
      offset: num('logs 起始行（0 起，可选）'),
      limit: num('logs 最多返回行数（默认 200）'),
    }, ['layer']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const bot = requireOwnBot(scope)
      const layer = String(args.layer)
      if (layer === 'logs') {
        try {
          const read = deps.botMemory.readLog(bot.id, typeof args.file === 'string' ? args.file : undefined)
          const lines = read.content.split('\n')
          const offset = typeof args.offset === 'number' ? Math.max(0, Math.floor(args.offset)) : 0
          const limit = typeof args.limit === 'number' ? Math.max(1, Math.min(1000, Math.floor(args.limit))) : 200
          return ok({
            botId: bot.id,
            layer,
            file: read.file,
            totalLines: lines.length,
            content: lines.slice(offset, offset + limit).join('\n'),
          })
        } catch (error) {
          return memoryError(error)
        }
      }
      if (layer !== 'profile' && layer !== 'scratch') {
        throw new EaToolError('E_LAYER', 'layer 只能是 profile / scratch / logs。')
      }
      return ok({ botId: bot.id, layer, content: deps.botMemory.read(bot.id, layer) })
    },
  )

  register(
    'bot_memory_write',
    '写入你自己的跨会话记忆。日志用 append；profile 只在长期规则/状态变化时用 replace 更新；scratch 只放 2 小时内有效的临时信息。',
    obj({
      layer: sv('profile / scratch / logs'),
      content: sv('要写入的内容；profile 用 replace 时应是完整的新正文'),
      mode: sv('append 或 replace；logs 默认 append，profile/scratch 默认 replace'),
      ifVersion: num('可选：上次读取到的版本号，冲突时拒绝写入'),
      file: sv('logs 的目标文件名（可选）'),
    }, ['layer', 'content']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const bot = requireOwnBot(scope)
      const layer = String(args.layer)
      if (layer !== 'profile' && layer !== 'scratch' && layer !== 'logs') {
        throw new EaToolError('E_LAYER', 'layer 只能是 profile / scratch / logs。')
      }
      try {
        const result = await deps.botMemory.write(bot.id, {
          layer,
          content: String(args.content),
          ...(args.mode === 'append' || args.mode === 'replace' ? { mode: args.mode } : {}),
          ...(typeof args.ifVersion === 'number' ? { ifVersion: args.ifVersion } : {}),
          ...(typeof args.file === 'string' ? { file: args.file } : {}),
        })
        return ok({ botId: bot.id, ...result })
      } catch (error) {
        return memoryError(error)
      }
    },
  )

  register(
    'bot_memory_search',
    '在你自己的跨会话记忆（profile/scratch/全部日志）里检索关键词，返回命中行与上下文。回忆过去任务时先用它，不要凭空猜。',
    obj({
      query: sv('关键词'),
      limit: num('最多命中条数（默认 20）'),
      context: num('上下文行数（默认 1）'),
    }, ['query']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const bot = requireOwnBot(scope)
      const hits = deps.botMemory.search(bot.id, String(args.query), {
        ...(typeof args.limit === 'number' ? { limit: args.limit } : {}),
        ...(typeof args.context === 'number' ? { context: args.context } : {}),
      })
      return ok({ botId: bot.id, hits, count: hits.length })
    },
  )

  register(
    'bot_skill',
    '读取当前 Bot 的技能包：action=list 查看目录，load 加载技能正文，list_files/read_file 查看导入的资源文件。技能只属于当前 Bot，不会跨 Bot 共享。',
    obj({
      action: sv('list / load / list_files / read_file'),
      name: sv('技能名称'),
      path: sv('read_file 时相对于技能资源目录的路径'),
    }, ['action']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const bot = requireOwnBot(scope)
      const enabled = (bot.skills ?? []).filter(skill => skill.enabled)
      const action = String(args.action)
      if (action === 'list') {
        return ok({
          botId: bot.id,
          items: enabled.map(skill => ({
            name: skill.name,
            description: skill.description,
            modelInvocable: skill.modelInvocable,
            userInvocable: skill.userInvocable,
          })),
        })
      }
      const name = String(args.name ?? '')
      const skill = enabled.find(item => item.name === name)
      if (skill === undefined) throw new EaToolError('E_SKILL_NOT_FOUND', `当前 Bot 没有技能：${name}`)
      if (!skill.modelInvocable) throw new EaToolError('E_SKILL_POLICY', `技能 ${name} 不允许模型加载。`)
      if (action === 'load') {
        return ok({
          botId: bot.id,
          name: skill.name,
          description: skill.description,
          content: skill.content,
          files: skill.files ?? [],
          ...(skill.resourceRoot === undefined ? {} : { resourceRoot: skill.resourceRoot }),
        })
      }
      if (action === 'list_files') {
        return ok({ botId: bot.id, name: skill.name, files: skill.files ?? [] })
      }
      if (action !== 'read_file') throw new EaToolError('E_ACTION', 'action 只能是 list / load / list_files / read_file。')
      if (skill.resourceRoot === undefined) throw new EaToolError('E_SKILL_NO_RESOURCES', '该技能没有资源目录。')
      const requested = String(args.path ?? '')
      const root = realpathSync(skill.resourceRoot)
      const target = resolve(root, requested)
      const rel = relative(root, target)
      if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) throw new EaToolError('E_SKILL_PATH', '资源路径非法。')
      if (!existsSync(target) || statSync(target).isDirectory()) throw new EaToolError('E_SKILL_PATH', '资源文件不存在。')
      if (statSync(target).size > 128 * 1024) throw new EaToolError('E_SKILL_TOO_LARGE', '资源文件超过 128 KB。')
      const file = skill.files?.find(item => item.path === rel)
      if (file?.kind === 'binary') throw new EaToolError('E_SKILL_BINARY', '二进制资源不能通过 bot_skill 读取。')
      return ok({ botId: bot.id, name: skill.name, path: rel, content: readFileSync(target, 'utf8') })
    },
  )

  /* ------------------------------ ontology ------------------------------- */

  const ontology = () => {
    if (!deps.ontology) throw new EaToolError('E_ONTOLOGY_UNAVAILABLE', '本体运行时未加载。')
    return deps.ontology
  }
  const defaultDomain = (): string => deps.defaults?.get().ontology.defaultDomain ?? 'project-delivery'

  register('ontology_schema', '读取本体域的对象/关系/动作/策略摘要。', obj({ domain: sv('本体域 ID，默认 project-delivery') }), async (args, exec) => {
    resolveScope(exec, args)
    return ok(await ontology().getSchema(String(args.domain ?? defaultDomain())))
  })

  register('ontology_search', '按类型和关键词检索企业本体实例。', obj({ domain: sv('本体域 ID'), type: sv('对象类型，如 Project/Client/Task'), query: sv('关键词'), limit: num('最多返回条数') }, ['type']), async (args, exec) => {
    resolveScope(exec, args)
    return ok(await ontology().search(String(args.domain ?? defaultDomain()), String(args.type), String(args.query ?? ''), typeof args.limit === 'number' ? args.limit : 20))
  })

  register('ontology_get', '按类型和 ID 读取一个本体实例及其关系。', obj({ domain: sv('本体域 ID'), type: sv('对象类型'), id: sv('对象 ID') }, ['type', 'id']), async (args, exec) => {
    resolveScope(exec, args)
    return ok(await ontology().get(String(args.domain ?? defaultDomain()), String(args.type), String(args.id)))
  })

  register(
    'org_directory',
    '按需读取部门与员工档案（岗位职责、上级、联系方式、在职状态）。用于人员管理、工作分配、判断该找谁；不需要时不要调用，也不要预加载。',
    obj({
      domain: sv('本体域 ID，默认 project-delivery'),
      department: sv('按部门筛选：部门 ID 或名称，可选'),
      query: sv('按姓名/职位/岗位职责/邮箱/部门关键词筛选，可选'),
      includeInactive: bool('是否包含离职员工，默认 false'),
    }),
    async (args, exec) => {
      resolveScope(exec, args)
      const domain = String(args.domain ?? defaultDomain())
      const teams = await ontology().search(domain, 'Team', '', 200)
      const employees = await ontology().search(domain, 'Employee', '', 500)
      return ok(buildOrgDirectory(teams, employees, {
        ...(typeof args.department === 'string' ? { department: args.department } : {}),
        ...(typeof args.query === 'string' ? { query: args.query } : {}),
        ...(args.includeInactive === true ? { includeInactive: true } : {}),
      }))
    },
  )

  register(
    'ontology_action',
    '执行一个企业本体动作。中高风险动作会进入审批，不会直接执行。',
    obj({
      ...projectArgs,
      domain: sv('本体域 ID，默认 project-delivery'),
      action: sv('动作名，如 create_deliverable'),
      params: { type: 'object', description: '动作参数', additionalProperties: true },
    }, ['action']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = scope.projectId ? requireProject(scope) : undefined
      const domain = String(args.domain ?? project?.ontologyDomain ?? defaultDomain())
      const floor = scope.bot === undefined
        ? undefined
        : approvalFloor(scope.bot, deps.defaults?.get() ?? { approval: { minRiskForApproval: 'medium' } })
      const result = await ontology().execute({
        domainId: domain,
        action: String(args.action),
        params: (args.params as Record<string, unknown>) ?? {},
        actor: {
          botId: scope.bot?.id,
          botRole: scope.bot?.kind,
          projectId: project?.id,
        },
        ...(floor === undefined ? {} : { approvalFloor: floor }),
      })
      if (result.approvalRequired) {
        const approval = deps.approvals.create({
          projectId: project?.id,
          taskId: scope.taskId || undefined,
          botId: scope.bot?.id,
          action: `ontology:${domain}:${String(args.action)}`,
          risk: result.decision.risk,
          payload: { domain, action: String(args.action), params: args.params ?? {} },
          reason: result.decision.reason ?? '本体动作需要审批',
        })
        return ok({ ...result, approvalId: approval.id, message: '动作需要审批，已创建审批请求；批准后由主 Bot 继续执行。' })
      }
      if (!result.ok) {
        throw new EaToolError('E_ONTOLOGY_DENIED', result.error ?? result.decision.reason ?? '本体动作被拒绝')
      }
      return ok(result)
    },
  )

  register(
    'approval_request',
    '为高风险动作创建审批请求。批准前不要执行外部写操作。',
    obj({
      ...projectArgs,
      action: sv('动作名'),
      risk: sv('风险等级：low/medium/high/critical'),
      reason: sv('为什么需要审批'),
      payload: { type: 'object', description: '动作参数', additionalProperties: true },
    }, ['action', 'reason']),
    async (args, exec) => {
      const scope = resolveScope(exec, args)
      const project = scope.projectId ? requireProject(scope) : undefined
      const approval = deps.approvals.create({
        projectId: project?.id,
        taskId: scope.taskId || undefined,
        botId: scope.bot?.id,
        action: String(args.action),
        risk: String(args.risk ?? 'medium') as never,
        payload: (args.payload as Record<string, unknown>) ?? {},
        reason: String(args.reason),
      })
      if (project) {
        deps.conversation.systemEvent(project, `${scope.bot?.name ?? 'Bot'} 请求审批：${approval.action}（${approval.risk}）。`, {
          approvalId: approval.id,
        })
      }
      return ok(approval)
    },
  )

  register('notify_user', '向项目动态发一条通知/摘要（不唤醒用户）。', obj({ ...projectArgs, title: sv('标题'), body: sv('内容'), level: sv('info/warn/error，可选') }, ['title', 'body']), async (args, exec) => {
    const scope = resolveScope(exec, args)
    const project = scope.projectId ? requireProject(scope) : undefined
    if (!project) return ok({ delivered: false })
    const message = deps.conversation.systemEvent(project, `[${args.title}] ${args.body}`, {
      level: args.level ?? 'info',
      botId: scope.bot?.id,
    })
    return ok({ delivered: true, messageId: message.id })
  })

  // Guard against accidental drift between the shared name list and this module.
  const registered = new Set<string>()
  for (const name of EA_TOOL_NAMES) registered.add(name)
  if (deps.log) deps.log(`enterprise tools registered: ${[...registered].length} names defined`)
}
