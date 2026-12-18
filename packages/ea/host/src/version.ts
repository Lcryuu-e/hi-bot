/** Product release version for diagnostics, backups, and configuration exports. */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Read a package manifest's non-empty version field. */
function manifestVersion(path: string): string | undefined {
  try {
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as { version?: unknown }
    return typeof manifest.version === 'string' && manifest.version.trim() !== '' ? manifest.version.trim() : undefined
  } catch {
    return undefined
  }
}

/**
 * Resolve the running release version. Desktop passes the packaged application
 * version; repository-launched Web runs read the root package version; the
 * enterprise host package version is the last fallback.
 * @param env - environment providing explicit version overrides.
 * @param cwd - working directory used for repository-launched runs.
 * @returns non-empty release version.
 */
export function resolveAppVersion(env: NodeJS.ProcessEnv = process.env, cwd: string = process.cwd()): string {
  for (const candidate of [env.EA_APP_VERSION, env.DSH_CLIENT_VERSION]) {
    const version = candidate?.trim()
    if (version !== undefined && version !== '') return version
  }
  return manifestVersion(join(cwd, 'package.json'))
    ?? manifestVersion(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'))
    ?? '0.1.0'
}
