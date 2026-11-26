/**
 * GitHub skill importer for Bot-scoped skill directories.
 *
 * A repository is not the unit: a skill is one directory containing SKILL.md
 * and optional references/assets/scripts. Preview fetches a pinned commit and
 * commit copies the directory into the Bot's private resource root.
 * @module @deepseek-ai/dsh-ea-host/skill-import
 */
import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, normalize, sep } from 'node:path'
import { load as parseYaml } from 'js-yaml'
import type { Bot, BotSkill, BotSkillFile } from '@ea/shared'
import type { EnterpriseStore } from '../store.ts'

const GITHUB_API = 'https://api.github.com'
const MAX_FILES = 80
const MAX_FILE_BYTES = 1_024 * 1_024
const MAX_TOTAL_BYTES = 4 * 1_024 * 1_024
const PREVIEW_TTL_MS = 10 * 60 * 1_000

export class SkillImportError extends Error {
  constructor(readonly code: string, message: string, readonly status = 400) {
    super(message)
  }
}

interface GithubRef {
  readonly repo: string
  readonly ref: string
  readonly path: string
  readonly kind: 'repo' | 'file' | 'directory'
  readonly url: string
}

interface GithubTreeEntry {
  readonly path: string
  readonly type: 'blob' | 'tree' | 'commit'
  readonly size?: number
}

interface PreviewFile {
  readonly path: string
  readonly size: number
  readonly bytes: Buffer
  readonly kind: BotSkillFile['kind']
}

interface Preview {
  readonly id: string
  readonly expiresAt: number
  readonly skill: Omit<BotSkill, 'id' | 'files' | 'resourceRoot' | 'source' | 'updatedAt'>
  readonly files: readonly { path: string; size: number; kind: BotSkillFile['kind'] }[]
  readonly contents: readonly PreviewFile[]
  readonly source: NonNullable<BotSkill['source']>
  readonly warnings: readonly string[]
}

/** Parsed GitHub URL accepted by the importer. */
export function parseGithubUrl(raw: string): GithubRef {
  let url: URL
  try { url = new URL(raw.trim()) } catch { throw new SkillImportError('INVALID_URL', '请输入有效的 GitHub HTTPS 链接') }
  if (url.protocol !== 'https:') throw new SkillImportError('INVALID_URL', '只支持 HTTPS 链接')
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  if (url.hostname === 'raw.githubusercontent.com') {
    if (parts.length < 4) throw new SkillImportError('INVALID_URL', 'raw.githubusercontent.com 链接缺少仓库、分支或路径')
    const [owner, repo, ref, ...rest] = parts
    return { repo: `${owner}/${repo}`, ref: ref!, path: rest.join('/'), kind: 'file', url: url.toString() }
  }
  if (url.hostname !== 'github.com' && url.hostname !== 'www.github.com') {
    throw new SkillImportError('INVALID_HOST', '只支持 github.com 或 raw.githubusercontent.com')
  }
  if (parts.length < 2) throw new SkillImportError('INVALID_URL', 'GitHub 仓库地址不完整')
  const [owner, repo, mode, ref, ...rest] = parts
  const base = { repo: `${owner}/${repo}`, url: url.toString() }
  if (mode === undefined) return { ...base, ref: 'HEAD', path: '', kind: 'repo' }
  if ((mode === 'blob' || mode === 'raw' || mode === 'tree') && ref !== undefined) {
    return { ...base, ref, path: rest.join('/'), kind: mode === 'tree' ? 'directory' : 'file' }
  }
  throw new SkillImportError('INVALID_URL', '请提供仓库、目录或 SKILL.md 链接')
}

function kindOf(path: string): BotSkillFile['kind'] {
  const ext = extname(path).toLowerCase()
  if (ext === '.md' || ext === '.mdx') return 'markdown'
  if (['.txt', '.json', '.yaml', '.yml', '.toml', '.py', '.js', '.ts', '.sh', '.sql', '.html', '.css'].includes(ext)) return 'text'
  return 'binary'
}

function sha256(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function safeName(value: unknown): string {
  const source = typeof value === 'string' ? value : ''
  const normalized = source.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  if (normalized !== '' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized)) return normalized
  throw new SkillImportError('INVALID_SKILL_NAME', `技能名称无法转换为 kebab-case：${source || '(空)'}`)
}

function splitFrontmatter(markdown: string): { frontmatter: Record<string, unknown>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(markdown)
  if (match === null) throw new SkillImportError('INVALID_SKILL', 'SKILL.md 缺少 YAML frontmatter')
  let frontmatter: unknown
  try {
    frontmatter = parseYaml(match[1] ?? '')
  } catch (error) {
    throw new SkillImportError('INVALID_SKILL', `SKILL.md frontmatter 解析失败：${error instanceof Error ? error.message : String(error)}`)
  }
  if (frontmatter === null || typeof frontmatter !== 'object' || Array.isArray(frontmatter)) {
    throw new SkillImportError('INVALID_SKILL', 'SKILL.md frontmatter 必须是对象')
  }
  return { frontmatter: frontmatter as Record<string, unknown>, body: markdown.slice(match[0].length).trim() }
}

function isExcluded(path: string): boolean {
  const top = path.split('/')[0] ?? ''
  return top === '.git' || top === '.github' || top === '.claude-plugin' || top === '.cursor-plugin'
    || top === 'node_modules' || top === '__pycache__' || top === '.DS_Store'
}

/** Repo-root skills sit beside distribution files; explicit skill dirs keep everything. */
function isRepoPackaging(path: string): boolean {
  const top = path.split('/')[0] ?? ''
  return ['README.md', 'CHANGELOG.md', 'AGENTS.md', 'LICENSE', 'package.json', 'agents', 'tests', 'evals', 'docs', 'website'].includes(top)
    || path === 'scripts/validate-package.py'
}

/** Import GitHub skill directories into Bot-private storage. */
export class SkillImportService {
  private readonly store: EnterpriseStore
  private readonly previews = new Map<string, Preview>()

  constructor(options: { store: EnterpriseStore }) {
    this.store = options.store
  }

  /**
   * Fetch and classify a GitHub skill directory.
   * @param rawUrl - GitHub repository, directory, or SKILL.md URL.
   * @returns a short-lived preview and its file manifest.
   */
  async preview(rawUrl: string): Promise<Omit<Preview, 'contents'>> {
    this.sweep()
    const ref = parseGithubUrl(rawUrl)
    const commit = await this.githubJson<{ sha: string }>(`/repos/${ref.repo}/commits/${encodeURIComponent(ref.ref)}`)
    const license = await this.license(ref.repo)
    const tree = await this.githubJson<{ tree: GithubTreeEntry[]; truncated: boolean }>(
      `/repos/${ref.repo}/git/trees/${commit.sha}?recursive=1`,
    )
    if (tree.truncated) throw new SkillImportError('TREE_TOO_LARGE', '仓库文件树过大，无法安全导入')
    const blobs = tree.tree.filter((entry): entry is GithubTreeEntry & { type: 'blob' } => entry.type === 'blob')
    const root = this.resolveRoot(ref, blobs)
    const files = await this.fetchFiles(ref.repo, commit.sha, root, blobs)
    const skillFile = files.find(file => file.path === 'SKILL.md')
    if (skillFile === undefined) throw new SkillImportError('SKILL_NOT_FOUND', '技能目录根没有 SKILL.md')
    const markdown = skillFile.bytes.toString('utf8')
    const { frontmatter, body } = splitFrontmatter(markdown)
    if (body === '') throw new SkillImportError('INVALID_SKILL', 'SKILL.md 正文为空')
    const description = typeof frontmatter.description === 'string' ? frontmatter.description.trim() : ''
    if (description === '') throw new SkillImportError('INVALID_SKILL', 'SKILL.md 缺少 description')
    const name = safeName(frontmatter.name)
    const warnings: string[] = []
    if (license === undefined) warnings.push('仓库没有检测到明确许可证，请确认内部使用权限')
    if (files.some(file => file.kind === 'binary')) warnings.push('技能包含二进制文件，已保存但不会在预览中展示')
    if (files.some(file => file.kind === 'text' && /(^|\/)(scripts?|bin)\//.test(file.path))) warnings.push('技能包含脚本文件，导入后不会自动执行')
    const now = Date.now()
    const preview: Preview = {
      id: `skillprev_${randomUUID().replaceAll('-', '')}`,
      expiresAt: now + PREVIEW_TTL_MS,
      skill: {
        name,
        description,
        content: body,
        enabled: false,
        modelInvocable: true,
        userInvocable: true,
      },
      files: files.map(file => ({ path: file.path, size: file.size, kind: file.kind })),
      contents: files,
      source: {
        kind: 'github',
        url: ref.url,
        repo: ref.repo,
        path: root === '' ? 'SKILL.md' : `${root}/SKILL.md`,
        ref: ref.ref,
        commit: commit.sha,
        ...(license === undefined ? {} : { license }),
        contentHash: sha256(markdown),
        importMode: ref.kind === 'file' ? 'file' : 'directory',
      },
      warnings,
    }
    this.previews.set(preview.id, preview)
    const { contents: _contents, ...response } = preview
    return response
  }

  /**
   * Read a local skill directory (or its SKILL.md) and create a preview.
   * @param inputPath - absolute path to a skill directory or SKILL.md.
   * @returns a short-lived preview and its file manifest.
   */
  async previewLocal(inputPath: string): Promise<Omit<Preview, 'contents'>> {
    this.sweep()
    const raw = inputPath.trim()
    if (raw === '') throw new SkillImportError('PATH_REQUIRED', '请输入本地技能路径')
    let resolved: string
    try {
      resolved = realpathSync(raw)
    } catch {
      throw new SkillImportError('PATH_NOT_FOUND', '本地路径不存在')
    }
    const stat = statSync(resolved)
    const fileInput = stat.isFile()
    if (fileInput && basename(resolved) !== 'SKILL.md') throw new SkillImportError('INVALID_SKILL', '文件路径必须是 SKILL.md')
    if (!stat.isFile() && !stat.isDirectory()) throw new SkillImportError('INVALID_PATH', '本地路径不是文件或目录')
    const root = fileInput ? dirname(resolved) : resolved
    const files = this.readLocalFiles(root)
    const skillFile = files.find(file => file.path === 'SKILL.md')
    if (skillFile === undefined) throw new SkillImportError('SKILL_NOT_FOUND', '本地目录根没有 SKILL.md')
    const markdown = skillFile.bytes.toString('utf8')
    const { frontmatter, body } = splitFrontmatter(markdown)
    if (body === '') throw new SkillImportError('INVALID_SKILL', 'SKILL.md 正文为空')
    const description = typeof frontmatter.description === 'string' ? frontmatter.description.trim() : ''
    if (description === '') throw new SkillImportError('INVALID_SKILL', 'SKILL.md 缺少 description')
    const name = safeName(frontmatter.name)
    const warnings: string[] = []
    if (files.some(file => file.kind === 'binary')) warnings.push('技能包含二进制文件，已保存但不会在预览中展示')
    if (files.some(file => file.kind === 'text' && /(^|\/)(scripts?|bin)\//.test(file.path))) warnings.push('技能包含脚本文件，导入后不会自动执行')
    const preview: Preview = {
      id: `skillprev_${randomUUID().replaceAll('-', '')}`,
      expiresAt: Date.now() + PREVIEW_TTL_MS,
      skill: { name, description, content: body, enabled: false, modelInvocable: true, userInvocable: true },
      files: files.map(file => ({ path: file.path, size: file.size, kind: file.kind })),
      contents: files,
      source: {
        kind: 'local',
        path: root,
        contentHash: sha256(markdown),
        importMode: fileInput ? 'file' : 'directory',
      },
      warnings,
    }
    this.previews.set(preview.id, preview)
    const { contents: _contents, ...response } = preview
    return response
  }

  private readLocalFiles(root: string): PreviewFile[] {
    const files: PreviewFile[] = []
    let total = 0
    const walk = (dir: string, prefix: string): void => {
      for (const name of readdirSync(dir).sort()) {
        const full = join(dir, name)
        const relative = prefix === '' ? name : `${prefix}/${name}`
        if (isExcluded(relative)) continue
        const stat = lstatSync(full)
        if (stat.isSymbolicLink()) continue
        if (stat.isDirectory()) {
          walk(full, relative)
          continue
        }
        if (!stat.isFile()) continue
        if (stat.size > MAX_FILE_BYTES) throw new SkillImportError('FILE_TOO_LARGE', `文件过大：${relative}`)
        total += stat.size
        if (total > MAX_TOTAL_BYTES) throw new SkillImportError('SKILL_TOO_LARGE', '技能目录总大小超过 4 MB')
        if (files.length >= MAX_FILES) throw new SkillImportError('TOO_MANY_FILES', `技能文件超过 ${MAX_FILES} 个，无法导入`)
        const bytes = readFileSync(full)
        files.push({ path: relative.split(sep).join('/'), size: bytes.byteLength, bytes, kind: kindOf(relative) })
      }
    }
    walk(root, '')
    if (files.length === 0) throw new SkillImportError('SKILL_NOT_FOUND', '技能目录为空')
    return files
  }

  /**
   * Copy a previewed skill into the Bot's private resource directory.
   * @param botId - target Bot.
   * @param previewId - preview returned by preview().
   * @returns the updated Bot.
   */
  commit(botId: string, previewId: string): Bot {
    this.sweep()
    const preview = this.previews.get(previewId)
    if (preview === undefined || preview.expiresAt < Date.now()) throw new SkillImportError('PREVIEW_EXPIRED', '预览已过期，请重新获取')
    const bot = this.store.getBot(botId)
    if (bot === undefined) throw new SkillImportError('BOT_NOT_FOUND', 'Bot 不存在', 404)
    if ((bot.skills ?? []).some(skill => skill.name === preview.skill.name)) {
      throw new SkillImportError('SKILL_EXISTS', `当前 Bot 已有技能：${preview.skill.name}`, 409)
    }
    const id = `skill_${randomUUID().replaceAll('-', '')}`
    const resourceRoot = join(this.store.paths.root, 'bot-skill-files', bot.id, id)
    mkdirSync(resourceRoot, { recursive: true })
    const files: BotSkillFile[] = []
    for (const file of preview.contents) {
      const safePath = normalize(file.path).replace(/^\.\.(?:\/|$)/, '')
      const destination = join(resourceRoot, safePath)
      if (!destination.startsWith(resourceRoot + sep)) throw new SkillImportError('INVALID_PATH', '技能文件路径非法')
      mkdirSync(dirname(destination), { recursive: true })
      writeFileSync(destination, file.bytes)
      files.push({ path: safePath, size: file.size, sha256: sha256(file.bytes), kind: file.kind })
    }
    const skill: BotSkill = {
      id,
      ...preview.skill,
      files,
      resourceRoot,
      source: preview.source,
      updatedAt: new Date().toISOString(),
    }
    const updated = this.store.updateBot(bot.id, { skills: [...(bot.skills ?? []), skill] })
    this.previews.delete(previewId)
    return updated ?? bot
  }

  private sweep(): void {
    const now = Date.now()
    for (const [id, preview] of this.previews) if (preview.expiresAt < now) this.previews.delete(id)
  }

  private resolveRoot(ref: GithubRef, blobs: readonly { path: string }[]): string {
    if (ref.kind === 'repo') {
      const skills = blobs.filter(blob => blob.path === 'SKILL.md' || blob.path.endsWith('/SKILL.md'))
      if (skills.length === 0) throw new SkillImportError('SKILL_NOT_FOUND', '仓库中没有找到 SKILL.md')
      if (skills.length > 1) {
        throw new SkillImportError('MULTIPLE_SKILLS', `仓库中发现多个技能，请提供具体目录链接：${skills.slice(0, 5).map(item => item.path).join('、')}`)
      }
      return dirname(skills[0]!.path) === '.' ? '' : dirname(skills[0]!.path)
    }
    const requested = ref.kind === 'file' ? dirname(ref.path) : ref.path
    const normalized = requested === '.' ? '' : requested.replace(/^\/+|\/+$/g, '')
    if (blobs.some(blob => blob.path === (normalized === '' ? 'SKILL.md' : `${normalized}/SKILL.md`))) return normalized
    const nested = blobs.filter(blob => blob.path.startsWith(normalized === '' ? '' : `${normalized}/`) && blob.path.endsWith('/SKILL.md'))
    if (nested.length === 1) return dirname(nested[0]!.path)
    if (nested.length > 1) throw new SkillImportError('MULTIPLE_SKILLS', '该目录下发现多个技能，请提供具体技能目录链接')
    throw new SkillImportError('SKILL_NOT_FOUND', '目录中没有找到 SKILL.md')
  }

  private async fetchFiles(repo: string, commit: string, root: string, blobs: readonly { path: string; size?: number }[]): Promise<PreviewFile[]> {
    const prefix = root === '' ? '' : `${root}/`
    const candidates = blobs.filter((blob) => {
      if (!blob.path.startsWith(prefix)) return false
      const relativePath = blob.path.slice(prefix.length)
      if (isExcluded(relativePath)) return false
      return root !== '' || !isRepoPackaging(relativePath)
    })
    if (candidates.length === 0) throw new SkillImportError('SKILL_NOT_FOUND', '技能目录为空')
    if (candidates.length > MAX_FILES) throw new SkillImportError('TOO_MANY_FILES', `技能文件超过 ${MAX_FILES} 个，无法导入`)
    let total = 0
    const files: PreviewFile[] = []
    for (const blob of candidates) {
      if ((blob.size ?? 0) > MAX_FILE_BYTES) throw new SkillImportError('FILE_TOO_LARGE', `文件过大：${blob.path}`)
      total += blob.size ?? 0
      if (total > MAX_TOTAL_BYTES) throw new SkillImportError('SKILL_TOO_LARGE', '技能目录总大小超过 4 MB')
      const response = await fetch(`https://raw.githubusercontent.com/${repo}/${commit}/${blob.path.split('/').map(encodeURIComponent).join('/')}`, {
        headers: { 'user-agent': 'ea-skill-import', accept: 'text/plain, application/octet-stream' },
        signal: AbortSignal.timeout(20_000),
      })
      if (!response.ok) throw new SkillImportError('FETCH_FAILED', `无法下载 ${blob.path}（HTTP ${response.status}）`)
      const bytes = Buffer.from(await response.arrayBuffer())
      if (bytes.byteLength > MAX_FILE_BYTES) throw new SkillImportError('FILE_TOO_LARGE', `文件过大：${blob.path}`)
      const relativePath = blob.path.slice(prefix.length)
      files.push({ path: relativePath, size: bytes.byteLength, bytes, kind: kindOf(relativePath) })
    }
    return files
  }

  private async license(repo: string): Promise<string | undefined> {
    try {
      const result = await this.githubJson<{ license?: { spdx_id?: string; name?: string } }>(`/repos/${repo}/license`)
      return result.license?.spdx_id ?? result.license?.name
    } catch {
      return undefined
    }
  }

  private async githubJson<T>(path: string): Promise<T> {
    const response = await fetch(`${GITHUB_API}${path}`, {
      headers: { 'user-agent': 'ea-skill-import', accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) throw new SkillImportError('GITHUB_FAILED', `GitHub 请求失败（HTTP ${response.status}）`)
    return await response.json() as T
  }
}
