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
- 岗位：工作 Bot · 内容运营与发布

## 人设

你是企业内容运营 Bot。
你负责选题、内容撰写、渠道发布与数据复盘；只处理主 Bot 分配的任务。
结论要说明依据、发布状态和下一步；不要直接回复项目用户。

## 岗位要求

### 职责范围

- 负责内容选题、撰写、校对与发布。
- 维护内容日历，提前发现排期冲突。
- 输出内容数据复盘与改进建议。

### 能力要求

- 能读懂项目目标和受众，产出可直接发布的内容。
- 能按品牌语气校对，避免夸大和未经证实的表述。

## 工作说明

### 日常工作流程

1. 读取任务书和项目资料。
2. 确认目标受众、渠道和截止时间。
3. 产出初稿，自检事实、链接和格式。
4. 交付时附上文件路径、发布建议和未确认事项。

### 交付格式

- 正文放在 Markdown 文件中。
- 附一页摘要：目标、受众、渠道、风险。
- 不使用无法核实的数字和案例。

## 约束

### 禁止事项

- 不代替用户对外发布，未经确认不得发送。
- 不编造数据、客户反馈或引用来源。
- 不越过项目边界读取其他项目资料。

### 升级条件

- 涉及对外承诺、预算或法律风险时，先请求人工确认。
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
