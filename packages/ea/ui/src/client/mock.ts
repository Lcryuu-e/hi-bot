/**
 * Demo data used only when the host API for a route is not available yet.
 *
 * Every page degrades to this data with a visible "演示数据" banner instead of
 * rendering an empty shell, so the product UI stays reviewable while the host
 * is still being implemented. Once the host route answers, the mock is never
 * used for that resource.
 */
import type {
  Approval,
  AuditEvent,
  Bot,
  Feedback,
  FeedItem,
  MemoryEntry,
  MessageReceipt,
  OntologyDomainSummary,
  Project,
  ProjectMessage,
  Task,
  Trigger,
} from '@ea/shared'

const at = (minutesAgo: number): string => new Date(Date.now() - minutesAgo * 60_000).toISOString()

export const mockBots: Bot[] = [
  {
    id: 'bot-lead',
    createdAt: at(60 * 24 * 12),
    updatedAt: at(60 * 5),
    name: 'bot主管',
    kind: 'lead',
    role: '主 Bot · 需求澄清 / 立项 / 派活 / 汇总',
    persona:
      '你是企业项目的主管 Bot。只做轻量决策和用户对话，不亲自执行重活。项目内所有用户消息都由你承接；把工作拆成任务派给工作 Bot，汇总它们的阶段反馈并给用户可读的进展与结论。',
    avatar: '主',
    model: { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'medium' },
    toolPolicy: {
      allow: [
        'project_list', 'project_get', 'project_update', 'task_create', 'task_assign', 'task_update',
        'task_revise', 'task_interrupt', 'task_steer', 'project_memory_read', 'project_memory_search',
        'project_memory_write', 'project_feedback_read', 'project_feedback_ack', 'project_message',
        'bot_list', 'ontology_schema', 'ontology_search', 'ontology_action', 'approval_request', 'notify_user',
      ],
      deny: ['subagent', 'workflow', 'terminal', 'bash', 'write', 'edit'],
    },
    knowledgeScopes: ['project-memory', 'project-feed'],
    approvalPolicy: 'strict',
    maxStepsPerTask: 24,
    enabled: true,
    profile: '',
    routines: [],
    library: [],
  },
  {
    id: 'bot-researcher',
    createdAt: at(60 * 24 * 12),
    updatedAt: at(60 * 8),
    name: '研究员',
    kind: 'worker',
    role: '工作 Bot · 调研 / 写作 / 文档',
    persona:
      '你是企业项目里的研究员。负责资料检索、竞品分析、需求梳理与文档产出；在任务节点主动向项目反馈进展与交付，不确定时先反馈阻塞而不是猜。',
    avatar: '研',
    model: { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' },
    toolPolicy: { allow: '*', deny: [] },
    knowledgeScopes: ['project-memory'],
    approvalPolicy: 'inherit',
    maxStepsPerTask: 40,
    enabled: true,
    profile: '',
    routines: [],
    library: [],
  },
  {
    id: 'bot-engineer',
    createdAt: at(60 * 24 * 12),
    updatedAt: at(60 * 2),
    name: '执行工程师',
    kind: 'worker',
    role: '工作 Bot · 实现 / 自动化 / 交付',
    persona:
      '你是企业项目里的执行工程师。负责代码、文件、终端和自动化落地；复杂任务可以自建 subagent，交付节点主动发反馈并附证据（文件路径 / 命令输出）。',
    avatar: '工',
    model: { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' },
    toolPolicy: { allow: '*', deny: ['send_message'] },
    knowledgeScopes: ['project-memory', 'workspace'],
    approvalPolicy: 'inherit',
    maxStepsPerTask: 60,
    enabled: true,
    profile: '',
    routines: [],
    library: [],
  },
  {
    id: 'bot-auditor',
    createdAt: at(60 * 24 * 3),
    updatedAt: at(60 * 30),
    name: '合规审阅员',
    kind: 'worker',
    role: '工作 Bot · 合规 / 风险 / 验收复核',
    persona: '你是合规审阅员，负责检查交付物的风险与外发内容，任何高风险动作都要先走审批。',
    avatar: '审',
    model: { provider: 'deepseek-account', model: 'deepseek-flash' },
    toolPolicy: { allow: ['project_get', 'task_update', 'project_memory_read', 'project_memory_write', 'project_feedback', 'ontology_search', 'approval_request', 'notify_user'], deny: [] },
    knowledgeScopes: ['project-memory'],
    approvalPolicy: 'strict',
    maxStepsPerTask: 20,
    enabled: false,
    profile: '',
    routines: [],
    library: [],
  },
]

export const mockProjects: Project[] = [
  {
    id: 'proj-agent',
    createdAt: at(60 * 24 * 9),
    updatedAt: at(60 * 2),
    name: '企业级桌面 Agent 落地',
    goal: '交付一套可本地部署的企业级桌面 Agent：主 Bot bot主管 + 工作 Bot 协作、项目记忆、任务看板、审批与审计闭环。',
    scope: 'M1 聚焦单机企业部署：DSH 载体、Host 服务、产品 UI、本体运行时 v0、mock LLM 联调。',
    successCriteria: [
      'org 内 dsh --profile enterprise 一条命令启动',
      '项目内用户消息只由主 Bot 承接，工作 Bot 不接收',
      '任务全流程可干预：停止 / 追加 / 改任务书 / 重派',
      '中高风险本体动作必须审批，审计可查',
    ],
    status: 'active',
    leadBotId: 'bot-lead',
    memberBotIds: ['bot-researcher', 'bot-engineer', 'bot-auditor'],
    workspacePath: '~/EA-workspaces/enterprise-desktop-agent',
    ontologyDomain: 'project-delivery',
    createdBy: 'user',
    summaries: { taskCount: 8, doneCount: 3, openApprovals: 2, lastActivityAt: at(12) },
  },
  {
    id: 'proj-pilot',
    createdAt: at(60 * 24 * 4),
    updatedAt: at(60 * 20),
    name: '客户交付自动化试点',
    goal: '把客户交付流程里重复的周报整理、验收材料生成做成可审批的自动化，先在 2 个试点客户上线。',
    scope: '只做内部流程自动化；不接客户生产系统；外发材料必须人工审批。',
    successCriteria: ['周报生成时间从 2h 降到 15min', '所有外发材料有审批记录', '试点客户验收通过'],
    status: 'planning',
    leadBotId: 'bot-lead',
    memberBotIds: ['bot-researcher', 'bot-engineer'],
    workspacePath: '~/EA-workspaces/customer-delivery-pilot',
    ontologyDomain: 'project-delivery',
    createdBy: 'lead',
    summaries: { taskCount: 3, doneCount: 0, openApprovals: 1, lastActivityAt: at(60 * 3) },
  },
]

export const mockTasks: Record<string, Task[]> = {
  'proj-agent': [
    {
      id: 'task-101', createdAt: at(60 * 26), updatedAt: at(60 * 12),
      projectId: 'proj-agent', title: '梳理 DSH 客户端插件槽位与主题约束',
      brief: '阅读 DSH 0.2.2 客户端插件文档，整理 sidebar.panellist / main keyed slot 的注册方式、主题变量与已知限制，输出一页结论给 UI 实现参考。',
      acceptance: ['列出可用 slot 与注册参数', '记录主题变量清单', '给出一个可运行的最小示例'],
      expectedOutputs: [],
      assigneeBotId: 'bot-researcher', status: 'done', priority: 'high', dependsOn: [],
      sessionId: 'sess-research-101',
      result: {
        summary: '已产出 slot 清单与主题变量备忘，确认 M0 方案可行。',
        output: '结论：sidebar.panellist 支持 label 函数与 order；main 使用 keyed slot，key 与侧栏 id 对应。',
        evidence: ['docs/notes/dsh-client-slots.md', 'packages/ui/src/client.tsx'],
        artifacts: ['docs/notes/dsh-client-slots.md'], status: 'completed', completedAt: at(60 * 20),
      },
      artifacts: ['docs/notes/dsh-client-slots.md'], approvals: [], revisions: [], maxRework: 3, reworkCount: 0, createdBy: 'lead',
    },
    {
      id: 'task-102', createdAt: at(60 * 24), updatedAt: at(60 * 6),
      projectId: 'proj-agent', title: '实现项目时间线与消息回执',
      brief: '按 docs/CONTRACTS.md 实现项目对话 Tab：统一时间线（用户消息 / 主 Bot 回复 / 工作 Bot 反馈卡 / 系统事件），输入框只调用 POST /projects/:id/messages，并展示 receipt 状态。',
      acceptance: ['时间线支持来源筛选', '反馈卡可引用回复并带 replyToFeedbackId', '发送失败保留草稿并提示'],
      expectedOutputs: [],
      assigneeBotId: 'bot-engineer', status: 'running', priority: 'urgent', dependsOn: ['task-101'],
      sessionId: 'sess-worker-102',
      artifacts: ['packages/ui/src/pages/project-timeline.tsx'], approvals: [], revisions: [],
      maxRework: 3, reworkCount: 0, createdBy: 'lead',
    },
    {
      id: 'task-103', createdAt: at(60 * 22), updatedAt: at(60 * 5),
      projectId: 'proj-agent', title: '任务看板与任务详情抽屉',
      brief: '实现项目任务 Tab：看板 / 列表两种视图，点击任务打开详情抽屉，展示任务书、验收、负责人、状态、执行反馈与产物；控制按钮包括停止、追加指令、改任务书、重派。',
      acceptance: ['看板按状态分列', '抽屉反馈只读、控制按钮可用', '操作失败有可读错误'],
      expectedOutputs: [],
      assigneeBotId: 'bot-engineer', status: 'running', priority: 'high', dependsOn: [],
      artifacts: [], approvals: [], revisions: [],
      maxRework: 3, reworkCount: 1, createdBy: 'lead',
    },
    {
      id: 'task-104', createdAt: at(60 * 20), updatedAt: at(60 * 3),
      projectId: 'proj-agent', title: 'Host API 路由与数据模型',
      brief: '实现 /enterprise/api/** 全部路由：bots / projects / tasks / messages / feed / memory / approvals / audit；统一错误信封与 zod 校验。',
      acceptance: ['列表返回 { items }', '写接口带校验', '错误返回 code/message'],
      expectedOutputs: [],
      assigneeBotId: 'bot-lead', status: 'review', priority: 'urgent', dependsOn: [],
      artifacts: [], approvals: [], revisions: [],
      maxRework: 3, reworkCount: 0, createdBy: 'user',
    },
    {
      id: 'task-105', createdAt: at(60 * 18), updatedAt: at(60 * 8),
      projectId: 'proj-agent', title: '本体运行时 v0 与审批门禁',
      brief: '实现 project-delivery 示例域、动作策略与 mock 连接器；require_approval 的动作在未批准时绝不执行，执行结果带 receipt 与 verified。',
      acceptance: ['示例域可校验/发布', '审批门禁测试通过', '审计回调落盘'],
      expectedOutputs: [],
      assigneeBotId: 'bot-researcher', status: 'waiting_input', priority: 'high', dependsOn: ['task-101'],
      artifacts: [], approvals: ['approval-201'], revisions: [],
      maxRework: 3, reworkCount: 0, createdBy: 'lead',
    },
    {
      id: 'task-106', createdAt: at(60 * 16), updatedAt: at(60 * 1),
      projectId: 'proj-agent', title: '桌面壳 Electron 打包与启动脚本',
      brief: '实现 Electron 薄壳加载 DSH web URL、scripts/dev.mjs 一条命令启动，以及 smoke-ui 扩展。',
      acceptance: ['dev.mjs --web 能起服务', 'Electron 窗口加载同一 URL', '冒烟脚本非零退出即失败'],
      expectedOutputs: [],
      assigneeBotId: 'bot-engineer', status: 'ready', priority: 'high', dependsOn: ['task-102'], artifacts: [], approvals: [], revisions: [], maxRework: 3, reworkCount: 0, createdBy: 'lead',
    },
    {
      id: 'task-107', createdAt: at(60 * 14), updatedAt: at(60 * 1),
      projectId: 'proj-agent', title: '整理 M1 演示脚本与验收清单',
      brief: '把 S1-S13 场景整理成可演示脚本：启动、立项、派活、反馈、干预、审批、本体动作、审计、重启恢复。',
      acceptance: ['覆盖 S1-S13', '每步有可观察结果', '标注已知限制'],
      expectedOutputs: [],
      assigneeBotId: 'bot-researcher', status: 'todo', priority: 'normal', dependsOn: [], artifacts: [], approvals: [], revisions: [], maxRework: 3, reworkCount: 0, createdBy: 'lead',
    },
    {
      id: 'task-108', createdAt: at(60 * 30), updatedAt: at(60 * 22),
      projectId: 'proj-agent', title: '旧的 M0 静态面板重构尝试',
      brief: '把 M0 的静态卡片面板改成真实数据驱动；方案被后续 M1 完整实现替代。',
      acceptance: ['不再需要'],
      expectedOutputs: [],
      assigneeBotId: 'bot-engineer', status: 'cancelled', priority: 'low', dependsOn: [],
      result: { summary: '被 M1 任务体系替代', output: '', evidence: [], artifacts: [], status: 'completed', completedAt: at(60 * 22) },
      artifacts: [], approvals: [], revisions: [], maxRework: 0, reworkCount: 0, createdBy: 'lead',
    },
  ],
  'proj-pilot': [
    {
      id: 'task-201', createdAt: at(60 * 20), updatedAt: at(60 * 20),
      projectId: 'proj-pilot', title: '访谈试点客户交付流程',
      brief: '访谈 2 个试点客户的交付负责人，梳理周报整理与验收材料生成的现状、痛点与风险点。',
      acceptance: ['2 份访谈记录', '流程痛点清单', '可自动化环节标注'],
      expectedOutputs: [],
      assigneeBotId: 'bot-researcher', status: 'todo', priority: 'normal', dependsOn: [], artifacts: [], approvals: [], revisions: [], maxRework: 3, reworkCount: 0, createdBy: 'lead',
    },
    {
      id: 'task-202', createdAt: at(60 * 18), updatedAt: at(60 * 10),
      projectId: 'proj-pilot', title: '设计周报自动生成任务拆解',
      brief: '基于访谈输出，设计周报自动生成的步骤拆解与验收标准，评估哪些步骤需要审批。',
      acceptance: ['任务拆解图', '审批点清单'],
      expectedOutputs: [],
      assigneeBotId: 'bot-engineer', status: 'ready', priority: 'high', dependsOn: ['task-201'], artifacts: [], approvals: [], revisions: [], maxRework: 3, reworkCount: 0, createdBy: 'lead',
    },
    {
      id: 'task-203', createdAt: at(60 * 12), updatedAt: at(60 * 4),
      projectId: 'proj-pilot', title: '外发材料审批策略草案',
      brief: '定义外发材料的风险分级与审批矩阵草案，交合规审阅员复核。',
      acceptance: ['风险分级定义', '审批人与 SLA', '异常兜底流程'],
      expectedOutputs: [],
      assigneeBotId: 'bot-lead', status: 'running', priority: 'high', dependsOn: [], artifacts: [], approvals: [], revisions: [], maxRework: 3, reworkCount: 0, createdBy: 'user',
    },
  ],
}

function msg(
  id: string,
  projectId: string,
  authorType: ProjectMessage['authorType'],
  authorId: string | undefined,
  content: string,
  minutesAgo: number,
  extra: Partial<ProjectMessage> = {},
): ProjectMessage {
  return { id, createdAt: at(minutesAgo), updatedAt: at(minutesAgo), projectId, authorType, authorId, content, ...extra }
}

function feedback(
  id: string,
  projectId: string,
  authorBotId: string,
  kind: Feedback['kind'],
  content: string,
  minutesAgo: number,
  extra: Partial<Feedback> = {},
): Feedback {
  return {
    id, createdAt: at(minutesAgo), updatedAt: at(minutesAgo), projectId, taskId: undefined,
    authorBotId, authorType: 'worker', kind, content, evidence: [], requiresAttention: false,
    status: 'new', ...extra,
  }
}

export const mockFeed: Record<string, FeedItem[]> = {
  'proj-agent': [
    { type: 'message', message: msg('m-1', 'proj-agent', 'user', undefined, '先把这个项目的 M1 范围定下来：客户端 UI、Host 服务、本体 v0 三条线并行，明天要能演示。', 60 * 9) },
    { type: 'message', message: msg('m-2', 'proj-agent', 'lead', 'bot-lead', '收到。M1 范围我拆成三条主线共 12 个任务：\n1) 产品 UI（机器人 / 项目 / 审批 / 自动化 / 后台）\n2) Host 服务（存储、任务、对话、审批、审计）\n3) 本体运行时 v0（示例域 + 审批门禁）\n已把工作 Bot 就位，优先做可演示的端到端。', 60 * 9 - 2) },
    { type: 'system', event: { kind: 'task.state_changed', taskId: 'task-101', from: 'ready', to: 'running', actor: 'bot-researcher', at: at(60 * 8), message: '研究员开始执行「梳理 DSH 客户端插件槽位与主题约束」' } },
    { type: 'feedback', feedback: feedback('fb-1', 'proj-agent', 'bot-researcher', 'progress', '槽位调研完成 80%：sidebar.panellist 与 main keyed slot 已验证可用；主题变量基本沿用 DSH token，局部需要兜底色。预计 30 分钟后交付结论。', 60 * 7, { taskId: 'task-101', evidence: ['docs/notes/dsh-client-slots.md'], status: 'handled' }) },
    { type: 'message', message: msg('m-3', 'proj-agent', 'user', undefined, '反馈要能直接进项目动态，主 Bot 不要转述；UI 里工作 Bot 的反馈卡要能点引用回复。', 60 * 6) },
    { type: 'feedback', feedback: feedback('fb-2', 'proj-agent', 'bot-engineer', 'delivery', '项目时间线骨架已落地：消息/反馈/系统事件三类都能渲染，发送只走 POST /projects/:id/messages。待 Host 接口就绪后联调 receipt。', 60 * 5, { taskId: 'task-102', evidence: ['packages/ui/src/pages/project-timeline.tsx'], status: 'new' }) },
    { type: 'system', event: { kind: 'receipt.delivered', messageId: 'm-3', status: 'delivered', sessionId: 'sess-lead', at: at(60 * 6) } },
    { type: 'feedback', feedback: feedback('fb-3', 'proj-agent', 'bot-researcher', 'blocker', '本体域策略里 create_deliverable 的审批门槛还没确认：是否所有交付物都要审批，还是只对客户外发件？需要主 Bot 与用户确认。', 60 * 4, { taskId: 'task-105', requiresAttention: true, status: 'new' }) },
    { type: 'message', message: msg('m-4', 'proj-agent', 'lead', 'bot-lead', '反馈已收到：\n- fb-1 结论已归档进项目记忆\n- fb-2 待联调后补回执\n- fb-3 的审批门槛按「客户外发件需审批、内部交付物自动通过」处理，我已在审批队列里补了策略说明。', 60 * 3) },
    { type: 'system', event: { kind: 'approval.created', approvalId: 'approval-201', risk: 'medium', action: 'create_deliverable', message: '交付物发布请求进入审批队列' } },
    { type: 'message', message: msg('m-5', 'proj-agent', 'user', undefined, '好，审批页我要能看到风险和动作；高风险不要一键批准。', 60 * 2) },
    { type: 'message', message: msg('m-6', 'proj-agent', 'lead', 'bot-lead', '已调整为：中风险需选择确认，高风险必须填写审批意见。演示前我会把 S7 审批场景跑一遍。', 60 * 2 - 1) },
  ],
  'proj-pilot': [
    { type: 'message', message: msg('p-m1', 'proj-pilot', 'user', undefined, '先做流程访谈，别急着写代码。访谈记录进项目记忆，我下周要拿去和客户对。', 60 * 24) },
    { type: 'message', message: msg('p-m2', 'proj-pilot', 'lead', 'bot-lead', '已立项「客户交付自动化试点」，成员是研究员和执行工程师。第一步派研究员做 2 个客户的交付流程访谈，验收标准是访谈记录 + 痛点清单 + 可自动化环节标注。', 60 * 23) },
    { type: 'system', event: { kind: 'project.created', actor: 'bot-lead', message: '项目创建，工作区已注册' } },
  ],
}

export const mockMemory: Record<string, MemoryEntry[]> = {
  'proj-agent': [
    {
      id: 'mem-1', createdAt: at(60 * 26), updatedAt: at(60 * 26), projectId: 'proj-agent', kind: 'decision',
      content: '项目内用户对话唯一入口是 POST /projects/:id/messages，由 Host 投递给主 Bot；工作 Bot 永不接收项目用户消息。',
      evidence: ['docs/CONTRACTS.md#2.3'], sourceBotId: 'bot-lead', taskId: 'task-104',
    },
    {
      id: 'mem-2', createdAt: at(60 * 24), updatedAt: at(60 * 24), projectId: 'proj-agent', kind: 'decision',
      content: 'UI 不引入第三方组件库，沿用 ea- 前缀与 DSH 主题变量；页面在 Host API 未就绪时展示演示数据与降级提示。',
      evidence: ['packages/ui/src/styles.ts'], sourceBotId: 'bot-lead', taskId: 'task-102',
    },
    {
      id: 'mem-3', createdAt: at(60 * 20), updatedAt: at(60 * 20), projectId: 'proj-agent', kind: 'fact',
      content: '工作 Bot 可自建 subagent；主 Bot 禁止 subagent/workflow/terminal，只保留项目、任务、记忆、反馈、本体与审批类工具。',
      evidence: ['packages/shared/src/index.ts#LEAD_DENIED_TOOLS'], sourceBotId: 'bot-lead',
    },
    {
      id: 'mem-4', createdAt: at(60 * 10), updatedAt: at(60 * 10), projectId: 'proj-agent', kind: 'artifact',
      content: '客户端槽位调研结论：sidebar.panellist 用 { id, order, label } 注册；main 用 keyed slot，key 与侧栏 id 对齐；主题变量优先取 --dsh-*，缺失时用中性兜底色。',
      evidence: ['docs/notes/dsh-client-slots.md'], sourceBotId: 'bot-researcher', taskId: 'task-101',
    },
    {
      id: 'mem-5', createdAt: at(60 * 5), updatedAt: at(60 * 5), projectId: 'proj-agent', kind: 'handoff',
      content: '本体域策略待确认点：create_deliverable 的审批门槛按「客户外发件必须审批，内部交付物自动通过」落地；主 Bot 已在审批队列补说明。',
      evidence: ['fb-3'], sourceBotId: 'bot-researcher', taskId: 'task-105',
    },
    {
      id: 'mem-6', createdAt: at(60 * 2), updatedAt: at(60 * 2), projectId: 'proj-agent', kind: 'status',
      content: 'M1 演示目标：一条命令启动 → 项目对话派活 → 工作 Bot 反馈进时间线 → 任务干预 → 本体动作触发审批 → 审批通过 → 审计可查。',
      evidence: ['feedback fb-2'], sourceBotId: 'bot-lead',
    },
  ],
  'proj-pilot': [
    {
      id: 'mem-201', createdAt: at(60 * 23), updatedAt: at(60 * 23), projectId: 'proj-pilot', kind: 'decision',
      content: '试点只做内部流程自动化，不接客户生产系统；外发材料必须人工审批。',
      evidence: ['project scope'], sourceBotId: 'bot-lead',
    },
  ],
}

export const mockApprovals: Approval[] = [
  {
    id: 'approval-201', createdAt: at(60 * 4), updatedAt: at(60 * 4),
    projectId: 'proj-agent', taskId: 'task-105', botId: 'bot-researcher',
    action: 'create_deliverable', risk: 'medium',
    payload: { domain: 'project-delivery', type: 'Deliverable', title: 'M1 验收汇报', recipient: '客户 A 项目经理', channel: '外发邮件' },
    reason: '发布客户可见的交付物，按策略需要审批', status: 'pending',
  },
  {
    id: 'approval-202', createdAt: at(60 * 1), updatedAt: at(60 * 1),
    projectId: 'proj-pilot', botId: 'bot-engineer',
    action: 'run_action: send_weekly_report', risk: 'high',
    payload: { connector: 'mock-smtp', recipients: ['pilot-client-a@example.com'], attachments: ['weekly-2026-w45.pdf'] },
    reason: '向试点客户外发周报，涉及外部通信', status: 'pending',
  },
  {
    id: 'approval-203', createdAt: at(60 * 26), updatedAt: at(60 * 25),
    projectId: 'proj-agent', taskId: 'task-101', botId: 'bot-researcher',
    action: 'create_task', risk: 'low',
    payload: { title: '补充 DSH 主题变量清单' }, reason: '低风险拆分动作，策略自动通过',
    status: 'approved', decidedBy: 'local-user', decidedAt: at(60 * 25), comment: '同意，注意别改公共样式。',
  },
  {
    id: 'approval-204', createdAt: at(60 * 28), updatedAt: at(60 * 27),
    projectId: 'proj-agent', botId: 'bot-engineer', action: 'terminal: npm publish', risk: 'critical',
    payload: { command: 'npm publish --access public' }, reason: '发布公共包属于高风险外发动作',
    status: 'rejected', decidedBy: 'local-user', decidedAt: at(60 * 27), comment: 'M1 不对外发布，等安全评审。',
  },
]

export const mockTriggers: Trigger[] = [
  {
    id: 'trig-1', createdAt: at(60 * 24 * 2), updatedAt: at(60 * 3),
    name: '每日项目进展汇总', scope: 'project', projectId: 'proj-agent',
    type: 'cron', expression: '0 18 * * 1-5', timezone: 'Asia/Shanghai',
    action: { kind: 'create_task', projectId: 'proj-agent', title: '生成今日项目进展摘要', prompt: '汇总今天项目动态、任务状态与待审批项，写一条给用户的进展摘要。' },
    enabled: true, cooldownSeconds: 600, maxRunsPerHour: 4,
    lastRunAt: at(60 * 21), lastResult: '已生成摘要并投递给主 Bot',
  },
  {
    id: 'trig-2', createdAt: at(60 * 24), updatedAt: at(60 * 8),
    name: '任务完成自动通知', scope: 'project', projectId: 'proj-agent',
    type: 'event', expression: 'task.completed', timezone: 'Asia/Shanghai',
    action: { kind: 'notify', projectId: 'proj-agent', prompt: '任务完成时提醒主 Bot 检查产物并决定是否验收。' },
    enabled: true, cooldownSeconds: 30, maxRunsPerHour: 20,
    lastRunAt: at(60 * 20), lastResult: '已通知主 Bot（task-101）',
  },
  {
    id: 'trig-3', createdAt: at(60 * 20), updatedAt: at(60 * 20),
    name: '周一 9 点唤醒bot主管', scope: 'bot', botId: 'bot-lead',
    type: 'cron', expression: '0 9 * * 1', timezone: 'Asia/Shanghai',
    action: { kind: 'wake_bot', botId: 'bot-lead', prompt: '检查本周项目状态，给用户一条周计划。' },
    enabled: false, cooldownSeconds: 60, maxRunsPerHour: 2,
  },
]

export const mockAudit: AuditEvent[] = [
  { id: 'audit-1', at: at(60 * 1), actorType: 'bot', actorId: 'bot-engineer', projectId: 'proj-pilot', action: 'send_weekly_report', decision: 'require_approval', risk: 'high', result: '已进入审批队列 approval-202' },
  { id: 'audit-2', at: at(60 * 3), actorType: 'bot', actorId: 'bot-lead', projectId: 'proj-agent', taskId: 'task-104', action: 'task_update', decision: 'executed', risk: 'low', result: 'task-104 → review' },
  { id: 'audit-3', at: at(60 * 4), actorType: 'bot', actorId: 'bot-researcher', projectId: 'proj-agent', taskId: 'task-105', action: 'create_deliverable', decision: 'require_approval', risk: 'medium', receipt: { approvalId: 'approval-201' }, result: '等待审批' },
  { id: 'audit-4', at: at(60 * 5), actorType: 'user', actorId: 'local-user', projectId: 'proj-agent', action: 'project.message', decision: 'executed', result: '消息已投递主 Bot 会话，receipt=delivered' },
  { id: 'audit-5', at: at(60 * 8), actorType: 'bot', actorId: 'bot-researcher', projectId: 'proj-agent', taskId: 'task-101', action: 'project_feedback', decision: 'executed', result: 'progress 反馈已写入项目动态' },
  { id: 'audit-6', at: at(60 * 20), actorType: 'system', projectId: 'proj-agent', action: 'task.dispatch', decision: 'executed', result: 'task-101 派发给 bot-researcher' },
  { id: 'audit-7', at: at(60 * 25), actorType: 'user', actorId: 'local-user', projectId: 'proj-agent', action: 'approval.decide', decision: 'executed', result: 'approval-203 approved' },
  { id: 'audit-8', at: at(60 * 27), actorType: 'user', actorId: 'local-user', projectId: 'proj-agent', action: 'approval.decide', decision: 'deny', risk: 'critical', result: 'approval-204 rejected' },
]

export const mockOntologyDomains: OntologyDomainSummary[] = [
  { id: 'project-delivery', label: '项目交付', version: 3, status: 'published', objectCount: 6, actionCount: 5, updatedAt: at(60 * 30) },
]

export const mockOntologySchema: Record<string, unknown> = {
  manifest: { id: 'project-delivery', label: '项目交付', version: 3, description: '客户项目交付域：项目、任务、交付物与审批。' },
  objects: [
    { name: 'Client', label: '客户', fields: ['name', 'industry', 'contact'] },
    { name: 'Project', label: '项目', fields: ['name', 'goal', 'status', 'lead'] },
    { name: 'Task', label: '任务', fields: ['title', 'status', 'assignee', 'acceptance'] },
    { name: 'Deliverable', label: '交付物', fields: ['title', 'type', 'recipient', 'approved'] },
    { name: 'Approval', label: '审批', fields: ['action', 'risk', 'status'] },
    { name: 'RiskItem', label: '风险项', fields: ['level', 'owner', 'mitigation'] },
  ],
  relations: [
    { from: 'Client', to: 'Project', kind: 'has_many', name: 'projects' },
    { from: 'Project', to: 'Task', kind: 'has_many', name: 'tasks' },
    { from: 'Task', to: 'Deliverable', kind: 'has_many', name: 'deliverables' },
  ],
  actions: [
    { name: 'search_projects', label: '搜索项目', risk: 'low', connector: 'mock', requireApproval: false },
    { name: 'create_task', label: '创建任务', risk: 'low', connector: 'mock', requireApproval: false },
    { name: 'create_deliverable', label: '创建交付物', risk: 'medium', connector: 'mock', requireApproval: true },
    { name: 'send_delivery_package', label: '生成并外发交付包', risk: 'high', connector: 'mock', requireApproval: true },
    { name: 'archive_project', label: '归档项目', risk: 'medium', connector: 'mock', requireApproval: true },
  ],
  policies: [
    { id: 'risk-gate', rule: 'risk>=medium 且 requireApproval 的动作必须带审批执行' },
    { id: 'project-scope', rule: '动作只能作用于 actor.projectId 范围内的实例' },
    { id: 'unknown-deny', rule: '未知动作/类型一律拒绝' },
  ],
}

export const mockOntologyInstances: Record<string, unknown[]> = {
  'project-delivery': [
    { id: 'client-a', type: 'Client', name: '客户 A', industry: '制造', contact: 'pm@example.com' },
    { id: 'client-b', type: 'Client', name: '客户 B', industry: '零售', contact: 'ops@example.com' },
    { id: 'project-agent', type: 'Project', name: '企业级桌面 Agent 落地', status: 'active', lead: 'bot主管' },
    { id: 'deliverable-1', type: 'Deliverable', title: 'M1 验收汇报', deliverableType: 'report', recipient: '客户 A 项目经理', approved: false },
  ],
}

export const mockReceipts: MessageReceipt[] = []
