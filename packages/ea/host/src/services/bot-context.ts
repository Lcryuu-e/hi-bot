/**
 * Config-derived prompt sections for one Bot. The identity, library and enabled
 * routines are fixed at Session setup, so later edits apply to new Sessions
 * rather than rewriting the request prefix of a live one.
 */
import type { Bot } from '@ea/shared'

/** Maximum characters of library bodies included in one identity section. */
export const LIBRARY_PROMPT_BUDGET = 6_000

/** Display labels for the three library groups. */
const GROUP_LABELS: Readonly<Record<Bot['library'][number]['group'], string>> = {
  role: '岗位要求',
  work: '工作说明',
  constraint: '约束',
}

/**
 * Render the Bot's library files as a bounded prompt section.
 * @param bot - Bot whose library is rendered.
 * @param budget - Maximum body characters across all files.
 * @returns the section, or an empty string when the library is empty.
 */
export function libraryPromptSection(bot: Pick<Bot, 'library'>, budget = LIBRARY_PROMPT_BUDGET): string {
  if (bot.library.length === 0) return ''
  const lines = ['## 资料库', '以下资料属于当前 Bot；处理相关任务时以其内容为准。']
  let used = 0
  let truncated = false
  for (const group of ['role', 'work', 'constraint'] as const) {
    const files = bot.library.filter(file => file.group === group)
    if (files.length === 0) continue
    lines.push(`### ${GROUP_LABELS[group]}`)
    for (const file of files) {
      const text = [file.title.trim(), file.body.trim()].filter(Boolean).join('\n')
      if (used + text.length > budget) {
        lines.push('（其余资料因长度限制省略）')
        truncated = true
        break
      }
      lines.push(text)
      used += text.length
    }
    if (truncated) break
  }
  return lines.join('\n')
}

/**
 * Render the enabled routines as working instructions. These are configuration
 * reminders, not a scheduler; they do not claim a run happened.
 * @param bot - Bot whose routines are rendered.
 * @returns the section, or an empty string when no routine is enabled.
 */
export function routinePromptSection(bot: Pick<Bot, 'routines'>): string {
  const active = bot.routines.filter(routine => routine.enabled)
  if (active.length === 0) return ''
  return [
    '## 例行任务',
    '以下是已启用的例行任务；按配置执行，不要编造尚未发生的执行结果。',
    ...active.map(routine => `- ${routine.title}${routine.schedule === '' ? '' : `（${routine.schedule}）`}`),
  ].join('\n')
}
