/** Product-owned data root; keeps Hi Bot state independent from DeepSeek Harness. */
import { homedir } from 'node:os'
import { join } from 'node:path'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'

/** Env var that overrides the default Hi Bot home. */
export const HIBOT_HOME_ENV = 'HIBOT_HOME'

/** Default directory name under the OS home. */
export const HIBOT_HOME_DIR_NAME = '.hibot'

/**
 * Resolve the product-owned data root. HIBOT_HOME wins; otherwise ~/.hibot.
 * An inherited DSH_HOME is deliberately ignored so the packaged product never
 * shares DeepSeek Harness state when launched from its environment.
 * @param env - environment to read.
 * @returns normalized absolute Hi Bot home.
 */
export function resolveHibotHome(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env[HIBOT_HOME_ENV]?.trim()
  return resolveDshHome(configured === undefined || configured === '' ? join(homedir(), HIBOT_HOME_DIR_NAME) : configured, env)
}

/**
 * Point the DSH runtime at the Hi Bot home for this process and its children.
 * @param env - environment to update.
 * @returns resolved Hi Bot home.
 */
export function configureHibotHome(env: NodeJS.ProcessEnv = process.env): string {
  const home = resolveHibotHome(env)
  env.DSH_HOME = home
  return home
}
