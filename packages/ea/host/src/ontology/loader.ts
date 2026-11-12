/**
 * Domain loader: reads the repo YAML sources, validates them, and resolves the
 * "runtime schema" (published snapshot when available, otherwise the repo draft).
 */
import { readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYamlMapping, YamlParseError } from './yaml.ts';
import { validateSchemaBundle, type SchemaValidationResult } from './schema.ts';
import {
  isDirectory,
  listVersionNumbers,
  readCurrentPointer,
  readTextFile,
  readVersionSnapshot,
} from './storage.ts';
import type { OntologySchemaBundle } from './types.ts';

export const SOURCE_FILES = [
  'manifest.yaml',
  'objects.yaml',
  'relations.yaml',
  'actions.yaml',
  'policies.yaml',
  'glossary.yaml',
] as const;

export type SourceFileName = (typeof SOURCE_FILES)[number];

export interface LoadedDomainSource {
  domainId: string;
  directory: string;
  /** Raw per-file documents keyed by section key; wrappers are unwrapped by the validator. */
  rawBundle: Record<string, unknown>;
  files: { name: SourceFileName; content: string }[];
  manifestUpdatedAt: string;
  seedContent?: string;
}

export type SourceLoadResult =
  | { ok: true; source: LoadedDomainSource }
  | { ok: false; notFound: boolean; errors: string[] };

export function isValidDomainId(domainId: string): boolean {
  return /^[a-z][a-z0-9-]*$/.test(domainId);
}

/** List domain directories (directories that contain a manifest.yaml). */
export function listSourceDomainIds(ontologyRoot: string): string[] {
  if (!isDirectory(ontologyRoot)) return [];
  const ids: string[] = [];
  for (const entry of readdirSync(ontologyRoot)) {
    if (!isValidDomainId(entry)) continue;
    if (isDirectory(join(ontologyRoot, entry)) && readTextFile(join(ontologyRoot, entry, 'manifest.yaml')) !== undefined) {
      ids.push(entry);
    }
  }
  return ids.sort();
}

export function readSeedContent(ontologyRoot: string, domainId: string): string | undefined {
  return readTextFile(join(ontologyRoot, domainId, 'seed.jsonl'));
}

/**
 * Best-effort discovery of the repo `ontology/domains` directory so the Host
 * does not need to hardcode a checkout path. Resolution order:
 * 1. `EA_ONTOLOGY_ROOT` environment variable (must exist),
 * 2. walking up from `explicit` (when provided), this module's file URL, and
 *    `process.cwd()` looking for `<dir>/ontology/domains` with at least one domain.
 *
 * Works both when imported from `src/ontology` (tsx/vitest) and after esbuild
 * inlines this module into `packages/host/lib/index.js`.
 */
export function resolveOntologyRoot(explicit?: string): string | undefined {
  const env = process.env.EA_ONTOLOGY_ROOT?.trim();
  if (env && isDirectory(env)) return env;

  const seeds: string[] = [];
  if (explicit) seeds.push(resolve(explicit));
  try {
    seeds.push(dirname(fileURLToPath(import.meta.url)));
  } catch {
    // import.meta.url is always available in ESM; keep the fallback for safety.
  }
  seeds.push(process.cwd());

  for (const seed of seeds) {
    let dir = resolve(seed);
    for (let depth = 0; depth < 10; depth += 1) {
      const candidate = join(dir, 'ontology', 'domains');
      if (isDirectory(candidate) && listSourceDomainIds(candidate).length > 0) return candidate;
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return undefined;
}

/** Read and YAML-parse the six source files. Does not validate or write. */
export function loadDomainSource(ontologyRoot: string, domainId: string): SourceLoadResult {
  if (!isValidDomainId(domainId)) {
    return { ok: false, notFound: true, errors: [`invalid ontology domain id: ${JSON.stringify(domainId)}`] };
  }
  const directory = join(ontologyRoot, domainId);
  if (!isDirectory(directory)) {
    return { ok: false, notFound: true, errors: [`ontology domain not found: ${directory}`] };
  }

  const errors: string[] = [];
  const documents = new Map<SourceFileName, Record<string, unknown>>();
  const files: { name: SourceFileName; content: string }[] = [];
  for (const name of SOURCE_FILES) {
    const content = readTextFile(join(directory, name));
    if (content === undefined) {
      errors.push(`${domainId}/${name}: missing domain file`);
      continue;
    }
    files.push({ name, content });
    try {
      documents.set(name, parseYamlMapping(content, name));
    } catch (error) {
      const message = error instanceof YamlParseError ? error.message : error instanceof Error ? error.message : String(error);
      errors.push(`${domainId}/${name}: ${message}`);
    }
  }
  if (errors.length > 0) return { ok: false, notFound: false, errors };

  let manifestUpdatedAt = new Date(0).toISOString();
  try {
    manifestUpdatedAt = statSync(join(directory, 'manifest.yaml')).mtime.toISOString();
  } catch {
    // Keep the epoch fallback; callers only use it for display.
  }

  const source: LoadedDomainSource = {
    domainId,
    directory,
    rawBundle: {
      manifest: documents.get('manifest.yaml'),
      objects: documents.get('objects.yaml'),
      relations: documents.get('relations.yaml'),
      actions: documents.get('actions.yaml'),
      policies: documents.get('policies.yaml'),
      glossary: documents.get('glossary.yaml'),
    },
    files,
    manifestUpdatedAt,
    seedContent: readSeedContent(ontologyRoot, domainId),
  };
  return { ok: true, source };
}

export interface DraftSchemaResult extends SchemaValidationResult {
  source?: LoadedDomainSource;
}

/** Load and validate the repo draft schema for a domain. Never writes. */
export function loadDraftSchema(ontologyRoot: string, domainId: string): DraftSchemaResult {
  const loaded = loadDomainSource(ontologyRoot, domainId);
  if (!loaded.ok) return { ok: false, errors: loaded.errors };
  const result = validateSchemaBundle(loaded.source.rawBundle, domainId);
  return { ...result, source: loaded.source };
}

export interface PublishedSchemaResult {
  ok: boolean;
  errors: string[];
  schema?: OntologySchemaBundle;
  version?: number;
  publishedAt?: string;
}

/** Load the current published snapshot (validated). Never writes. */
export function loadPublishedSchema(dataDir: string, domainId: string): PublishedSchemaResult {
  const pointer = readCurrentPointer(dataDir, domainId);
  if (!pointer) return { ok: false, errors: [`no published version for ontology domain: ${domainId}`] };
  const snapshot = readVersionSnapshot(dataDir, domainId, pointer.version);
  if (!snapshot) {
    return { ok: false, errors: [`published schema file missing: ${domainId} v${pointer.version}`] };
  }
  const result = validateSchemaBundle(snapshot, domainId);
  if (!result.ok || !result.schema) {
    return { ok: false, errors: result.errors.map((error) => `published ${domainId} v${pointer.version}: ${error}`) };
  }
  return {
    ok: true,
    errors: [],
    schema: { ...result.schema, manifest: { ...result.schema.manifest, version: pointer.version, status: 'published' } },
    version: pointer.version,
    publishedAt: pointer.publishedAt,
  };
}

export interface RuntimeSchemaResult {
  ok: boolean;
  errors: string[];
  schema?: OntologySchemaBundle;
  source?: 'published' | 'draft';
  version?: number;
  notFound?: boolean;
}

/**
 * Resolve the schema used to execute/read a domain: latest published snapshot
 * first, then the repo draft (so a fresh checkout works before publishing).
 */
export function loadRuntimeSchema(dataDir: string, ontologyRoot: string, domainId: string): RuntimeSchemaResult {
  const published = loadPublishedSchema(dataDir, domainId);
  if (published.ok && published.schema) {
    return { ok: true, errors: [], schema: published.schema, source: 'published', version: published.version };
  }
  const draft = loadDraftSchema(ontologyRoot, domainId);
  if (!draft.ok || !draft.schema) {
    const notFound = !loadDomainDirectoryExists(ontologyRoot, domainId);
    return { ok: false, errors: draft.errors, notFound };
  }
  return { ok: true, errors: [], schema: draft.schema, source: 'draft', version: draft.schema.manifest.version };
}

function loadDomainDirectoryExists(ontologyRoot: string, domainId: string): boolean {
  return isValidDomainId(domainId) && isDirectory(join(ontologyRoot, domainId));
}

/** Version numbers currently published on disk. */
export function publishedVersions(dataDir: string, domainId: string): number[] {
  return listVersionNumbers(dataDir, domainId);
}

export interface SourceManifestPeek {
  label: string;
  version: number;
  updatedAt: string;
}

/** Best-effort manifest read for listing domains whose full schema may be invalid. */
export function peekSourceManifest(ontologyRoot: string, domainId: string): SourceManifestPeek | undefined {
  const content = readTextFile(join(ontologyRoot, domainId, 'manifest.yaml'));
  if (content === undefined) return undefined;
  let updatedAt = new Date(0).toISOString();
  try {
    updatedAt = statSync(join(ontologyRoot, domainId, 'manifest.yaml')).mtime.toISOString();
  } catch {
    // Ignore.
  }
  try {
    const mapping = parseYamlMapping(content, 'manifest.yaml');
    const label = typeof mapping.label === 'string' && mapping.label.length > 0 ? mapping.label : domainId;
    const version = typeof mapping.version === 'number' && Number.isInteger(mapping.version) && mapping.version > 0 ? mapping.version : 1;
    return { label, version, updatedAt };
  } catch {
    return { label: domainId, version: 1, updatedAt };
  }
}
