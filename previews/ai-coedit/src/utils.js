/** Small helpers shared by the interactive preview. */

/** @param {unknown} value */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]))
}

/** @param {string} text */
export function normalizeText(text) {
  return String(text ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
}

/** @param {string} text @param {number} max */
export function truncate(text, max) {
  const value = normalizeText(text)
  return value.length > max ? value.slice(0, Math.max(0, max - 1)) + '…' : value
}

/** @param {number} value */
export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

/** @param {number} value */
export function shortNumber(value) {
  if (value < 1000) return String(value)
  return (value / 1000).toFixed(1).replace(/\.0$/, '') + 'k'
}

/** @param {string} kind */
export function fileBadge(kind) {
  const label = kind === 'markdown' ? 'MD' : kind === 'word' ? 'W' : 'X'
  return `<span class="file-badge file-badge--${kind}" aria-hidden="true">${label}</span>`
}

/** @param {string} kind */
export function docKindLabel(kind) {
  if (kind === 'markdown') return 'Markdown'
  if (kind === 'word') return 'Word'
  return 'Excel'
}

/** @param {{ color: string, color2: string }} bot @param {number} size @param {string} extra */
export function botAvatar(bot, size = 22, extra = '') {
  return `<span class="bot-avatar ${extra}" style="--bot-c1:${bot.color};--bot-c2:${bot.color2};--bot-size:${size}px" aria-hidden="true"><i></i><i></i></span>`
}

/** @param {unknown} value */
export function textValue(value) {
  return value === undefined || value === null ? '' : String(value)
}

/** @param {number} row one-based Excel row @param {number} col zero-based column */
export function cellAddress(row, col) {
  let name = ''
  let index = col
  while (index >= 0) {
    name = String.fromCharCode(65 + (index % 26)) + name
    index = Math.floor(index / 26) - 1
  }
  return `${name}${row}`
}

/** @param {number} col zero-based column */
export function columnLetter(col) {
  return cellAddress(1, col).replace(/\d+$/, '')
}

/** @param {string} value */
export function statusTone(value) {
  const text = normalizeText(value)
  if (/^已完成|^完成|^做完了/.test(text)) return 'done'
  if (/^进行中|^在办/.test(text)) return 'active'
  if (/^未开始|^待开始/.test(text)) return 'todo'
  if (/^待确认|^待定/.test(text)) return 'pending'
  return ''
}

/**
 * A tiny non-cryptographic fingerprint for the preview's document version line.
 * @param {string} text
 */
export function previewFingerprint(text) {
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0').slice(0, 6)
}
