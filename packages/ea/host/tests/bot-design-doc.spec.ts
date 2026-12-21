/** The Bot design standard ships with the Host and is readable from source. */
import { describe, expect, it } from 'vitest'
import { readBotDesignDoc, resolveBotDesignDocPath } from '../src/services/bot-design-doc.ts'

describe('Bot design standard', () => {
  it('is available beside the repository Host package', () => {
    expect(resolveBotDesignDocPath()).toContain('HIBOT-BOT-DESIGN.md')
    const content = readBotDesignDoc()
    expect(content).toContain('# Hi Bot Bot 设计规范')
    expect(content).toContain('**个人对话**')
  })
})
