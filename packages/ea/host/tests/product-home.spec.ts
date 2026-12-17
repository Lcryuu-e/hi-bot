import { homedir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveHibotDataDir, resolveHibotHome } from '../src/product-home.ts'

describe('EA product home', () => {
  it('uses HIBOT_HOME first and the DSH runtime root second', () => {
    expect(resolveHibotHome({ HIBOT_HOME: '/tmp/hibot', DSH_HOME: '/tmp/dsh' })).toBe('/tmp/hibot')
    expect(resolveHibotHome({ DSH_HOME: '/tmp/dsh' })).toBe('/tmp/dsh')
  })

  it('defaults to ~/.hibot and keeps business data under enterprise', () => {
    expect(resolveHibotHome({})).toBe(join(homedir(), '.hibot'))
    expect(resolveHibotDataDir({ HIBOT_HOME: '/tmp/hibot' })).toBe('/tmp/hibot/enterprise')
  })
})
