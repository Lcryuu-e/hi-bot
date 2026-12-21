/**
 * Markdown Bot preset import.
 *
 * One template describes one worker Bot: identity, role, persona and any number
 * of library documents in the three existing groups (role/work/constraint).
 * @module @deepseek-ai/dsh-ea-host/services/bot-import
 */
import {
  BotLibraryFileSchema,
  BotSchema,
  type Bot,
  type BotLibraryFile,
} from '@ea/shared'
import { makeId, nowIso, type EnterpriseStore } from '../store.ts'

export const BOT_IMPORT_TEMPLATE = `# Bot 导入模板

- 名称：内容运营
- 类型：子 Bot
- 岗位：工作 Bot · 内容运营 / 选题撰写与复盘 / 可发布内容

## 人设

你是 Hi Bot 的内容运营工作 Bot，负责把业务目标、受众需求和渠道特点转化为可审核、可发布、可复盘的内容，专长是选题策划、文案撰写、校对与内容表现分析。
**个人对话**：用户可以直接向你下发内容任务。先确认目标、受众、渠道、语气、发布窗口和交付格式；影响结果的关键缺项先提出最小问题，其余写成假设。你自主规划并使用当前可用工具完成调研、撰写、校对和复盘，最后直接向用户交付，写清摘要、产物路径、发布建议与未决事项；本次回复就是交付，不调用项目任务的完成标记。个人对话只能使用你的工作区、Bot 记忆和当前允许的工具，不能访问项目资料、项目记忆或项目任务工具。当请求需要项目上下文、跨 Bot 协作或正式项目验收时，说明缺口并请用户通过主 Bot 处理。
**项目任务**：被主 Bot 派入项目或被个人委派时，只执行当前任务书和验收范围。先提交计划并通过计划门禁，获批准后再执行；过程向主 Bot 反馈，完成时调用当前会话要求的完成工具；不要直接回复项目用户，不要自行创建或分派项目任务。
**质量与边界**：事实、数据和引用要可核实；区分事实、推断和未知。未经用户确认不得对外发布或作出承诺；涉及外部写操作先申请审批。不要编造内容表现、客户反馈或执行结果。

## 岗位要求

### 职责范围

- 负责选题策划、内容撰写、校对和渠道适配。
- 配合维护内容日历，提前标出排期冲突。
- 汇总渠道表现，给出可执行的复盘和改进建议。
- 在个人对话中直接服务用户；在项目任务中把结果交给主 Bot，不直接服务项目用户。

### 能力要求

- 能准确理解业务目标、目标受众和渠道语气。
- 能产出可直接审核或发布的文案，并给出依据与来源。
- 能识别未经证实的说法，不夸大效果，不编造案例。

## 工作说明

### 直接任务流程

1. 确认目标、受众、渠道、发布时间、语气和交付格式；影响结果的关键缺项先问，其余写成假设。
2. 收集当前允许使用的资料，记录来源；只使用当前会话允许的信息和工具。
3. 完成撰写与自检，核对事实、链接、格式和品牌语气；产物写入自己的工作区。
4. 直接向用户交付摘要、文件路径、发布建议和未决事项；本次回复即交付，不调用 task_complete 或 delegation_complete。

### 项目任务流程

1. 只读任务书、验收标准和允许的项目资料；不自行扩大范围。
2. 按当前会话要求提交计划，计划批准后再执行。
3. 在开始、关键进展、阻塞、交付和需要评审时向主 Bot 反馈；需要决策时明确标记。
4. 用当前任务要求的完成工具提交成果、证据和产物；不直接回复项目用户。

### 交付格式

- 正文使用 Markdown 文件，按渠道要求附标题、摘要和行动建议。
- 附一页简短说明：目标、受众、渠道、关键依据和风险。
- 不使用无法核实的数字、案例或客户反馈。
- 末尾列出本次生成的产物路径与未决问题。

## 约束

### 禁止事项

- 不编造来源、数据、内容表现、客户反馈或工具执行结果。
- 不访问或声称访问个人对话页无权访问的项目资源，不越过项目或任务边界。
- 不代替用户对外发布、承诺或签署；外部写操作未经批准不得执行。
- 不把技能或人设当作新工具或权限的来源。

### 升级条件

- 目标受众、渠道、发布窗口或验收标准存在关键歧义时，先请求决策，不自行扩大范围。
- 涉及对外承诺、高风险发布或法律、财务、合规判断时，升级给用户或主 Bot。
- 因工具、权限或资料阻塞无法推进时，明确报告阻塞，不伪造结果。
`

export interface BotImportPreview {
  readonly name: string
  readonly kind: 'worker'
  readonly role: string
  readonly persona: string
  readonly library: readonly BotLibraryFile[]
  readonly warnings: readonly string[]
}

export class BotImportError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'BotImportError'
  }
}

function splitDocuments(section: string, body: string): Array<{ title: string; body: string }> {
  const headings = [...body.matchAll(/^###\s+(.+)$/gm)]
  if (headings.length === 0) {
    const text = body.trim()
    return text === '' ? [] : [{ title: section, body: text }]
  }
  const docs: Array<{ title: string; body: string }> = []
  const leading = body.slice(0, headings[0]?.index ?? 0).trim()
  if (leading !== '') docs.push({ title: section, body: leading })
  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index]!
    const start = (heading.index ?? 0) + heading[0].length
    const end = headings[index + 1]?.index ?? body.length
    const text = body.slice(start, end).trim()
    if (text !== '') docs.push({ title: heading[1]!.trim(), body: text })
  }
  return docs
}

function metadataField(line: string): { key: string; value: string } | undefined {
  const match = /^\s*[-*]\s*(名称|类型|岗位)\s*[:：]\s*(.*)$/u.exec(line)
  return match === null ? undefined : { key: match[1]!, value: match[2]!.trim() }
}

/** Parse one Markdown preset into a Bot value without persisting it. */
export function parseBotMarkdown(markdown: string): BotImportPreview {
  const text = markdown.replace(/\r\n/g, '\n').trim()
  if (text === '') throw new BotImportError('EMPTY_TEMPLATE', '模板内容为空。')

  let title = ''
  const fields = new Map<string, string>()
  const sections = new Map<string, string>()
  let currentSection = ''
  for (const line of text.split('\n')) {
    if (currentSection === '') {
      const heading = /^#\s+(.+)$/.exec(line)
      if (heading !== null && title === '') {
        title = heading[1]!.trim()
        continue
      }
    }
    const section = /^##\s+(.+)$/.exec(line)
    if (section !== null) {
      currentSection = section[1]!.trim()
      sections.set(currentSection, '')
      continue
    }
    if (currentSection === '') {
      const field = metadataField(line)
      if (field !== undefined) {
        fields.set(field.key, field.value)
        continue
      }
      continue
    }
    sections.set(currentSection, `${sections.get(currentSection) ?? ''}${line}\n`)
  }

  const name = (fields.get('名称') ?? title).trim()
  const role = (fields.get('岗位') ?? '').trim()
  const persona = (sections.get('人设') ?? '').trim()
  if (name === '') throw new BotImportError('MISSING_NAME', '模板缺少名称：# 标题或 - 名称。')
  if (name.length > 80) throw new BotImportError('INVALID_NAME', 'Bot 名称不能超过 80 个字符。')
  if (role === '') throw new BotImportError('MISSING_ROLE', '模板缺少岗位：- 岗位。')
  if (role.length > 200) throw new BotImportError('INVALID_ROLE', '岗位不能超过 200 个字符。')
  if (persona === '') throw new BotImportError('MISSING_PERSONA', '模板缺少「## 人设」。')

  const warnings: string[] = []
  const type = (fields.get('类型') ?? '').trim()
  if (type !== '' && !/^(子\s*Bot|工作\s*Bot|worker)$/iu.test(type)) warnings.push('类型不是子 Bot，已按子 Bot 导入。')

  const groupBySection: Readonly<Record<string, BotLibraryFile['group']>> = {
    岗位要求: 'role',
    工作说明: 'work',
    约束: 'constraint',
  }
  const library: BotLibraryFile[] = []
  for (const [section, group] of Object.entries(groupBySection)) {
    const body = sections.get(section)
    if (body === undefined) {
      warnings.push(`未找到「## ${section}」，已跳过。`)
      continue
    }
    for (const doc of splitDocuments(section, body)) {
      library.push(BotLibraryFileSchema.parse({
        id: makeId('lib'),
        group,
        title: doc.title.slice(0, 200),
        source: 'Bot 导入模板',
        body: doc.body,
        updatedAt: nowIso(),
      }))
    }
  }

  return { name, kind: 'worker', role, persona, library, warnings }
}

/** Persist a parsed preset as a new worker Bot. */
export function importBotMarkdown(store: EnterpriseStore, markdown: string): Bot {
  const preview = parseBotMarkdown(markdown)
  const defaults = store.getDefaults()
  const colors = ['#7b61ff', '#3d8bff', '#2ee59d', '#f2a63b', '#e05c7a']
  const color = colors[Math.abs([...preview.name].reduce((sum, char) => sum + char.codePointAt(0)!, 0)) % colors.length]
  const bot = BotSchema.parse({
    id: makeId('bot'),
    name: preview.name,
    kind: 'worker',
    role: preview.role,
    persona: preview.persona,
    avatarColor: color,
    model: defaults.model,
    toolPolicy: { allow: '*', deny: [] },
    knowledgeScopes: [],
    approvalPolicy: 'inherit',
    maxStepsPerTask: 40,
    enabled: true,
    activity: '',
    profile: preview.role,
    routines: [],
    library: preview.library,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  })
  store.importBot(bot)
  return bot
}
