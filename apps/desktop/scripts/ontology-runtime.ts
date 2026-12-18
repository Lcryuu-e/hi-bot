/** Copy shipped ontology domains into the materialized Desktop runtime. */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Materialize the repository ontology sources at <outputRoot>/ontology/domains.
 * The packaged Host resolves EA_ONTOLOGY_ROOT there so product ontology domains
 * do not depend on the launch directory or an installed DeepSeek Harness.
 * @param outputRoot - materialized DSH runtime root.
 * @param repositoryRoot - dsh-app repository root containing ontology/domains.
 * @returns absolute path of the copied domains directory.
 */
export function copyOntologyDomains(outputRoot: string, repositoryRoot: string): string {
  const source = join(repositoryRoot, 'ontology', 'domains')
  if (!existsSync(join(source, 'project-delivery', 'manifest.yaml'))) {
    throw new Error(`desktop runtime: missing ontology source under ${source}`)
  }
  const ontologyRoot = join(outputRoot, 'ontology')
  const target = join(ontologyRoot, 'domains')
  rmSync(ontologyRoot, { recursive: true, force: true })
  mkdirSync(ontologyRoot, { recursive: true })
  cpSync(source, target, { recursive: true })
  return target
}
