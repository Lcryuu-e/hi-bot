import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { resolveAppVersion } from '../src/version.ts'

const roots: string[] = []
afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

function packageRoot(version: string): string {
  const root = mkdtempSync(join(tmpdir(), 'ea-app-version-'))
  roots.push(root)
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'ea-test', version }))
  return root
}

describe('EA application version', () => {
  it('prefers the desktop-provided app version', () => {
    expect(resolveAppVersion({ EA_APP_VERSION: '2.0.0', DSH_CLIENT_VERSION: '1.2.3' }, packageRoot('0.1.0'))).toBe('2.0.0')
    expect(resolveAppVersion({ DSH_CLIENT_VERSION: '1.2.3' }, packageRoot('0.1.0'))).toBe('1.2.3')
  })

  it('falls back to the version of the package in the working directory', () => {
    expect(resolveAppVersion({ EA_APP_VERSION: '', DSH_CLIENT_VERSION: ' ' }, packageRoot('9.9.9'))).toBe('9.9.9')
  })
})
