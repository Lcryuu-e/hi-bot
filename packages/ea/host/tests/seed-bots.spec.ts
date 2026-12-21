/** Default workspace Bots: only the lead is seeded, and saved Bots survive it. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createStore, type EnterpriseStore } from '../src/store.ts'
import { addTestWorker } from './fixtures.ts'

const roots: string[] = []

function tempStore(): EnterpriseStore {
  const root = mkdtempSync(join(tmpdir(), 'ea-seed-bots-'))
  roots.push(root)
  return createStore(root)
}

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('default Bots', () => {
  it('starts a fresh workspace with only a dual-context lead Bot', () => {
    const store = tempStore()
    expect(store.allBots().map(bot => bot.id)).toEqual(['bot_lead'])
    const lead = store.getLeadBot()!
    expect(lead.kind).toBe('lead')
    expect(lead.persona).toContain('**个人对话**')
    expect(lead.persona).toContain('**项目对话**')
    expect(lead.library.some(file => file.title === '没有可用工作 Bot 时的处理')).toBe(true)
    expect(lead.routines).toEqual([])
  })

  it('keeps a worker that an older workspace already saved', () => {
    const store = tempStore()
    addTestWorker(store, 'bot_legacy_worker', '旧工作 Bot')
    const reopened = createStore(store.paths.root)
    expect(reopened.getBot('bot_legacy_worker')?.name).toBe('旧工作 Bot')
  })
})
