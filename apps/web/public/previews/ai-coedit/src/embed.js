/** Production-mode bridge between the embedded co-creation page and the EA Host. */
import { BOTS, PROJECT } from './data.js'
import { hibotLogo } from './icons.js'
import { botAvatar, escapeHtml } from './utils.js'

const query = new URLSearchParams(window.location.search)

/** True when the page is opened as the in-app document co-creation surface. */
export const EMBED = query.get('embed') === '1'
/** Absolute host path of the document being co-created. */
export const EMBED_PATH = query.get('path') ?? ''
/** DSH/EA session that owns the preview tab. */
export const EMBED_SESSION_ID = query.get('sessionId') ?? ''

const API_BASE = '/enterprise/api'

/** Structured failure reported by the document bridge. */
export class EmbedError extends Error {
  constructor(message, code = 'EMBED_ERROR', status = 400) {
    super(message)
    this.name = 'EmbedError'
    this.code = code
    this.status = status
  }
}

/**
 * Tell the host React overlay which lifecycle transition happened.
 * @param {string} type
 * @param {Record<string, unknown>} [detail]
 */
export function notifyParent(type, detail = {}) {
  if (window.parent === window) return
  window.parent.postMessage({ source: 'ea-doc-coedit', type, ...detail }, window.location.origin)
}

function requestErrorMessage(error) {
  if (error instanceof EmbedError) return error.message
  if (error instanceof Error && error.name === 'AbortError') return '请求超时，请稍后重试。'
  return '无法连接到 Hi Bot Host，请稍后重试。'
}

async function request(path, options = {}, timeoutMs = 60_000) {
  const callerSignal = options.signal
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const abort = () => controller.abort()
  callerSignal?.addEventListener('abort', abort, { once: true })
  try {
    const headers = { ...(options.body === undefined ? {} : { 'content-type': 'application/json' }), ...(options.headers ?? {}) }
    const response = await fetch(API_BASE + path, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...options,
      headers,
      signal: controller.signal,
    })
    const text = await response.text()
    let data = {}
    if (text.trim() !== '') {
      try {
        data = JSON.parse(text)
      } catch {
        data = {}
      }
    }
    if (!response.ok) {
      throw new EmbedError(
        typeof data.message === 'string' && data.message !== '' ? data.message : 'Host 请求失败。',
        typeof data.code === 'string' ? data.code : 'HOST_ERROR',
        response.status,
      )
    }
    return data
  } catch (error) {
    if (error instanceof EmbedError) throw error
    if (timedOut) throw new EmbedError('请求超时，请稍后重试。', 'TIMEOUT', 504)
    if (callerSignal?.aborted) throw new EmbedError('AI 任务已取消。', 'ABORTED', 499)
    throw new EmbedError(requestErrorMessage(error), 'NETWORK', 502)
  } finally {
    clearTimeout(timer)
    callerSignal?.removeEventListener('abort', abort)
  }
}

function setupShell(inner) {
  const app = document.getElementById('app')
  if (!app) return null
  app.innerHTML = '<div class="setup-screen"><section class="setup-card">' +
    '<div class="setup-brand">' +
    '<span class="setup-brand-mark">' + hibotLogo(28) + '</span>' +
    '<span class="setup-brand-name">Hi Bot</span><span class="setup-brand-sep"></span><span class="setup-brand-mode">AI 共创</span>' +
    '</div>' + inner + '</section></div>'
  return app
}

/**
 * Render a fatal bridge error with an escape hatch back to the document.
 * @param {unknown} error
 */
export function showEmbedError(error) {
  const message = requestErrorMessage(error)
  const app = setupShell(
    '<div class="setup-error-mark">!</div>' +
    '<h1 class="setup-title">无法打开 AI 共创</h1>' +
    '<p class="setup-subtitle">' + escapeHtml(message) + '</p>' +
    '<div class="setup-actions"><button class="setup-button" type="button" data-embed-close>关闭</button></div>',
  )
  app?.querySelector('[data-embed-close]')?.addEventListener('click', () => {
    notifyParent('closed')
  })
}

function setupContext(loaded) {
  const bits = []
  if (loaded.projectName) bits.push('项目 · ' + loaded.projectName)
  if (loaded.taskTitle) bits.push('任务 · ' + loaded.taskTitle)
  return bits.length === 0 ? '' : '<div class="setup-context">' + bits.map(bit => '<span>' + escapeHtml(bit) + '</span>').join('') + '</div>'
}

function botColor(bot) {
  const color = typeof bot.avatarColor === 'string' && /^#[0-9a-f]{6}$/i.test(bot.avatarColor) ? bot.avatarColor : '#5b8ff9'
  const value = color.slice(1)
  const darken = (offset) => {
    const channels = [0, 2, 4].map(index => Math.max(0, Math.min(255, Number.parseInt(value.slice(index, index + 2), 16) - offset)))
    return '#' + channels.map(channel => channel.toString(16).padStart(2, '0')).join('')
  }
  return { color, color2: darken(26) }
}

function botLook(bot) {
  return {
    id: bot.id,
    name: bot.name,
    role: bot.role ?? '',
    ...botColor(bot),
  }
}

function replaceBotRegistry(botList) {
  for (const key of Object.keys(BOTS)) delete BOTS[key]
  for (const bot of botList) BOTS[bot.id] = botLook(bot)
}

function setProjectContext(loaded, owner, projectLead) {
  PROJECT.id = loaded.projectId ?? 'personal'
  PROJECT.name = loaded.projectName ?? '个人工作区'
  PROJECT.description = ''
  PROJECT.leadBotId = projectLead?.id ?? owner.id
}

function buildSource(loaded, owner, projectLead) {
  const extension = loaded.fileName.lastIndexOf('.')
  const title = extension > 0 ? loaded.fileName.slice(0, extension) : loaded.fileName
  const source = {
    id: 'embedded',
    kind: loaded.kind,
    fileName: loaded.fileName,
    tabLabel: loaded.fileName,
    title,
    ownerBotId: owner.id,
    taskId: loaded.taskId ?? '',
    taskTitle: loaded.taskTitle ?? '',
    taskBrief: '',
    acceptedVersion: 1,
    version: 1,
    html: loaded.kind === 'excel' ? '' : loaded.html ?? '',
    embed: {
      path: loaded.path,
      revision: loaded.revision,
      sessionId: EMBED_SESSION_ID,
      sheetCount: loaded.sheetCount ?? 1,
    },
  }
  if (loaded.kind === 'excel') {
    const workbook = loaded.workbook
    const sheetName = loaded.sheetName ?? workbook?.sheets?.[0] ?? 'Sheet1'
    source.workbook = {
      ...workbook,
      sheets: [sheetName],
    }
    source.sheetMeta = {
      styles: loaded.sheetStyles ?? [],
      formats: loaded.sheetFormats ?? [],
      merges: loaded.sheetMerges ?? [],
    }
  }
  setProjectContext(loaded, owner, projectLead)
  const registryBots = []
  if (loaded.owner) registryBots.push(loaded.owner)
  if (projectLead) registryBots.push(projectLead)
  if (!registryBots.some(bot => bot.id === owner.id)) registryBots.push(owner)
  replaceBotRegistry(registryBots)
  return source
}

async function loadBots() {
  const response = await request('/bots', { method: 'GET' })
  return Array.isArray(response.items) ? response.items : []
}

function showOwnerPicker(loaded, bots) {
  const candidates = bots.filter(bot => bot && typeof bot.id === 'string' && bot.enabled !== false)
  if (candidates.length === 0) {
    throw new EmbedError('没有可选的 Bot，无法确定文档产出者。', 'NO_OWNER_CANDIDATES', 409)
  }
  const app = setupShell(
    '<div class="setup-kicker">确认编辑身份</div>' +
    '<h1 class="setup-title">请选择文档的产出 Bot</h1>' +
    '<p class="setup-subtitle">这个文件没有登记可识别的产出 Bot。选择后，AI 将以该 Bot 的身份、模型和记忆来修改《' +
    escapeHtml(loaded.fileName) + '》。</p>' +
    setupContext(loaded) +
    '<div class="setup-owner-list">' +
    candidates.map(bot => {
      const look = botLook(bot)
      return '<button class="setup-owner" type="button" data-owner-bot="' + escapeHtml(bot.id) + '">' +
        botAvatar(look, 36) +
        '<span class="setup-owner-copy"><strong>' + escapeHtml(bot.name) + '</strong><span>' + escapeHtml(bot.role ?? 'Hi Bot') + '</span></span>' +
        '<span class="setup-owner-pick">选择</span></button>'
    }).join('') +
    '</div>' +
    '<div class="setup-actions"><button class="setup-button setup-button--quiet" type="button" data-embed-close>取消</button></div>',
  )
  if (!app) return Promise.resolve(null)
  return new Promise((resolve) => {
    const finish = (value) => resolve(value)
    app.querySelector('[data-embed-close]')?.addEventListener('click', () => {
      notifyParent('closed')
      finish(null)
    })
    app.querySelectorAll('[data-owner-bot]').forEach((button) => {
      button.addEventListener('click', () => {
        const picked = candidates.find(bot => bot.id === button.getAttribute('data-owner-bot'))
        if (picked) finish(picked)
      })
    })
  })
}

/**
 * Load a real registered document and resolve its explicit producing Bot.
 *
 * @returns The editor source document, or null when setup was cancelled/failed.
 */
export async function loadEmbeddedDocument() {
  if (!EMBED_PATH) {
    showEmbedError(new EmbedError('缺少文档路径。', 'PATH_REQUIRED', 400))
    return null
  }
  try {
    const loadQuery = '/documents/load?path=' + encodeURIComponent(EMBED_PATH)
      + (EMBED_SESSION_ID === '' ? '' : '&sessionId=' + encodeURIComponent(EMBED_SESSION_ID))
    const loaded = await request(loadQuery, { method: 'GET' }, 30_000)
    let owner = loaded.owner ?? null
    if (owner === null && loaded.ownerBotId) {
      const bots = await loadBots()
      owner = bots.find(bot => bot.id === loaded.ownerBotId) ?? null
    }
    if (owner === null) {
      const bots = await loadBots()
      owner = await showOwnerPicker(loaded, bots)
      if (owner === null) return null
    }
    const projectLead = loaded.projectLead ?? null
    return { source: buildSource(loaded, owner, projectLead), sheetCount: loaded.sheetCount ?? 1 }
  } catch (error) {
    showEmbedError(error)
    return null
  }
}

/**
 * Save editor content to the real file.
 * @param {string} path
 * @param {string} revision
 * @param {object} payload
 */
export async function saveEmbeddedDocument(path, revision, payload) {
  return request('/documents/save', {
    method: 'POST',
    body: JSON.stringify({ path, revision, sessionId: EMBED_SESSION_ID, ...payload }),
  }, 90_000)
}

/**
 * Ask the producing Bot's configured model to rewrite selected text.
 * @param {{ path: string, ownerBotId: string, instruction: string, originalText: string, mode?: 'rewrite' | 'mark', documentContext?: object, documentBrief?: string, signal?: AbortSignal }} input
 */
export async function rewriteEmbeddedText(input) {
  return request('/documents/ai', {
    method: 'POST',
    body: JSON.stringify({
      path: input.path,
      ownerBotId: input.ownerBotId,
      sessionId: EMBED_SESSION_ID,
      instruction: input.instruction,
      originalText: input.originalText,
      ...(input.mode === undefined ? {} : { mode: input.mode }),
      ...(input.documentContext === undefined ? {} : { documentContext: input.documentContext }),
      ...(input.documentBrief === undefined || input.documentBrief === '' ? {} : { documentBrief: input.documentBrief }),
    }),
    ...(input.signal === undefined ? {} : { signal: input.signal }),
  }, 130_000)
}

/**
 * Finish a co-creation session and persist its single memory summary.
 * @param {{ path: string, revision: string, ownerBotId: string, changes: string[] }} input
 */
export async function completeEmbeddedDocument(input) {
  return request('/documents/complete', {
    method: 'POST',
    body: JSON.stringify({
      path: input.path,
      revision: input.revision,
      ownerBotId: input.ownerBotId,
      sessionId: EMBED_SESSION_ID,
      changes: input.changes,
    }),
  }, 90_000)
}
