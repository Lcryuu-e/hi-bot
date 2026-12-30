import { BOTS, DOCS, PROJECT } from './data.js'
import { hibotLogo, icon } from './icons.js'
import { modeLabel } from './mode-labels.js'
import {
  EMBED,
  EMBED_PATH,
  completeEmbeddedDocument,
  loadEmbeddedDocument,
  notifyParent,
  rewriteEmbeddedText,
  saveEmbeddedDocument,
  showEmbedError,
} from './embed.js'
import { FONT_FAMILIES, parseDocumentInstruction } from './format-ai.js'
import { evaluateFormula, formatFormulaResult, parseCellRef } from './formula.js'
import {
  botAvatar,
  cellAddress,
  clamp,
  columnLetter,
  docKindLabel,
  escapeHtml,
  fileBadge,
  normalizeText,
  previewFingerprint,
  statusTone,
  textValue,
  truncate,
} from './utils.js'

/** User-visible limits from the agreed design. */
const LIMITS = {
  perDocument: 32,
  perInstance: 64,
  queuePerDocument: 128,
}

const BATCH_DEMO_COUNT = 8
const SAVE_DELAY_MS = 520
const TASK_DELAY_MS = { min: 2100, max: 4400 }
const QUICK_PROMPTS = {
  text: ['润色', '精简', '扩写', '更像方案'],
  sheet: ['规范说明', '精简', '扩写', '统一状态'],
}

const SUMMARY_BY_DOC = {
  md: '统一了建设背景、目标和实施路径的表述，并补充了数据治理、验收口径与风险应对的措辞；任务范围与验收标准没有改变。',
  word: '完善了项目背景、建设目标与实施路径的方案表述，统一了验收与风险控制口径；交付范围保持不变。',
  sheet: '规范了排期备注的专业表述，阶段、负责人、日期与进度数据保持原有口径。',
}

const query = new URLSearchParams(window.location.search)
const aliasDocId = (value) => (value === 'excel' ? 'sheet' : value)
const requestedDoc = aliasDocId(query.get('doc') ?? '')
const EMBED_TASK_DELAY_MS = 260
const initialDocId = DOCS.some((doc) => doc.id === requestedDoc) ? requestedDoc : DOCS[0]?.id ?? 'embedded'

/**
 * @typedef {Object} Task
 * @property {string} id
 * @property {string} docId
 * @property {'range' | 'cells'} kind
 * @property {'queued' | 'running' | 'ready' | 'applied' | 'cancelled' | 'failed'} status
 * @property {string} instruction
 * @property {string} snippet
 * @property {string} label
 * @property {number} createdAt
 * @property {number} [startedAt]
 * @property {number} [finishedAt]
 * @property {Range} [target]
 * @property {Array<{row: number, col: number, key: string, value: string}>} [cells]
 * @property {string} [originalText]
 * @property {string} [resultText]
 * @property {string[]} [terms]
 * @property {string[]} [appliedTerms]
 * @property {Array<{row: number, col: number, value: string}>} [updates]
 * @property {ReturnType<typeof setTimeout>} [timer]
 * @property {boolean} [batch]
 */

const state = {
  activeDocId: initialDocId,
  view: 'preview',
  expandedRecordId: null,
  exitDialogOpen: false,
  transitioning: false,
  lastChangeSource: null,
  docs: new Map(),
  queue: [],
  tasks: new Map(),
  sequence: 0,
  composer: null,
  candidate: null,
  drag: null,
  shapeMenu: null,
  pills: new Map(),
  toastTimer: null,
  pendingCompletion: { timer: null },
  lockToastAt: 0,
  els: {},
  overlayRaf: 0,
  chromeRaf: 0,
  modalRecord: null,
}

function buildDocs() {
  for (const source of DOCS) {
    const doc = {
      ...source,
      tasks: [],
      sessionOpen: false,
      previewScroll: 0,
      manualEdits: 0,
      manualEditKeys: new Set(),
      changed: false,
      saveState: 'saved',
      saveTimer: null,
      composingText: false,
      composer: null,
      memory: {
        synced: false,
        lastSync: null,
      },
      documentBrief: '',
      sheet: source.kind === 'excel'
        ? {
            workbook: structuredClone(source.workbook),
            selection: null,
            editing: null,
            activeSheet: source.workbook.sheets[0],
            styles: new Map(source.sheetMeta?.styles ?? []),
            formats: new Map(source.sheetMeta?.formats ?? []),
            merges: structuredClone(source.sheetMeta?.merges ?? []),
            selecting: false,
            dragAnchor: null,
            saveTimer: null,
          }
        : null,
      embedSaveTimer: null,
      embedSaving: null,
      embedSaveAgain: false,
      embedSaveError: null,
    }
    state.docs.set(doc.id, doc)
  }
}

function currentDoc() {
  return state.docs.get(state.activeDocId)
}

function currentPanel() {
  return document.querySelector(`.doc-panel[data-panel="${state.activeDocId}"]`)
}

function ownerOf(doc) {
  return BOTS[doc.ownerBotId]
}

function leadOf() {
  return BOTS[PROJECT.leadBotId]
}

function activeTasks(doc) {
  return doc.tasks.filter((task) => ['queued', 'running', 'ready'].includes(task.status))
}

function isActiveTask(task) {
  return ['queued', 'running', 'ready'].includes(task.status)
}

function runningTasks(doc) {
  return activeTasks(doc).filter((task) => task.status === 'running')
}

function queuedTasks(doc) {
  return activeTasks(doc).filter((task) => task.status === 'queued')
}

function appliedTasks(doc) {
  return doc.tasks.filter((task) => task.status === 'applied')
}

function hasActiveTasks(doc) {
  return activeTasks(doc).length > 0
}

function totalRunning() {
  let count = 0
  for (const doc of state.docs.values()) count += runningTasks(doc).length
  return count
}

function totalQueued() {
  return state.queue.filter((task) => task.status === 'queued').length
}

function memoryBadge(doc) {
  if (hasActiveTasks(doc)) return { label: 'AI 处理中', tone: 'active' }
  if (doc.memory.synced) return { label: '已同步', tone: 'done' }
  if (doc.changed) return { label: '待写入', tone: 'pending' }
  return { label: '未变更', tone: 'idle' }
}

function memoryRowStatus(doc, target) {
  if (doc.memory.synced) return target === 'project' ? '已写入' : '已同步'
  if (hasActiveTasks(doc)) return '等待 AI'
  if (doc.changed) return target === 'project' ? '待写入' : '待同步'
  return '—'
}

/**
 * @param {string} text
 * @param {number} [size]
 */
function iconLabel(text, iconName, size = 14) {
  return `${icon(iconName, size)}<span>${escapeHtml(text)}</span>`
}

function toolButton(attrs, title, inner, extraClass = '') {
  return `<button type="button" class="tool-button ${extraClass}" ${attrs} title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">${inner}</button>`
}

function formatToolbarHtml(doc) {
  if (doc.kind === 'excel') return sheetToolbarHtml(doc)
  if (doc.kind === 'markdown') return markdownToolbarHtml(doc)
  const fontOptions = FONT_FAMILIES
    .filter((family) => ['宋体', '黑体', '微软雅黑', '楷体', '仿宋', '思源黑体', 'Times New Roman', 'Arial'].includes(family.label))
    .map((family) => `<option value="${escapeHtml(family.value)}">${escapeHtml(family.label)}</option>`)
    .join('')
  const fontSelect = `<select class="tb-select tb-font-select" data-font-select aria-label="字体"><option value="">字体</option>${fontOptions}</select>`
  const sizes = [
    toolButton('data-font-size="-2"', '减小字号', '<span class="tb-glyph tb-size">A-</span>'),
    toolButton('data-font-size="2"', '增大字号', '<span class="tb-glyph tb-size">A+</span>'),
  ].join('')
  const commonLeft = [
    fontSelect,
    sizes,
    '<span class="tb-divider"></span>',
    toolButton('data-command="bold"', '加粗', '<b class="tb-glyph">B</b>'),
    toolButton('data-command="italic"', '斜体', '<i class="tb-glyph">I</i>'),
    toolButton('data-command="underline"', '下划线', '<span class="tb-glyph tb-u">U</span>'),
    toolButton('data-command="strikeThrough"', '删除线', '<s class="tb-glyph">S</s>'),
  ].join('')
  const blocks = [
    toolButton('data-block="p"', '正文', '<span class="tb-word">正文</span>', 'is-text-button'),
    toolButton('data-block="h1"', '一级标题', '<span class="tb-glyph tb-heading">H1</span>'),
    toolButton('data-block="h2"', '二级标题', '<span class="tb-glyph tb-heading">H2</span>'),
  ].join('')
  const lists = [
    toolButton('data-command="insertUnorderedList"', '无序列表', icon('list', 16)),
    toolButton('data-command="insertOrderedList"', '有序列表', icon('list-ordered', 16)),
    toolButton('data-block="blockquote"', '引用', icon('quote', 16)),
  ].join('')
  const paragraphTools = [
    toolButton('data-indent="toggle"', '首行缩进 / 取消缩进', '<span class="tb-word tb-indent">首行</span>', 'is-text-button'),
    `<select class="tb-select" data-line-height-select aria-label="行距"><option value="">行距</option><option value="1">单倍</option><option value="1.5">1.5 倍</option><option value="2">双倍</option></select>`,
  ].join('')
  const inserts = [
    toolButton('data-insert="table"', '插入表格', icon('table', 16)),
    toolButton('data-insert="image"', '插入图片', icon('image', 16)),
    toolButton('data-insert="shape"', '插入图形', `${icon('shape', 16)}${icon('chevron-down', 10)}`, 'tool-button--split'),
  ].join('')
  return `<div class="format-toolbar" data-toolbar="${doc.id}">
    <div class="tb-group">${commonLeft}<span class="tb-divider"></span>${blocks}</div>
    <div class="tb-group">${lists}<span class="tb-divider"></span>${paragraphTools}<span class="tb-divider"></span>${inserts}</div>
  </div>`
}

function markdownToolbarHtml(doc) {
  const inline = [
    toolButton('data-command="bold"', '加粗', '<b class="tb-glyph">B</b>'),
    toolButton('data-command="italic"', '斜体', '<i class="tb-glyph">I</i>'),
    toolButton('data-command="strikeThrough"', '删除线', '<s class="tb-glyph">S</s>'),
  ].join('')
  const blocks = [
    toolButton('data-block="p"', '正文', '<span class="tb-word">正文</span>', 'is-text-button'),
    toolButton('data-block="h1"', '一级标题', '<span class="tb-glyph tb-heading">H1</span>'),
    toolButton('data-block="h2"', '二级标题', '<span class="tb-glyph tb-heading">H2</span>'),
  ].join('')
  const lists = [
    toolButton('data-command="insertUnorderedList"', '无序列表', icon('list', 16)),
    toolButton('data-command="insertOrderedList"', '有序列表', icon('list-ordered', 16)),
    toolButton('data-block="blockquote"', '引用', icon('quote', 16)),
  ].join('')
  const inserts = [
    toolButton('data-insert="table"', '插入表格', icon('table', 16)),
    toolButton('data-insert="image"', '插入图片', icon('image', 16)),
  ].join('')
  return `<div class="format-toolbar" data-toolbar="${doc.id}">
    <div class="tb-group">${inline}<span class="tb-divider"></span>${blocks}</div>
    <div class="tb-group">${lists}<span class="tb-divider"></span>${inserts}</div>
  </div>`
}

function sheetToolbarHtml(doc) {
  return `<div class="format-toolbar sheet-toolbar" data-toolbar="${doc.id}">
    <div class="tb-group">
      ${toolButton('data-sheet-command="bold"', '加粗', '<b class="tb-glyph">B</b>')}
      ${toolButton('data-sheet-command="italic"', '斜体', '<i class="tb-glyph">I</i>')}
      ${toolButton('data-sheet-command="underline"', '下划线', '<span class="tb-glyph tb-u">U</span>')}
      <span class="tb-divider"></span>
      ${toolButton('data-sheet-command="align-left"', '左对齐', icon('align-left', 16))}
      ${toolButton('data-sheet-command="align-center"', '居中', icon('align-center', 16))}
    </div>
  </div>`
}

function sheetKey(row, col) {
  return `${row}:${col}`
}

function sheetCellStyle(doc, row, col) {
  return doc.sheet.styles?.get(sheetKey(row, col)) ?? null
}

function sheetCellFormat(doc, row, col) {
  return doc.sheet.formats?.get(sheetKey(row, col)) ?? null
}

function sheetStyleAttr(style) {
  if (!style) return ''
  const parts = []
  for (const [property, value] of Object.entries(style)) {
    if (value === undefined || value === null || value === '') continue
    const cssProperty = property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
    parts.push(`${cssProperty}:${escapeHtml(String(value))}`)
  }
  return parts.length > 0 ? ` style="${parts.join(';')}"` : ''
}

function numericCellValue(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  const text = textValue(raw).trim()
  if (text === '') return null
  if (text.endsWith('%')) {
    const number = Number.parseFloat(text.slice(0, -1))
    return Number.isFinite(number) ? number / 100 : null
  }
  const cleaned = text.replace(/,/g, '')
  if (!/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return null
  const number = Number(cleaned)
  return Number.isFinite(number) ? number : null
}

function applySheetNumberFormat(value, format) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return textValue(value)
  const decimals = Math.max(0, Math.min(6, Number(format.decimals ?? (format.type === 'currency' ? 2 : 0)) || 0))
  if (format.type === 'percent') {
    return `${(value * 100).toLocaleString('zh-CN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}%`
  }
  if (format.type === 'currency') {
    return `¥${value.toLocaleString('zh-CN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`
  }
  if (format.type === 'integer') return Math.round(value).toLocaleString('zh-CN')
  return value.toLocaleString('zh-CN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

function evaluateSheetCell(doc, row, col, visiting = new Set()) {
  const info = cellInfo(doc, row, col)
  if (!info) return ''
  const raw = info.value
  if (typeof raw === 'string' && raw.trim().startsWith('=')) {
    const key = sheetKey(row, col)
    if (visiting.has(key)) return '#REF!'
    visiting.add(key)
    const result = evaluateFormula(raw.trim().slice(1), {
      getCell: (ref) => {
        const target = parseCellRef(ref)
        if (!target) return ''
        return evaluateSheetCell(doc, target.row, target.col, visiting)
      },
      getRange: (start, end) => {
        const values = []
        const r1 = Math.min(start.row, end.row)
        const r2 = Math.max(start.row, end.row)
        const c1 = Math.min(start.col, end.col)
        const c2 = Math.max(start.col, end.col)
        for (let currentRow = r1; currentRow <= r2; currentRow += 1) {
          for (let currentCol = c1; currentCol <= c2; currentCol += 1) {
            values.push(evaluateSheetCell(doc, currentRow, currentCol, visiting))
          }
        }
        return values
      },
    })
    visiting.delete(key)
    return result
  }
  if (raw === '' || raw === null || raw === undefined) return 0
  const numeric = numericCellValue(raw)
  return numeric !== null ? numeric : raw
}

function sheetCellDisplay(doc, row, col) {
  const info = cellInfo(doc, row, col)
  if (!info) return ''
  const raw = info.value
  const isFormula = typeof raw === 'string' && raw.trim().startsWith('=')
  let value = isFormula ? evaluateSheetCell(doc, row, col) : raw
  const format = sheetCellFormat(doc, row, col)
  if (format) {
    const numeric = typeof value === 'number' ? value : numericCellValue(value)
    if (numeric !== null) value = applySheetNumberFormat(numeric, format)
    else value = textValue(value)
  } else if (isFormula) {
    value = formatFormulaResult(value)
  }
  return textValue(value)
}

function mergeAt(doc, row, col) {
  return doc.sheet.merges?.find((merge) => merge.row1 === row && merge.col1 === col) ?? null
}

function mergeCovering(doc, row, col) {
  return doc.sheet.merges?.find((merge) => row >= merge.row1 && row <= merge.row2 && col >= merge.col1 && col <= merge.col2) ?? null
}

function sheetTableHtml(doc) {
  const workbook = doc.sheet.workbook
  const columns = workbook.columns
  const colgroup = `<colgroup><col style="width: 42px" />${columns.map((col) => `<col style="width: ${col.width}px" />`).join('')}</colgroup>`
  const columnHeads = columns.map((_, col) => `<th scope="col" class="sheet-col-head" data-col="${col}">${columnLetter(col)}</th>`).join('')

  const cellMarkup = (row, col, dataRow, isHeaderRow, span = {}) => {
    const column = columns[col]
    if (!column) return ''
    const info = cellInfo(doc, row, col)
    const raw = info?.value ?? ''
    const display = sheetCellDisplay(doc, row, col)
    const tone = column.key === 'status' ? statusTone(display) : ''
    const classes = ['sheet-cell']
    if (isHeaderRow) classes.push('sheet-label-cell')
    if (column.key === 'progress' || column.key === 'budget') classes.push('sheet-numeric-cell')
    if (typeof raw === 'string' && raw.trim().startsWith('=')) classes.push('sheet-formula-cell')
    if (dataRow?.phase === '合计') classes.push('sheet-total-cell')
    const attrs = [
      `class="${classes.join(' ')}"`,
      `data-row="${row}"`,
      `data-col="${col}"`,
      `data-key="${escapeHtml(column.key)}"`,
    ]
    if (tone) attrs.push(`data-status="${tone}"`)
    if (span.rowspan > 1) attrs.push(`rowspan="${span.rowspan}"`)
    if (span.colspan > 1) attrs.push(`colspan="${span.colspan}"`)
    const style = sheetStyleAttr(sheetCellStyle(doc, row, col))
    return `<td ${attrs.join(' ')}${style}>${escapeHtml(display)}</td>`
  }

  const headerRow = (() => {
    const cells = []
    for (let col = 0; col < columns.length; col += 1) {
      const covering = mergeCovering(doc, 1, col)
      if (covering && !(covering.row1 === 1 && covering.col1 === col)) continue
      const top = mergeAt(doc, 1, col)
      cells.push(cellMarkup(1, col, null, true, {
        rowspan: top ? top.row2 - top.row1 + 1 : 1,
        colspan: top ? top.col2 - top.col1 + 1 : 1,
      }))
    }
    return cells.join('')
  })()

  const dataRows = workbook.rows.map((row, rowIndex) => {
    const excelRow = rowIndex + 2
    const cells = []
    for (let col = 0; col < columns.length; col += 1) {
      const covering = mergeCovering(doc, excelRow, col)
      if (covering && !(covering.row1 === excelRow && covering.col1 === col)) continue
      const top = mergeAt(doc, excelRow, col)
      cells.push(cellMarkup(excelRow, col, row, false, {
        rowspan: top ? top.row2 - top.row1 + 1 : 1,
        colspan: top ? top.col2 - top.col1 + 1 : 1,
      }))
    }
    const rowClass = row.phase === '合计' ? ' class="sheet-total-row"' : ''
    return `<tr${rowClass}>
      <th scope="row" class="sheet-row-head">${excelRow}</th>
      ${cells.join('')}
    </tr>`
  }).join('')

  return `<table class="sheet-table" data-sheet-table aria-label="${escapeHtml(doc.fileName)}">
    ${colgroup}
    <thead><tr><th class="sheet-corner" aria-hidden="true"></th>${columnHeads}</tr></thead>
    <tbody>
      <tr><th scope="row" class="sheet-row-head">1</th>${headerRow}</tr>
      ${dataRows}
    </tbody>
  </table>`
}

function sheetTabsHtml(doc) {
  const workbook = doc.sheet.workbook
  return workbook.sheets.map((name, index) => `<button type="button" class="sheet-tab ${name === doc.sheet.activeSheet ? 'is-active' : ''}" data-sheet-tab="${escapeHtml(name)}"><span class="sheet-tab-mark"></span>${escapeHtml(name)}</button>`).join('')
}

function renderDocPanel(doc) {
  if (doc.kind === 'excel') {
    return `<section class="doc-panel sheet-panel" data-panel="${doc.id}" data-kind="excel" aria-label="项目排期明细">
      ${formatToolbarHtml(doc)}
      <div class="sheet-formula-bar" data-sheet-formula-bar>
        <span class="sheet-address" data-sheet-address>—</span>
        <span class="sheet-fx">fx</span>
        <span class="sheet-formula-value" data-sheet-formula>选择一个单元格开始编辑</span>
      </div>
      <div class="sheet-workbook">
        <div class="doc-scroll sheet-scroll" data-scroll="${doc.id}">
          <div class="sheet-stage" data-sheet-stage>
            <div class="sheet-table-shell">${sheetTableHtml(doc)}</div>
          </div>
        </div>
        <div class="sheet-tabbar">
          <div class="sheet-tabs-list">${sheetTabsHtml(doc)}</div>
          <span class="sheet-edit-hint">双击单元格可直接编辑</span>
        </div>
      </div>
    </section>`
  }
  const paperClass = doc.kind === 'word' ? 'word-paper' : 'md-paper'
  const stageClass = doc.kind === 'word' ? 'doc-stage doc-stage--word' : 'doc-stage'
  return `<section class="doc-panel" data-panel="${doc.id}" data-kind="${doc.kind}">
    ${formatToolbarHtml(doc)}
    <div class="doc-scroll" data-scroll="${doc.id}">
      <div class="${stageClass}">
        <article class="paper ${paperClass}" contenteditable="true" spellcheck="false" data-paper="${doc.id}" aria-label="${escapeHtml(doc.title)} 编辑区">${doc.html}</article>
      </div>
    </div>
    <input type="file" accept="image/*" hidden data-image-input="${doc.id}" />
  </section>`
}

function renderTabs() {
  const active = state.activeDocId
  return DOCS.map((doc) => {
    const isActive = doc.id === active
    return `<button type="button" class="file-tab${isActive ? ' is-active' : ''}" role="tab" aria-selected="${isActive}" data-doc-tab="${doc.id}" title="${escapeHtml(doc.fileName)}">
      ${fileBadge(doc.kind)}
      <span class="file-tab-name">${escapeHtml(doc.tabLabel)}</span>
    </button>`
  }).join('')
}

function renderShell() {
  const root = document.getElementById('app')
  root.innerHTML = `<div class="app-shell">
    <section class="app-view preview-view" id="preview-view" aria-label="文档预览">
      <header class="preview-topbar">
        <div class="brand">
          <span class="brand-logo">${hibotLogo(27)}</span>
          <span class="brand-name">Hi Bot</span>
        </div>
        <span class="topbar-sep" aria-hidden="true"></span>
        <span class="preview-mode-label">文档预览</span>
        <div class="doc-tabs preview-doc-tabs" id="doc-tabs" role="tablist" aria-label="文档">${renderTabs()}</div>
        <div class="preview-actions">
          <button type="button" class="ai-entry-button" id="open-coedit" title="为当前文档开启 AI 共创"></button>
        </div>
      </header>
      <main class="preview-body" id="preview-body">
        <div class="preview-scroll" id="preview-scroll">
          <div class="preview-stage" id="preview-stage"></div>
        </div>
      </main>
    </section>
    <section class="app-view coedit-view" id="coedit-view" aria-label="AI 共创" hidden>
      <header class="coedit-topbar">
        <button type="button" class="back-button" id="back-button">${icon('arrow-left', 16)}<span>返回文档</span></button>
        <span class="coedit-sep" aria-hidden="true"></span>
        <div class="coedit-doc" id="coedit-doc"></div>
        <span class="coedit-mode"><span class="coedit-mode-dot"></span>AI 共创</span>
        <div class="coedit-actions">
          <div class="owner-chip coedit-owner" id="owner-chip"></div>
          <button type="button" class="finish-button" id="finish-button"></button>
        </div>
      </header>
      <div class="workspace coedit-workspace">
        <main class="doc-area" id="doc-area">${[...state.docs.values()].map(renderDocPanel).join('')}</main>
        <aside class="history-float" id="history-float" aria-label="修改记录"></aside>
      </div>
    </section>
    <div class="overlay-layer" id="overlay-layer"></div>
    <div class="transition-layer" id="transition-layer" hidden></div>
    <div class="toast-layer" id="toast-layer" aria-live="polite" aria-atomic="true"></div>
    <div id="modal-layer"></div>
  </div>`
}

function cacheDom() {
  const root = document.getElementById('app')
  const els = state.els
  els.root = root
  els.previewView = root.querySelector('#preview-view')
  els.coeditView = root.querySelector('#coedit-view')
  els.previewStage = root.querySelector('#preview-stage')
  els.previewScroll = root.querySelector('#preview-scroll')
  els.openCoedit = root.querySelector('#open-coedit')
  els.backButton = root.querySelector('#back-button')
  els.coeditDoc = root.querySelector('#coedit-doc')
  els.ownerChip = root.querySelector('#owner-chip')
  els.finishButton = root.querySelector('#finish-button')
  els.docTabs = root.querySelector('#doc-tabs')
  els.docArea = root.querySelector('#doc-area')
  els.panel = root.querySelector('#history-float')
  els.overlay = root.querySelector('#overlay-layer')
  els.transitionLayer = root.querySelector('#transition-layer')
  els.toastLayer = root.querySelector('#toast-layer')
  els.modalLayer = root.querySelector('#modal-layer')
  for (const doc of state.docs.values()) {
    const panel = els.docArea?.querySelector(`.doc-panel[data-panel="${doc.id}"]`) ?? null
    doc.panel = panel
    doc.scroll = panel?.querySelector('[data-scroll]') ?? null
    doc.toolbar = panel?.querySelector('[data-toolbar]') ?? null
    if (doc.kind === 'excel') {
      doc.sheet.table = panel?.querySelector('[data-sheet-table]') ?? null
      doc.sheet.formulaBar = panel?.querySelector('[data-sheet-formula-bar]') ?? null
      doc.sheet.addressEl = panel?.querySelector('[data-sheet-address]') ?? null
      doc.sheet.formulaEl = panel?.querySelector('[data-sheet-formula]') ?? null
    } else {
      doc.paper = panel?.querySelector('[data-paper]') ?? null
      doc.imageInput = panel?.querySelector('[data-image-input]') ?? null
    }
  }
}

function updateDocVisibility() {
  for (const doc of state.docs.values()) {
    const active = doc.id === state.activeDocId
    doc.panel?.classList.toggle('is-active', active)
    const tab = state.els.docTabs?.querySelector(`[data-doc-tab="${doc.id}"]`)
    tab?.classList.toggle('is-active', active)
    tab?.setAttribute('aria-selected', String(active))
  }
}

function updateOwnerChip() {
  const doc = currentDoc()
  const owner = ownerOf(doc)
  if (!state.els.ownerChip) return
  state.els.ownerChip.innerHTML = `${botAvatar(owner, 22)}<span class="owner-name">${escapeHtml(owner.name)}</span>`
  state.els.ownerChip.title = `AI 编辑按 ${owner.name} 的模型、人设与记忆执行；首次改写会读取全文建立文档记忆，后续结合大纲、章节路径和局部上下文修改。`
}

function updateFinishButton() {
  const doc = currentDoc()
  const button = state.els.finishButton
  if (!button) return
  const active = hasActiveTasks(doc)
  const applied = doc.tasks.filter((task) => task.status === 'applied').length
  const hasChanges = applied > 0 || doc.manualEdits > 0
  button.classList.toggle('is-busy', active)
  button.classList.remove('is-synced')
  button.disabled = active || !hasChanges || state.transitioning
  button.innerHTML = `${icon('check-circle', 15)}<span>完成</span>${active ? '<i class="finish-busy-dot"></i>' : ''}`
  button.setAttribute('aria-busy', active ? 'true' : 'false')
  button.title = active ? 'AI 修改尚未完成' : !hasChanges ? '还没有可完成的修改' : '完成本轮共创'
}

function updateSaveState() {
  const doc = currentDoc()
  if (!state.els.saveState) return
  const saving = doc.saveState === 'saving'
  state.els.saveState.innerHTML = `<span class="save-dot ${saving ? 'is-saving' : ''}"></span><span>v${doc.version} · ${saving ? '保存中…' : '已保存'}</span>`
}

function updateViewVisibility() {
  const coedit = state.view === 'coedit'
  if (state.els.previewView) state.els.previewView.hidden = coedit
  if (state.els.coeditView) state.els.coeditView.hidden = !coedit
  if (!coedit && state.els.bubble) state.els.bubble.hidden = true
}

function openExitDialog() {
  if (state.transitioning) return
  state.exitDialogOpen = true
  renderExitDialog()
}

function closeExitDialog() {
  if (!state.exitDialogOpen) return
  state.exitDialogOpen = false
  if (state.els.modalLayer) state.els.modalLayer.innerHTML = ''
}

function renderExitDialog() {
  const layer = state.els.modalLayer
  if (!layer) return
  const doc = currentDoc()
  const active = hasActiveTasks(doc)
  const saveDisabled = active
  layer.innerHTML = `<div class="exit-backdrop" data-exit-backdrop>
    <section class="exit-dialog" role="dialog" aria-modal="true" aria-labelledby="exit-title">
      <h2 id="exit-title">要离开这次共创吗？</h2>
      ${active ? '<p class="exit-hint">AI 修改进行中，完成或取消后才能保存返回。</p>' : ''}
      <div class="exit-actions">
        <button type="button" class="exit-button" data-exit="continue">继续共创</button>
        <button type="button" class="exit-button exit-button--primary" data-exit="save" ${saveDisabled ? 'disabled' : ''} title="${saveDisabled ? 'AI 修改进行中' : '保存本轮记录并返回文档'}">保存后返回</button>
      </div>
      <button type="button" class="exit-delete" data-exit="delete" title="保留当前文档内容，删除本轮修改记录并返回">删除记录后返回</button>
    </section>
  </div>`
  requestAnimationFrame(() => layer.querySelector('[data-exit="continue"]')?.focus())
}

async function handleExitDialogAction(action) {
  if (action === 'continue') {
    closeExitDialog()
  } else if (action === 'save') {
    if (hasActiveTasks(currentDoc())) return
    if (EMBED) {
      await saveAndReturnEmbedded()
      return
    }
    closeExitDialog()
    leaveCoeditToPreview()
  } else if (action === 'delete') {
    if (EMBED) {
      await deleteRecordsAndReturnEmbedded()
      return
    }
    closeExitDialog()
    deleteRecordsAndReturn()
  }
}

async function saveAndReturnEmbedded() {
  const doc = currentDoc()
  if (!doc || hasActiveTasks(doc)) return
  if (doc.kind === 'excel' && doc.sheet.editing !== null) commitCellEdit(doc)
  closeExitDialog()
  try {
    await flushEmbedSave(doc)
  } catch (error) {
    reportEmbedSaveFailure(doc, error)
    return
  }
  notifyParent('saved')
}

async function deleteRecordsAndReturnEmbedded() {
  const doc = currentDoc()
  if (!doc) return
  if (doc.kind === 'excel' && doc.sheet.editing !== null) commitCellEdit(doc)
  cancelAllTasks(doc)
  closeExitDialog()
  try {
    await flushEmbedSave(doc)
  } catch (error) {
    reportEmbedSaveFailure(doc, error)
    return
  }
  cleanupDocRecords(doc)
  doc.sessionOpen = false
  if (doc.kind === 'excel') {
    doc.sheet.selection = null
    doc.sheet.editing = null
  }
  closeComposer()
  clearCandidate()
  clearNativeSelection()
  notifyParent('deleted')
}

function enterCoedit(docId) {
  if (state.transitioning) return
  const doc = state.docs.get(docId)
  if (!doc) return
  if (state.view === 'preview' && state.els.previewScroll) {
    currentDoc().previewScroll = state.els.previewScroll.scrollTop
  }
  closeComposer()
  closeShapeMenu()
  clearCandidate()
  clearNativeSelection()
  if (state.view === 'preview' && doc.kind === 'excel' && doc.sheet.editing !== null) commitCellEdit(doc)
  state.exitDialogOpen = false
  if (state.els.modalLayer) state.els.modalLayer.innerHTML = ''
  state.activeDocId = docId
  if (!doc.sessionOpen) {
    if (doc.tasks.length > 0) cleanupDocRecords(doc)
    doc.sessionOpen = true
  }
  state.view = 'coedit'
  state.expandedRecordId = null
  state.els.bubble.hidden = true
  updateChrome()
  queueOverlayUpdate()
}

function leaveCoeditToPreview() {
  const doc = currentDoc()
  if (doc.kind === 'excel' && doc.sheet.editing !== null) commitCellEdit(doc)
  closeComposer()
  closeShapeMenu()
  clearCandidate()
  clearNativeSelection()
  state.exitDialogOpen = false
  if (state.els.modalLayer) state.els.modalLayer.innerHTML = ''
  state.view = 'preview'
  updateChrome()
  renderPreviewStage(doc)
  queueOverlayUpdate()
}

function cleanupDocRecords(doc) {
  for (const task of doc.tasks) {
    if (task.timer) clearTimeout(task.timer)
    task.timer = null
    if (task.aiController) task.aiController.abort()
    task.aiController = null
    if (task.anchors) removeAnchors(task.anchors)
    state.tasks.delete(task.id)
  }
  state.queue = state.queue.filter((task) => task.docId !== doc.id)
  doc.tasks = []
  state.expandedRecordId = null
}

function saveAndReturn() {
  if (hasActiveTasks(currentDoc())) return
  closeExitDialog()
  leaveCoeditToPreview()
}

function deleteRecordsAndReturn() {
  const doc = currentDoc()
  for (const task of activeTasks(doc)) {
    if (task.timer) clearTimeout(task.timer)
    task.timer = null
    if (task.anchors) removeAnchors(task.anchors)
    state.tasks.delete(task.id)
  }
  state.queue = state.queue.filter((task) => task.docId !== doc.id)
  cleanupDocRecords(doc)
  doc.sessionOpen = false
  leaveCoeditToPreview()
}

function canUndoTask(task) {
  if (task.status !== 'applied') return false
  if (task.kind === 'range') {
    if (!task.undoBlocks?.length || !task.afterSnapshot) return false
    return snapshotBlockRange(task).html === task.afterSnapshot.html
  }
  if (task.kind === 'cells') {
    const doc = state.docs.get(task.docId)
    if (!task.undoKinds) {
      if (!task.afterCells) return false
      return task.afterCells.every((after) => {
        const info = cellInfo(doc, after.row, after.col)
        return info && info.value === after.value
      })
    }
    if (task.undoKinds.cells && !(task.afterCells ?? []).every((after) => {
      const info = cellInfo(doc, after.row, after.col)
      return info && info.value === after.value
    })) return false
    if (task.undoKinds.styles && !(task.afterStyles ?? []).every((after) => stableEqual(sheetCellStyle(doc, after.row, after.col), after.style))) return false
    if (task.undoKinds.formats && !(task.afterFormats ?? []).every((after) => stableEqual(sheetCellFormat(doc, after.row, after.col), after.format))) return false
    if (task.undoKinds.merges && !stableEqual(doc.sheet.merges, task.afterMerges ?? [])) return false
    return true
  }
  return false
}

function stableEqual(left, right) {
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false
    return left.every((value, index) => stableEqual(value, right[index]))
  }
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    const keys = new Set([...Object.keys(left), ...Object.keys(right)])
    for (const key of keys) {
      if (!stableEqual(left[key], right[key])) return false
    }
    return true
  }
  return left === right
}

function renderTaskDiff(task) {
  const diff = task.diff
  if (!diff) {
    if (['queued', 'running', 'ready'].includes(task.status)) {
      return '<p class="history-pending">AI 正在处理这处修改。</p>'
    }
    return ''
  }
  const parts = []
  if (diff.beforeText !== undefined || diff.afterText !== undefined) {
    parts.push(`<div class="diff-section">
      <div class="diff-row"><span class="diff-label">修改前</span><p class="diff-before">${escapeHtml(diff.beforeText ?? '')}</p></div>
      <div class="diff-row"><span class="diff-label">修改后</span><p class="diff-after">${escapeHtml(diff.afterText ?? '')}</p></div>
    </div>`)
  }
  if (Array.isArray(diff.changes) && diff.changes.length > 0) {
    parts.push(`<div class="diff-section diff-section--list">${diff.changes.map((change) => `<div class="diff-change"><span class="${change.cell ? 'diff-cell' : 'diff-prop'}">${escapeHtml(change.cell ?? change.label)}</span><span class="diff-before">${escapeHtml(change.before)}</span><span class="diff-arrow">→</span><span class="diff-after">${escapeHtml(change.after)}</span></div>`).join('')}</div>`)
  }
  if (Array.isArray(diff.terms) && diff.terms.length > 0) {
    parts.push('<div class="diff-section"><span class="diff-label">已标注</span><div class="diff-terms">' + diff.terms.map((term) => '<span class="diff-term">' + escapeHtml(term) + '</span>').join('') + '</div></div>')
  }
  return parts.join('')
}

function historyRecordHtml(task) {
  const active = ['queued', 'running', 'ready'].includes(task.status)
  const undone = task.status === 'undone'
  const expanded = state.expandedRecordId === task.id
  const status = active ? '修改中' : undone ? '已回撤' : '已应用'
  const title = task.summary || task.instruction || 'AI 修改'
  const target = task.targetLabel || task.label || ''
  const iconName = active ? '' : undone ? 'rotate-ccw' : 'check'
  const pending = active ? '<span class="spinner spinner--tiny"></span>' : icon(iconName, 13)
  const canUndo = task.status === 'applied' ? canUndoTask(task) : false
  return `<article class="history-item history-item--${task.status}${expanded ? ' is-open' : ''}" data-record-id="${task.id}">
    <button type="button" class="history-toggle" data-action="toggle-record" data-record-id="${task.id}" aria-expanded="${expanded}">
      <span class="history-icon">${pending}</span>
      <span class="history-title">${escapeHtml(truncate(title, 34))}</span>
      <span class="history-state">${status}</span>
    </button>
    ${target || active ? `<div class="history-meta"><span class="history-target">${escapeHtml(truncate(target, 26))}</span>${active ? `<button type="button" class="history-cancel" data-action="cancel-task" data-task-id="${task.id}">取消</button>` : ''}</div>` : ''}
    ${expanded ? `<div class="history-details">
      ${renderTaskDiff(task)}
      ${task.status === 'applied' ? `<div class="history-actions"><button type="button" class="history-undo" data-action="undo-record" data-record-id="${task.id}" ${canUndo ? '' : 'disabled'} title="${canUndo ? '回撤这处修改' : '此处之后已有修改，不能直接回撤'}">${icon('undo', 13)}回撤</button></div>` : ''}
      ${undone ? '<div class="history-undone">这处修改已回撤。</div>' : ''}
    </div>` : ''}
  </article>`
}

function renderHistoryPanel() {
  const panel = state.els.panel
  if (!panel) return
  const doc = currentDoc()
  const records = doc.tasks
    .filter((task) => ['queued', 'running', 'ready', 'applied', 'undone'].includes(task.status))
    .slice()
    .reverse()
  if (state.expandedRecordId !== null && !records.some((task) => task.id === state.expandedRecordId)) {
    state.expandedRecordId = null
  }
  const previousList = panel.querySelector('.history-list')
  const scrollTop = previousList?.scrollTop ?? 0
  panel.classList.toggle('is-empty', records.length === 0)
  panel.innerHTML = `<div class="history-head"><span>修改记录</span></div>
    ${records.length === 0 ? '<div class="history-empty">暂无修改</div>' : `<div class="history-list">${records.map(historyRecordHtml).join('')}</div>`}`
  const list = panel.querySelector('.history-list')
  if (list) list.scrollTop = scrollTop
}

function updatePreviewChrome() {
  const doc = currentDoc()
  const button = state.els.openCoedit
  if (!button) return
  button.innerHTML = `${icon(doc.sessionOpen ? 'play' : 'sparkles', 15)}<span>${doc.sessionOpen ? '继续共创' : 'AI 共创'}</span>`
  button.title = doc.sessionOpen ? '继续当前文档的 AI 共创' : '为当前文档开启 AI 共创'
}

function updateCoeditDoc() {
  const doc = currentDoc()
  if (!state.els.coeditDoc) return
  state.els.coeditDoc.innerHTML = `${fileBadge(doc.kind)}<span class="coedit-file-name">${escapeHtml(doc.fileName)}</span>`
  state.els.coeditDoc.title = doc.fileName
}

function renderPreviewStage(doc) {
  const stage = state.els.previewStage
  if (!stage) return
  const scroll = state.els.previewScroll
  if (doc.kind === 'excel') {
    const workbook = doc.panel?.querySelector('.sheet-workbook')?.cloneNode(true)
    if (!workbook) {
      stage.innerHTML = '<div class="preview-empty">暂无文档内容</div>'
      return
    }
    workbook.querySelectorAll('.is-selected, .is-origin, .is-ai-locked, .is-ai-composing, .is-editing').forEach((element) => {
      element.classList.remove('is-selected', 'is-origin', 'is-ai-locked', 'is-ai-composing', 'is-editing')
    })
    workbook.querySelectorAll('[contenteditable]').forEach((element) => element.removeAttribute('contenteditable'))
    workbook.querySelector('.sheet-edit-hint')?.remove()
    stage.innerHTML = `<div class="preview-doc preview-doc--excel">${workbook.outerHTML}</div>`
  } else {
    const paper = doc.paper?.cloneNode(true)
    if (!paper) {
      stage.innerHTML = '<div class="preview-empty">暂无文档内容</div>'
      return
    }
    paper.removeAttribute('contenteditable')
    paper.removeAttribute('spellcheck')
    paper.classList.add('preview-paper')
    stage.innerHTML = paper.outerHTML
  }
  if (scroll) {
    scroll.scrollTop = doc.previewScroll ?? 0
  }
}

function updateChrome() {
  updateViewVisibility()
  updateDocVisibility()
  updatePreviewChrome()
  updateCoeditDoc()
  updateOwnerChip()
  updateFinishButton()
  renderHistoryPanel()
  syncHighlights()
  if (state.exitDialogOpen) renderExitDialog()
}

function scheduleChrome() {
  if (state.chromeRaf) return
  state.chromeRaf = requestAnimationFrame(() => {
    state.chromeRaf = 0
    updateChrome()
  })
}

/* ------------------------------------------------------------------ */
/* Sheet helpers                                                       */
/* ------------------------------------------------------------------ */

function normalizeSheetSelection(selection) {
  const row1 = Math.min(selection.anchor.row, selection.focus.row)
  const row2 = Math.max(selection.anchor.row, selection.focus.row)
  const col1 = Math.min(selection.anchor.col, selection.focus.col)
  const col2 = Math.max(selection.anchor.col, selection.focus.col)
  return { r1: row1, r2: row2, c1: col1, c2: col2 }
}

function selectionIncludes(selection, row, col) {
  const { r1, r2, c1, c2 } = normalizeSheetSelection(selection)
  return row >= r1 && row <= r2 && col >= c1 && col <= c2
}

function cellInfo(doc, row, col) {
  const columns = doc.sheet.workbook.columns
  const column = columns[col]
  if (!column) return null
  if (row === 1) return { key: column.key, value: column.label ?? '', header: true }
  const dataRow = doc.sheet.workbook.rows[row - 2]
  if (!dataRow) return null
  return { key: column.key, value: textValue(dataRow[column.key]), header: false }
}

function cellElement(doc, row, col) {
  return doc.sheet.table?.querySelector(`td.sheet-cell[data-row="${row}"][data-col="${col}"]`) ?? null
}

function selectedCellRefs(doc, selection) {
  const { r1, r2, c1, c2 } = normalizeSheetSelection(selection)
  const refs = []
  for (let row = r1; row <= r2; row += 1) {
    for (let col = c1; col <= c2; col += 1) {
      const info = cellInfo(doc, row, col)
      if (info !== null) refs.push({ row, col, ...info })
    }
  }
  return refs
}

function sheetSelectionLabel(selection) {
  const { r1, r2, c1, c2 } = normalizeSheetSelection(selection)
  const start = cellAddress(r1, c1)
  const end = cellAddress(r2, c2)
  return start === end ? start : `${start}:${end}`
}

function lockedSheetTask(doc, row, col) {
  for (const task of activeTasks(doc)) {
    if (task.kind !== 'cells' || !task.cells) continue
    if (task.cells.some((cell) => cell.row === row && cell.col === col)) return task
  }
  const composer = state.composer
  if (composer?.docId === doc.id && composer.type === 'sheet' && composer.selection) {
    if (selectionIncludes(composer.selection, row, col)) return { id: 'composer', status: 'composing' }
  }
  return null
}

function sheetSelectionHasLock(doc, selection) {
  for (const cell of selectedCellRefs(doc, selection)) {
    if (lockedSheetTask(doc, cell.row, cell.col) !== null) return true
  }
  return false
}

function updateSheetFormula(doc) {
  if (doc.kind !== 'excel') return
  const editing = doc.sheet.editing
  const selection = doc.sheet.selection
  let address = '—'
  let value = '选择一个单元格开始编辑'
  if (editing !== null) {
    address = cellAddress(editing.row, editing.col)
    value = editing.current
  } else if (selection !== null) {
    const { r1, r2, c1, c2 } = normalizeSheetSelection(selection)
    const count = (r2 - r1 + 1) * (c2 - c1 + 1)
    address = count === 1 ? cellAddress(r1, c1) : `${cellAddress(r1, c1)}:${cellAddress(r2, c2)}`
    if (count === 1) {
      value = cellInfo(doc, r1, c1)?.value || ' '
    } else {
      value = `${count} 个单元格`
    }
  }
  if (doc.sheet.addressEl) doc.sheet.addressEl.textContent = address
  if (doc.sheet.formulaEl) doc.sheet.formulaEl.textContent = value
}

function paintSheet(doc) {
  if (doc.kind !== 'excel' || !doc.sheet?.table) return
  const cells = doc.sheet.table.querySelectorAll('td.sheet-cell')
  for (const cell of cells) {
    cell.classList.remove('is-selected', 'is-origin', 'is-ai-locked', 'is-ai-composing')
  }
  if (doc.sheet.selection !== null) {
    const selection = doc.sheet.selection
    const { r1, r2, c1, c2 } = normalizeSheetSelection(selection)
    for (let row = r1; row <= r2; row += 1) {
      for (let col = c1; col <= c2; col += 1) {
        cellElement(doc, row, col)?.classList.add('is-selected')
      }
    }
    cellElement(doc, selection.anchor.row, selection.anchor.col)?.classList.add('is-origin')
  }
  for (const task of activeTasks(doc)) {
    if (task.kind !== 'cells' || !task.cells) continue
    for (const cell of task.cells) {
      cellElement(doc, cell.row, cell.col)?.classList.add('is-ai-locked')
    }
  }
  const composer = state.composer
  if (composer?.docId === doc.id && composer.type === 'sheet' && composer.selection) {
    for (const cell of selectedCellRefs(doc, composer.selection)) {
      cellElement(doc, cell.row, cell.col)?.classList.add('is-ai-composing')
    }
  }
  // The selected status values can change after an AI edit.
  for (const cell of cells) {
    if (cell.dataset.key === 'status') {
      const tone = statusTone(cell.textContent ?? '')
      if (tone === '') delete cell.dataset.status
      else cell.dataset.status = tone
    }
  }
  updateSheetFormula(doc)
}

/* ------------------------------------------------------------------ */
/* Selection candidates, AI bubble and composer                        */
/* ------------------------------------------------------------------ */

function normalizeSheetCandidate(doc) {
  const selection = doc.sheet.selection
  if (selection === null) return null
  if (doc.sheet.editing !== null) return null
  if (sheetSelectionHasLock(doc, selection)) return null
  return selection
}

function normalizeTextCandidate(doc, range) {
  if (!range || range.collapsed) return null
  if (!doc.paper?.contains(range.commonAncestorContainer)) return null
  if (!textSelectionIsEditable(doc, range)) return null
  if (textRangeLocked(doc, range) !== null) return null
  return range
}

function textSelectionIsEditable(doc, range) {
  if (!doc.paper?.contains(range.commonAncestorContainer)) return false
  const start = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement
  const end = range.endContainer.nodeType === Node.ELEMENT_NODE ? range.endContainer : range.endContainer.parentElement
  if (!start || !end) return false
  if (start.closest('[contenteditable="false"], .frontmatter-lock, .doc-shape-block, .doc-image-block, .word-figure, .word-callout, .word-running-head, .word-running-foot')) return false
  if (end.closest('[contenteditable="false"], .frontmatter-lock, .doc-shape-block, .doc-image-block, .word-figure, .word-callout, .word-running-head, .word-running-foot')) return false
  return true
}

function setCandidateFromTextSelection(doc, range) {
  clearCandidate()
  if (state.composer !== null) return
  const candidateRange = normalizeTextCandidate(doc, range)
  if (candidateRange === null) return
  state.candidate = { docId: doc.id, type: 'text', range: candidateRange }
  ensureBubble()
  state.els.bubble.hidden = false
  positionOverlays()
}

function setCandidateFromSheetSelection(doc) {
  clearCandidate()
  if (doc.id !== state.activeDocId) return
  if (state.composer !== null) return
  if (normalizeSheetCandidate(doc) === null) return
  state.candidate = { docId: doc.id, type: 'sheet', selection: structuredClone(doc.sheet.selection) }
  ensureBubble()
  state.els.bubble.hidden = false
  positionOverlays()
}

function clearCandidate() {
  state.candidate = null
  if (state.els.bubble) state.els.bubble.hidden = true
}

function ensureBubble() {
  if (state.els.bubble) return state.els.bubble
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'ai-selection-bubble'
  button.setAttribute('aria-label', 'AI 编辑选中内容')
  button.innerHTML = `<span class="bubble-sparkle">${icon('sparkle', 14)}</span><span>AI 编辑</span>`
  button.addEventListener('pointerdown', (event) => { event.preventDefault() })
  button.addEventListener('mousedown', (event) => { event.preventDefault() })
  button.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    const candidate = state.candidate
    if (candidate === null) return
    if (candidate.type === 'text') openComposerForText(candidate.docId, candidate.range)
    else openComposerForSheet(candidate.docId, candidate.selection)
  })
  state.els.overlay.appendChild(button)
  state.els.bubble = button
  return button
}

function openComposerForText(docId, range) {
  const doc = state.docs.get(docId)
  if (!doc || doc.kind === 'excel' || !range) return
  const text = normalizeText(range.toString())
  if (text === '') {
    showToast('选区为空，请重新选择文字')
    return
  }
  if (textRangeLocked(doc, range) !== null || !textSelectionIsEditable(doc, range)) {
    showToast('这个选区正在被 AI 修改，取消后才能继续编辑')
    return
  }
  const anchors = anchorRange(range)
  if (anchors === null) {
    showToast('无法固定选区，请重新选择文字')
    return
  }
  clearCandidate()
  clearNativeSelection()
  const composer = {
    docId,
    type: 'text',
    anchors,
    instruction: '',
    doc,
  }
  state.composer = composer
  state.els.overlay.insertAdjacentHTML('beforeend', composerElement(composer, text))
  bindComposer(composer, composerEl(composer))
  syncComposerLocks()
  queueOverlayUpdate()
  composerEl(composer)?.querySelector('.ai-composer-input')?.focus()
}

function openComposerForSheet(docId, selection) {
  const doc = state.docs.get(docId)
  if (!doc || doc.kind !== 'excel' || !selection) return
  if (sheetSelectionHasLock(doc, selection)) {
    showToast('选区中包含正在被 AI 修改的单元格')
    return
  }
  const cells = selectedCellRefs(doc, selection)
  if (cells.length === 0) {
    showToast('请先选择要编辑的单元格区域')
    return
  }
  clearCandidate()
  const composer = {
    docId,
    type: 'sheet',
    selection: structuredClone(selection),
    instruction: '',
    doc,
  }
  state.composer = composer
  state.els.overlay.insertAdjacentHTML('beforeend', composerElement(composer, sheetComposerSnippet(doc, selection)))
  bindComposer(composer, composerEl(composer))
  syncComposerLocks()
  queueOverlayUpdate()
  composerEl(composer)?.querySelector('.ai-composer-input')?.focus()
}

function composerEl(composer) {
  if (state.composer !== composer) return null
  return state.els.overlay.querySelector('#ai-composer')
}

function sheetComposerSnippet(doc, selection) {
  const cells = selectedCellRefs(doc, selection)
  const label = sheetSelectionLabel(selection)
  if (cells.length === 1) return `${label} · ${truncate(cells[0].value, 60)}`
  return `${label} · ${cells.length} 个单元格`
}

function composerElement(composer, _snippet) {
  return `<section class="ai-composer ai-composer--minimal" id="ai-composer" data-type="${composer.type}" role="dialog" aria-label="AI 编辑输入">
    <textarea class="ai-composer-input" rows="1" placeholder="描述修改要求，如：首行缩进 2 字符、字体改宋体…" aria-label="描述你想怎么改"></textarea>
    <button type="button" class="composer-send" data-composer-action="send" aria-label="发送给 AI" disabled>${icon('arrow-up', 16)}</button>
  </section>`
}

function bindComposer(composer, element) {
  if (!element) return
  const input = element.querySelector('.ai-composer-input')
  const send = element.querySelector('[data-composer-action="send"]')
  input.addEventListener('input', updateComposerSendState)
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeComposer()
      return
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      submitComposer()
    }
  })
  send.addEventListener('click', submitComposer)
}

function updateComposerSendState() {
  const element = document.querySelector('#ai-composer')
  if (!element) return
  const input = element.querySelector('.ai-composer-input')
  const send = element.querySelector('[data-composer-action="send"]')
  if (input && send) send.disabled = input.value.trim() === ''
}

function closeComposer() {
  if (state.composer === null) return
  const composer = state.composer
  state.composer = null
  const element = state.els.overlay.querySelector('#ai-composer')
  element?.remove()
  if (composer.type === 'text') removeAnchors(composer.anchors)
  syncComposerLocks()
  queueOverlayUpdate()
  if (composer.type === 'sheet' && composer.doc.id === state.activeDocId) {
    paintSheet(composer.doc)
  }
}

function clearNativeSelection() {
  window.getSelection()?.removeAllRanges()
}

function submitComposer() {
  const composer = state.composer
  if (composer === null) return
  const element = state.els.overlay.querySelector('#ai-composer')
  const input = element?.querySelector('.ai-composer-input')
  const instruction = input?.value.trim() ?? ''
  if (instruction === '') {
    showToast('先说清楚想让 AI 怎么改')
    input?.focus()
    return
  }
  const doc = composer.doc
  if (composer.type === 'text') {
    const targetRange = rangeFromAnchors(composer.anchors)
    if (!targetRange) {
      showToast('原选区已失效，请重新选择文字')
      return
    }
    if (textTaskLocked(doc, targetRange) !== null) {
      showToast('选区状态已发生变化，请重新选择文字')
      return
    }
    const task = makeTextTaskFromAnchors(doc, composer.anchors, instruction, false)
    if (task === null) return
    state.composer = null
    element?.remove()
    addTask(task)
  } else {
    if (composer.doc.sheet.selection === null) {
      showToast('选区已失效，请重新选择单元格')
      return
    }
    const task = createSheetTask(doc, composer.selection, instruction, false)
    if (task === null) return
    state.composer = null
    element?.remove()
    addTask(task)
  }
  syncComposerLocks()
  paintSheet(doc)
  clearNativeSelection()
  queueOverlayUpdate()
}

function syncComposerLocks() {
  syncHighlights()
  if (state.composer?.type === 'sheet') paintSheet(state.composer.doc)
  const doc = currentDoc()
  if (doc.kind === 'excel') {
    // If the previous composer targeted the current sheet, repaint without the
    // stale composing classes as well.
    paintSheet(doc)
  }
}

/* ------------------------------------------------------------------ */
/* Side panel and memory coordination                                  */
/* ------------------------------------------------------------------ */

function renderSidePanel() {
  const panel = state.els.panel
  if (!panel) return
  const doc = currentDoc()
  const owner = ownerOf(doc)
  const lead = leadOf()
  const active = activeTasks(doc)
  const activeCount = active.length
  const running = runningTasks(doc).length
  const queued = queuedTasks(doc).length
  const applied = appliedTasks(doc).length
  const badge = memoryBadge(doc)
  const rowProject = memoryRowStatus(doc, 'project')
  const rowLead = memoryRowStatus(doc, 'lead')
  const lastSync = doc.memory.lastSync
  const showSummary = lastSync !== null
  const progress = Math.min(100, Math.round((running / LIMITS.perDocument) * 100))
  const memoryRows = [
    ['项目共享记忆', rowProject, 'project'],
    [`${lead.name} · 当前会话`, rowLead, 'lead'],
    ['Bot profile', '不自动修改', 'profile'],
  ]
  const taskHtml = activeCount === 0
    ? `<div class="task-empty">
        <span class="empty-orbit">${icon('sparkles', 24)}</span>
        <strong>${applied > 0 ? `${applied} 处 AI 改写已完成` : '准备好和 AI 一起改文档'}</strong>
        <p>${applied > 0 ? '点击「完成共创」写入项目记忆，并把协调副本同步给主 Bot。' : '在文档中选中一段文字或一片单元格，点击浮出的「AI 编辑」。'}</p>
        ${applied === 0 && hasActiveTasks(doc) === false ? `<button type="button" class="text-action" data-action="demo-select">选中示例内容</button>` : ''}
      </div>`
    : `<div class="task-list" data-task-list>${active.map(taskCardHtml).join('')}</div>`
  panel.innerHTML = `
    <div class="panel-topline">
      <div class="panel-title-wrap"><span class="panel-title">共创运行</span><span class="live-indicator"><i></i>实时</span></div>
      <span class="panel-task-context">${escapeHtml(doc.taskId)} · ${escapeHtml(doc.taskTitle)}</span>
    </div>
    <section class="panel-card run-card">
      <div class="run-card-head">
        <div class="run-card-title">AI 并发</div>
        <span class="run-card-limit">每文档 ${LIMITS.perDocument} · 实例 ${LIMITS.perInstance} · 排队 ${LIMITS.queuePerDocument}</span>
      </div>
      <div class="run-numbers">
        <div class="run-stat"><span class="run-stat-label">进行中</span><span class="run-stat-value">${running}</span></div>
        <span class="run-stat-slash">/</span>
        <div class="run-stat"><span class="run-stat-label">排队</span><span class="run-stat-value run-stat-value--muted">${queued}</span></div>
        <button type="button" class="demo-button" data-action="demo-batch" title="在演示文档中并发改写 8 个独立区域">${icon('sparkles', 13)}并发演示</button>
      </div>
      <div class="run-meter" aria-hidden="true"><i style="width: ${progress}%"></i></div>
      <div class="run-foot">
        <span>实例 ${totalRunning()} / ${LIMITS.perInstance}</span>
        <span>人工编辑不占并发名额</span>
      </div>
    </section>
    <section class="panel-card tasks-card">
      <div class="card-heading">
        <div class="heading-left"><span>AI 编辑</span>${activeCount > 0 ? `<span class="count-badge">${activeCount}</span>` : ''}</div>
        ${activeCount > 0 ? `<button type="button" class="text-action text-action--quiet" data-action="cancel-all">取消全部</button>` : ''}
      </div>
      ${taskHtml}
    </section>
    <section class="panel-card memory-card">
      <div class="card-heading">
        <div class="heading-left"><span>记忆与主 Bot</span></div>
        <span class="memory-badge memory-badge--${badge.tone}">${escapeHtml(badge.label)}</span>
      </div>
      <div class="bot-pair">
        <div class="bot-pair-row">
          ${botAvatar(owner, 24)}<div class="bot-pair-copy"><strong>${escapeHtml(owner.name)}</strong><span>文档产出 Bot · 编辑身份</span></div>
        </div>
        <div class="bot-pair-row">
          ${botAvatar(lead, 24)}<div class="bot-pair-copy"><strong>${escapeHtml(lead.name)}</strong><span>项目主 Bot · 协调副本接收方</span></div>
        </div>
      </div>
      <div class="memory-rows">
        ${memoryRows.map(([label, value, key]) => `<div class="memory-row"><span>${escapeHtml(label)}</span><strong class="memory-value memory-value--${key}" data-memory-row="${key}">${escapeHtml(value)}</strong></div>`).join('')}
      </div>
      <p class="memory-note">开始时读取 Bot 记忆快照，完成时写入一条摘要；项目内容不写入主 Bot 跨项目私有记忆。</p>
      ${showSummary ? `<button type="button" class="summary-link" data-action="show-summary">${doc.memory.synced ? '查看本次摘要' : '查看上次摘要'}${icon('chevron-right', 13)}</button>` : ''}
    </section>
    <div class="panel-footnote"><span class="footnote-dot"></span>交互预览 · AI 回复由本地规则模拟</div>
  `
  if (doc.kind === 'excel') paintSheet(doc)
}

function taskCardHtml(task) {
  const owner = ownerOf(state.docs.get(task.docId))
  const statusText = task.status === 'queued' ? '排队中' : task.status === 'ready' ? '等待落笔' : 'AI 改写中'
  const label = truncate(task.instruction, 24)
  return `<article class="task-card task-card--${task.status}" data-task-id="${task.id}">
    <div class="task-card-head">
      <span class="task-chip">${escapeHtml(label)}</span>
      <span class="task-status">${task.status === 'queued' ? icon('clock', 12) : '<span class="spinner"></span>'}${statusText}</span>
    </div>
    <p class="task-snippet">“${escapeHtml(truncate(task.snippet, 58))}”</p>
    <div class="task-card-foot"><span class="task-owner">${botAvatar(owner, 16)}<span>${escapeHtml(owner.name)}</span></span><button type="button" class="task-cancel" data-action="cancel-task" data-task-id="${task.id}">取消</button></div>
  </article>`
}

/* ------------------------------------------------------------------ */
/* Selection lock checks and task lifecycle                           */
/* ------------------------------------------------------------------ */

function comparePoints(nodeA, offsetA, nodeB, offsetB) {
  const pointA = document.createRange()
  const pointB = document.createRange()
  pointA.setStart(nodeA, offsetA)
  pointA.collapse(true)
  pointB.setStart(nodeB, offsetB)
  pointB.collapse(true)
  return pointA.compareBoundaryPoints(Range.START_TO_START, pointB)
}

function rangeWithTextBoundaries(range) {
  if (!range || range.collapsed) return range
  const root = range.commonAncestorContainer
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return range
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let first = null
  let last = null
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (node.length === 0 || !range.intersectsNode(node)) continue
    const start = node === range.startContainer ? range.startOffset : 0
    const end = node === range.endContainer ? range.endOffset : node.length
    if (end <= start) continue
    if (node.nodeValue.slice(start, end).trim() === '') continue
    if (first === null) first = { node, offset: start }
    last = { node, offset: end }
  }
  if (first === null || last === null) return range
  const normalized = range.cloneRange()
  normalized.setStart(first.node, first.offset)
  normalized.setEnd(last.node, last.offset)
  return normalized
}

function anchorRange(rawRange) {
  const range = rangeWithTextBoundaries(rawRange)
  const startMarker = document.createComment('ai-anchor-start')
  const endMarker = document.createComment('ai-anchor-end')
  const startBoundary = range.cloneRange()
  startBoundary.collapse(true)
  const endBoundary = range.cloneRange()
  endBoundary.collapse(false)
  try {
    endBoundary.insertNode(endMarker)
    startBoundary.insertNode(startMarker)
  } catch (error) {
    console.error(error)
    startMarker.remove()
    endMarker.remove()
    return null
  }
  return { startMarker, endMarker }
}

function rangeFromAnchors(anchors) {
  if (!anchors?.startMarker?.isConnected || !anchors?.endMarker?.isConnected) return null
  try {
    const range = document.createRange()
    range.setStartAfter(anchors.startMarker)
    range.setEndBefore(anchors.endMarker)
    return range
  } catch {
    return null
  }
}

function removeAnchors(anchors) {
  if (anchors?.startMarker?.isConnected) anchors.startMarker.remove()
  if (anchors?.endMarker?.isConnected) anchors.endMarker.remove()
}

function topLevelBlocksForRange(paper, range) {
  if (!paper || !range) return []
  return [...paper.children].filter((child) => {
    if (child.nodeType !== Node.ELEMENT_NODE) return false
    try {
      return range.intersectsNode(child)
    } catch {
      return false
    }
  })
}

/* Record ranges keep live block references instead of boundary comments.
   Comments around a block get swept into the next whole-paragraph selection, so a
   repeated AI edit can move the text out of its paragraph and leave it empty. */
function setTaskUndoBlocks(task, blocks) {
  task.undoBlocks = [...blocks]
  return task.undoBlocks
}

function blockRangeFromUndoBlocks(task) {
  const blocks = task.undoBlocks
  if (!blocks?.length || blocks.some((block) => !block.isConnected)) return null
  try {
    const range = document.createRange()
    range.setStartBefore(blocks[0])
    range.setEndAfter(blocks[blocks.length - 1])
    return range
  } catch {
    return null
  }
}

function stripComments(fragment) {
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_COMMENT)
  const comments = []
  while (walker.nextNode()) comments.push(walker.currentNode)
  for (const comment of comments) comment.remove()
  return fragment
}

function snapshotBlockRange(task) {
  const range = blockRangeFromUndoBlocks(task)
  if (!range) return { html: '', text: '' }
  const fragment = stripComments(range.cloneContents())
  const wrapper = document.createElement('div')
  wrapper.appendChild(fragment)
  return { html: wrapper.innerHTML, text: wrapper.textContent ?? '' }
}

function targetLabelForBlocks(doc, blocks) {
  if (!doc?.paper || !blocks?.length) return ''
  const children = [...doc.paper.children]
  if (blocks.length === children.length) return '全文'
  const first = children.indexOf(blocks[0])
  const last = children.indexOf(blocks[blocks.length - 1])
  if (blocks.length === 1) {
    const block = blocks[0]
    if (block.tagName === 'TABLE') return '表格'
    if (/^H[1-6]$/.test(block.tagName)) return truncate(block.textContent.trim(), 18) || '标题'
    if (block.tagName === 'UL' || block.tagName === 'OL') return '列表'
    if (block.tagName === 'BLOCKQUOTE') return '引用'
  }
  return first === last ? `第 ${first + 1} 段` : `第 ${first + 1}–${last + 1} 段`
}

function rangeOverlaps(selection, target) {
  if (selection.collapsed) {
    return comparePoints(selection.startContainer, selection.startOffset, target.startContainer, target.startOffset) >= 0
      && comparePoints(selection.startContainer, selection.startOffset, target.endContainer, target.endOffset) <= 0
  }
  return comparePoints(selection.startContainer, selection.startOffset, target.endContainer, target.endOffset) < 0
    && comparePoints(target.startContainer, target.startOffset, selection.endContainer, selection.endOffset) < 0
}

function textTaskLocked(doc, range) {
  for (const task of activeTasks(doc)) {
    if (task.kind !== 'range') continue
    const taskRange = rangeFromAnchors(task.anchors)
    if (taskRange && rangeOverlaps(range, taskRange)) return task
  }
  return null
}

function textRangeLocked(doc, range) {
  const task = textTaskLocked(doc, range)
  if (task !== null) return task
  const composer = state.composer
  if (composer?.docId === doc.id && composer.type === 'text') {
    const composerRange = rangeFromAnchors(composer.anchors)
    if (composerRange && rangeOverlaps(range, composerRange)) return { id: 'composer', status: 'composing' }
  }
  return null
}

function lockedRangeFor(doc, range) {
  return textRangeLocked(doc, range)
}

function makeTextTaskFromAnchors(doc, anchors, instruction, batch) {
  const range = rangeFromAnchors(anchors)
  if (!range) {
    showToast('原选区已失效，请重新选择文字')
    return null
  }
  const originalText = normalizeText(range.toString())
  if (originalText === '') {
    showToast('选区内没有可改写的文字')
    return null
  }
  if (activeTasks(doc).length >= LIMITS.queuePerDocument) {
    showToast(`当前文档的 AI 任务已达排队上限（${LIMITS.queuePerDocument}）`)
    return null
  }
  const plan = parseDocumentInstruction(instruction)
  if (!plan.supported) {
    showToast(plan.unsupported ?? '这项文档操作暂不支持')
    return null
  }
  if (doc.kind === 'markdown' && plan.format) {
    const unsupported = ['fontFamily', 'fontSizePt', 'fontSizeDelta', 'color', 'backgroundColor', 'underline', 'firstLineIndent', 'hangingIndent', 'textAlign', 'lineHeight']
      .filter((key) => plan.format[key] !== undefined)
    if (unsupported.length > 0) {
      showToast('Markdown 只支持标题、列表、引用、粗体、斜体、删除线、表格和图片等标准格式；字体、字号、颜色、缩进与行距请在 Word 文档中设置。', { duration: 5200, tone: 'warning' })
      return null
    }
  }
  if (plan.fullDocument && plan.rewrite) {
    showToast('整篇改写暂不支持，请选中要改写的文字')
    return null
  }
  if (plan.mark) {
    if (plan.fullDocument) {
      showToast('请选中要标注的文字，暂不支持全文标注')
      return null
    }
    if (doc.kind === 'markdown') {
      if (plan.mark.style === 'highlight') plan.mark.downgraded = true
      plan.mark.style = 'bold'
    } else if (plan.mark.style === 'auto') {
      plan.mark.style = 'highlight'
    }
    if (plan.mark.style === 'highlight' && !plan.mark.color) plan.mark.color = '#FFF2CC'
    if (plan.mark.downgraded) {
      showToast('Markdown 不支持高亮，已用加粗标注重点词汇', { duration: 5200, tone: 'warning' })
    }
  }
  const targetBlocks = plan.fullDocument
    ? [...doc.paper.children].filter((child) => child.nodeType === Node.ELEMENT_NODE)
    : topLevelBlocksForRange(doc.paper, range)
  for (const active of activeTasks(doc)) {
    if (active.kind !== 'range') continue
    const activeRange = rangeFromAnchors(active.anchors)
    if (!activeRange) continue
    const activeBlocks = active.targetBlocks ?? topLevelBlocksForRange(doc.paper, activeRange)
    if (activeBlocks.some((block) => targetBlocks.includes(block))) {
      showToast('这个段落已有 AI 修改在进行，完成后再试')
      return null
    }
  }
  return {
    id: `task-${++state.sequence}`,
    docId: doc.id,
    kind: 'range',
    status: 'queued',
    instruction,
    label: plan.mark ? '标注关键词' : modeLabel(instruction),
    snippet: truncate(originalText, 64),
    originalText,
    anchors,
    targetBlocks,
    plan,
    summary: plan.summary,
    targetLabel: targetLabelForBlocks(doc, targetBlocks),
    createdAt: Date.now(),
    batch: batch === true,
  }
}

function createTextTask(doc, range, instruction, batch) {
  if (activeTasks(doc).length >= LIMITS.queuePerDocument) {
    showToast(`当前文档的 AI 任务已达排队上限（${LIMITS.queuePerDocument}）`)
    return null
  }
  const anchors = anchorRange(range)
  if (anchors === null) {
    showToast('无法固定选区，请重新选择文字')
    return null
  }
  const task = makeTextTaskFromAnchors(doc, anchors, instruction, batch)
  if (task === null) removeAnchors(anchors)
  return task
}

const SHEET_STYLE_FORMAT_KEYS = ['fontFamily', 'fontSizePt', 'fontSizeDelta', 'color', 'backgroundColor', 'bold', 'italic', 'underline', 'strike', 'textAlign']

function sheetRawCellValue(doc, row, col) {
  return cellInfo(doc, row, col)?.value ?? ''
}

function sheetCellIsFormula(raw) {
  return typeof raw === 'string' && raw.trim().startsWith('=')
}

function sheetFormulaTargetCells(doc, selection, direct) {
  const refs = selectedCellRefs(doc, selection)
  if (direct) return refs
  return refs.filter((cell) => {
    const raw = textValue(cell.value).trim()
    return raw === '' || sheetCellIsFormula(raw)
  })
}

function sheetInstructionFunction(source) {
  if (/(求和|总计|加总|总和|自动合计|计算合计|sum\b)/i.test(source)) return { name: 'SUM', label: '求和' }
  if (/(平均值|平均|均数|average\b)/i.test(source)) return { name: 'AVERAGE', label: '平均值' }
  if (/(最大值|最大|max\b)/i.test(source)) return { name: 'MAX', label: '最大值' }
  if (/(最小值|最小|min\b)/i.test(source)) return { name: 'MIN', label: '最小值' }
  if (/(计数|多少项|count\b)/i.test(source)) return { name: 'COUNT', label: '计数' }
  if (/合计/.test(source)) return { name: 'SUM', label: '合计' }
  return null
}

function sheetNumericInDirection(doc, row, col, direction) {
  const values = []
  if (direction === 'horizontal') {
    for (let current = col - 1; current >= 0; current -= 1) {
      const raw = sheetRawCellValue(doc, row, current)
      if (textValue(raw).trim() === '') break
      if (sheetCellIsFormula(raw) || numericCellValue(raw) !== null) {
        values.unshift({ row, col: current })
        continue
      }
      break
    }
  } else {
    for (let current = row - 1; current >= 2; current -= 1) {
      const raw = sheetRawCellValue(doc, current, col)
      if (textValue(raw).trim() === '') break
      if (sheetCellIsFormula(raw) || numericCellValue(raw) !== null) {
        values.unshift({ row: current, col })
        continue
      }
      break
    }
  }
  return values
}

function sheetFormulaRangeForCell(doc, row, col, direction) {
  const cells = sheetNumericInDirection(doc, row, col, direction)
  if (cells.length === 0) return null
  const first = cells[0]
  const last = cells[cells.length - 1]
  if (direction === 'horizontal') {
    return `${columnLetter(first.col)}${row}:${columnLetter(last.col)}${row}`
  }
  return `${columnLetter(col)}${first.row}:${columnLetter(col)}${last.row}`
}

function sheetBuildPlan(doc, selection, instruction) {
  const source = String(instruction ?? '').trim()
  if (source === '') return { supported: false, unsupported: '请输入修改要求' }
  const ops = []
  const labels = []
  const docPlan = parseDocumentInstruction(source)
  const styleFormat = {}
  for (const key of SHEET_STYLE_FORMAT_KEYS) {
    if (docPlan.format?.[key] !== undefined) styleFormat[key] = docPlan.format[key]
  }
  const hasStyle = Object.keys(styleFormat).length > 0
  if (hasStyle) {
    if (styleFormat.fontFamily !== undefined) styleFormat.fontFamilyLabel = docPlan.format.fontFamilyLabel
    if (styleFormat.fontSizePt !== undefined || styleFormat.fontSizeDelta !== undefined) styleFormat.fontSizeLabel = docPlan.format.fontSizeLabel
    if (styleFormat.color !== undefined) styleFormat.colorLabel = docPlan.format.colorLabel
    if (styleFormat.backgroundColor !== undefined) styleFormat.highlightLabel = docPlan.format.highlightLabel
    ops.push({ type: 'style', format: styleFormat })
    if (styleFormat.bold === true) labels.push('加粗')
    if (styleFormat.bold === false) labels.push('取消加粗')
    if (styleFormat.italic === true) labels.push('斜体')
    if (styleFormat.italic === false) labels.push('取消斜体')
    if (styleFormat.underline === true) labels.push('下划线')
    if (styleFormat.underline === false) labels.push('取消下划线')
    if (styleFormat.strike === true) labels.push('删除线')
    if (styleFormat.strike === false) labels.push('取消删除线')
    if (styleFormat.fontFamily) labels.push(`字体${docPlan.format.fontFamilyLabel ?? ''}`)
    if (styleFormat.fontSizePt !== undefined) labels.push(`字号${docPlan.format.fontSizeLabel ?? ''}`)
    if (styleFormat.fontSizeDelta !== undefined) labels.push(docPlan.format.fontSizeLabel ?? '字号调整')
    if (styleFormat.color) labels.push(`${docPlan.format.colorLabel ?? ''}文字`)
    if (styleFormat.backgroundColor) labels.push(`${docPlan.format.highlightLabel ?? ''}填充`)
    if (styleFormat.textAlign) labels.push(textAlignLabel(styleFormat.textAlign))
  }

  let numberFormat = null
  const decimalsMatch = source.match(/(?:保留|小数点后|小数)\s*(\d+|[一二两三四五六七八九十]+)\s*位/) || source.match(/(\d+|[一二两三四五六七八九十]+)\s*位小数/)
  const decimals = decimalsMatch ? Number(parseChineseDigits(decimalsMatch[1])) : undefined
  if (/百分比|百分数|百分号|%格式|设为百分|显示百分/.test(source)) {
    numberFormat = { type: 'percent', decimals: decimals ?? 0 }
  } else if (/人民币|货币|金额格式|设为金额|显示为金额|元格式/.test(source)) {
    numberFormat = { type: 'currency', decimals: decimals ?? 2 }
  } else if (/(取整|整数|不要小数|无小数|去掉小数)/.test(source)) {
    numberFormat = { type: 'integer' }
  } else if (decimals !== undefined && /(小数|保留)/.test(source)) {
    numberFormat = { type: 'number', decimals }
  }
  if (numberFormat) {
    ops.push({ type: 'number-format', format: numberFormat })
    if (numberFormat.type === 'percent') labels.push('百分比格式')
    else if (numberFormat.type === 'currency') labels.push('金额格式')
    else if (numberFormat.type === 'integer') labels.push('整数格式')
    else labels.push(`保留 ${numberFormat.decimals} 位小数`)
  }

  const unmerge = /(取消合并|拆分|取消合并单元格|解除合并)/.test(source)
  const merge = !unmerge && /(合并单元格|合并所选|合并选区|合并区域|合并)/.test(source)
  if (merge || unmerge) {
    ops.push({ type: unmerge ? 'unmerge' : 'merge' })
    labels.push(unmerge ? '取消合并' : '合并单元格')
  }

  const fillBlank = /(空值|空白|空缺|缺失)/.test(source) && /(填充|填补|补齐|补全|填为|改为|设为|填0|补0)/.test(source)
  if (fillBlank) {
    ops.push({ type: 'fill', value: source.includes('0') ? '0' : '0' })
    labels.push('填充空白单元格')
  }

  const direction = /(横向|向右|每行|行内|行末|左侧)/.test(source) ? 'horizontal' : 'vertical'
  const explicitRange = source.match(/([A-Z]{1,3}\d+)\s*[:：]\s*([A-Z]{1,3}\d+)/i)
  const directFormulaMatch = source.match(/=[\s]*([A-Za-z0-9_+\-*/^(),.:"'!%$<>=&\s]+)/)
  let formulaSpec = null
  if (directFormulaMatch) {
    const formula = directFormulaMatch[1].trim()
    if (formula !== '') {
      formulaSpec = { kind: 'direct', formula: `=${formula}` }
      labels.push('填写公式')
    }
  }
  if (formulaSpec === null) {
    const fn = sheetInstructionFunction(source)
    const hasOtherOps = ops.length > 0
    const bareTotalOnly = fn?.name === 'SUM' && /合计/.test(source) && !/(求和|总计|加总|总和|自动合计|计算合计|sum\b)/i.test(source)
    if (fn && !(bareTotalOnly && hasOtherOps)) {
      formulaSpec = {
        kind: 'aggregate',
        name: fn.name,
        functionLabel: fn.label,
        direction,
        range: explicitRange ? `${explicitRange[1].toUpperCase()}:${explicitRange[2].toUpperCase()}` : null,
        explicit: Boolean(explicitRange),
      }
      labels.push(fn.label)
    }
  }

  const hasFillOrStyleOrMerge = ops.length > 0
  let replace = null
  if (!hasFillOrStyleOrMerge && !formulaSpec) {
    const direct = source.match(/(?:把|将)(.+?)(?:改为|改成|替换为|替换成)(.+)$/)
    if (direct && !/(格式|字体|颜色|背景|字号|加粗|斜体|下划线|公式|合计|求和|平均)/.test(source)) {
      replace = { from: direct[1].trim(), to: direct[2].trim() }
      ops.push({ type: 'replace', ...replace })
      labels.push(`替换为“${replace.to}”`)
    }
  }

  if (formulaSpec) {
    const targets = sheetFormulaTargetCells(doc, selection, formulaSpec.kind === 'direct')
    if (targets.length === 0) {
      return { supported: false, unsupported: '请选中要填写公式的空单元格或已有公式的单元格' }
    }
    if (formulaSpec.kind === 'aggregate' && !formulaSpec.range) {
      const canInfer = targets.some((cell) => sheetFormulaRangeForCell(doc, cell.row, cell.col, formulaSpec.direction) !== null)
      if (!canInfer) {
        return { supported: false, unsupported: '这些单元格上方或左侧没有可计算的数值' }
      }
    }
    ops.push({ type: 'formula', ...formulaSpec })
  }

  if (ops.length === 0) {
    if (/(插入|删除).*(行|列)|(行|列).*(插入|删除)/.test(source) || /(排序|筛选|去重|冻结|边框|透视表|图表|批注)/.test(source)) {
      return { supported: false, unsupported: '这项表格操作暂不支持' }
    }
    ops.push({ type: 'rewrite' })
    const rewriteLabel = modeLabel(source)
    labels.push(rewriteLabel)
  }

  return {
    supported: true,
    summary: labels.join('、') || '表格修改',
    labels,
    ops,
    selection: structuredClone(selection),
  }
}

function parseChineseDigits(value) {
  if (/^\d+$/.test(value)) return Number(value)
  const digits = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
  return digits[value] ?? 2
}

function createSheetTask(doc, selection, instruction, batch) {
  const cells = selectedCellRefs(doc, selection).map((cell) => ({
    row: cell.row,
    col: cell.col,
    key: cell.key,
    value: cell.value,
  }))
  if (cells.length === 0) {
    showToast('没有可处理的单元格')
    return null
  }
  if (activeTasks(doc).length >= LIMITS.queuePerDocument) {
    showToast(`当前文档的 AI 任务已达排队上限（${LIMITS.queuePerDocument}）`)
    return null
  }
  const plan = sheetBuildPlan(doc, selection, instruction)
  if (!plan.supported) {
    showToast(plan.unsupported ?? '这项表格操作暂不支持')
    return null
  }
  const label = sheetSelectionLabel(selection)
  const snippet = cells.length === 1
    ? `${label} · ${truncate(cells[0].value, 48)}`
    : `${label} · ${cells.length} 个单元格`
  return {
    id: `task-${++state.sequence}`,
    docId: doc.id,
    kind: 'cells',
    status: 'queued',
    instruction,
    label,
    snippet,
    summary: plan.summary,
    targetLabel: label,
    cells,
    selection: structuredClone(selection),
    plan,
    createdAt: Date.now(),
    batch: batch === true,
  }
}

function addTask(task) {
  if (task === null) return
  const doc = state.docs.get(task.docId)
  if (!doc) return
  state.tasks.set(task.id, task)
  doc.tasks.push(task)
  state.queue.push(task)
  clearCandidate()
  pumpQueue()
  scheduleChrome()
  queueOverlayUpdate()
}

function prepareSheetTask(doc, task) {
  const updates = []
  const plan = task.plan
  if (!plan) {
    task.updates = []
    task.prepareError = '缺少表格修改计划'
    return
  }
  for (const op of plan.ops) {
    if (op.type === 'rewrite') {
      task.prepareError = '请使用 AI 改写这项内容'
    } else if (op.type === 'fill') {
      for (const cell of selectedCellRefs(doc, task.selection)) {
        if (textValue(cell.value).trim() === '') updates.push({ row: cell.row, col: cell.col, value: op.value })
      }
    } else if (op.type === 'replace') {
      for (const cell of selectedCellRefs(doc, task.selection)) {
        const raw = textValue(cell.value)
        if (sheetCellIsFormula(raw) || !raw.includes(op.from)) continue
        updates.push({ row: cell.row, col: cell.col, value: raw.split(op.from).join(op.to) })
      }
    } else if (op.type === 'formula') {
      const targets = sheetFormulaTargetCells(doc, task.selection, op.kind === 'direct')
      for (const cell of targets) {
        let formula = null
        if (op.kind === 'direct') {
          formula = op.formula
        } else if (op.range) {
          formula = `=${op.name}(${op.range})`
        } else {
          const range = sheetFormulaRangeForCell(doc, cell.row, cell.col, op.direction)
          if (range) formula = `=${op.name}(${range})`
        }
        if (formula) updates.push({ row: cell.row, col: cell.col, value: formula })
      }
    }
  }
  task.updates = updates
  const valueOp = plan.ops.some((op) => ['formula', 'fill', 'replace', 'rewrite'].includes(op.type))
  if (valueOp && updates.length === 0) {
    let message = '选区内没有可应用的修改'
    if (plan.ops.some((op) => op.type === 'formula')) message = '没有可填写公式的单元格'
    if (plan.ops.some((op) => op.type === 'fill')) message = '选区里没有空白单元格'
    if (plan.ops.some((op) => op.type === 'replace')) message = '选区里没有找到要替换的文字'
    task.prepareError = message
  }
  return updates
}

function sheetRewriteCandidates(task) {
  return (task.cells ?? []).filter((cell) => {
    const raw = textValue(cell.value).trim()
    if (raw === '') return false
    if (sheetCellIsFormula(raw)) return false
    if (/^[0-9]|^[¥￥$%+\-]/.test(raw)) return false
    return true
  })
}

function documentContextForTask(doc, task) {
  var newline = String.fromCharCode(10)
  var tab = String.fromCharCode(9)
  if (doc.kind === 'excel') {
    var workbook = doc.sheet && doc.sheet.workbook ? doc.sheet.workbook : null
    if (!workbook) return { kind: 'excel', title: doc.fileName, outline: '', text: '', currentSection: '' }
    var columns = workbook.columns || []
    var labels = columns.map(function (column) { return column.label || column.key })
    var lines = [labels.join(tab)]
    var maxRows = Math.min(workbook.rows.length, 160)
    for (var i = 0; i < maxRows; i += 1) {
      var row = workbook.rows[i]
      lines.push(columns.map(function (column) {
        var value = row[column.key]
        return String(value === undefined || value === null ? '' : value)
      }).join(tab))
    }
    var selectedRows = []
    var cells = Array.isArray(task && task.cells) ? task.cells : []
    for (var c = 0; c < cells.length; c += 1) {
      if (selectedRows.indexOf(cells[c].row) === -1) selectedRows.push(cells[c].row)
    }
    selectedRows.sort(function (a, b) { return a - b })
    var current = ['工作表：' + (doc.sheet.activeSheet || doc.fileName), '表头：' + labels.join(tab)]
    for (var r = 0; r < Math.min(selectedRows.length, 12); r += 1) {
      var rowIndex = selectedRows[r]
      var source = workbook.rows[rowIndex - 1]
      if (source) {
        current.push('第 ' + rowIndex + ' 行：' + columns.map(function (column) {
          var value = source[column.key]
          return String(value === undefined || value === null ? '' : value)
        }).join(tab))
      }
    }
    return {
      kind: 'excel',
      title: doc.fileName,
      outline: labels.join(' / '),
      text: doc.documentBrief ? '' : lines.join(newline).slice(0, 30000) + (workbook.rows.length > maxRows ? newline + '…（其余行已省略）' : ''),
      currentSection: current.join(newline).slice(0, 6000),
    }
  }
  var paper = doc.paper
  var rawText = paper && paper.innerText ? String(paper.innerText).trim() : ''
  var outline = ''
  if (paper) {
    var headings = []
    var nodes = paper.querySelectorAll('h1,h2,h3,h4,h5,h6')
    for (var h = 0; h < nodes.length && h < 60; h += 1) {
      var heading = nodes[h].innerText.trim()
      if (heading) headings.push(heading)
    }
    outline = headings.join(' / ')
  }
  var currentSection = ''
  var targetBlocks = Array.isArray(task && task.targetBlocks) ? task.targetBlocks : []
  if (paper && targetBlocks.length > 0) {
    var blocks = Array.prototype.slice.call(paper.children)
    var indices = []
    for (var b = 0; b < targetBlocks.length; b += 1) {
      var index = blocks.indexOf(targetBlocks[b])
      if (index >= 0) indices.push(index)
    }
    if (indices.length > 0) {
      var first = Math.max(0, Math.min.apply(null, indices) - 1)
      var last = Math.min(blocks.length - 1, Math.max.apply(null, indices) + 1)
      var excerpt = []
      for (var k = first; k <= last; k += 1) {
        var blockText = blocks[k].innerText.trim()
        if (!blockText) continue
        excerpt.push(targetBlocks.indexOf(blocks[k]) >= 0 ? '【选区所在块】' + newline + blockText : blockText)
      }
      currentSection = excerpt.join(newline).slice(0, 6000)
    }
  }
  return {
    kind: doc.kind,
    title: doc.fileName,
    outline: outline,
    text: doc.documentBrief ? '' : rawText.slice(0, 30000) + (rawText.length > 30000 ? newline + '…（全文已截断）' : ''),
    currentSection: currentSection,
  }
}

async function prepareEmbeddedSheetTask(doc, task) {
  const candidates = sheetRewriteCandidates(task)
  if (candidates.length === 0) {
    task.updates = []
    task.prepareError = '选区里没有可改写的文字'
    return
  }
  const controller = new AbortController()
  task.aiController = controller
  const context = documentContextForTask(doc, task)
  try {
    const results = []
    for (const cell of candidates) {
      if (controller.signal.aborted) throw new Error('AI 任务已取消。')
      const reply = await rewriteEmbeddedText({
        path: doc.embed.path,
        ownerBotId: doc.ownerBotId,
        instruction: task.instruction + '。保持它作为表格单元格的简短表达，不要新增事实。',
        originalText: cell.value,
        documentContext: context,
        documentBrief: doc.documentBrief,
        signal: controller.signal,
      })
      doc.documentBrief = textValue(reply.documentBrief) || doc.documentBrief
      results.push({
        row: cell.row,
        col: cell.col,
        original: normalizeText(cell.value),
        value: normalizeText(textValue(reply.text)),
      })
    }
    task.updates = results
      .filter((item) => item.value !== '' && item.value !== item.original)
      .sort((left, right) => left.row - right.row || left.col - right.col)
      .map(({ row, col, value }) => ({ row, col, value }))
    if (task.updates.length === 0) task.prepareError = 'AI 没有返回可应用的修改'
  } catch (error) {
    controller.abort()
    throw error
  } finally {
    task.aiController = null
  }
}

async function startTask(task) {
  const doc = state.docs.get(task.docId)
  if (!doc) return
  task.status = 'running'
  task.startedAt = Date.now()
  if (task.kind === 'range') {
    if (task.plan ? task.plan.rewrite : true) {
      if (EMBED && doc.embed) {
        const controller = new AbortController()
        task.aiController = controller
        try {
          const reply = await rewriteEmbeddedText({
            path: doc.embed.path,
            ownerBotId: doc.ownerBotId,
            instruction: task.instruction,
            originalText: task.originalText,
            documentContext: documentContextForTask(doc, task),
            documentBrief: doc.documentBrief,
            signal: controller.signal,
          })
          if (task.status !== 'running') return
          task.resultText = textValue(reply.text)
          doc.documentBrief = textValue(reply.documentBrief) || doc.documentBrief
        } catch (error) {
          if (task.status !== 'running') return
          failTask(task, error instanceof Error && error.message ? error.message : 'AI 改写失败')
          return
        } finally {
          task.aiController = null
        }
      } else {
        failTask(task, '当前文档暂不支持 AI 改写')
        return
      }
    } else if (task.plan?.mark) {
      if (EMBED && doc.embed) {
        const controller = new AbortController()
        task.aiController = controller
        try {
          const reply = await rewriteEmbeddedText({
            path: doc.embed.path,
            ownerBotId: doc.ownerBotId,
            instruction: task.instruction,
            originalText: task.originalText,
            documentContext: documentContextForTask(doc, task),
            documentBrief: doc.documentBrief,
            mode: 'mark',
            signal: controller.signal,
          })
          if (task.status !== 'running') return
          task.terms = Array.isArray(reply.terms)
            ? reply.terms.filter((term) => typeof term === 'string' && term.trim() !== '')
            : []
          if (task.terms.length === 0) {
            failTask(task, '没有识别到可以标注的重点词汇')
            return
          }
          doc.documentBrief = textValue(reply.documentBrief) || doc.documentBrief
        } catch (error) {
          if (task.status !== 'running') return
          failTask(task, error instanceof Error && error.message ? error.message : 'AI 标注失败')
          return
        } finally {
          task.aiController = null
        }
      } else {
        failTask(task, '当前文档暂不支持 AI 标注')
        return
      }
    }
  } else {
    const needsRewrite = !task.plan || task.plan.ops.some((op) => op.type === 'rewrite')
    if (EMBED && doc.embed && needsRewrite) {
      try {
        await prepareEmbeddedSheetTask(doc, task)
      } catch (error) {
        if (task.status !== 'running') return
        failTask(task, error instanceof Error && error.message ? error.message : 'AI 改写失败')
        return
      }
    } else {
      prepareSheetTask(doc, task)
    }
    if (task.prepareError) {
      failTask(task, task.prepareError)
      return
    }
  }
  if (task.status !== 'running') return
  const delay = EMBED ? EMBED_TASK_DELAY_MS : Math.round(TASK_DELAY_MS.min + Math.random() * (TASK_DELAY_MS.max - TASK_DELAY_MS.min))
  task.timer = setTimeout(() => finishTimerTask(task), delay)
}

function finishTimerTask(task) {
  task.timer = null
  if (task.status !== 'running') return
  const doc = state.docs.get(task.docId)
  if (!doc) return
  if (doc.composingText) {
    task.status = 'ready'
    scheduleChrome()
    return
  }
  applyTask(task)
}

function flushReadyTasks(doc) {
  if (doc.composingText) return
  const ready = doc.tasks.filter((task) => task.status === 'ready')
  if (ready.length === 0) return
  for (const task of ready) applyTask(task)
}

function pumpQueue() {
  let changed = false
  for (let index = 0; index < state.queue.length;) {
    const task = state.queue[index]
    if (task.status !== 'queued') {
      state.queue.splice(index, 1)
      continue
    }
    const doc = state.docs.get(task.docId)
    if (!doc) {
      state.queue.splice(index, 1)
      continue
    }
    if (runningTasks(doc).length >= LIMITS.perDocument) {
      index += 1
      continue
    }
    if (totalRunning() >= LIMITS.perInstance) break
    state.queue.splice(index, 1)
    startTask(task)
    changed = true
  }
  if (changed) scheduleChrome()
}

function failTask(task, message) {
  if (task.kind === 'range') removeAnchors(task.anchors)
  task.status = 'failed'
  task.error = message
  task.finishedAt = Date.now()
  const doc = state.docs.get(task.docId)
  if (doc?.composer) doc.composer = null
  showToast(message)
  pumpQueue()
  scheduleChrome()
  queueOverlayUpdate()
}

function applyTask(task) {
  const doc = state.docs.get(task.docId)
  if (!doc) return
  if (task.status !== 'running' && task.status !== 'ready') return
  if (task.kind === 'range') {
    applyTextTask(doc, task)
  } else {
    applySheetTask(doc, task)
  }
}

const READONLY_CONTENT_SELECTOR = '[contenteditable="false"], .frontmatter-lock, .doc-shape-block, .doc-image-block, .word-figure, .word-callout, .word-running-head, .word-running-foot, .word-summary'

function isReadonlyContent(node) {
  const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement
  return Boolean(element?.closest?.(READONLY_CONTENT_SELECTOR))
}

function collectTextSegments(doc, range, fullDocument) {
  const walker = document.createTreeWalker(doc.paper, NodeFilter.SHOW_TEXT)
  const segments = []
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.nodeValue || node.nodeValue.trim() === '') continue
    if (isReadonlyContent(node)) continue
    if (fullDocument) {
      segments.push({ node, start: 0, end: node.nodeValue.length })
      continue
    }
    if (!range || !range.intersectsNode(node)) continue
    let start = 0
    let end = node.nodeValue.length
    if (range.startContainer === node) start = range.startOffset
    if (range.endContainer === node) end = range.endOffset
    if (start < end) segments.push({ node, start, end })
  }
  return segments
}

function collectParagraphBlocks(doc, range, targetBlocks, fullDocument, selector) {
  const blocks = []
  for (const element of doc.paper.querySelectorAll(selector)) {
    if (isReadonlyContent(element)) continue
    const top = topLevelBlockFor(doc.paper, element)
    if (targetBlocks?.length && top && !targetBlocks.includes(top)) continue
    if (!fullDocument) {
      try {
        if (!range.intersectsNode(element)) continue
      } catch {
        continue
      }
    }
    blocks.push(element)
  }
  return blocks
}

function wrapTextSegment(node, start, end, style) {
  if (start >= end || Object.keys(style).length === 0) return null
  let target = node
  if (end < target.nodeValue.length) target.splitText(end)
  if (start > 0) target = target.splitText(start)
  const span = document.createElement('span')
  for (const [property, value] of Object.entries(style)) {
    span.style[property] = value
  }
  target.parentNode?.insertBefore(span, target)
  span.appendChild(target)
  return span
}

function inlineStyleForPlan(plan, parentStyle) {
  const format = plan.format ?? {}
  const style = {}
  if (format.fontFamily !== undefined) style.fontFamily = format.fontFamily
  if (format.color !== undefined) style.color = format.color
  if (format.backgroundColor !== undefined) style.backgroundColor = format.backgroundColor
  if (format.bold !== undefined) style.fontWeight = format.bold ? '700' : '400'
  if (format.italic !== undefined) style.fontStyle = format.italic ? 'italic' : 'normal'
  if (format.fontSizePt !== undefined) style.fontSize = `${format.fontSizePt}pt`
  if (format.fontSizeDelta !== undefined) {
    const size = Number.parseFloat(parentStyle?.fontSize ?? '') || 14
    style.fontSize = `${Math.max(6, size + format.fontSizeDelta)}px`
  }
  if (format.underline !== undefined || format.strike !== undefined) {
    const existing = (parentStyle?.textDecorationLine ?? 'none').split(/\s+/).filter((part) => part && part !== 'none')
    const lines = new Set(existing)
    if (format.underline === true) lines.add('underline')
    if (format.underline === false) lines.delete('underline')
    if (format.strike === true) lines.add('line-through')
    if (format.strike === false) lines.delete('line-through')
    style.textDecorationLine = lines.size > 0 ? [...lines].join(' ') : 'none'
  }
  return style
}

function applyInlineFormatPlan(doc, range, plan, fullDocument) {
  const format = plan.format ?? {}
  const inlineKeys = ['fontFamily', 'fontSizePt', 'fontSizeDelta', 'color', 'backgroundColor', 'bold', 'italic', 'underline', 'strike']
  if (!inlineKeys.some((key) => key in format)) return
  const segments = collectTextSegments(doc, range, fullDocument)
  for (const segment of segments) {
    const parentStyle = segment.node.parentElement ? getComputedStyle(segment.node.parentElement) : null
    const style = inlineStyleForPlan(plan, parentStyle)
    wrapTextSegment(segment.node, segment.start, segment.end, style)
  }
}

function applyParagraphFormatPlan(doc, range, plan, targetBlocks, fullDocument) {
  const format = plan.format ?? {}
  const allSelector = 'p, li, blockquote, h1, h2, h3, h4, h5, h6'
  const bodySelector = 'p, li, blockquote'
  if (format.lineHeight !== undefined || format.textAlign !== undefined) {
    for (const block of collectParagraphBlocks(doc, range, targetBlocks, fullDocument, allSelector)) {
      if (format.lineHeight !== undefined) block.style.lineHeight = String(format.lineHeight)
      if (format.textAlign !== undefined) block.style.textAlign = format.textAlign
    }
  }
  if (format.firstLineIndent !== undefined || format.hangingIndent !== undefined) {
    for (const block of collectParagraphBlocks(doc, range, targetBlocks, fullDocument, bodySelector)) {
      if (format.firstLineIndent !== undefined) {
        block.style.textIndent = format.firstLineIndent === '0em' ? '' : format.firstLineIndent
      }
      if (format.hangingIndent !== undefined) {
        block.style.textIndent = `-${format.hangingIndent}`
        block.style.paddingLeft = format.hangingIndent
      }
    }
  }
}

function rgbToHex(color) {
  if (!color) return '无'
  const value = String(color).trim()
  if (value === 'transparent' || value === 'rgba(0, 0, 0, 0)') return '无'
  const match = value.match(/rgba?\(([^)]+)\)/i)
  if (!match) return value
  const parts = match[1].split(',').map((part) => Number.parseFloat(part.trim()))
  if (parts.length >= 4 && parts[3] === 0) return '无'
  const [r, g, b] = parts.slice(0, 3).map((part) => Math.max(0, Math.min(255, Math.round(part))))
  return `#${[r, g, b].map((part) => part.toString(16).padStart(2, '0')).join('')}`
}

function firstFontFamily(value) {
  return String(value ?? '').split(',')[0].replace(/["']/g, '').trim() || '默认'
}

function cssIndentLabel(value, fontSize) {
  const numeric = Number.parseFloat(value ?? '0')
  if (!Number.isFinite(numeric) || Math.abs(numeric) < 0.01) return '无'
  if (String(value).endsWith('px') && fontSize > 0) {
    return `${Math.round((numeric / fontSize) * 100) / 100} 字符`
  }
  return String(value)
}

function cssLineHeightLabel(value, fontSize) {
  if (!value || value === 'normal') return '自动'
  const numeric = Number.parseFloat(value)
  if (!Number.isFinite(numeric)) return value
  if (String(value).endsWith('px') && fontSize > 0) return `${Math.round((numeric / fontSize) * 100) / 100} 倍`
  return String(value)
}

function textAlignLabel(value) {
  const map = { start: '左对齐', left: '左对齐', center: '居中对齐', right: '右对齐', end: '右对齐', justify: '两端对齐' }
  return map[value] ?? value ?? '左对齐'
}

function decorationLabel(value) {
  const parts = String(value ?? 'none').split(/\s+/)
  if (parts.includes('underline') && parts.includes('line-through')) return '下划线 + 删除线'
  if (parts.includes('underline')) return '下划线'
  if (parts.includes('line-through')) return '删除线'
  return '无'
}

function collectFormatBefore(doc, plan, range, targetBlocks, fullDocument) {
  const format = plan.format ?? {}
  const segments = collectTextSegments(doc, range, fullDocument)
  const sampleParent = segments[0]?.node.parentElement ?? null
  const textStyle = sampleParent ? getComputedStyle(sampleParent) : null
  const allBlocks = collectParagraphBlocks(doc, range, targetBlocks, fullDocument, 'p, li, blockquote, h1, h2, h3, h4, h5, h6')
  const bodyBlocks = collectParagraphBlocks(doc, range, targetBlocks, fullDocument, 'p, li, blockquote')
  const sampleBlock = allBlocks[0] ?? null
  const bodyBlock = bodyBlocks[0] ?? sampleBlock
  const blockStyle = sampleBlock ? getComputedStyle(sampleBlock) : null
  const bodyStyle = bodyBlock ? getComputedStyle(bodyBlock) : null
  const fontSizePx = Number.parseFloat(textStyle?.fontSize ?? blockStyle?.fontSize ?? '0') || 0
  const decoration = String(textStyle?.textDecorationLine ?? 'none')
  const weight = textStyle?.fontWeight ?? '400'
  return {
    fontFamily: textStyle ? firstFontFamily(textStyle.fontFamily) : '继承',
    fontSizePx,
    fontSizeLabel: textStyle?.fontSize ?? '继承',
    color: rgbToHex(textStyle?.color),
    backgroundColor: rgbToHex(textStyle?.backgroundColor),
    fontWeight: Number.isFinite(Number.parseFloat(weight)) ? Number.parseFloat(weight) : weight,
    fontStyle: textStyle?.fontStyle ?? 'normal',
    underline: decoration.includes('underline'),
    strike: decoration.includes('line-through'),
    textIndent: bodyStyle ? cssIndentLabel(bodyStyle.textIndent, Number.parseFloat(bodyStyle.fontSize) || fontSizePx) : '无',
    lineHeight: blockStyle ? cssLineHeightLabel(blockStyle.lineHeight, Number.parseFloat(blockStyle.fontSize) || fontSizePx) : '自动',
    textAlign: blockStyle ? textAlignLabel(blockStyle.textAlign) : '左对齐',
  }
}

function indentValueLabel(value) {
  if (!value) return '无'
  const numeric = Number.parseFloat(value)
  if (!Number.isFinite(numeric) || numeric === 0) return '无'
  return `${Math.round(numeric * 100) / 100} 字符`
}

function buildFormatChanges(plan, before) {
  const format = plan.format ?? {}
  const changes = []
  if (format.fontFamily !== undefined) changes.push({ label: '字体', before: before.fontFamily, after: format.fontFamilyLabel ?? '已修改' })
  if (format.fontSizePt !== undefined) changes.push({ label: '字号', before: before.fontSizeLabel, after: format.fontSizeLabel ?? `${format.fontSizePt}pt` })
  if (format.fontSizeDelta !== undefined) {
    const next = before.fontSizePx > 0 ? `${Math.round((before.fontSizePx + format.fontSizeDelta) * 10) / 10}px` : (format.fontSizeDelta > 0 ? '加大' : '缩小')
    changes.push({ label: '字号', before: before.fontSizeLabel, after: next })
  }
  if (format.color !== undefined) changes.push({ label: '文字颜色', before: before.color, after: format.colorLabel ?? format.color })
  if (format.backgroundColor !== undefined) changes.push({ label: '高亮', before: before.backgroundColor, after: format.highlightLabel ?? format.backgroundColor })
  if (format.bold !== undefined) changes.push({ label: '加粗', before: before.fontWeight >= 600 ? '是' : '否', after: format.bold ? '是' : '否' })
  if (format.italic !== undefined) changes.push({ label: '斜体', before: before.fontStyle === 'italic' ? '是' : '否', after: format.italic ? '是' : '否' })
  if (format.underline !== undefined) changes.push({ label: '下划线', before: before.underline ? '是' : '否', after: format.underline ? '是' : '否' })
  if (format.strike !== undefined) changes.push({ label: '删除线', before: before.strike ? '是' : '否', after: format.strike ? '是' : '否' })
  if (format.firstLineIndent !== undefined) changes.push({ label: '首行缩进', before: before.textIndent, after: indentValueLabel(format.firstLineIndent) })
  if (format.hangingIndent !== undefined) changes.push({ label: '悬挂缩进', before: before.textIndent, after: indentValueLabel(format.hangingIndent) })
  if (format.lineHeight !== undefined) changes.push({ label: '行距', before: before.lineHeight, after: `${format.lineHeight} 倍` })
  if (format.textAlign !== undefined) changes.push({ label: '对齐', before: before.textAlign, after: textAlignLabel(format.textAlign) })
  return changes
}

function replaceTextRange(range, text) {
  range.deleteContents()
  const fragment = document.createDocumentFragment()
  const paragraphs = text.split(/\n+/)
  paragraphs.forEach((part, index) => {
    if (index > 0) fragment.appendChild(document.createElement('br'))
    fragment.appendChild(document.createTextNode(part))
  })
  range.insertNode(fragment)
}

function collectMarkSegments(doc, range) {
  const walker = document.createTreeWalker(doc.paper, NodeFilter.SHOW_TEXT)
  const segments = []
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.nodeValue) continue
    if (isReadonlyContent(node)) continue
    if (!range.intersectsNode(node)) continue
    let start = 0
    let end = node.nodeValue.length
    if (range.startContainer === node) start = range.startOffset
    if (range.endContainer === node) end = range.endOffset
    if (start < end) segments.push({ node, start, end })
  }
  return segments
}

function normalizeWithRawMap(raw) {
  let normalized = ''
  const rawIndexes = []
  let started = false
  let pendingSpace = false
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    if (ch.trim() === '') {
      if (started) pendingSpace = true
      continue
    }
    if (pendingSpace) {
      normalized += ' '
      rawIndexes.push(i - 1)
      pendingSpace = false
    }
    normalized += ch
    rawIndexes.push(i)
    started = true
  }
  return { normalized, rawIndexes }
}

function wrapMarkSegment(node, start, end, mark) {
  let target = node
  if (end < target.nodeValue.length) target.splitText(end)
  if (start > 0) target = target.splitText(start)
  if (target.parentElement && target.parentElement.closest('[data-ai-mark]')) return null
  const wrapper = document.createElement(mark.style === 'bold' ? 'strong' : 'mark')
  wrapper.setAttribute('data-ai-mark', mark.style)
  target.parentNode.insertBefore(wrapper, target)
  wrapper.appendChild(target)
  return wrapper
}

function applyMarkTerms(doc, range, terms, mark) {
  const segments = collectMarkSegments(doc, range)
  const chars = []
  let raw = ''
  for (const segment of segments) {
    for (let i = segment.start; i < segment.end; i += 1) {
      chars.push({ node: segment.node, offset: i })
      raw += segment.node.nodeValue[i]
    }
  }
  const mapped = normalizeWithRawMap(raw)
  if (mapped.normalized === '') return []
  const candidates = []
  for (const term of terms) {
    if (typeof term !== 'string') continue
    const value = term.trim()
    const index = mapped.normalized.indexOf(value)
    if (value === '' || index < 0) continue
    const start = mapped.rawIndexes[index]
    const end = index + value.length < mapped.rawIndexes.length
      ? mapped.rawIndexes[index + value.length]
      : raw.length
    if (start < end) candidates.push({ term: value, start, end })
  }
  candidates.sort((left, right) => (right.end - right.start) - (left.end - left.start) || left.start - right.start)
  const chosen = []
  const occupied = []
  for (const item of candidates) {
    if (occupied.some(([start, end]) => item.start < end && item.end > start)) continue
    occupied.push([item.start, item.end])
    chosen.push(item)
  }
  chosen.sort((left, right) => right.start - left.start)
  const applied = []
  for (const item of chosen) {
    let appliedAny = false
    let index = item.start
    while (index < item.end) {
      const node = chars[index].node
      let end = index
      while (end < item.end && chars[end].node === node) end += 1
      const pieceStart = chars[index].offset
      const pieceEnd = chars[end - 1].offset + 1
      if (wrapMarkSegment(node, pieceStart, pieceEnd, mark) !== null) appliedAny = true
      index = end
    }
    if (appliedAny) applied.push(item)
  }
  return applied.sort((left, right) => left.start - right.start).map((item) => item.term)
}

function applyTextTask(doc, task) {
  const range = rangeFromAnchors(task.anchors)
  if (!range) {
    failTask(task, '原选区已不存在，AI 结果没有覆盖任何内容')
    return
  }
  const current = normalizeText(range.toString())
  if (current !== task.originalText) {
    failTask(task, '选区内容在处理期间发生了变化，已保留当前内容')
    return
  }
  const plan = task.plan ?? { format: {}, rewrite: true, fullDocument: false, summary: '' }
  const isMark = plan.mark !== undefined && plan.mark !== null
  const result = plan.rewrite ? normalizeText(task.resultText ?? '') : null
  if (plan.rewrite && result === '') {
    failTask(task, 'AI 没有返回可应用的文字')
    return
  }
  if (!plan.rewrite && !isMark && Object.keys(plan.format ?? {}).length === 0) {
    failTask(task, '没有可执行的修改')
    return
  }
  if (isMark && (!Array.isArray(task.terms) || task.terms.length === 0)) {
    failTask(task, 'AI 没有返回可标注的重点词汇')
    return
  }
  const blocks = task.targetBlocks ?? topLevelBlocksForRange(doc.paper, range)
  if (!blocks || blocks.length === 0) {
    failTask(task, '找不到要修改的段落')
    return
  }
  const fullDocument = plan.fullDocument === true
  setTaskUndoBlocks(task, blocks)
  task.beforeSnapshot = snapshotBlockRange(task)
  const beforeFormat = collectFormatBefore(doc, plan, range, blocks, fullDocument)
  try {
    if (isMark) {
      const applied = applyMarkTerms(doc, range, task.terms, plan.mark)
      if (applied.length === 0) {
        failTask(task, '没有找到可以标注的重点词汇')
        return
      }
      task.appliedTerms = applied
    } else {
      let workingRange = range
      if (plan.rewrite) {
        replaceTextRange(range, result)
        workingRange = rangeFromAnchors(task.anchors) ?? range
      }
      applyInlineFormatPlan(doc, workingRange, plan, fullDocument)
      applyParagraphFormatPlan(doc, workingRange, plan, blocks, fullDocument)
    }
  } catch (error) {
    console.error(error)
    const restoreRange = blockRangeFromUndoBlocks(task)
    if (restoreRange && task.beforeSnapshot) {
      restoreRange.deleteContents()
      const template = document.createElement('template')
      template.innerHTML = task.beforeSnapshot.html
      restoreRange.insertNode(template.content)
    }
    failTask(task, '应用 AI 修改时失败，文档已保持原样')
    return
  }
  removeAnchors(task.anchors)
  task.afterSnapshot = snapshotBlockRange(task)
  const changes = isMark ? [] : buildFormatChanges(plan, beforeFormat)
  const diff = {}
  if (plan.rewrite) {
    diff.beforeText = task.originalText
    diff.afterText = result
  }
  if (isMark) {
    diff.type = 'mark'
    diff.terms = task.appliedTerms ?? task.terms
  } else {
    if (changes.length > 0) diff.changes = changes
    diff.type = plan.rewrite ? (changes.length > 0 ? 'mixed' : 'text') : 'props'
  }
  task.diff = diff
  task.targetLabel = targetLabelForBlocks(doc, blocks)
  task.status = 'applied'
  task.finishedAt = Date.now()
  touchDocument(doc, { manual: false })
  noteTaskApplied(task)
  pumpQueue()
  scheduleChrome()
  queueOverlayUpdate()
}

function sheetStyleSnapshot(doc, refs) {
  return refs.map((cell) => ({
    row: cell.row,
    col: cell.col,
    style: structuredClone(sheetCellStyle(doc, cell.row, cell.col)),
  }))
}

function sheetFormatSnapshot(doc, refs) {
  return refs.map((cell) => ({
    row: cell.row,
    col: cell.col,
    format: structuredClone(sheetCellFormat(doc, cell.row, cell.col)),
  }))
}

function sheetFormatName(format) {
  if (!format) return '常规'
  if (format.type === 'percent') return `百分比格式${format.decimals ? `（${format.decimals} 位小数）` : ''}`
  if (format.type === 'currency') return '金额格式'
  if (format.type === 'integer') return '整数格式'
  return `保留 ${format.decimals ?? 0} 位小数`
}

function sheetSampleBefore(doc, selection) {
  const refs = selectedCellRefs(doc, selection)
  const sample = refs[0]
  const element = sample ? cellElement(doc, sample.row, sample.col) : null
  const style = element ? getComputedStyle(element) : null
  const decoration = String(style?.textDecorationLine ?? 'none')
  const weight = style?.fontWeight ?? '400'
  return {
    fontFamily: style ? firstFontFamily(style.fontFamily) : '继承',
    fontSizePx: Number.parseFloat(style?.fontSize ?? '0') || 0,
    fontSizeLabel: style?.fontSize ?? '继承',
    color: rgbToHex(style?.color),
    backgroundColor: rgbToHex(style?.backgroundColor),
    fontWeight: Number.isFinite(Number.parseFloat(weight)) ? Number.parseFloat(weight) : weight,
    fontStyle: style?.fontStyle ?? 'normal',
    underline: decoration.includes('underline'),
    strike: decoration.includes('line-through'),
    textIndent: '无',
    lineHeight: '自动',
    textAlign: style ? textAlignLabel(style.textAlign) : '左对齐',
  }
}

function applySheetStyleFormat(doc, refs, format) {
  const fontSizeDelta = format.fontSizeDelta
  for (const cell of refs) {
    const key = sheetKey(cell.row, cell.col)
    const style = { ...(doc.sheet.styles.get(key) ?? {}) }
    if (format.fontFamily !== undefined) style.fontFamily = format.fontFamily
    if (format.fontSizePt !== undefined) style.fontSize = `${format.fontSizePt}pt`
    if (fontSizeDelta !== undefined) {
      const element = cellElement(doc, cell.row, cell.col)
      const current = element ? Number.parseFloat(getComputedStyle(element).fontSize) : 0
      const base = Number.isFinite(current) && current > 0 ? current : (Number.parseFloat(style.fontSize ?? '') || 13)
      style.fontSize = `${Math.max(6, base + fontSizeDelta)}px`
    }
    if (format.color !== undefined) style.color = format.color
    if (format.backgroundColor !== undefined) style.backgroundColor = format.backgroundColor
    if (format.bold !== undefined) {
      style.fontWeight = format.bold ? '700' : '400'
    }
    if (format.italic !== undefined) {
      style.fontStyle = format.italic ? 'italic' : 'normal'
    }
    if (format.underline !== undefined || format.strike !== undefined) {
      const lines = new Set(String(style.textDecoration ?? '').split(/\s+/).filter(Boolean))
      if (format.underline === true) lines.add('underline')
      if (format.underline === false) lines.delete('underline')
      if (format.strike === true) lines.add('line-through')
      if (format.strike === false) lines.delete('line-through')
      style.textDecoration = lines.size > 0 ? [...lines].join(' ') : ''
    }
    if (format.textAlign !== undefined) style.textAlign = format.textAlign
    if (Object.keys(style).length > 0) doc.sheet.styles.set(key, style)
    else doc.sheet.styles.delete(key)
  }
}

function sheetDuplicateRow(selection) {
  const { r1, r2, c1, c2 } = normalizeSheetSelection(selection)
  return r1 === r2 && c1 === c2
}

function sheetValidateMergePlan(doc, task) {
  const { r1, r2, c1, c2 } = normalizeSheetSelection(task.selection)
  const mergeOps = task.plan?.ops.filter((op) => op.type === 'merge' || op.type === 'unmerge') ?? []
  if (mergeOps.length === 0) return null
  const intersects = doc.sheet.merges.some((merge) => !(merge.row2 < r1 || merge.row1 > r2 || merge.col2 < c1 || merge.col1 > c2))
  if (mergeOps.some((op) => op.type === 'merge')) {
    if (r1 === r2 && c1 === c2) return '请选中至少两个单元格再合并'
    if (intersects) return '选区与已有合并单元格重叠，请先取消原合并'
  }
  if (mergeOps.some((op) => op.type === 'unmerge') && !intersects) return '选区内没有合并单元格'
  return null
}

function applySheetTask(doc, task) {
  const cells = task.cells ?? []
  for (const cell of cells) {
    const info = cellInfo(doc, cell.row, cell.col)
    if (!info || info.value !== cell.value) {
      failTask(task, '选区内容在处理期间发生了变化，已保留当前内容')
      return
    }
  }
  const plan = task.plan
  const ops = plan?.ops ?? []
  const updates = task.updates ?? []
  const styleOps = ops.filter((op) => op.type === 'style')
  const formatOps = ops.filter((op) => op.type === 'number-format')
  const mergeOps = ops.filter((op) => op.type === 'merge' || op.type === 'unmerge')
  const selectionRefs = selectedCellRefs(doc, task.selection)
  if (mergeOps.length > 0) {
    const mergeError = sheetValidateMergePlan(doc, task)
    if (mergeError) {
      failTask(task, mergeError)
      return
    }
  }
  if (plan && styleOps.length === 0 && formatOps.length === 0 && mergeOps.length === 0 && updates.length === 0) {
    failTask(task, '选区内没有可应用的修改')
    return
  }

  const updateTargets = [...new Map(updates.map((update) => [sheetKey(update.row, update.col), { row: update.row, col: update.col }])).values()]
  task.beforeCells = updateTargets.map((cell) => ({ ...cell, value: cellInfo(doc, cell.row, cell.col)?.value ?? '' }))
  task.beforeStyles = styleOps.length > 0 ? sheetStyleSnapshot(doc, selectionRefs) : null
  task.beforeFormats = formatOps.length > 0 ? sheetFormatSnapshot(doc, selectionRefs) : null
  task.beforeMerges = mergeOps.length > 0 ? structuredClone(doc.sheet.merges) : null
  const styleFormat = styleOps[0]?.format ?? null
  const styleBefore = styleOps.length > 0 ? sheetSampleBefore(doc, task.selection) : null
  const firstSelection = selectionRefs[0]
  const formatBefore = formatOps.length > 0 && firstSelection
    ? sheetCellFormat(doc, firstSelection.row, firstSelection.col)
    : null

  for (const update of updates) {
    const column = doc.sheet.workbook.columns[update.col]
    if (!column) continue
    if (update.row === 1) {
      column.label = update.value
    } else {
      const dataRow = doc.sheet.workbook.rows[update.row - 2]
      if (dataRow) dataRow[column.key] = update.value
    }
  }
  for (const op of styleOps) applySheetStyleFormat(doc, selectionRefs, op.format)
  for (const op of formatOps) {
    for (const cell of selectionRefs) {
      const key = sheetKey(cell.row, cell.col)
      doc.sheet.formats.set(key, structuredClone(op.format))
    }
  }
  for (const op of mergeOps) {
    const { r1, r2, c1, c2 } = normalizeSheetSelection(task.selection)
    if (op.type === 'merge') {
      doc.sheet.merges.push({ row1: r1, col1: c1, row2: r2, col2: c2 })
    } else {
      doc.sheet.merges = doc.sheet.merges.filter((merge) => merge.row2 < r1 || merge.row1 > r2 || merge.col2 < c1 || merge.col1 > c2)
    }
  }

  task.afterCells = updateTargets.map((cell) => ({ ...cell, value: cellInfo(doc, cell.row, cell.col)?.value ?? '' }))
  task.afterStyles = styleOps.length > 0 ? sheetStyleSnapshot(doc, selectionRefs) : null
  task.afterFormats = formatOps.length > 0 ? sheetFormatSnapshot(doc, selectionRefs) : null
  task.afterMerges = mergeOps.length > 0 ? structuredClone(doc.sheet.merges) : null

  const changes = []
  for (const after of task.afterCells) {
    const before = task.beforeCells.find((cell) => cell.row === after.row && cell.col === after.col)
    if (!before || before.value === after.value) continue
    changes.push({ cell: after.row === 1 ? '表头' : cellAddress(after.row, after.col), before: before.value, after: after.value })
  }
  if (styleBefore && styleFormat) {
    changes.push(...buildFormatChanges({ format: styleFormat }, styleBefore))
  }
  if (formatOps.length > 0) {
    const nextFormat = formatOps[0].format
    changes.push({ label: '数字格式', before: sheetFormatName(formatBefore), after: sheetFormatName(nextFormat) })
  }
  if (mergeOps.some((op) => op.type === 'merge')) {
    changes.push({ cell: sheetSelectionLabel(task.selection), before: '未合并', after: '已合并' })
  }
  if (mergeOps.some((op) => op.type === 'unmerge')) {
    changes.push({ cell: sheetSelectionLabel(task.selection), before: '已合并', after: '未合并' })
  }
  task.undoKinds = {
    cells: updateTargets.length > 0,
    styles: styleOps.length > 0,
    formats: formatOps.length > 0,
    merges: mergeOps.length > 0,
  }
  task.diff = { type: 'cells', changes }
  task.targetLabel = sheetSelectionLabel(task.selection ?? { anchor: { row: cells[0]?.row ?? 1, col: cells[0]?.col ?? 0 }, focus: { row: cells[0]?.row ?? 1, col: cells[0]?.col ?? 0 } })
  task.status = 'applied'
  task.finishedAt = Date.now()
  touchDocument(doc, { manual: false })
  renderSheetTable(doc)
  noteTaskApplied(task)
  pumpQueue()
  scheduleChrome()
  queueOverlayUpdate()
}

function cancelTask(taskId) {
  if (typeof taskId !== 'string') return
  const task = state.tasks.get(taskId) ?? [...state.docs.values()].flatMap((doc) => doc.tasks).find((item) => item.id === taskId)
  if (!task) return
  if (!['queued', 'running', 'ready'].includes(task.status)) return
  if (task.timer) clearTimeout(task.timer)
  task.timer = null
  if (task.aiController) task.aiController.abort()
  task.aiController = null
  if (task.kind === 'range') removeAnchors(task.anchors)
  task.status = 'cancelled'
  task.finishedAt = Date.now()
  state.tasks.delete(task.id)
  const queueIndex = state.queue.indexOf(task)
  if (queueIndex >= 0) state.queue.splice(queueIndex, 1)
  pumpQueue()
  scheduleChrome()
  queueOverlayUpdate()
}

function restoreBlockSnapshot(task) {
  const range = blockRangeFromUndoBlocks(task)
  if (!range) return false
  const current = snapshotBlockRange(task)
  if (current.html !== task.afterSnapshot?.html) return false
  try {
    range.deleteContents()
    const template = document.createElement('template')
    template.innerHTML = task.beforeSnapshot?.html ?? ''
    range.insertNode(template.content)
    return true
  } catch (error) {
    console.error(error)
    return false
  }
}

function restoreSheetSnapshot(doc, task) {
  if (!task.undoKinds) {
    if (!task.beforeCells || !task.afterCells) return false
    for (const after of task.afterCells) {
      const info = cellInfo(doc, after.row, after.col)
      if (!info || info.value !== after.value) return false
    }
    for (const before of task.beforeCells) {
      const column = doc.sheet.workbook.columns[before.col]
      if (!column) continue
      if (before.row === 1) column.label = before.value
      else {
        const dataRow = doc.sheet.workbook.rows[before.row - 2]
        if (dataRow) dataRow[column.key] = before.value
      }
    }
  } else {
    if (!canUndoTask(task)) return false
    if (task.undoKinds.cells) {
      for (const before of task.beforeCells ?? []) {
        const column = doc.sheet.workbook.columns[before.col]
        if (!column) continue
        if (before.row === 1) column.label = before.value
        else {
          const dataRow = doc.sheet.workbook.rows[before.row - 2]
          if (dataRow) dataRow[column.key] = before.value
        }
      }
    }
    if (task.undoKinds.styles) {
      for (const before of task.beforeStyles ?? []) {
        const key = sheetKey(before.row, before.col)
        if (before.style) doc.sheet.styles.set(key, structuredClone(before.style))
        else doc.sheet.styles.delete(key)
      }
    }
    if (task.undoKinds.formats) {
      for (const before of task.beforeFormats ?? []) {
        const key = sheetKey(before.row, before.col)
        if (before.format) doc.sheet.formats.set(key, structuredClone(before.format))
        else doc.sheet.formats.delete(key)
      }
    }
    if (task.undoKinds.merges) {
      doc.sheet.merges = structuredClone(task.beforeMerges ?? [])
    }
  }
  task.status = 'undone'
  task.undoneAt = Date.now()
  touchDocument(doc, { manual: false })
  renderSheetTable(doc)
  scheduleChrome()
  queueOverlayUpdate()
  return true
}

function latestUndoableTask() {
  const doc = currentDoc()
  if (!doc) return null
  return [...doc.tasks]
    .filter((task) => task.status === 'applied')
    .sort((left, right) => (right.finishedAt ?? 0) - (left.finishedAt ?? 0))
    .find((task) => canUndoTask(task)) ?? null
}

function undoTaskRecord(taskId) {
  if (typeof taskId !== 'string') return false
  const task = state.tasks.get(taskId) ?? [...state.docs.values()].flatMap((doc) => doc.tasks).find((item) => item.id === taskId)
  if (!task || task.status !== 'applied') return false
  const doc = state.docs.get(task.docId)
  if (!doc) return false
  if (task.kind === 'range') {
    if (!restoreBlockSnapshot(task)) {
      showToast('这处内容之后已有修改，不能直接回撤，请先处理后续修改', { tone: 'warning' })
      return false
    }
    task.status = 'undone'
    task.undoneAt = Date.now()
    touchDocument(doc, { manual: false })
    scheduleChrome()
    queueOverlayUpdate()
    return true
  }
  if (task.kind === 'cells') {
    if (!restoreSheetSnapshot(doc, task)) {
      showToast('这处单元格之后已有修改，不能直接回撤', { tone: 'warning' })
      return false
    }
    return true
  }
  return false
}

function cancelAllTasks(doc) {
  for (const task of activeTasks(doc)) cancelTask(task.id)
}

function embedPaperHtml(doc) {
  const clone = doc.paper.cloneNode(true)
  const comments = []
  const walker = document.createTreeWalker(clone, NodeFilter.SHOW_COMMENT)
  while (walker.nextNode()) comments.push(walker.currentNode)
  for (const node of comments) node.remove()
  return clone.innerHTML
}

function collectSheetFormulaResults(doc) {
  const results = []
  const columns = doc.sheet.workbook.columns.length
  const rowCount = doc.sheet.workbook.rows.length + 1
  for (let row = 1; row <= rowCount; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const info = cellInfo(doc, row, col)
      if (!info) continue
      const raw = typeof info.value === 'string' ? info.value.trim() : ''
      if (!raw.startsWith('=')) continue
      const result = evaluateSheetCell(doc, row, col)
      if (typeof result === 'number' && !Number.isFinite(result)) continue
      if (typeof result === 'number' || typeof result === 'string' || typeof result === 'boolean') {
        results.push([sheetKey(row, col), result])
      }
    }
  }
  return results
}

function embedSavePayload(doc) {
  if (doc.kind === 'excel') {
    return {
      kind: 'excel',
      workbook: structuredClone({
        sheets: doc.sheet.workbook.sheets,
        columns: doc.sheet.workbook.columns,
        rows: doc.sheet.workbook.rows,
      }),
      sheetStyles: [...doc.sheet.styles.entries()].map(([key, style]) => [key, { ...style }]),
      sheetFormats: [...doc.sheet.formats.entries()].map(([key, format]) => [key, { ...format }]),
      sheetMerges: structuredClone(doc.sheet.merges),
      sheetFormulaResults: collectSheetFormulaResults(doc),
    }
  }
  return { kind: doc.kind, html: embedPaperHtml(doc) }
}

function embedSaveErrorMessage(error) {
  return error instanceof Error && error.message !== '' ? error.message : '保存失败，请稍后重试。'
}

function reportEmbedSaveFailure(doc, error) {
  const message = embedSaveErrorMessage(error)
  const previous = doc.embedSaveError instanceof Error ? doc.embedSaveError.message : ''
  if (previous !== message) showToast(message, { duration: 5200, tone: 'warning' })
  doc.embedSaveError = error
}

function scheduleEmbedSave(doc) {
  if (!EMBED || !doc.embed) return
  if (doc.embedSaveTimer) clearTimeout(doc.embedSaveTimer)
  doc.embedSaveTimer = setTimeout(() => {
    doc.embedSaveTimer = null
    void flushEmbedSave(doc).catch((error) => {
      reportEmbedSaveFailure(doc, error)
    })
  }, SAVE_DELAY_MS)
}

async function flushEmbedSave(doc) {
  if (!EMBED || !doc.embed) return doc.version
  if (doc.embedSaveTimer) {
    clearTimeout(doc.embedSaveTimer)
    doc.embedSaveTimer = null
  }
  if (doc.embedSaving) {
    doc.embedSaveAgain = true
    return doc.embedSaving
  }
  const run = async () => {
    let revision = doc.embed.revision
    do {
      doc.embedSaveAgain = false
      const result = await saveEmbeddedDocument(doc.embed.path, revision, embedSavePayload(doc))
      revision = result.revision
      doc.embed.revision = revision
    } while (doc.embedSaveAgain)
    doc.saveState = 'saved'
    doc.embedSaveError = null
    if (doc.id === state.activeDocId) updateSaveState()
    return revision
  }
  doc.embedSaving = run().catch((error) => {
    doc.saveState = 'error'
    if (doc.id === state.activeDocId) updateSaveState()
    throw error
  }).finally(() => {
    doc.embedSaving = null
  })
  return doc.embedSaving
}

function embedCompletionChanges(doc) {
  const labels = doc.tasks
    .filter((task) => task.status === 'applied')
    .map((task) => task.summary || task.label || task.instruction)
    .filter((label) => typeof label === 'string' && label.trim() !== '')
  if (doc.manualEdits > 0) labels.push(`手动编辑 ${doc.manualEdits} 处`)
  return [...new Set(labels)].slice(0, 8)
}

async function finishEmbeddedWork(doc) {
  const revision = await flushEmbedSave(doc)
  await completeEmbeddedDocument({
    path: doc.embed.path,
    revision,
    ownerBotId: doc.ownerBotId,
    changes: embedCompletionChanges(doc),
  })
}

function touchDocument(doc, { manual, key }) {
  const wasChanged = doc.changed
  const wasSynced = doc.memory.synced
  if (manual) {
    if (key === undefined) {
      doc.manualEdits += 1
    } else if (!doc.manualEditKeys.has(key)) {
      doc.manualEditKeys.add(key)
      doc.manualEdits += 1
    }
  }
  doc.changed = true
  if (doc.memory.synced) doc.memory.synced = false
  doc.saveState = 'saving'
  if (EMBED && doc.embed) {
    scheduleEmbedSave(doc)
  } else {
    if (doc.saveTimer) clearTimeout(doc.saveTimer)
    doc.saveTimer = setTimeout(() => {
      doc.saveState = 'saved'
      if (doc.id === state.activeDocId) updateSaveState()
    }, SAVE_DELAY_MS)
  }
  state.lastChangeSource = manual ? 'manual' : 'ai'
  if (doc.id === state.activeDocId) {
    updateSaveState()
    updateFinishButton()
  }
  if (!wasChanged || wasSynced) scheduleChrome()
  queueOverlayUpdate()
}

function noteTaskApplied() {
  // The record panel is the feedback surface; do not add transient success toasts.
}

/* ------------------------------------------------------------------ */
/* Candidate selection, lock feedback, and beforeinput guard          */
/* ------------------------------------------------------------------ */

function lockToast() {
  const now = performance.now()
  if (now - state.lockToastAt < 1200) return
  state.lockToastAt = now
  showToast('这段内容正在由 AI 修改，取消任务后才能编辑')
}

function selectionForTextInput(doc) {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!doc.paper?.contains(range.commonAncestorContainer)) return null
  return range
}

function handleTextBeforeInput(event, doc) {
  const range = selectionForTextInput(doc)
  if (!range) return
  if (lockedRangeFor(doc, range) !== null) {
    event.preventDefault()
    lockToast()
  }
}

function handleTextCompositionStart(doc) {
  doc.composingText = true
}

function handleTextCompositionEnd(doc) {
  doc.composingText = false
  flushReadyTasks(doc)
  queueOverlayUpdate()
}

function handleTextInput(doc, event) {
  if (event.isComposing) return
  const selection = window.getSelection()
  const block = topLevelBlockFor(doc.paper, selection?.anchorNode ?? event.target)
  touchDocument(doc, { manual: true, key: block ?? 'text-block' })
  hideCandidateIfSelectionCollapsed()
}

function hideCandidateIfSelectionCollapsed() {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed) clearCandidate()
}

function syncCandidateFromSelection() {
  if (state.view !== 'coedit') {
    clearCandidate()
    return
  }
  if (state.composer !== null || state.els.modalLayer.childElementCount > 0) {
    clearCandidate()
    return
  }
  const doc = currentDoc()
  if (doc.kind === 'excel') {
    // Structured Excel selection has its own mouseup entry point.
    return
  }
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    clearCandidate()
    return
  }
  const range = selection.getRangeAt(0)
  setCandidateFromTextSelection(doc, range)
}

function updateCandidateAfterLocks() {
  if (state.candidate === null) return
  if (state.composer !== null) {
    clearCandidate()
    return
  }
  const doc = state.docs.get(state.candidate.docId)
  if (!doc || doc.id !== state.activeDocId) {
    clearCandidate()
    return
  }
  if (state.candidate.type === 'text') {
    if (textRangeLocked(doc, state.candidate.range) !== null) clearCandidate()
  } else if (normalizeSheetCandidate(doc) === null) {
    clearCandidate()
  }
}

/* ------------------------------------------------------------------ */
/* Task pills, highlights, and overlay positions                      */
/* ------------------------------------------------------------------ */

function taskTargetRect(task) {
  if (task.kind === 'range') {
    const range = rangeFromAnchors(task.anchors)
    if (!range) return null
    const rect = range.getBoundingClientRect()
    return rect.width === 0 && rect.height === 0 ? null : rect
  }
  return sheetSelectionRect(state.docs.get(task.docId), { anchor: task.cells[0], focus: task.cells[task.cells.length - 1] })
}

function sheetSelectionRect(doc, selection) {
  if (!doc || !doc.sheet?.table || !selection) return null
  const { r1, r2, c1, c2 } = normalizeSheetSelection(selection)
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (let row = r1; row <= r2; row += 1) {
    for (let col = c1; col <= c2; col += 1) {
      const element = cellElement(doc, row, col)
      if (!element) continue
      const rect = element.getBoundingClientRect()
      left = Math.min(left, rect.left)
      top = Math.min(top, rect.top)
      right = Math.max(right, rect.right)
      bottom = Math.max(bottom, rect.bottom)
    }
  }
  if (!Number.isFinite(left) || right <= left || bottom <= top) return null
  return { left, top, right, bottom, width: right - left, height: bottom - top }
}

function syncTaskPills() {
  const overlay = state.els.overlay
  if (!overlay) return
  const doc = currentDoc()
  const active = activeTasks(doc).filter((task) => task.batch !== true)
  const desired = new Set(active.map((task) => task.id))
  for (const [id, element] of state.pills) {
    if (!desired.has(id)) {
      element.remove()
      state.pills.delete(id)
    }
  }
  for (const task of active) {
    let pill = state.pills.get(task.id)
    if (!pill) {
      pill = document.createElement('div')
      pill.className = 'task-pill'
      pill.dataset.taskPill = task.id
      pill.innerHTML = `<span class="pill-icon"></span><span class="pill-label"></span><button type="button" class="pill-cancel" data-action="cancel-task" data-task-id="${task.id}" aria-label="取消 AI 任务">${icon('x', 11)}</button>`
      overlay.appendChild(pill)
      state.pills.set(task.id, pill)
    }
    const label = task.status === 'queued' ? '排队中' : task.status === 'ready' ? '等待落笔' : 'AI 改写中'
    const iconEl = pill.querySelector('.pill-icon')
    if (iconEl) iconEl.innerHTML = task.status === 'queued' ? icon('clock', 12) : '<span class="spinner spinner--light"></span>'
    const labelEl = pill.querySelector('.pill-label')
    if (labelEl) labelEl.textContent = label
    pill.classList.toggle('is-queued', task.status === 'queued')
    pill.classList.toggle('is-ready', task.status === 'ready')
  }
  positionTaskPills()
}

function positionTaskPills() {
  const doc = currentDoc()
  const areaRect = state.els.docArea?.getBoundingClientRect()
  if (!areaRect) return
  for (const task of activeTasks(doc)) {
    const pill = state.pills.get(task.id)
    if (!pill) continue
    const rect = taskTargetRect(task)
    if (!rect || rect.bottom < areaRect.top || rect.top > areaRect.bottom) {
      pill.style.display = 'none'
      continue
    }
    pill.style.display = ''
    const top = rect.top - 34 >= areaRect.top + 4 ? rect.top - 34 : rect.bottom + 8
    pill.style.top = `${clamp(top, areaRect.top + 4, window.innerHeight - 40)}px`
    pill.style.left = `${clamp(rect.left, 12, window.innerWidth - 150)}px`
  }
}

function setHighlight(name, ranges) {
  if (!('highlights' in CSS) || typeof Highlight === 'undefined') return
  if (ranges.length === 0) CSS.highlights.delete(name)
  else CSS.highlights.set(name, new Highlight(...ranges))
}

function syncHighlights() {
  const doc = currentDoc()
  if (state.view !== 'coedit' || doc.kind === 'excel') {
    setHighlight('ai-target', [])
    setHighlight('ai-queued', [])
    setHighlight('ai-compose', [])
    return
  }
  const active = activeTasks(doc)
  const targetRanges = []
  const queuedRanges = []
  for (const task of active) {
    if (task.kind !== 'range') continue
    const taskRange = rangeFromAnchors(task.anchors)
    if (!taskRange) continue
    if (task.status === 'queued') queuedRanges.push(taskRange)
    else targetRanges.push(taskRange)
  }
  const composeRanges = []
  if (state.composer?.docId === doc.id && state.composer.type === 'text') {
    const composerRange = rangeFromAnchors(state.composer.anchors)
    if (composerRange) composeRanges.push(composerRange)
  }
  setHighlight('ai-target', targetRanges)
  setHighlight('ai-queued', queuedRanges)
  setHighlight('ai-compose', composeRanges)
}

function candidateRect(candidate) {
  if (!candidate) return null
  const doc = state.docs.get(candidate.docId)
  if (!doc || doc.id !== state.activeDocId) return null
  if (candidate.type === 'text') {
    if (!candidate.range || candidate.range.collapsed || !candidate.range.startContainer.isConnected) return null
    return candidate.range.getBoundingClientRect()
  }
  return sheetSelectionRect(doc, candidate.selection)
}

function composerTargetRect(composer) {
  if (!composer) return null
  if (composer.type === 'text') {
    const range = rangeFromAnchors(composer.anchors)
    if (!range) return null
    return range.getBoundingClientRect()
  }
  return sheetSelectionRect(composer.doc, composer.selection)
}

function isUsableRect(rect) {
  return rect !== null && rect !== undefined && rect.width > 0 && rect.height > 0
}

function positionPopover(element, rect, { gap = 10, preferAbove = true } = {}) {
  if (!element || !isUsableRect(rect)) {
    if (element && element.id !== 'ai-composer') element.hidden = true
    return
  }
  const chromeTop = state.els.docArea?.getBoundingClientRect().top ?? 104
  element.hidden = false
  element.style.visibility = 'hidden'
  const width = element.offsetWidth
  const height = element.offsetHeight
  const above = rect.top - height - gap
  const below = rect.bottom + gap
  let top = above
  if (above < chromeTop + 6 || !preferAbove) top = below
  if (top + height > window.innerHeight - 12) top = Math.max(chromeTop + 6, window.innerHeight - height - 12)
  const left = clamp(rect.left + rect.width / 2 - width / 2, 12, window.innerWidth - width - 12)
  element.style.left = `${left}px`
  element.style.top = `${top}px`
  element.style.visibility = ''
}

function positionOverlays() {
  const doc = currentDoc()
  const areaRect = state.els.docArea?.getBoundingClientRect()
  if (state.els.bubble) {
    const candidate = state.candidate
    const rect = candidateRect(candidate)
    if (candidate !== null && isUsableRect(rect) && areaRect) {
      if (rect.bottom > areaRect.top && rect.top < window.innerHeight) {
        positionPopover(state.els.bubble, rect, { gap: 9 })
        state.els.bubble.hidden = false
      } else {
        state.els.bubble.hidden = true
      }
    } else {
      state.els.bubble.hidden = true
    }
  }
  const composerElement = document.querySelector('#ai-composer')
  if (composerElement && state.composer) {
    const rect = composerTargetRect(state.composer)
    if (rect) {
      composerElement.hidden = false
      composerElement.style.visibility = 'hidden'
      const width = composerElement.offsetWidth
      const height = composerElement.offsetHeight
      const chromeTop = areaRect?.top ?? 104
      const above = rect.top - height - 10
      const below = rect.bottom + 10
      let top = above
      if (above < chromeTop + 6) top = below
      if (top + height > window.innerHeight - 12) top = Math.max(chromeTop + 6, window.innerHeight - height - 12)
      composerElement.style.left = `${clamp(rect.left + rect.width / 2 - width / 2, 12, window.innerWidth - width - 12)}px`
      composerElement.style.top = `${top}px`
      composerElement.style.visibility = ''
    } else {
      composerElement.style.visibility = 'hidden'
    }
  }
  positionTaskPills()
  if (state.shapeMenu) {
    const anchor = state.shapeMenu.anchor?.getBoundingClientRect()
    const menu = state.els.overlay.querySelector('#shape-menu')
    if (anchor && menu) {
      menu.style.left = `${clamp(anchor.left, 12, window.innerWidth - 190)}px`
      menu.style.top = `${anchor.bottom + 8}px`
    }
  }
  if (doc.kind === 'excel') paintSheet(doc)
}

function queueOverlayUpdate() {
  if (state.overlayRaf) return
  state.overlayRaf = requestAnimationFrame(() => {
    state.overlayRaf = 0
    positionOverlays()
  })
}

/* ------------------------------------------------------------------ */
/* Toast, save and finish flow                                        */
/* ------------------------------------------------------------------ */

function showToast(message, { duration = 3000, tone = 'default' } = {}) {
  const layer = state.els.toastLayer
  if (!layer) return
  if (state.toastTimer) clearTimeout(state.toastTimer)
  layer.innerHTML = `<div class="toast toast--${tone}" role="status"><span class="toast-icon">${icon(tone === 'warning' ? 'warning' : 'check', 15)}</span><span>${escapeHtml(message)}</span></div>`
  state.toastTimer = setTimeout(() => {
    if (state.els.toastLayer) state.els.toastLayer.innerHTML = ''
    state.toastTimer = null
  }, duration)
}

function finishDocument() {
  if (state.view !== 'coedit' || state.transitioning) return
  const doc = currentDoc()
  if (doc.kind === 'excel' && doc.sheet.editing !== null) commitCellEdit(doc)
  if (state.composer !== null) closeComposer()
  clearCandidate()
  if (hasActiveTasks(doc)) {
    showToast('AI 修改还在进行，完成后再试', { tone: 'warning' })
    return
  }
  const applied = doc.tasks.filter((task) => task.status === 'applied').length
  if (applied === 0 && doc.manualEdits === 0) {
    showToast('还没有可完成的修改')
    return
  }
  closeExitDialog()
  startFinishTransition(doc)
}

function finalizeCompletion(doc) {
  doc.version += 1
  doc.memory.synced = true
  doc.memory.lastSync = { version: doc.version, summary: '本轮 AI 共创已完成。', at: Date.now() }
  doc.changed = false
  doc.manualEdits = 0
  doc.manualEditKeys.clear()
  doc.saveState = 'saved'
  if (doc.saveTimer) clearTimeout(doc.saveTimer)
  doc.saveTimer = null
  cleanupDocRecords(doc)
  doc.sessionOpen = false
  if (doc.kind === 'excel') {
    doc.sheet.selection = null
    doc.sheet.editing = null
    paintSheet(doc)
  }
  syncVersionLabels(doc)
  state.expandedRecordId = null
  state.transitioning = false
  if (EMBED && doc.embed) {
    updateChrome()
    queueOverlayUpdate()
    notifyParent('finished')
    return
  }
  state.view = 'preview'
  updateChrome()
  renderPreviewStage(doc)
  queueOverlayUpdate()
}

function startFinishTransition(doc) {
  state.transitioning = true
  const finishWork = EMBED && doc.embed
    ? finishEmbeddedWork(doc).then(() => null, (error) => error)
    : Promise.resolve(null)
  const layer = state.els.transitionLayer
  const lines = ['正在整理修改…', '正在编写共创摘要…', '正在同步记忆…', '已完成']
  if (!layer) {
    if (EMBED && doc.embed) {
      void finishWork.then((error) => {
        if (error) {
          state.transitioning = false
          reportEmbedSaveFailure(doc, error)
          updateChrome()
          return
        }
        finalizeCompletion(doc)
      })
      return
    }
    finalizeCompletion(doc)
    return
  }
  layer.hidden = false
  layer.innerHTML = `<div class="finish-transition">
    <div class="finish-ticker" aria-live="polite">
      <div class="finish-ticker-track">${lines.map((line) => `<span class="finish-line">${line}</span>`).join('')}</div>
    </div>
    <div class="finish-progress" aria-hidden="true"><span></span></div>
  </div>`
  const track = layer.querySelector('.finish-ticker-track')
  const progress = layer.querySelector('.finish-progress')
  const firstLine = track?.querySelector('.finish-line')
  const lineHeight = firstLine?.getBoundingClientRect().height || 34
  const initialHold = 470
  const move = 340
  const hold = 300
  const finalHold = 340
  const leave = 230
  let index = 0
  const step = () => {
    index += 1
    if (!track) {
      finalizeCompletion(doc)
      return
    }
    if (index < lines.length) {
      track.style.transform = `translateY(-${index * lineHeight}px)`
      progress?.animate([
        { opacity: 0.4, filter: 'brightness(1)' },
        { opacity: 1, filter: 'brightness(2.15)', offset: 0.42 },
        { opacity: 1, filter: 'brightness(1)' },
      ], { duration: 380, easing: 'ease-in-out' })
      window.setTimeout(step, move + hold)
      return
    }
    window.setTimeout(() => {
      layer.classList.add('is-leaving')
      window.setTimeout(() => {
        layer.hidden = true
        layer.classList.remove('is-leaving')
        layer.innerHTML = ''
        if (EMBED && doc.embed) {
          void finishWork.then((error) => {
            if (error) {
              state.transitioning = false
              reportEmbedSaveFailure(doc, error)
              updateChrome()
              return
            }
            finalizeCompletion(doc)
          })
          return
        }
        finalizeCompletion(doc)
      }, leave)
    }, finalHold)
  }
  window.setTimeout(step, initialHold)
}

function syncVersionLabels(doc) {
  for (const label of doc.paper?.querySelectorAll('[data-version-label]') ?? []) {
    label.textContent = `v${doc.version}`
  }
}

function buildSyncRecord(doc) {
  const aiCount = doc.tasks.filter((task) => task.status === 'applied').length
  const manualCount = doc.manualEdits
  const version = doc.version + 1
  const summary = SUMMARY_BY_DOC[doc.id] ?? '本轮共创更新了文档内容，任务范围和验收标准没有改变。'
  return {
    docId: doc.id,
    title: doc.title,
    ownerBotId: doc.ownerBotId,
    leadBotId: PROJECT.leadBotId,
    taskId: doc.taskId,
    taskTitle: doc.taskTitle,
    previousVersion: doc.version,
    version,
    acceptedVersion: doc.acceptedVersion,
    aiCount,
    manualCount,
    summary,
    fingerprint: previewFingerprint(doc.title + version + summary + aiCount),
    at: Date.now(),
  }
}

function showSyncModal(record, live) {
  if (!record) return
  const owner = BOTS[record.ownerBotId]
  const lead = BOTS[record.leadBotId]
  const layer = state.els.modalLayer
  clearCandidate()
  closeShapeMenu()
  state.modalRecord = record
  const acceptedOutdated = record.acceptedVersion < record.version
  layer.innerHTML = `<div class="modal-backdrop" data-modal-backdrop>
    <section class="sync-modal" role="dialog" aria-modal="true" aria-labelledby="sync-title">
      <button type="button" class="modal-close" data-action="close-modal" aria-label="关闭摘要">${icon('x', 16)}</button>
      <div class="sync-success-mark">${icon('check', 22)}</div>
      <div class="sync-kicker">${live ? '共创收尾' : '上次记忆同步'}</div>
      <h2 id="sync-title">${live ? '本轮内容已写入记忆，并同步给主 Bot' : '这份文档的上次同步摘要'}</h2>
      <p class="sync-subtitle">${escapeHtml(owner.name)} 负责文档内容，${escapeHtml(lead.name)} 收到协调副本。已有会话保持原上下文，新会话会读到这次摘要。</p>
      <div class="sync-summary-card">
        <div class="sync-summary-head"><span>记忆摘要</span><span class="sync-version-pill">v${record.previousVersion} → v${record.version}</span></div>
        <p>${escapeHtml(record.summary)}</p>
        <div class="sync-stats">
          <span><i></i>AI 改写 ${record.aiCount} 处</span>
          <span><i></i>人工修订 ${record.manualCount} 处</span>
          <span class="sync-fingerprint">指纹 ${escapeHtml(record.fingerprint)}</span>
        </div>
      </div>
      <div class="sync-destinations">
        <div class="sync-destination">
          <span class="sync-destination-icon">${icon('memory', 16)}</span>
          <div class="sync-destination-copy"><strong>项目共享记忆</strong><span>已追加文档摘要 · v${record.version}</span></div>
          <span class="sync-ok">${icon('check', 13)}已写入</span>
        </div>
        <div class="sync-destination">
          <span class="sync-destination-icon sync-destination-icon--bot">${botAvatar(lead, 20)}</span>
          <div class="sync-destination-copy"><strong>${escapeHtml(lead.name)} · 主 Bot</strong><span>协调副本已加入当前会话上下文</span></div>
          <span class="sync-ok">${icon('check', 13)}已同步</span>
        </div>
        <div class="sync-destination">
          <span class="sync-destination-icon">${icon('lock', 16)}</span>
          <div class="sync-destination-copy"><strong>Bot profile</strong><span>未自动修改；长期规则需要单独确认</span></div>
          <span class="sync-muted">不适用</span>
        </div>
      </div>
      <div class="lead-copy-card">
        <div class="lead-copy-head">${botAvatar(lead, 18)}<span>给 ${escapeHtml(lead.name)} 的协调副本</span></div>
        <p>《${escapeHtml(record.title)}》已由 ${escapeHtml(owner.name)} 共创更新到 v${record.version}，请以新版本为准。</p>
        <span class="lead-copy-scope">仅作为协调副本加入主 Bot 当前会话，不写入其跨项目私有记忆。</span>
      </div>
      ${acceptedOutdated ? `<div class="sync-warning"><span>${icon('warning', 15)}</span><p>已有验收记录基于 v${record.acceptedVersion}，当前文档为 v${record.version}；本次没有自动重开任务。</p></div>` : ''}
      <div class="sync-actions">
        <button type="button" class="sync-primary" data-action="close-modal">${live ? '继续编辑' : '关闭摘要'}</button>
        <span class="sync-footnote">预览演示 · 写入与同步为界面状态</span>
      </div>
    </section>
  </div>`
  const modal = layer.querySelector('.sync-modal')
  if (!modal) return
  layer.querySelector('[data-modal-backdrop]')?.addEventListener('click', (event) => {
    if (event.target === event.currentTarget) closeSyncModal()
  })
  layer.querySelectorAll('[data-action="close-modal"]').forEach((button) => {
    button.addEventListener('click', closeSyncModal)
  })
  requestAnimationFrame(() => modal.querySelector('.sync-primary')?.focus())
}

function closeSyncModal() {
  state.els.modalLayer.innerHTML = ''
  state.modalRecord = null
}

/* ------------------------------------------------------------------ */
/* Text formatting and block insertion                                */
/* ------------------------------------------------------------------ */

function currentTextRangeFor(doc) {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!doc.paper?.contains(range.commonAncestorContainer)) return null
  return range
}

function editableTextRange(doc) {
  const range = currentTextRangeFor(doc)
  if (!range) {
    showToast('请先把光标放到文档正文中')
    return null
  }
  if (!textSelectionIsEditable(doc, range)) {
    showToast('这个位置是只读元数据或图形，不能编辑')
    return null
  }
  const lock = textRangeLocked(doc, range)
  if (lock !== null) {
    lockToast()
    return null
  }
  return range
}

function manualParagraphBlocks(doc, range) {
  if (!range) return []
  if (range.collapsed) {
    const container = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement
    const block = container?.closest?.('p, li, blockquote, h1, h2, h3, h4, h5, h6')
    if (!block || !doc.paper.contains(block) || isReadonlyContent(block)) return []
    return [block]
  }
  return [...doc.paper.querySelectorAll('p, li, blockquote, h1, h2, h3, h4, h5, h6')]
    .filter((block) => !isReadonlyContent(block) && range.intersectsNode(block))
}

function accessibleManualRange(doc, range) {
  if (!range) return null
  if (!doc.paper?.contains(range.commonAncestorContainer)) return null
  if (!textSelectionIsEditable(doc, range)) return null
  return range
}

function applyManualInlineFormat(doc, format, explicitRange) {
  let range = accessibleManualRange(doc, explicitRange)
  if (!range) {
    range = explicitRange ? null : editableTextRange(doc)
    if (!range) {
      if (explicitRange) showToast('原选区已失效，请重新选择文字')
      return false
    }
  }
  if (range.collapsed) {
    showToast('先选中要调整的文字')
    return false
  }
  const lock = textRangeLocked(doc, range)
  if (lock !== null) {
    lockToast()
    return false
  }
  try {
    applyInlineFormatPlan(doc, range, { format, rewrite: false, fullDocument: false }, false)
    touchDocument(doc, { manual: true })
    syncToolbarState()
    queueOverlayUpdate()
    return true
  } catch (error) {
    console.error(error)
    showToast('这次格式调整没有成功，请重试', { tone: 'warning' })
    return false
  }
}

function setNativeSelection(range) {
  try {
    const selection = window.getSelection()
    if (!selection) return
    selection.removeAllRanges()
    selection.addRange(range)
  } catch {
    // The range may have been invalidated by DOM wrapping; keeping focus is enough.
  }
}

function applyManualParagraphFormat(doc, format, explicitRange) {
  let range = accessibleManualRange(doc, explicitRange)
  if (!range) {
    range = explicitRange ? null : editableTextRange(doc)
    if (!range) {
      if (explicitRange) showToast('原选区已失效，请重新选择文字')
      return false
    }
  }
  const blocks = manualParagraphBlocks(doc, range)
  if (blocks.length === 0) {
    showToast('请把光标放到可编辑的段落中')
    return false
  }
  for (const block of blocks) {
    if (format.lineHeight !== undefined) block.style.lineHeight = String(format.lineHeight)
    if (format.textAlign !== undefined) block.style.textAlign = format.textAlign
    if (format.firstLineIndent !== undefined) {
      if (format.firstLineIndent === '0em') block.style.textIndent = ''
      else block.style.textIndent = format.firstLineIndent
    }
  }
  touchDocument(doc, { manual: true })
  syncToolbarState()
  queueOverlayUpdate()
  return true
}

function applyManualIndent(doc) {
  const range = editableTextRange(doc)
  if (!range) return
  if (textRangeLocked(doc, range) !== null) {
    lockToast()
    return
  }
  const blocks = manualParagraphBlocks(doc, range)
  if (blocks.length === 0) {
    showToast('请把光标放到可编辑的段落中')
    return
  }
  const allIndented = blocks.every((block) => Number.parseFloat(getComputedStyle(block).textIndent) > 0.5)
  applyManualParagraphFormat(doc, { firstLineIndent: allIndented ? '0em' : '2em' }, range)
}

function applyInlineCommand(doc, command) {
  const range = editableTextRange(doc)
  if (!range) return
  try {
    document.execCommand('styleWithCSS', false, false)
    document.execCommand(command, false)
    touchDocument(doc, { manual: true })
    syncToolbarState()
    queueOverlayUpdate()
  } catch (error) {
    console.error(error)
    showToast('这次格式化没有成功，请重试', { tone: 'warning' })
  }
}

function applyBlockFormat(doc, block) {
  const range = editableTextRange(doc)
  if (!range) return
  try {
    const current = String(document.queryCommandValue('formatBlock') || '').toLowerCase()
    const target = block !== 'p' && current === block ? 'p' : block
    document.execCommand('styleWithCSS', false, false)
    document.execCommand('formatBlock', false, target)
    touchDocument(doc, { manual: true })
    syncToolbarState()
    queueOverlayUpdate()
  } catch (error) {
    console.error(error)
    showToast('这次段落样式没有应用成功，请重试', { tone: 'warning' })
  }
}

function topLevelBlockFor(paper, node) {
  let current = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement
  while (current && current.parentElement !== paper) current = current.parentElement
  return current && current.parentElement === paper ? current : null
}

function insertAfterBlock(doc, range, fragmentOrElement) {
  if (!range || !range.startContainer.isConnected) {
    showToast('光标位置已经失效，请重新定位')
    return false
  }
  const block = topLevelBlockFor(doc.paper, range.startContainer)
  const fragment = fragmentOrElement instanceof Node ? fragmentOrElement : fragmentOrElement
  if (block) block.after(fragment)
  else doc.paper.appendChild(fragment)
  touchDocument(doc, { manual: true })
  queueOverlayUpdate()
  return true
}

function insertTable(doc) {
  const range = editableTextRange(doc)
  if (!range) return
  const table = document.createElement('table')
  table.className = 'doc-table doc-table--inserted'
  table.innerHTML = '<thead><tr><th>列一</th><th>列二</th><th>列三</th></tr></thead><tbody><tr><td>内容</td><td>内容</td><td>内容</td></tr><tr><td>内容</td><td>内容</td><td>内容</td></tr></tbody>'
  insertAfterBlock(doc, range, table)
}

function shapeSvgBlock(kind) {
  const shapes = {
    rectangle: `<rect x="16" y="18" width="288" height="70" rx="8" fill="#e4f0bc" stroke="#6d7f2e" stroke-width="2" /><text x="160" y="59" text-anchor="middle" font-family="PingFang SC, sans-serif" font-size="16" fill="#39451f">流程节点</text>`,
    rounded: `<rect x="16" y="18" width="288" height="70" rx="35" fill="#e4f0bc" stroke="#6d7f2e" stroke-width="2" /><text x="160" y="59" text-anchor="middle" font-family="PingFang SC, sans-serif" font-size="16" fill="#39451f">圆角节点</text>`,
    ellipse: `<ellipse cx="160" cy="53" rx="144" ry="35" fill="#e4f0bc" stroke="#6d7f2e" stroke-width="2" /><text x="160" y="59" text-anchor="middle" font-family="PingFang SC, sans-serif" font-size="16" fill="#39451f">阶段目标</text>`,
    arrow: `<path d="M22 53H272" stroke="#6d7f2e" stroke-width="3" stroke-linecap="round" /><path d="m256 35 24 18-24 18" fill="none" stroke="#6d7f2e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />`,
    line: `<path d="M20 70 300 34" stroke="#6d7f2e" stroke-width="3" stroke-linecap="round" /><circle cx="20" cy="70" r="4" fill="#6d7f2e" /><circle cx="300" cy="34" r="4" fill="#6d7f2e" />`,
  }
  const labels = { rectangle: '矩形', rounded: '圆角矩形', ellipse: '圆形', arrow: '箭头', line: '连接线' }
  return `<div class="doc-shape-block" contenteditable="false" role="img" aria-label="${labels[kind]}">
    <svg viewBox="0 0 320 106" width="320" height="106" aria-hidden="true">${shapes[kind]}</svg>
  </div>`
}

function insertShape(doc, range, kind) {
  if (!range) return
  const template = document.createElement('template')
  template.innerHTML = shapeSvgBlock(kind)
  const node = template.content.firstElementChild
  if (!node) return
  insertAfterBlock(doc, range, node)
}

function openImagePicker(doc) {
  const range = editableTextRange(doc)
  if (!range) return
  doc.imageRange = range.cloneRange()
  doc.imageInput.value = ''
  doc.imageInput.click()
}

function handleImageChosen(doc, event) {
  const file = event.target.files?.[0]
  if (!file || !doc.imageRange) return
  if (file.size > 8 * 1024 * 1024) {
    showToast('图片超过 8 MB，预览中不读取这么大的文件')
    event.target.value = ''
    return
  }
  const range = doc.imageRange
  const reader = new FileReader()
  reader.onload = () => {
    const figure = document.createElement('figure')
    figure.className = 'doc-image-block'
    figure.contentEditable = 'false'
    const image = document.createElement('img')
    image.src = String(reader.result)
    image.alt = file.name
    const caption = document.createElement('figcaption')
    caption.textContent = file.name
    figure.append(image, caption)
    if (insertAfterBlock(doc, range, figure)) {
      clearNativeSelection()
    }
    doc.imageRange = null
  }
  reader.onerror = () => showToast('图片读取失败', { tone: 'warning' })
  reader.readAsDataURL(file)
  event.target.value = ''
}

function openShapeMenu(doc, anchor, range) {
  closeShapeMenu()
  const menu = document.createElement('div')
  menu.className = 'shape-menu'
  menu.id = 'shape-menu'
  menu.innerHTML = `<span class="shape-menu-title">插入图形</span><div class="shape-options">
    <button type="button" class="shape-option" data-shape="rectangle" title="矩形">${icon('shape-rect', 22)}<span>矩形</span></button>
    <button type="button" class="shape-option" data-shape="rounded" title="圆角矩形">${icon('shape-round', 22)}<span>圆角</span></button>
    <button type="button" class="shape-option" data-shape="ellipse" title="圆形">${icon('shape-ellipse', 22)}<span>圆形</span></button>
    <button type="button" class="shape-option" data-shape="arrow" title="箭头">${icon('shape-arrow', 22)}<span>箭头</span></button>
    <button type="button" class="shape-option" data-shape="line" title="连接线">${icon('shape-line', 22)}<span>线条</span></button>
  </div>`
  state.els.overlay.appendChild(menu)
  state.shapeMenu = { docId: doc.id, range: range.cloneRange(), anchor, element: menu }
  queueOverlayUpdate()
}

function closeShapeMenu() {
  if (!state.shapeMenu) return
  state.shapeMenu.element.remove()
  state.shapeMenu = null
}

function syncToolbarState() {
  if (state.view !== 'coedit') return
  const doc = currentDoc()
  if (doc.kind === 'excel' || !doc.toolbar) return
  const selection = currentTextRangeFor(doc)
  const editable = selection && textSelectionIsEditable(doc, selection)
  const buttons = doc.toolbar.querySelectorAll('[data-command], [data-block]')
  if (!editable) {
    for (const button of buttons) button.classList.remove('is-active')
    return
  }
  for (const button of buttons) {
    let active = false
    try {
      if (button.dataset.command) active = document.queryCommandState(button.dataset.command)
      if (button.dataset.block) {
        const value = String(document.queryCommandValue('formatBlock') || '').toLowerCase()
        active = value === button.dataset.block
      }
    } catch {
      active = false
    }
    button.classList.toggle('is-active', Boolean(active))
  }
}

/* ------------------------------------------------------------------ */
/* Excel selection, editing and formatting                            */
/* ------------------------------------------------------------------ */

function cellUnderEvent(doc, target) {
  const cell = target?.closest?.('td.sheet-cell')
  if (!cell || !doc.sheet.table?.contains(cell)) return null
  return cell
}

function refreshSheetDisplays(doc) {
  if (doc.kind !== 'excel' || !doc.sheet.table) return
  for (const cell of doc.sheet.table.querySelectorAll('td.sheet-cell')) {
    if (doc.sheet.editing?.element === cell) continue
    const row = Number(cell.dataset.row)
    const col = Number(cell.dataset.col)
    if (!Number.isFinite(row) || !Number.isFinite(col)) continue
    cell.textContent = sheetCellDisplay(doc, row, col)
  }
}

function startCellEdit(doc, cell) {
  if (!cell) return
  const row = Number(cell.dataset.row)
  const col = Number(cell.dataset.col)
  if (!Number.isFinite(row) || !Number.isFinite(col)) return
  const locked = lockedSheetTask(doc, row, col)
  if (locked !== null) {
    lockToast()
    return
  }
  if (doc.sheet.editing !== null) commitCellEdit(doc)
  clearCandidate()
  clearNativeSelection()
  doc.sheet.selection = { anchor: { row, col }, focus: { row, col } }
  const original = cellInfo(doc, row, col)?.value ?? ''
  doc.sheet.editing = {
    row,
    col,
    element: cell,
    original,
    current: original,
  }
  cell.textContent = original
  cell.contentEditable = 'true'
  cell.spellcheck = false
  cell.classList.add('is-editing')
  paintSheet(doc)
  const selection = window.getSelection()
  const range = document.createRange()
  range.selectNodeContents(cell)
  selection?.removeAllRanges()
  selection?.addRange(range)
  cell.focus({ preventScroll: true })
  updateSheetFormula(doc)
}

function commitCellEdit(doc, { cancel = false } = {}) {
  const editing = doc.sheet.editing
  if (!editing) return
  const { element, row, col } = editing
  doc.sheet.editing = null
  element.classList.remove('is-editing')
  element.contentEditable = 'false'
  if (!cancel) {
    const next = normalizeText(element.textContent ?? '')
    if (next !== editing.original) {
      if (row === 1) {
        const column = doc.sheet.workbook.columns[col]
        if (column) column.label = next
      } else {
        const column = doc.sheet.workbook.columns[col]
        const dataRow = doc.sheet.workbook.rows[row - 2]
        if (column && dataRow) dataRow[column.key] = next
      }
      touchDocument(doc, { manual: true, key: `cell:${row}:${col}` })
    }
  }
  refreshSheetDisplays(doc)
  paintSheet(doc)
  flushReadyTasks(doc)
  queueOverlayUpdate()
}

function startSheetSelection(doc, selection, anchor) {
  state.drag = { docId: doc.id, anchor: { ...anchor } }
  doc.sheet.selection = { anchor: { ...selection.anchor }, focus: { ...selection.focus } }
  doc.sheet.selecting = true
  clearCandidate()
  paintSheet(doc)
  queueOverlayUpdate()
}

function beginSheetDrag(doc, cell, extend) {
  const row = Number(cell.dataset.row)
  const col = Number(cell.dataset.col)
  if (!Number.isFinite(row) || !Number.isFinite(col)) return
  const current = doc.sheet.selection
  const anchor = extend && current ? current.anchor : { row, col }
  startSheetSelection(doc, { anchor, focus: { row, col } }, anchor)
}

function updateSheetSelectionFromPointer(doc, clientX, clientY) {
  const point = document.elementFromPoint(clientX, clientY)
  const cell = point?.closest?.('td.sheet-cell')
  if (!cell || !doc.sheet.table?.contains(cell)) return
  const row = Number(cell.dataset.row)
  const col = Number(cell.dataset.col)
  if (!Number.isFinite(row) || !Number.isFinite(col)) return
  const selection = { anchor: state.drag.anchor, focus: { row, col } }
  doc.sheet.selection = selection
  clearCandidate()
  paintSheet(doc)
}

function finishSheetDrag(doc) {
  if (!state.drag || state.drag.docId !== doc.id) return
  state.drag = null
  doc.sheet.selecting = false
  if (doc.sheet.selection !== null) {
    paintSheet(doc)
    setCandidateFromSheetSelection(doc)
  }
}

function applySheetCommand(doc, command) {
  const selection = doc.sheet.selection
  if (!selection) {
    showToast('先选择一个单元格区域')
    return
  }
  if (sheetSelectionHasLock(doc, selection)) {
    showToast('选区中包含正在由 AI 修改的单元格，取消后才能调整')
    return
  }
  if (doc.sheet.editing !== null) commitCellEdit(doc)
  const refs = selectedCellRefs(doc, selection)
  if (refs.length === 0) return
  const active = (getter) => refs.every((cell) => {
    const style = sheetCellStyle(doc, cell.row, cell.col)
    return getter(style ?? {})
  })
  const update = (updater) => {
    for (const cell of refs) {
      const key = sheetKey(cell.row, cell.col)
      const style = { ...(doc.sheet.styles.get(key) ?? {}) }
      updater(style)
      if (Object.keys(style).length === 0) doc.sheet.styles.delete(key)
      else doc.sheet.styles.set(key, style)
    }
  }
  if (command === 'bold') {
    const off = active((style) => style.fontWeight === '700')
    update((style) => {
      style.fontWeight = off ? '400' : '700'
    })
  } else if (command === 'italic') {
    const off = active((style) => style.fontStyle === 'italic')
    update((style) => {
      style.fontStyle = off ? 'normal' : 'italic'
    })
  } else if (command === 'underline') {
    const off = active((style) => style.textDecoration === 'underline')
    update((style) => {
      style.textDecoration = off ? '' : 'underline'
    })
  } else if (command === 'align-left' || command === 'align-center') {
    const value = command === 'align-left' ? 'left' : 'center'
    const off = active((style) => (style.textAlign ?? 'left') === value)
    update((style) => {
      style.textAlign = off ? 'left' : value
    })
  }
  touchDocument(doc, { manual: true })
  renderSheetTable(doc)
}

function bindSheetEditing(doc) {
  const table = doc.sheet.table
  if (!table) return
  table.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return
    const cell = cellUnderEvent(doc, event.target)
    if (!cell) return
    if (doc.sheet.editing !== null) {
      if (doc.sheet.editing.element === cell) return
      commitCellEdit(doc)
    }
    event.preventDefault()
    beginSheetDrag(doc, cell, event.shiftKey)
  })
  table.addEventListener('dblclick', (event) => {
    const cell = cellUnderEvent(doc, event.target)
    if (!cell) return
    if (doc.sheet.editing?.element === cell) return
    event.preventDefault()
    startCellEdit(doc, cell)
  })
  table.addEventListener('input', (event) => {
    if (!doc.sheet.editing) return
    const cell = event.target.closest?.('td.sheet-cell')
    if (!cell || cell !== doc.sheet.editing.element) return
    doc.sheet.editing.current = cell.textContent ?? ''
    updateSheetFormula(doc)
    queueOverlayUpdate()
  })
  table.addEventListener('keydown', (event) => {
    if (!doc.sheet.editing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      commitCellEdit(doc)
      cellElement(doc, doc.sheet.selection?.focus.row ?? 2, doc.sheet.selection?.focus.col ?? 0)?.focus?.()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      commitCellEdit(doc, { cancel: true })
    }
  })
  table.addEventListener('focusout', (event) => {
    const cell = event.target.closest?.('td.sheet-cell')
    if (!cell || doc.sheet.editing?.element !== cell) return
    commitCellEdit(doc)
  })
  table.addEventListener('compositionstart', () => {
    doc.composingText = true
  })
  table.addEventListener('compositionend', () => {
    doc.composingText = false
    flushReadyTasks(doc)
    queueOverlayUpdate()
  })
  table.addEventListener('selectstart', (event) => {
    if (doc.sheet.editing === null) event.preventDefault()
  })
}

function renderSheetTable(doc) {
  if (doc.kind !== 'excel' || !doc.sheet) return
  if (doc.sheet.editing !== null) commitCellEdit(doc)
  const shell = doc.panel?.querySelector('.sheet-table-shell')
  if (!shell) return
  const scrollLeft = doc.scroll?.scrollLeft ?? 0
  const scrollTop = doc.scroll?.scrollTop ?? 0
  shell.innerHTML = sheetTableHtml(doc)
  doc.sheet.table = shell.querySelector('[data-sheet-table]')
  bindSheetEditing(doc)
  paintSheet(doc)
  if (doc.scroll) {
    doc.scroll.scrollLeft = scrollLeft
    doc.scroll.scrollTop = scrollTop
  }
}

/* ------------------------------------------------------------------ */
/* Demo controls, document switching, and global events                */
/* ------------------------------------------------------------------ */

function firstEditableTarget(doc) {
  if (doc.kind === 'excel') {
    const noteCol = doc.sheet.workbook.columns.findIndex((column) => column.key === 'note')
    if (noteCol < 0) return null
    for (let row = 2; row <= 1 + doc.sheet.workbook.rows.length; row += 1) {
      const info = cellInfo(doc, row, noteCol)
      if (info && info.value && lockedSheetTask(doc, row, noteCol) === null) {
        return { type: 'sheet', selection: { anchor: { row, col: noteCol }, focus: { row, col: noteCol } } }
      }
    }
    return null
  }
  const nodes = [...(doc.paper?.querySelectorAll('[data-ai-target]') ?? [])]
  for (const node of nodes) {
    const range = document.createRange()
    range.selectNodeContents(node)
    if (normalizeText(range.toString()) === '') continue
    if (!textSelectionIsEditable(doc, range)) continue
    if (textRangeLocked(doc, range) !== null) continue
    return { type: 'text', range }
  }
  return null
}

function startBatchDemo() {
  const doc = currentDoc()
  if (state.composer !== null) closeComposer()
  closeShapeMenu()
  clearCandidate()
  let count = 0
  if (doc.kind === 'excel') {
    const noteCol = doc.sheet.workbook.columns.findIndex((column) => column.key === 'note')
    if (noteCol < 0) {
      showToast('当前表格没有可演示的备注列')
      return
    }
    for (let row = 2; row <= 1 + doc.sheet.workbook.rows.length && count < BATCH_DEMO_COUNT; row += 1) {
      const info = cellInfo(doc, row, noteCol)
      if (!info || normalizeText(info.value) === '') continue
      const selection = { anchor: { row, col: noteCol }, focus: { row, col: noteCol } }
      if (sheetSelectionHasLock(doc, selection)) continue
      const task = createSheetTask(doc, selection, '更像方案', true)
      if (task !== null) {
        addTask(task)
        count += 1
      }
    }
  } else {
    const nodes = [...(doc.paper?.querySelectorAll('[data-ai-target]') ?? [])]
    for (const node of nodes) {
      if (count >= BATCH_DEMO_COUNT) break
      const range = document.createRange()
      range.selectNodeContents(node)
      if (normalizeText(range.toString()) === '') continue
      if (!textSelectionIsEditable(doc, range)) continue
      if (textRangeLocked(doc, range) !== null) continue
      const task = createTextTask(doc, range, '更像方案', true)
      if (task !== null) {
        addTask(task)
        count += 1
      }
    }
  }
  if (count === 0) {
    showToast('当前文档没有更多可并发改写的独立区域')
    return
  }
  showToast(`已提交 ${count} 个并发改写任务`)
  queueOverlayUpdate()
}

function selectDemoTarget() {
  const doc = currentDoc()
  if (doc.kind === 'excel') {
    const target = firstEditableTarget(doc)
    if (!target) {
      showToast('当前没有可演示的单元格区域')
      return
    }
    doc.sheet.selection = structuredClone(target.selection)
    paintSheet(doc)
    const cell = cellElement(doc, target.selection.anchor.row, target.selection.anchor.col)
    cell?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    setCandidateFromSheetSelection(doc)
    return
  }
  const target = firstEditableTarget(doc)
  if (!target) {
    showToast('当前没有可演示的文字区域')
    return
  }
  const node = target.range.startContainer.nodeType === Node.ELEMENT_NODE
    ? target.range.startContainer
    : target.range.startContainer.parentElement
  node?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(target.range)
  setCandidateFromTextSelection(doc, target.range)
}

function openDemoComposer() {
  const doc = currentDoc()
  if (doc.kind === 'excel') {
    const target = firstEditableTarget(doc)
    if (!target) return
    doc.sheet.selection = structuredClone(target.selection)
    paintSheet(doc)
    const cell = cellElement(doc, target.selection.anchor.row, target.selection.anchor.col)
    cell?.scrollIntoView({ block: 'center' })
    openComposerForSheet(doc.id, doc.sheet.selection)
    return
  }
  const target = firstEditableTarget(doc)
  if (!target) return
  const node = target.range.startContainer.nodeType === Node.ELEMENT_NODE
    ? target.range.startContainer
    : target.range.startContainer.parentElement
  node?.scrollIntoView({ block: 'center' })
  openComposerForText(doc.id, target.range)
}

function switchDocument(docId) {
  if (state.view !== 'preview') return
  if (docId === state.activeDocId || !state.docs.has(docId)) return
  const previous = currentDoc()
  if (state.els.previewScroll) previous.previewScroll = state.els.previewScroll.scrollTop
  clearCandidate()
  clearNativeSelection()
  state.drag = null
  state.activeDocId = docId
  updateChrome()
  renderPreviewStage(currentDoc())
  queueOverlayUpdate()
}

function bindDocEvents(doc) {
  const toolbar = doc.toolbar
  if (toolbar) {
    toolbar.addEventListener('mousedown', (event) => {
      if (event.target.closest('button')) event.preventDefault()
    })
    toolbar.addEventListener('pointerdown', (event) => {
      if (!event.target.closest('select')) return
      const range = currentTextRangeFor(doc)
      if (range && textSelectionIsEditable(doc, range) && textRangeLocked(doc, range) === null) {
        state.toolbarRange = { docId: doc.id, range: range.cloneRange() }
      } else {
        state.toolbarRange = null
      }
    })
    toolbar.addEventListener('change', (event) => {
      const select = event.target.closest('select')
      if (!select || doc.id !== state.activeDocId) return
      const stored = state.toolbarRange?.docId === doc.id ? state.toolbarRange.range : null
      if (select.dataset.fontSelect !== undefined) {
        const applied = applyManualInlineFormat(doc, { fontFamily: select.value }, stored)
        if (applied) {
          doc.paper?.focus({ preventScroll: true })
          if (stored) setNativeSelection(stored)
        }
      } else if (select.dataset.lineHeightSelect !== undefined) {
        const height = Number(select.value)
        if (Number.isFinite(height)) {
          const applied = applyManualParagraphFormat(doc, { lineHeight: height }, stored)
          if (applied) {
            doc.paper?.focus({ preventScroll: true })
            if (stored) setNativeSelection(stored)
          }
        }
      }
    })
    toolbar.addEventListener('click', (event) => {
      const button = event.target.closest('button')
      if (!button || button.disabled) return
      if (doc.id !== state.activeDocId) return
      handleToolbarAction(doc, button)
    })
  }
  doc.scroll?.addEventListener('scroll', queueOverlayUpdate, { passive: true })
  if (doc.kind === 'excel') {
    bindSheetEditing(doc)
    return
  }
  doc.paper?.addEventListener('beforeinput', (event) => handleTextBeforeInput(event, doc))
  doc.paper?.addEventListener('input', (event) => handleTextInput(doc, event))
  doc.paper?.addEventListener('compositionstart', () => handleTextCompositionStart(doc))
  doc.paper?.addEventListener('compositionend', () => handleTextCompositionEnd(doc))
  doc.imageInput?.addEventListener('change', (event) => handleImageChosen(doc, event))
}

function handleToolbarAction(doc, button) {
  const command = button.dataset.command
  const block = button.dataset.block
  const insert = button.dataset.insert
  const sheetCommand = button.dataset.sheetCommand
  if (doc.kind === 'excel') {
    if (sheetCommand) applySheetCommand(doc, sheetCommand)
    return
  }
  if (button.dataset.fontSize) {
    applyManualInlineFormat(doc, { fontSizeDelta: Number(button.dataset.fontSize) })
    return
  }
  if (button.dataset.indent) {
    applyManualIndent(doc)
    return
  }
  if (command) applyInlineCommand(doc, command)
  else if (block) applyBlockFormat(doc, block)
  else if (insert === 'table') insertTable(doc)
  else if (insert === 'image') openImagePicker(doc)
  else if (insert === 'shape') {
    const range = editableTextRange(doc)
    if (!range) return
    openShapeMenu(doc, button, range)
  }
}

function handlePanelAction(event) {
  const actionEl = event.target.closest('[data-action]')
  if (!actionEl) return
  const action = actionEl.dataset.action
  if (action === 'cancel-all') {
    event.preventDefault()
    cancelAllTasks(currentDoc())
  } else if (action === 'cancel-task') {
    event.preventDefault()
    cancelTask(actionEl.dataset.taskId)
  } else if (action === 'undo-record') {
    event.preventDefault()
    undoTaskRecord(actionEl.dataset.recordId)
  } else if (action === 'toggle-record') {
    event.preventDefault()
    const recordId = actionEl.dataset.recordId
    state.expandedRecordId = state.expandedRecordId === recordId ? null : recordId
    renderHistoryPanel()
  } else if (action === 'demo-batch') {
    event.preventDefault()
    startBatchDemo()
  } else if (action === 'demo-select') {
    event.preventDefault()
    selectDemoTarget()
  }
}

function handleOverlayAction(event) {
  const cancel = event.target.closest('[data-action="cancel-task"]')
  if (cancel) {
    event.preventDefault()
    event.stopPropagation()
    cancelTask(cancel.dataset.taskId)
    return
  }
  const shape = event.target.closest('[data-shape]')
  if (shape) {
    event.preventDefault()
    const menu = state.shapeMenu
    if (!menu) return
    const doc = state.docs.get(menu.docId)
    if (doc) insertShape(doc, menu.range, shape.dataset.shape)
    closeShapeMenu()
  }
}

function bindGlobalEvents() {
  state.els.finishButton.addEventListener('click', finishDocument)
  state.els.openCoedit.addEventListener('click', () => enterCoedit(state.activeDocId))
  state.els.backButton.addEventListener('click', openExitDialog)
  state.els.docTabs.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-doc-tab]')
    if (tab) switchDocument(tab.dataset.docTab)
  })
  state.els.panel.addEventListener('click', handlePanelAction)
  state.els.overlay.addEventListener('click', handleOverlayAction)
  state.els.modalLayer.addEventListener('click', (event) => {
    const exitAction = event.target.closest?.('[data-exit]')
    if (exitAction) {
      event.preventDefault()
      handleExitDialogAction(exitAction.dataset.exit)
      return
    }
    if (event.target.matches?.('[data-exit-backdrop]')) closeExitDialog()
  })
  state.els.previewScroll.addEventListener('scroll', () => {
    const doc = currentDoc()
    if (doc) doc.previewScroll = state.els.previewScroll.scrollTop
  }, { passive: true })
  document.addEventListener('selectionchange', onSelectionChange)
  window.addEventListener('mousemove', onWindowMouseMove)
  window.addEventListener('mouseup', onWindowMouseUp)
  window.addEventListener('resize', () => queueOverlayUpdate())
  window.addEventListener('blur', () => {
    state.drag = null
    const doc = currentDoc()
    if (doc.kind === 'excel') {
      doc.sheet.selecting = false
      paintSheet(doc)
    }
  })
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      handleEscape(event)
      return
    }
    if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'z') {
      if (state.view !== 'coedit' || state.transitioning || state.exitDialogOpen) return
      if (state.composer !== null) return
      const current = currentDoc()
      if (current?.kind === 'excel' && current.sheet.editing !== null) return
      const active = document.activeElement
      if (active && (active.matches?.('input, textarea, select') || (active.isContentEditable && state.lastChangeSource !== 'ai'))) return
      if (state.lastChangeSource !== 'ai') return
      const task = latestUndoableTask()
      if (!task) return
      event.preventDefault()
      undoTaskRecord(task.id)
    }
  }, true)
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
}

let selectionChangeTimer = null

function onSelectionChange() {
  if (selectionChangeTimer) clearTimeout(selectionChangeTimer)
  selectionChangeTimer = setTimeout(() => {
    selectionChangeTimer = null
    syncCandidateFromSelection()
    syncToolbarState()
  }, 65)
}

function onWindowMouseMove(event) {
  if (!state.drag) return
  const doc = state.docs.get(state.drag.docId)
  if (!doc || doc.kind !== 'excel' || doc.id !== state.activeDocId) return
  updateSheetSelectionFromPointer(doc, event.clientX, event.clientY)
}

function onWindowMouseUp() {
  if (!state.drag) return
  const doc = state.docs.get(state.drag.docId)
  if (doc && doc.kind === 'excel' && doc.id === state.activeDocId) finishSheetDrag(doc)
  else state.drag = null
}

function onDocumentPointerDown(event) {
  const target = event.target
  if (state.composer !== null && !target.closest?.('#ai-composer')) closeComposer()
  if (state.shapeMenu !== null && !target.closest?.('#shape-menu')) closeShapeMenu()
}

function handleEscape(event) {
  if (state.transitioning) {
    event.preventDefault()
    return
  }
  if (state.exitDialogOpen) {
    event.preventDefault()
    closeExitDialog()
    return
  }
  if (state.shapeMenu !== null) {
    event.preventDefault()
    closeShapeMenu()
    return
  }
  if (state.composer !== null) {
    event.preventDefault()
    closeComposer()
    return
  }
  const doc = currentDoc()
  if (doc.kind === 'excel' && doc.sheet.editing !== null) {
    event.preventDefault()
    commitCellEdit(doc, { cancel: true })
    return
  }
  if (state.candidate !== null) {
    clearCandidate()
    clearNativeSelection()
  }
}

function applyQueryDemo() {
  const demo = query.get('demo') ?? ''
  if (demo === '' || state.view !== 'coedit') return
  window.setTimeout(() => {
    if (demo === 'select') selectDemoTarget()
    else if (demo === 'compose') openDemoComposer()
    else if (demo === 'batch') startBatchDemo()
  }, 320)
}

async function boot() {
  try {
    if (!EMBED) {
      showEmbedError(new Error('请从文档预览中的「AI 共创」打开。'))
      return
    }
    let embedded = null
    if (EMBED) {
      embedded = await loadEmbeddedDocument()
      if (embedded === null) return
      DOCS.splice(0, DOCS.length, embedded.source)
    }
    buildDocs()
    if (EMBED && embedded !== null) {
      state.activeDocId = embedded.source.id
      state.view = 'coedit'
      document.title = 'AI 共创 · ' + embedded.source.title
    }
    renderShell()
    cacheDom()
    ensureBubble()
    state.els.bubble.hidden = true
    bindGlobalEvents()
    for (const doc of state.docs.values()) bindDocEvents(doc)
    updateChrome()
    for (const doc of state.docs.values()) {
      if (doc.kind === 'excel') paintSheet(doc)
    }
    renderPreviewStage(currentDoc())
    queueOverlayUpdate()
    if (EMBED && embedded !== null) {
      enterCoedit(state.activeDocId)
      if (embedded.sheetCount > 1) {
        showToast('当前仅编辑第一个工作表；其余工作表保留不变。', { duration: 6000, tone: 'warning' })
      }
      notifyParent('ready')
    } else if (query.get('view') === 'coedit') {
      enterCoedit(state.activeDocId)
    }
    applyQueryDemo()
    window.__coeditPreview = {
      state,
      selectDemoTarget,
      openDemoComposer,
      startBatchDemo,
      finishDocument,
      switchDocument,
      cancelTask,
      openExitDialog,
      closeExitDialog,
      enterCoedit,
      undoTaskRecord,
    }
  } catch (error) {
    console.error(error)
    if (EMBED) showEmbedError(error)
  }
}

void boot()
