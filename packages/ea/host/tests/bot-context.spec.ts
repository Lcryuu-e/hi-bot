/**
 * Bot library and routine prompt sections: the editable configuration must
 * reach the model for new Sessions, while disabled routines stay out.
 */
import { describe, expect, it } from 'vitest'
import { BotSchema, type Bot, type BotLibraryFile } from '@ea/shared'
import { libraryPromptSection, routinePromptSection } from '../src/services/bot-context.ts'

function bot(patch: Partial<Bot> = {}): Bot {
  return BotSchema.parse({
    id: 'bot_context',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    name: '测试',
    kind: 'worker',
    role: '工作 Bot',
    persona: '你是测试 Bot。',
    model: { provider: 'deepseek-official', model: 'deepseek-flash' },
    toolPolicy: { allow: '*', deny: [] },
    ...patch,
  })
}

function file(patch: Partial<BotLibraryFile> = {}): BotLibraryFile {
  return {
    id: 'lib_test',
    group: 'work',
    title: '测试资料',
    source: '手动维护',
    body: '资料正文',
    ...patch,
  }
}

describe('libraryPromptSection', () => {
  it('includes grouped titles and bodies in group order', () => {
    const section = libraryPromptSection(bot({
      library: [
        file({ id: 'work', group: 'work', title: '工作说明', body: '工作正文' }),
        file({ id: 'role', group: 'role', title: '岗位要求', body: '岗位正文' }),
      ],
    }))
    expect(section).toContain('### 岗位要求')
    expect(section).toContain('岗位正文')
    expect(section).toContain('### 工作说明')
    expect(section).toContain('工作正文')
    expect(section.indexOf('### 岗位要求')).toBeLessThan(section.indexOf('### 工作说明'))
  })

  it('omits an empty library and bounds long bodies', () => {
    expect(libraryPromptSection(bot())).toBe('')
    const section = libraryPromptSection(bot({
      library: [file({ id: 'long', body: 'x'.repeat(200) })],
    }), 20)
    expect(section).toContain('因长度限制省略')
    expect(section.length).toBeLessThan(300)
  })
})

describe('routinePromptSection', () => {
  it('includes enabled routines and omits disabled ones', () => {
    const section = routinePromptSection(bot({
      routines: [
        { id: 'on', title: '每日巡检', schedule: '每日 09:00', type: 'cron', cron: '0 9 * * *', event: '', timezone: 'Asia/Shanghai', captureArtifacts: false, source: 'bot', enabled: true },
        { id: 'off', title: '隐藏任务', schedule: '', type: 'cron', cron: '', event: '', timezone: 'Asia/Shanghai', captureArtifacts: false, source: 'admin', enabled: false },
      ],
    }))
    expect(section).toContain('每日巡检（每日 09:00）')
    expect(section).not.toContain('隐藏任务')
  })

  it('omits the section when no routine is enabled', () => {
    expect(routinePromptSection(bot())).toBe('')
  })
})
