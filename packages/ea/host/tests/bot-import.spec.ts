/** Markdown Bot presets map into identity, persona and the three library groups. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { BOT_IMPORT_TEMPLATE, importBotMarkdown, parseBotMarkdown } from '../src/services/bot-import.ts'
import { createStore } from '../src/store.ts'

const roots: string[] = []

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('bot markdown import', () => {
  it('parses the shipped template into one worker and three document groups', () => {
    const preview = parseBotMarkdown(BOT_IMPORT_TEMPLATE)
    expect(preview.name).toBe('内容运营')
    expect(preview.kind).toBe('worker')
    expect(preview.role).toContain('内容运营')
    expect(preview.persona).toContain('内容运营')
    expect(preview.persona).toContain('**个人对话**')
    expect(preview.persona).toContain('**项目任务**')
    expect(preview.persona).not.toContain('只处理主 Bot 分配给你的任务')
    expect(preview.library.filter(file => file.group === 'role')).toHaveLength(2)
    expect(preview.library.filter(file => file.group === 'work')).toHaveLength(3)
    expect(preview.library.filter(file => file.group === 'constraint')).toHaveLength(2)
    expect(preview.library.some(file => file.title === '直接任务流程')).toBe(true)
    expect(preview.library.some(file => file.title === '项目任务流程')).toBe(true)
    expect(preview.warnings).toEqual([])
  })

  it('rejects a template without a persona', () => {
    expect(() => parseBotMarkdown('# 无名人设\n- 名称：X\n- 岗位：Y\n## 岗位要求\n### A\nB'))
      .toThrow('人设')
  })

  it('creates a worker Bot with library documents', () => {
    const root = mkdtempSync(join(tmpdir(), 'ea-bot-import-'))
    roots.push(root)
    const store = createStore(root)
    const bot = importBotMarkdown(store, BOT_IMPORT_TEMPLATE)
    expect(bot.kind).toBe('worker')
    expect(bot.library).toHaveLength(7)
    expect(store.getBot(bot.id)?.name).toBe('内容运营')
  })
})
