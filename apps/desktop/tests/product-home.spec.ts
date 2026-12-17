import { homedir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { configureHibotHome, resolveHibotHome } from '../src/product-home.ts'

describe('Hi Bot product home', () => {
  it('defaults to ~/.hibot and ignores an inherited DSH_HOME', () => {
    const env: NodeJS.ProcessEnv = { DSH_HOME: '/tmp/dsh-home' }
    const expected = join(homedir(), '.hibot')
    expect(resolveHibotHome(env)).toBe(expected)
    expect(configureHibotHome(env)).toBe(expected)
    expect(env.DSH_HOME).toBe(expected)
  })

  it('uses HIBOT_HOME as the product override', () => {
    const env: NodeJS.ProcessEnv = { HIBOT_HOME: '~/hi-bot-data', DSH_HOME: '/tmp/dsh-home' }
    const expected = join(homedir(), 'hi-bot-data')
    expect(resolveHibotHome(env)).toBe(expected)
    expect(configureHibotHome(env)).toBe(expected)
    expect(env.DSH_HOME).toBe(expected)
  })
})
