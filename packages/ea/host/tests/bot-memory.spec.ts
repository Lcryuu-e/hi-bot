/**
 * Per-Bot memory: layer writes, caps, version guard, TTL, search, and the
 * deterministic injection text that keeps the request prefix stable.
 */
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { BotMemoryError, BotMemoryService } from '../src/services/bot-memory.ts'

const roots: string[] = []

function service(options: { now?: () => number; profileMaxBytes?: number; logMaxBytes?: number; scratchTtlMs?: number } = {}): { memory: BotMemoryService; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'ea-memory-'))
  roots.push(root)
  return { memory: new BotMemoryService({ botsDir: root, ...options }), root }
}

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('bot memory layers', () => {
  it('replaces profile and appends logs with a growing version', async () => {
    const { memory } = service()
    const first = await memory.write('bot_researcher', { layer: 'profile', content: '偏好：结论先行' })
    const second = await memory.write('bot_researcher', { layer: 'profile', content: '偏好：结论先行。预算：60% 给研发。', mode: 'replace' })
    const log = await memory.write('bot_researcher', { layer: 'logs', content: '2026-11-13 完成竞品盘点。' })

    expect(first.version).toBe(1)
    expect(second.version).toBe(2)
    expect(log.file).toMatch(/^logs\/\d{4}-\d{2}\.md$/)
    expect(memory.read('bot_researcher', 'profile')).toBe('偏好：结论先行。预算：60% 给研发。')
    expect(memory.readLog('bot_researcher').content).toContain('竞品盘点')
  })

  it('rejects a write whose version guard is stale', async () => {
    const { memory } = service()
    await memory.write('bot_a', { layer: 'profile', content: 'v1' })
    const current = memory.snapshot('bot_a').version
    await memory.write('bot_a', { layer: 'profile', content: 'v2' })
    await expect(memory.write('bot_a', { layer: 'profile', content: 'v3', ifVersion: current }))
      .rejects.toMatchObject({ code: 'E_VERSION' })
  })

  it('enforces the profile cap and serializes parallel appends', async () => {
    const { memory } = service({ profileMaxBytes: 64 })
    await expect(memory.write('bot_b', { layer: 'profile', content: 'x'.repeat(200) }))
      .rejects.toBeInstanceOf(BotMemoryError)

    await Promise.all([
      memory.write('bot_b', { layer: 'logs', content: '第一批' }),
      memory.write('bot_b', { layer: 'logs', content: '第二批' }),
    ])
    const all = memory.logFiles('bot_b').map(file => memory.readLog('bot_b', file).content).join('\n')
    expect(all).toContain('第一批')
    expect(all).toContain('第二批')
  })

  it('rolls a full log into a sibling file', async () => {
    const { memory } = service({ logMaxBytes: 30 })
    const first = await memory.write('bot_c', { layer: 'logs', content: 'a'.repeat(20) })
    const second = await memory.write('bot_c', { layer: 'logs', content: 'b'.repeat(20) })
    expect(second.file).not.toBe(first.file)
    expect(memory.logFiles('bot_c')).toHaveLength(2)
  })
})

describe('bot memory injection', () => {
  it('is absent without memory and stable for the same files', async () => {
    const { memory } = service()
    expect(memory.injection('bot_d', '执行工程师')).toBeUndefined()
    await memory.write('bot_d', { layer: 'profile', content: '交付前必须跑构建。' })
    const first = memory.injection('bot_d', '执行工程师')
    const second = memory.injection('bot_d', '执行工程师')
    expect(first?.text).toContain('交付前必须跑构建。')
    expect(first?.text).toContain('bot_memory_search')
    expect(first?.hash).toBe(second?.hash)
    expect(first?.text).toBe(second?.text)
  })

  it('includes scratch only while fresh', async () => {
    // The freshness window also consults the scratch file's mtime, which is the
    // real clock; start the simulated clock at "now" so advancing it stays
    // ahead of that mtime on every run.
    let now = Date.now()
    const { memory } = service({ now: () => now, scratchTtlMs: 2 * 60 * 60 * 1000 })
    await memory.write('bot_e', { layer: 'profile', content: '长期规则' })
    await memory.write('bot_e', { layer: 'scratch', content: '临时：今天先处理 A 客户' })

    expect(memory.injection('bot_e', '研究员')?.text).toContain('今天先处理 A 客户')
    now += 3 * 60 * 60 * 1000
    expect(memory.injection('bot_e', '研究员')?.text).not.toContain('今天先处理 A 客户')
  })

  it('searches profile, scratch, and logs with line context', async () => {
    const { memory } = service()
    await memory.write('bot_f', { layer: 'profile', content: '默认预算 60% 给研发' })
    await memory.write('bot_f', { layer: 'logs', content: '第一条\n第二条：预算调整到 70%\n第三条' })
    const hits = memory.search('bot_f', '预算')
    expect(hits.length).toBe(2)
    expect(hits.some(hit => hit.file === 'profile.md')).toBe(true)
    expect(hits.some(hit => hit.file.startsWith('logs/') && hit.text.includes('70%'))).toBe(true)
  })

  it('leaves no temporary files behind', async () => {
    const { memory } = service()
    await memory.write('bot_g', { layer: 'profile', content: 'ok' })
    await memory.write('bot_g', { layer: 'logs', content: 'log' })
    const dir = memory.memoryDir('bot_g')
    const files = [...readdirSync(dir), ...readdirSync(join(dir, 'logs'))]
    expect(files.some(file => file.endsWith('.tmp'))).toBe(false)
  })
})
