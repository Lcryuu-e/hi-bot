/**
 * Per-Bot cross-session memory.
 *
 * Each Bot owns a memory folder under its workspace:
 * - `profile.md`: durable facts and rules, injected into every Session of the Bot;
 * - `logs/YYYY-MM.md`: dated episodic notes, never injected, read on demand;
 * - `scratch.md`: short-lived notes, injected only while fresh (`scratchTtlMs`).
 *
 * Writes are serialized per Bot and published atomically, so two Sessions of the
 * same Bot cannot lose an update. The injected text is deterministic for the same
 * files, which keeps the model request prefix (and its KV cache) stable.
 * @module @deepseek-ai/dsh-ea-host/bot-memory
 */
import { createHash } from 'node:crypto'
import {
  existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { appendPluginRecord } from '@deepseek-ai/dsh-session'
import type { Session } from '@deepseek-ai/dsh-session'

/** Memory layer a caller reads or writes. */
export type BotMemoryLayer = 'profile' | 'logs' | 'scratch'

/** Default durable-profile budget. */
const DEFAULT_PROFILE_MAX = 8 * 1024
/** Default scratch budget. */
const DEFAULT_SCRATCH_MAX = 2 * 1024
/** Default single-log-file budget before rolling to a sibling file. */
const DEFAULT_LOG_MAX = 256 * 1024
/** Default scratch lifetime. */
const DEFAULT_SCRATCH_TTL = 2 * 60 * 60 * 1000

/** Resolve a fixed or workspace-default limit at use time. */
function resolveLimit(value: number | (() => number) | undefined, fallback: number): () => number {
  if (typeof value === 'function') return value
  const fixed = value ?? fallback
  return () => fixed
}

/** Failure with a stable code the tool layer can return. */
export class BotMemoryError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'BotMemoryError'
  }
}

/** One read/write result for a layer. */
export interface BotMemoryWriteResult {
  readonly layer: BotMemoryLayer
  readonly file: string
  readonly bytes: number
  readonly version: number
}

/** Overview of one Bot's memory. */
export interface BotMemorySnapshot {
  readonly version: number
  readonly profile: string
  readonly scratch: string
  readonly scratchUpdatedAt?: string
  readonly files: readonly string[]
}

/** One search hit. */
export interface BotMemoryHit {
  readonly file: string
  readonly line: number
  readonly text: string
  readonly before: readonly string[]
  readonly after: readonly string[]
}

/** Options for the service. */
export interface BotMemoryOptions {
  /** Root that holds one directory per Bot (the EA bot workspaces root). */
  botsDir: string
  profileMaxBytes?: number | (() => number)
  scratchMaxBytes?: number | (() => number)
  logMaxBytes?: number | (() => number)
  scratchTtlMs?: number | (() => number)
  now?: () => number
  log?: (...args: unknown[]) => void
}

/** Persisted bookkeeping for one Bot. */
interface MemoryState {
  version: number
  updatedAt?: string
  /** Scratch write instant; mtime covers manual edits of scratch.md. */
  scratchAt?: string
}

/** Injected memory snapshot recorded on the Session for reconstruction. */
export interface EaBotMemoryInjection {
  readonly hash: string
  readonly version: number
  readonly text: string
}

/** Record name under the plugin namespace. */
export const BOT_MEMORY_RECORD = 'plugin:ea/bot-memory' as const

declare module '@deepseek-ai/dsh-session' {
  interface PluginRecordMap {
    /** The exact memory text injected into one Bot Session. */
    'plugin:ea/bot-memory': EaBotMemoryInjection
  }
}

/** The part of a Session a memory record write needs. */
export interface MemorySession {
  append?: (type: string, data: unknown) => unknown
}

/**
 * Append the injected memory snapshot to a Session.
 * @param session - Session that received the memory section.
 * @param payload - hash, version, and exact injected text.
 * @returns the committed record's sequence number, or undefined.
 */
export function appendBotMemoryRecord(session: MemorySession, payload: EaBotMemoryInjection): number | undefined {
  if (session.append === undefined) return undefined
  return appendPluginRecord(session as unknown as Session, BOT_MEMORY_RECORD, payload)
}

/**
 * File-backed memory for every Bot.
 */
export class BotMemoryService {
  private readonly botsDir: string
  private readonly profileMax: () => number
  private readonly scratchMax: () => number
  private readonly logMax: () => number
  private readonly scratchTtl: () => number
  private readonly now: () => number
  private readonly log: (...args: unknown[]) => void
  private readonly queues = new Map<string, Promise<unknown>>()

  constructor(options: BotMemoryOptions) {
    this.botsDir = options.botsDir
    this.profileMax = resolveLimit(options.profileMaxBytes, DEFAULT_PROFILE_MAX)
    this.scratchMax = resolveLimit(options.scratchMaxBytes, DEFAULT_SCRATCH_MAX)
    this.logMax = resolveLimit(options.logMaxBytes, DEFAULT_LOG_MAX)
    this.scratchTtl = resolveLimit(options.scratchTtlMs, DEFAULT_SCRATCH_TTL)
    this.now = options.now ?? (() => Date.now())
    this.log = options.log ?? (() => {})
  }

  /**
   * Memory folder for one Bot.
   * @param botId - Bot identity.
   * @returns the absolute memory directory.
   */
  memoryDir(botId: string): string {
    if (!/^[A-Za-z0-9_-]+$/.test(botId)) {
      throw new BotMemoryError('E_BOT_ID', `非法 Bot ID：${botId}`)
    }
    return join(this.botsDir, botId, 'memory')
  }

  /**
   * Read the overview: profile, scratch, and log file names.
   * @param botId - Bot identity.
   * @returns current memory snapshot.
   */
  snapshot(botId: string): BotMemorySnapshot {
    const dir = this.ensureDir(botId)
    const state = this.readState(botId)
    const scratchPath = join(dir, 'scratch.md')
    return {
      version: state.version,
      profile: this.readText(join(dir, 'profile.md')),
      scratch: this.readText(scratchPath),
      ...(() => {
        const mtime = existsSync(scratchPath) ? new Date(statSync(scratchPath).mtimeMs).toISOString() : undefined
        const updatedAt = state.scratchAt === undefined
          ? mtime
          : mtime === undefined ? state.scratchAt : state.scratchAt > mtime ? state.scratchAt : mtime
        return updatedAt === undefined ? {} : { scratchUpdatedAt: updatedAt }
      })(),
      files: this.logFiles(botId),
    }
  }

  /**
   * Read one log file.
   * @param botId - Bot identity.
   * @param file - log file name; the newest log when omitted.
   * @returns the file name and content.
   */
  readLog(botId: string, file?: string): { file: string; content: string } {
    const files = this.logFiles(botId)
    const name = file ?? files.at(-1)
    if (name === undefined) return { file: '', content: '' }
    if (!files.includes(name)) throw new BotMemoryError('E_LOG_NOT_FOUND', `找不到日志文件：${name}`)
    return { file: name, content: this.readText(join(this.memoryDir(botId), 'logs', name)) }
  }

  /**
   * Read profile or scratch text.
   * @param botId - Bot identity.
   * @param layer - profile or scratch.
   * @returns layer text.
   */
  read(botId: string, layer: 'profile' | 'scratch'): string {
    return this.readText(join(this.memoryDir(botId), `${layer}.md`))
  }

  /**
   * Append or replace one layer. Writes are serialized per Bot.
   * @param botId - Bot identity.
   * @param input - layer, content, mode, and optional version guard.
   * @returns the file, new version, and size.
   */
  async write(botId: string, input: {
    layer: BotMemoryLayer
    content: string
    mode?: 'append' | 'replace'
    ifVersion?: number
    file?: string
  }): Promise<BotMemoryWriteResult> {
    return this.enqueue(botId, async () => this.writeNow(botId, input))
  }

  /**
   * Search profile, scratch, and every log line.
   * @param botId - Bot identity.
   * @param query - case-insensitive substring.
   * @param options - hit limit and context lines.
   * @returns matching lines with context.
   */
  search(botId: string, query: string, options: { limit?: number; context?: number } = {}): BotMemoryHit[] {
    const needle = query.trim().toLowerCase()
    if (needle === '') return []
    const limit = Math.max(1, Math.min(200, options.limit ?? 20))
    const context = Math.max(0, Math.min(5, options.context ?? 1))
    const dir = this.ensureDir(botId)
    const sources: Array<{ file: string; lines: string[] }> = [
      { file: 'profile.md', lines: this.readText(join(dir, 'profile.md')).split('\n') },
      { file: 'scratch.md', lines: this.readText(join(dir, 'scratch.md')).split('\n') },
      ...this.logFiles(botId).map(file => ({
        file: `logs/${file}`,
        lines: this.readText(join(dir, 'logs', file)).split('\n'),
      })),
    ]
    const hits: BotMemoryHit[] = []
    for (const source of sources) {
      for (let index = 0; index < source.lines.length; index += 1) {
        const line = source.lines[index] ?? ''
        if (!line.toLowerCase().includes(needle)) continue
        hits.push({
          file: source.file,
          line: index + 1,
          text: line,
          before: source.lines.slice(Math.max(0, index - context), index),
          after: source.lines.slice(index + 1, index + 1 + context),
        })
        if (hits.length >= limit) return hits
      }
    }
    return hits
  }

  /**
   * Build the system-prompt section and its reconstruction record.
   * The text is deterministic for the same files so a Session's request prefix
   * stays stable; only profile, scratch freshness, or the Bot name change it.
   * @param botId - Bot identity.
   * @param botName - display name used in the heading.
   * @returns injected text and its hash, or undefined without any memory.
   */
  injection(botId: string, botName: string): { text: string; hash: string; version: number } | undefined {
    const snapshot = this.snapshot(botId)
    const scratchFresh = snapshot.scratch.trim() !== ''
      && snapshot.scratchUpdatedAt !== undefined
      && this.now() - Date.parse(snapshot.scratchUpdatedAt) <= this.scratchTtl()
    const profile = snapshot.profile.trim()
    if (profile === '' && !scratchFresh) return undefined
    const lines = [
      `## 你的长期记忆（${botName}）`,
      profile === '' ? '（profile 尚未写入）' : this.truncate(profile, this.profileMax()),
      '',
      '### 历史日志',
      '按日期存放在 memory/logs/，需要回忆过去细节时用 bot_memory_search 检索；不要把整段日志粘回对话。',
      '### 写入规则',
      '任务结束追加一条带日期的日志；只有长期有效的规则或状态变化才更新 profile；临时信息写 scratch（2 小时内有效）。',
    ]
    if (scratchFresh) {
      lines.push('', '### 临时便签', this.truncate(snapshot.scratch.trim(), this.scratchMax()))
    }
    const text = lines.join('\n')
    const hash = createHash('sha256').update(text).digest('hex')
    return { text, hash, version: snapshot.version }
  }

  private enqueue<T>(botId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(botId) ?? Promise.resolve()
    const next = previous.catch(() => undefined).then(task)
    // Track a settled twin for the queue: the caller owns `next`'s rejection,
    // and an unobserved `finally` chain would surface it as unhandled.
    const settled = next.then(() => undefined, () => undefined)
    this.queues.set(botId, settled)
    void settled.then(() => {
      if (this.queues.get(botId) === settled) this.queues.delete(botId)
    })
    return next
  }

  private async writeNow(botId: string, input: {
    layer: BotMemoryLayer
    content: string
    mode?: 'append' | 'replace'
    ifVersion?: number
    file?: string
  }): Promise<BotMemoryWriteResult> {
    const content = input.content.trim()
    if (content === '') throw new BotMemoryError('E_EMPTY', '记忆内容不能为空。')
    const dir = this.ensureDir(botId)
    const state = this.readState(botId)
    if (input.ifVersion !== undefined && input.ifVersion !== state.version) {
      this.log('bot memory version conflict', botId, input.ifVersion, state.version)
      throw new BotMemoryError('E_VERSION', `记忆已被其他会话更新（当前版本 ${state.version}），请重新读取后再写。`)
    }
    const mode = input.mode ?? (input.layer === 'logs' ? 'append' : 'replace')
    if (input.layer === 'logs') {
      const file = this.targetLogFile(botId, Buffer.byteLength(content, 'utf8'), input.file)
      const path = join(dir, 'logs', file)
      this.writeAtomic(path, this.appendText(path, content))
      return this.finishWrite(botId, state, 'logs', `logs/${file}`, path)
    }
    const path = join(dir, `${input.layer}.md`)
    const max = input.layer === 'profile' ? this.profileMax() : this.scratchMax()
    const next = mode === 'append' ? this.appendText(path, content) : content
    const bytes = Buffer.byteLength(next, 'utf8')
    if (bytes > max) {
      throw new BotMemoryError('E_FULL', `${input.layer} 超出 ${max} 字节上限（当前 ${bytes}）。请用 replace 精简后重试。`)
    }
    this.writeAtomic(path, next)
    return this.finishWrite(botId, state, input.layer, `${input.layer}.md`, path)
  }

  private finishWrite(botId: string, state: MemoryState, layer: BotMemoryLayer, file: string, path: string): BotMemoryWriteResult {
    const version = state.version + 1
    const at = new Date(this.now()).toISOString()
    this.writeState(botId, {
      version,
      updatedAt: at,
      ...(state.scratchAt === undefined ? {} : { scratchAt: state.scratchAt }),
      ...(layer === 'scratch' ? { scratchAt: at } : {}),
    })
    return { layer, file, version, bytes: Buffer.byteLength(this.readText(path), 'utf8') }
  }

  private targetLogFile(botId: string, incomingBytes: number, requested?: string): string {
    if (requested !== undefined) {
      if (!/^[A-Za-z0-9._-]+\.md$/.test(requested)) {
        throw new BotMemoryError('E_LOG_NAME', `非法日志文件名：${requested}`)
      }
      return requested
    }
    const month = new Date(this.now()).toISOString().slice(0, 7)
    const dir = join(this.memoryDir(botId), 'logs')
    mkdirSync(dir, { recursive: true })
    let index = 0
    for (;;) {
      const name = index === 0 ? `${month}.md` : `${month}-${index + 1}.md`
      const path = join(dir, name)
      const size = existsSync(path) ? statSync(path).size : 0
      if (size + incomingBytes <= this.logMax()) return name
      index += 1
    }
  }

  private appendText(path: string, content: string): string {
    const current = this.readText(path).replace(/\s+$/, '')
    if (current === '') return content
    return `${current}\n\n${content}`
  }

  private truncate(text: string, max: number): string {
    const bytes = Buffer.byteLength(text, 'utf8')
    if (bytes <= max) return text
    const buffer = Buffer.from(text, 'utf8').subarray(0, Math.max(0, max - 16)).toString('utf8')
    return `${buffer}\n…（已截断）`
  }

  /**
   * Log file names in chronological order.
   * @param botId - Bot identity.
   * @returns file names under memory/logs.
   */
  logFiles(botId: string): string[] {
    const dir = join(this.memoryDir(botId), 'logs')
    if (!existsSync(dir)) return []
    return readdirSync(dir).filter(file => file.endsWith('.md')).sort()
  }

  private ensureDir(botId: string): string {
    const dir = this.memoryDir(botId)
    mkdirSync(join(dir, 'logs'), { recursive: true })
    if (!existsSync(join(dir, 'profile.md'))) writeFileSync(join(dir, 'profile.md'), '', 'utf8')
    if (!existsSync(join(dir, 'scratch.md'))) writeFileSync(join(dir, 'scratch.md'), '', 'utf8')
    return dir
  }

  private readState(botId: string): MemoryState {
    const path = join(this.memoryDir(botId), 'state.json')
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<MemoryState>
      return {
        version: typeof parsed.version === 'number' ? parsed.version : 0,
        ...(typeof parsed.updatedAt === 'string' ? { updatedAt: parsed.updatedAt } : {}),
        ...(typeof parsed.scratchAt === 'string' ? { scratchAt: parsed.scratchAt } : {}),
      }
    } catch {
      return { version: 0 }
    }
  }

  private writeState(botId: string, state: MemoryState): void {
    this.writeAtomic(join(this.memoryDir(botId), 'state.json'), JSON.stringify(state, null, 2))
  }

  private readText(path: string): string {
    try {
      return readFileSync(path, 'utf8')
    } catch {
      return ''
    }
  }

  private writeAtomic(path: string, content: string): void {
    const tmp = `${path}.${process.pid}.${Date.now()}.tmp`
    writeFileSync(tmp, content, 'utf8')
    renameSync(tmp, path)
  }
}
