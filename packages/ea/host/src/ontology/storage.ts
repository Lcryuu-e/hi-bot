/**
 * Filesystem helpers for the ontology runtime.
 *
 * Layout (all under the Host enterprise data dir):
 * - `<dataDir>/ontology/domains/<domain>/v<N>/schema.json` — published snapshot
 * - `<dataDir>/ontology/domains/<domain>/current.json` — current version pointer
 * - `<dataDir>/ontology/instances/<domain>.jsonl` — instance records
 *
 * Every mutation uses write-temp-then-rename so a crash cannot leave a partial
 * version directory or current pointer behind.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { OntologySchemaBundle } from './types.ts';

export function ensureDir(dir: string): void {
  mkdirSync(dir, { recursive: true });
}

export function pathExists(path: string): boolean {
  return existsSync(path);
}

export function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export function readTextFile(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

export function readJsonFile<T>(path: string): T | undefined {
  const text = readTextFile(path);
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
}

/** Atomically replace a file's contents (write temp file in the same dir, then rename). */
export function atomicWriteFile(path: string, content: string): void {
  ensureDir(dirname(path));
  const tmpPath = `${path}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    writeFileSync(tmpPath, content, 'utf8');
    renameSync(tmpPath, path);
  } catch (error) {
    rmSync(tmpPath, { force: true });
    throw error;
  }
}

export function appendJsonLine(path: string, value: unknown): void {
  ensureDir(dirname(path));
  appendFileSync(path, `${JSON.stringify(value)}\n`, 'utf8');
}

/** Read JSONL, ignoring blank lines and unparseable lines (resilient to manual edits). */
export function readJsonLines(path: string): unknown[] {
  const text = readTextFile(path);
  if (text === undefined) return [];
  const out: unknown[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '') continue;
    try {
      out.push(JSON.parse(trimmed) as unknown);
    } catch {
      // Skip corrupt rows instead of taking the whole domain down.
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* paths                                                               */
/* ------------------------------------------------------------------ */

export function ontologyDataRoot(dataDir: string): string {
  return join(dataDir, 'ontology');
}

export function domainDataDir(dataDir: string, domainId: string): string {
  return join(ontologyDataRoot(dataDir), 'domains', domainId);
}

export function versionDir(dataDir: string, domainId: string, version: number): string {
  return join(domainDataDir(dataDir, domainId), `v${version}`);
}

export function currentPointerPath(dataDir: string, domainId: string): string {
  return join(domainDataDir(dataDir, domainId), 'current.json');
}

export function instancesFilePath(dataDir: string, domainId: string): string {
  return join(ontologyDataRoot(dataDir), 'instances', `${domainId}.jsonl`);
}

/* ------------------------------------------------------------------ */
/* version store                                                       */
/* ------------------------------------------------------------------ */

export interface CurrentPointer {
  domain: string;
  version: number;
  publishedAt: string;
  /** Optional short hash of the published schema for drift detection. */
  schemaHash?: string;
}

export function readCurrentPointer(dataDir: string, domainId: string): CurrentPointer | undefined {
  const pointer = readJsonFile<CurrentPointer>(currentPointerPath(dataDir, domainId));
  if (!pointer || typeof pointer.version !== 'number' || !Number.isInteger(pointer.version) || pointer.version <= 0) {
    return undefined;
  }
  return pointer;
}

export function writeCurrentPointer(dataDir: string, pointer: CurrentPointer): void {
  atomicWriteFile(currentPointerPath(dataDir, pointer.domain), `${JSON.stringify(pointer, null, 2)}\n`);
}

/** Published versions present on disk, ascending. */
export function listVersionNumbers(dataDir: string, domainId: string): number[] {
  const dir = domainDataDir(dataDir, domainId);
  if (!isDirectory(dir)) return [];
  const versions: number[] = [];
  for (const entry of readdirSync(dir)) {
    const match = /^v(\d+)$/.exec(entry);
    if (match) {
      const version = Number(match[1]);
      if (Number.isInteger(version) && version > 0 && isDirectory(join(dir, entry))) versions.push(version);
    }
  }
  return versions.sort((a, b) => a - b);
}

/**
 * Atomically create `<domain>/v<N>/` with the published schema snapshot (and,
 * when publishing from disk, the original YAML sources plus the demo seed).
 */
export function writeVersionSnapshot(
  dataDir: string,
  domainId: string,
  version: number,
  schema: OntologySchemaBundle,
  sourceFiles: readonly { name: string; content: string }[] = [],
): void {
  const parent = domainDataDir(dataDir, domainId);
  const finalDir = versionDir(dataDir, domainId, version);
  ensureDir(parent);
  if (pathExists(finalDir)) {
    throw new Error(`Ontology version already exists: ${domainId} v${version}`);
  }
  const tmpDir = join(parent, `.tmp-v${version}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  try {
    ensureDir(tmpDir);
    const snapshot: OntologySchemaBundle = {
      ...schema,
      manifest: {
        ...schema.manifest,
        version,
        status: 'published',
        updatedAt: new Date().toISOString(),
      },
    };
    writeFileSync(join(tmpDir, 'schema.json'), `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
    for (const file of sourceFiles) {
      writeFileSync(join(tmpDir, file.name), file.content, 'utf8');
    }
    renameSync(tmpDir, finalDir);
  } catch (error) {
    rmSync(tmpDir, { recursive: true, force: true });
    throw error;
  }
}

/** Read a published schema snapshot; returns undefined when missing or invalid. */
export function readVersionSnapshot(dataDir: string, domainId: string, version: number): OntologySchemaBundle | undefined {
  const raw = readJsonFile<Record<string, unknown>>(join(versionDir(dataDir, domainId, version), 'schema.json'));
  if (!raw || typeof raw !== 'object') return undefined;
  return raw as unknown as OntologySchemaBundle;
}

export function nextVersionNumber(dataDir: string, domainId: string): number {
  const versions = listVersionNumbers(dataDir, domainId);
  return (versions.at(-1) ?? 0) + 1;
}
