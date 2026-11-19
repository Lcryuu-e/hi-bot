/**
 * dsh-im owns chat→Session mappings. The settings surface reads those state
 * files instead of asking the user to register a second binding record.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ImBindingDiscovery } from '../src/services/im-binding-discovery.ts'

const roots: string[] = []
afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('ImBindingDiscovery', () => {
  it('reads matching dsh-im state rows across channels', () => {
    const home = mkdtempSync(join(tmpdir(), 'ea-im-discovery-'))
    roots.push(home)
    const write = (dir: string, botId: string, sessions: Record<string, string>) => {
      const path = join(home, '.dsh', 'integrations', dir, 'bots', botId)
      mkdirSync(path, { recursive: true })
      writeFileSync(join(path, 'state.json'), JSON.stringify({ version: 1, sessions }))
    }
    write('dsh-feishu', 'bot_feishu', { 'p2p:one': 'session-target' })
    write('dsh-dingtalk', 'dt_one', { 'p2p:one': 'session-target' })
    write('dsh-wecom', 'wecom_one', { 'direct:other': 'session-other' })

    const rows = new ImBindingDiscovery({ home }).discover('session-target')
    expect(rows).toEqual([
      { channel: 'dingtalk', imBotId: 'dt_one', conversationKey: 'p2p:one' },
      { channel: 'feishu', imBotId: 'bot_feishu', conversationKey: 'p2p:one' },
    ])
  })
})
