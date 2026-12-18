/** Shipped Desktop runtime assets that are not package modules. */
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { copyOntologyDomains } from '../scripts/ontology-runtime.ts'

const roots: string[] = []
afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

describe('desktop package content', () => {
  it('copies the repository ontology domains into the runtime', () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-package-ontology-'))
    roots.push(root)
    const target = copyOntologyDomains(root, resolve(import.meta.dirname, '../../..'))
    expect(target).toBe(join(root, 'ontology', 'domains'))
    expect(existsSync(join(target, 'project-delivery', 'manifest.yaml'))).toBe(true)
    expect(readFileSync(join(target, 'project-delivery', 'manifest.yaml'), 'utf8')).toContain('project-delivery')
  })

  it('fails loudly when the ontology source is missing', () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-package-ontology-missing-'))
    roots.push(root)
    const repository = join(root, 'repo')
    mkdirSync(join(repository, 'ontology'), { recursive: true })
    expect(() => copyOntologyDomains(root, repository)).toThrow(/missing ontology source/u)
  })

  it('removes a stale runtime ontology directory before copying', () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-package-ontology-stale-'))
    roots.push(root)
    const repository = join(root, 'repo')
    mkdirSync(join(repository, 'ontology', 'domains', 'project-delivery'), { recursive: true })
    writeFileSync(join(repository, 'ontology', 'domains', 'project-delivery', 'manifest.yaml'), 'id: project-delivery\n')
    const stale = join(root, 'runtime', 'ontology', 'domains', 'stale-domain')
    mkdirSync(stale, { recursive: true })
    writeFileSync(join(stale, 'manifest.yaml'), 'id: stale\n')
    const runtime = join(root, 'runtime')
    copyOntologyDomains(runtime, repository)
    expect(existsSync(stale)).toBe(false)
    expect(existsSync(join(runtime, 'ontology', 'domains', 'project-delivery', 'manifest.yaml'))).toBe(true)
  })
})
