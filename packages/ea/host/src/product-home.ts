/** Product-owned data root; Hi Bot keeps its state away from ~/.dsh. */
import { homedir } from 'node:os'
import { join } from 'node:path'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'

/** Env var that overrides the default Hi Bot home. */
export const HIBOT_HOME_ENV = 'HIBOT_HOME'

/** Default directory name under the OS home. */
export const HIBOT_HOME_DIR_NAME = '.hibot'

/**
 * Resolve the Hi Bot home: HIBOT_HOME, then the DSH runtime root (which the
 * packaged agent sets to the product home), then ~/.hibot.
 * @param env - environment mapping to read.
 * @returns normalized absolute Hi Bot home.
 */
export function resolveHibotHome(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env[HIBOT_HOME_ENV]?.trim()
  if (configured !== undefined && configured !== '') return resolveDshHome(configured, env)
  const inherited = env.DSH_HOME?.trim()
  if (inherited !== undefined && inherited !== '') return resolveDshHome(inherited, env)
  return resolveDshHome(join(homedir(), HIBOT_HOME_DIR_NAME), env)
}

/**
 * Return the enterprise business-data root under the Hi Bot home.
 * @param env - environment mapping to read.
 * @returns absolute enterprise data directory.
 */
export function resolveHibotDataDir(env: NodeJS.ProcessEnv = process.env): string {
  return join(resolveHibotHome(env), 'enterprise')
}
