/**
 * Self-contained YAML subset reader for the ontology domain files.
 *
 * The repo intentionally does not depend on an external YAML package (the
 * enterprise build inlines every import into the host bundle, and yaml is not
 * installed), so the ontology loader ships this deliberately small parser.
 *
 * Supported subset:
 * - block mappings and block sequences, nested by indentation (spaces only)
 * - plain / single-quoted / double-quoted scalars
 * - JSON-compatible flow collections (`[a, b]`, `{a: 1}`) — keys and strings
 *   inside flow collections must be double-quoted JSON strings
 * - numbers, booleans, null
 * - own-line comments and `---` / `...` document markers
 *
 * Not supported: anchors/aliases, tags, multi-document streams, block scalars
 * (`|`, `>`), flow collections with YAML-only syntax (unquoted strings inside
 * `[...]` / `{...}`), trailing `#` comments. Unsupported constructs fail loudly
 * with a line number so a malformed domain never silently loads.
 */

export class YamlParseError extends Error {
  readonly line: number;

  constructor(message: string, line: number) {
    super(`YAML line ${line}: ${message}`);
    this.name = 'YamlParseError';
    this.line = line;
  }
}

interface SourceLine {
  /** Indentation column (spaces only). */
  indent: number;
  /** Trimmed-right line content without indentation. */
  content: string;
  /** 1-based source line number for error messages. */
  lineNo: number;
}

const NUMBER_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const PLAIN_KEY_RE = /^[A-Za-z0-9_.-]+$/;

function preprocess(text: string): SourceLine[] {
  const out: SourceLine[] = [];
  const rawLines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (let i = 0; i < rawLines.length; i += 1) {
    const raw = rawLines[i] ?? '';
    if (/^[ \t]*$/.test(raw)) continue;
    const trimmed = raw.trimStart();
    if (trimmed.startsWith('#')) continue;
    if (/^(?:---|\.\.\.)(?:[ \t]+#.*)?$/.test(trimmed)) continue;
    const indentText = /^[ \t]*/.exec(raw)?.[0] ?? '';
    if (indentText.includes('\t')) {
      throw new YamlParseError('indentation must use spaces, not tabs', i + 1);
    }
    out.push({ indent: indentText.length, content: raw.slice(indentText.length).trimEnd(), lineNo: i + 1 });
  }
  return out;
}

/** Read a quoted scalar starting at `start`; returns the decoded string and the index after it. */
function readQuoted(text: string, start: number): { value: string; next: number } | undefined {
  const quote = text[start];
  if (quote !== '"' && quote !== "'") return undefined;
  let i = start + 1;
  let raw = '';
  while (i < text.length) {
    const ch = text[i] ?? '';
    if (quote === '"' && ch === '\\') {
      const next = text[i + 1];
      if (next === undefined) return undefined;
      raw += ch + next;
      i += 2;
      continue;
    }
    if (ch === quote) {
      if (quote === "'" && text[i + 1] === "'") {
        raw += "''";
        i += 2;
        continue;
      }
      if (quote === '"') {
        try {
          return { value: JSON.parse(`"${raw}"`) as string, next: i + 1 };
        } catch {
          return undefined;
        }
      }
      return { value: raw.replace(/''/g, "'"), next: i + 1 };
    }
    raw += ch;
    i += 1;
  }
  return undefined;
}

/** Split `key: rest` at the first structural colon; returns undefined for non-mapping lines. */
function splitMappingEntry(content: string): { key: string; rest: string } | undefined {
  if (content.startsWith('"') || content.startsWith("'")) {
    const quoted = readQuoted(content, 0);
    if (!quoted) return undefined;
    let i = quoted.next;
    while (content[i] === ' ' || content[i] === '\t') i += 1;
    if (content[i] !== ':') return undefined;
    const after = content.slice(i + 1);
    if (after !== '' && !/^[ \t]/.test(after)) return undefined;
    return { key: quoted.value, rest: after.trim() };
  }
  for (let i = 0; i < content.length; i += 1) {
    if (content[i] !== ':') continue;
    const after = content.slice(i + 1);
    if (after === '' || /^[ \t]/.test(after)) {
      const key = content.slice(0, i).trim();
      if (!PLAIN_KEY_RE.test(key)) return undefined;
      return { key, rest: after.trim() };
    }
  }
  return undefined;
}

function isSequenceItem(content: string): boolean {
  return content === '-' || content.startsWith('- ');
}

function isNodeStart(content: string): boolean {
  return isSequenceItem(content) || splitMappingEntry(content) !== undefined;
}

/** Parse a scalar or a JSON-compatible flow collection. */
function parseScalarFlow(text: string, lineNo: number): unknown {
  if (text === '') return null;
  if (text.startsWith('|') || text.startsWith('>')) {
    throw new YamlParseError('block scalars (| and >) are not supported', lineNo);
  }
  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      return JSON.parse(text) as unknown;
    } catch (error) {
      throw new YamlParseError(
        `invalid flow collection (use JSON syntax with double-quoted strings): ${error instanceof Error ? error.message : String(error)}`,
        lineNo,
      );
    }
  }
  if (text.startsWith('"') || text.startsWith("'")) {
    const quoted = readQuoted(text, 0);
    if (!quoted || quoted.next !== text.length) {
      throw new YamlParseError(`unterminated or trailing content after quoted scalar: ${text}`, lineNo);
    }
    return quoted.value;
  }
  if (text === 'null' || text === 'Null' || text === 'NULL' || text === '~') return null;
  if (/^(?:true|True|TRUE)$/.test(text)) return true;
  if (/^(?:false|False|FALSE)$/.test(text)) return false;
  if (NUMBER_RE.test(text)) return Number(text);
  return text;
}

interface ParseResult {
  value: unknown;
  next: number;
}

function parseMapping(lines: SourceLine[], start: number, indent: number): ParseResult {
  const result: Record<string, unknown> = {};
  let index = start;
  while (index < lines.length) {
    const line = lines[index];
    if (!line) break;
    if (line.indent < indent) break;
    if (line.indent > indent) {
      throw new YamlParseError('unexpected indentation (mapping entry expected)', line.lineNo);
    }
    if (isSequenceItem(line.content)) {
      throw new YamlParseError('sequence item is not allowed here; expected a mapping entry', line.lineNo);
    }
    const entry = splitMappingEntry(line.content);
    if (!entry) {
      throw new YamlParseError(`expected a "key: value" mapping entry, got ${JSON.stringify(line.content)}`, line.lineNo);
    }
    if (Object.prototype.hasOwnProperty.call(result, entry.key)) {
      throw new YamlParseError(`duplicate key ${JSON.stringify(entry.key)}`, line.lineNo);
    }
    if (entry.rest !== '') {
      result[entry.key] = parseScalarFlow(entry.rest, line.lineNo);
      index += 1;
      const nextLine = lines[index];
      if (nextLine && nextLine.indent > indent) {
        throw new YamlParseError('unexpected nested content after an inline scalar value', nextLine.lineNo);
      }
      continue;
    }
    const nextLine = lines[index + 1];
    if (nextLine && nextLine.indent > indent) {
      const child = parseNode(lines, index + 1, nextLine.indent);
      result[entry.key] = child.value;
      index = child.next;
      continue;
    }
    result[entry.key] = null;
    index += 1;
  }
  return { value: result, next: index };
}

function parseSequence(lines: SourceLine[], start: number, indent: number): ParseResult {
  const result: unknown[] = [];
  let index = start;
  while (index < lines.length) {
    const line = lines[index];
    if (!line) break;
    if (line.indent !== indent) break;
    if (!isSequenceItem(line.content)) {
      throw new YamlParseError('mapping entry is not allowed here; expected a sequence item', line.lineNo);
    }
    const itemText = line.content === '-' ? '' : line.content.slice(2).trimStart();
    if (itemText === '') {
      const nextLine = lines[index + 1];
      if (nextLine && nextLine.indent > indent) {
        const child = parseNode(lines, index + 1, nextLine.indent);
        result.push(child.value);
        index = child.next;
        continue;
      }
      result.push(null);
      index += 1;
      continue;
    }
    if (isNodeStart(itemText)) {
      // Re-read the item content as a node at its own column, so `- key: value`
      // continues as a mapping whose sibling keys are aligned under `key`.
      const itemIndent = line.indent + (line.content.length - itemText.length);
      const cloned = lines.slice();
      cloned[index] = { indent: itemIndent, content: itemText, lineNo: line.lineNo };
      const child = parseNode(cloned, index, itemIndent);
      result.push(child.value);
      index = child.next;
      continue;
    }
    result.push(parseScalarFlow(itemText, line.lineNo));
    index += 1;
    const nextLine = lines[index];
    if (nextLine && nextLine.indent > indent) {
      throw new YamlParseError('unexpected nested content after a scalar sequence item', nextLine.lineNo);
    }
  }
  return { value: result, next: index };
}

function parseNode(lines: SourceLine[], start: number, indent: number): ParseResult {
  const line = lines[start];
  if (!line) throw new YamlParseError('unexpected end of document', 0);
  if (line.indent !== indent) {
    throw new YamlParseError(`unexpected indentation ${line.indent} (expected ${indent})`, line.lineNo);
  }
  if (isSequenceItem(line.content)) return parseSequence(lines, start, indent);
  if (splitMappingEntry(line.content) !== undefined) return parseMapping(lines, start, indent);
  const value = parseScalarFlow(line.content, line.lineNo);
  return { value, next: start + 1 };
}

/** Parse a YAML document into plain JSON-compatible values. */
export function parseYaml(text: string): unknown {
  const lines = preprocess(text);
  const first = lines[0];
  if (!first) return null;
  const parsed = parseNode(lines, 0, first.indent);
  if (parsed.next < lines.length) {
    const remaining = lines[parsed.next];
    throw new YamlParseError('unexpected content after the document root', remaining?.lineNo ?? 0);
  }
  return parsed.value;
}

/** Parse a YAML file that must resolve to a mapping. */
export function parseYamlMapping(text: string, label: string): Record<string, unknown> {
  const value = parseYaml(text);
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new YamlParseError(`${label} must be a YAML mapping at the top level`, 0);
  }
  return value as Record<string, unknown>;
}
