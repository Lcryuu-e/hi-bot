/** Real-file load/save helpers for the document AI co-creation surface. */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, resolve, sep } from 'node:path'
import ExcelJS from 'exceljs'
import HTMLtoDOCX from 'html-to-docx'
import mammoth from 'mammoth'
import { Marked } from 'marked'
import sanitizeHtml from 'sanitize-html'
import TurndownService from 'turndown'
import { gfm } from 'turndown-plugin-gfm'
import type { Delegation, Project, Task } from '@ea/shared'
import type { EnterpriseStore } from '../store.ts'

/** Supported source/deliverable formats. */
export type CoeditKind = 'markdown' | 'word' | 'excel'

/** A document cell style accepted by the editor. */
export type SheetStyle = Record<string, string>

/** A number display format accepted by the editor. */
export interface SheetFormat {
  type: 'percent' | 'currency' | 'number' | 'integer'
  decimals?: number
}

/** One merged range, with Excel-style one-based rows and zero-based columns. */
export interface SheetMerge {
  row1: number
  col1: number
  row2: number
  col2: number
}

/** Columns and rows for the first worksheet shown in the editor. */
export interface EditorWorkbook {
  sheets: string[]
  columns: { key: string; label: string; width: number }[]
  rows: Record<string, string>[]
}

/** Result of converting a real file into the editor view. */
export interface LoadedCoeditContent {
  kind: CoeditKind
  html?: string
  workbook?: EditorWorkbook
  sheetName?: string
  sheetStyles?: [string, SheetStyle][]
  sheetFormats?: [string, SheetFormat][]
  sheetMerges?: SheetMerge[]
  sheetCount?: number
}

/** Payload sent from the editor back to the host. */
export interface CoeditSavePayload {
  kind: CoeditKind
  html?: string
  workbook?: EditorWorkbook
  sheetStyles?: [string, SheetStyle][]
  sheetFormats?: [string, SheetFormat][]
  sheetMerges?: SheetMerge[]
  sheetFormulaResults?: [string, number | string | boolean][]
}

/** A file registered by task or delegation with its producing Bot and project context. */
export interface CoeditBinding {
  requestPath: string
  absolutePath: string
  realPath: string
  fileName: string
  kind: CoeditKind
  source: 'artifact' | 'session'
  sessionId?: string
  ownerBotId?: string
  project?: Project
  task?: Task
  delegation?: Delegation
}

/** Expected failure from a document co-creation operation. */
export class CoeditError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}

const EDITABLE_EXTENSIONS: Record<string, CoeditKind> = {
  '.md': 'markdown',
  '.markdown': 'markdown',
  '.docx': 'word',
  '.xlsx': 'excel',
}

const MAX_EDITOR_ROWS = 500
const MAX_EDITOR_COLUMNS = 100
const MAX_FILE_BYTES = 25 * 1024 * 1024
const MAX_EDITOR_HTML = 12 * 1024 * 1024

const SHEET_STYLE_PROPERTIES = [
  'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'font-style',
  'text-decoration', 'text-align', 'text-indent', 'line-height', 'padding-left', 'padding-right',
  'margin-left', 'margin-right', 'margin-top', 'margin-bottom', 'white-space', 'vertical-align',
  'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius',
] as const

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'div', 'span', 'blockquote', 'pre', 'code',
    'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'mark', 'sub', 'sup', 'a', 'img',
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'figure', 'figcaption', 'small',
  ],
  allowedAttributes: {
    a: ['href', 'title'],
    img: ['src', 'alt', 'title', 'width', 'height'],
    th: ['colspan', 'rowspan'],
    td: ['colspan', 'rowspan'],
    ol: ['start'],
    '*': ['style', 'class'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['data', 'http', 'https'] },
  allowedSchemesAppliedToAttributes: ['href', 'src'],
  allowedStyles: {
    '*': Object.fromEntries(SHEET_STYLE_PROPERTIES.map(property => [property, [/^[^<>;]+$/]])),
  },
}

const escapeHtml = (value: string): string => value.replace(/[&<>]/g, (character) => (
  character === '&' ? '&amp;' : character === '<' ? '&lt;' : '&gt;'
))

const MARKDOWN = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    html({ text }) {
      return escapeHtml(text)
    },
  },
})

const TURNDOWN = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  emDelimiter: '*',
  strongDelimiter: '**',
})
TURNDOWN.use(gfm)

const WORD_EXPORT_CSS = [
  'body { font-family: "Songti SC", "SimSun", serif; font-size: 12pt; line-height: 1.6; color: #1f2420; }',
  'h1 { font-family: "PingFang SC", "Microsoft YaHei", sans-serif; font-size: 22pt; font-weight: 700; margin: 0 0 12pt; }',
  'h2 { font-family: "PingFang SC", "Microsoft YaHei", sans-serif; font-size: 15pt; font-weight: 600; margin: 18pt 0 8pt; color: #2d3429; }',
  'h3 { font-size: 13pt; font-weight: 600; margin: 12pt 0 6pt; }',
  'p { margin: 0 0 8pt; }',
  'blockquote { margin: 12pt 0; padding: 8pt 12pt; border-left: 3pt solid #b7d259; background-color: #f5f8ea; color: #43502f; }',
  'ul, ol { margin: 0 0 8pt 18pt; }',
  'li { margin: 2pt 0; }',
  'table { border-collapse: collapse; width: 100%; margin: 8pt 0 12pt; }',
  'th, td { border: 0.5pt solid #bfc4b6; padding: 4pt 6pt; vertical-align: top; }',
  'th { background-color: #f2f4e7; font-weight: 600; }',
  'img { max-width: 100%; }',
].join('\n')

const safeHtml = (html: string): string => sanitizeHtml(html, SANITIZE_OPTIONS)

function canonicalPath(value: string): string {
  try {
    return resolve(value)
  } catch {
    return value
  }
}

function documentKindFor(path: string): CoeditKind | undefined {
  return EDITABLE_EXTENSIONS[extname(path).toLowerCase()]
}

function workspaceRoots(store: EnterpriseStore): string[] {
  const roots = [
    ...store.listProjects().map(project => project.workspacePath),
    ...store.listDelegations().flatMap(delegation => delegation.workspacePath === undefined ? [] : [delegation.workspacePath]),
  ]
  return roots.flatMap(root => {
    try {
      return [realpathSync(root)]
    } catch {
      return [canonicalPath(root)]
    }
  })
}

function isInside(path: string, root: string): boolean {
  return path === root || path.startsWith(root + sep)
}

function findTaskBinding(
  store: EnterpriseStore,
  requested: string,
): CoeditBinding | undefined {
  const candidates: CoeditBinding[] = []
  for (const project of store.listProjects()) {
    for (const task of store.listTasks(project.id)) {
      const refs = new Set([...task.artifacts, ...(task.result?.artifacts ?? [])])
      for (const artifact of refs) {
        const candidate = isAbsolute(artifact) ? artifact : resolve(task.workspacePath ?? project.workspacePath, artifact)
        if (canonicalPath(candidate) !== requested) continue
        const trial = artifactBinding(store, requested, task.assigneeBotId, project, task)
        if (trial) candidates.push(trial)
      }
    }
  }
  return newestBinding(candidates)
}

function findDelegationBinding(
  store: EnterpriseStore,
  requested: string,
): CoeditBinding | undefined {
  const candidates: CoeditBinding[] = []
  for (const delegation of store.listDelegations()) {
    for (const artifact of delegation.artifacts) {
      if (artifact.path === undefined) continue
      const candidate = isAbsolute(artifact.path)
        ? artifact.path
        : delegation.workspacePath === undefined ? artifact.path : resolve(delegation.workspacePath, artifact.path)
      if (canonicalPath(candidate) !== requested) continue
      const link = store.getSessionLink(delegation.childSessionId) ?? store.getSessionLink(delegation.parentSessionId)
      const project = link?.projectId === undefined ? undefined : store.getProject(link.projectId)
      const trial = artifactBinding(store, requested, delegation.botId, project, undefined, delegation)
      if (trial) candidates.push(trial)
    }
  }
  return newestBinding(candidates)
}

function newestBinding(candidates: CoeditBinding[]): CoeditBinding | undefined {
  if (candidates.length === 0) return undefined
  return candidates.sort((left, right) => {
    const leftDate = left.task?.updatedAt ?? left.delegation?.updatedAt ?? ''
    const rightDate = right.task?.updatedAt ?? right.delegation?.updatedAt ?? ''
    return rightDate.localeCompare(leftDate)
  })[0]
}

function artifactBinding(
  store: EnterpriseStore,
  requested: string,
  ownerBotId: string | undefined,
  project: Project | undefined,
  task: Task | undefined,
  delegation?: Delegation,
): CoeditBinding | undefined {
  const kind = documentKindFor(requested)
  if (kind === undefined) return undefined
  let realPath: string
  try {
    realPath = realpathSync(requested)
  } catch {
    return undefined
  }
  if (!workspaceRoots(store).some(root => isInside(realPath, root))) return undefined
  let stats
  try {
    stats = statSync(realPath)
  } catch {
    return undefined
  }
  if (!stats.isFile()) return undefined
  return {
    requestPath: requested,
    absolutePath: canonicalPath(requested),
    realPath,
    fileName: basename(realPath),
    kind,
    source: 'artifact',
    ...(ownerBotId === undefined ? {} : { ownerBotId }),
    ...(project === undefined ? {} : { project }),
    ...(task === undefined ? {} : { task }),
    ...(delegation === undefined ? {} : { delegation }),
  }
}

function sessionFileBinding(
  store: EnterpriseStore,
  requested: string,
  sessionId: string,
): CoeditBinding | undefined {
  const link = store.getSessionLink(sessionId)
  if (link === undefined) return undefined
  const project = link.projectId === undefined ? undefined : store.getProject(link.projectId)
  const task = project === undefined || link.taskId === undefined ? undefined : store.getTask(project.id, link.taskId)
  const delegation = store.listDelegations({ childSessionId: sessionId })[0]
  const owner = store.getBot(link.botId)
  const botDir = join(store.paths.botWorkspacesDir, link.botId)
  const root = delegation?.workspacePath ?? task?.workspacePath ?? project?.workspacePath ?? botDir
  let realRoot: string
  let realRequested: string
  try {
    realRoot = realpathSync(root)
    realRequested = realpathSync(requested)
  } catch {
    return undefined
  }
  if (!isInside(realRequested, realRoot)) return undefined
  const kind = documentKindFor(requested)
  if (kind === undefined) return undefined
  let stats
  try {
    stats = statSync(realRequested)
  } catch {
    return undefined
  }
  if (!stats.isFile()) return undefined
  return {
    requestPath: requested,
    absolutePath: canonicalPath(requested),
    realPath: realRequested,
    fileName: basename(realRequested),
    kind,
    source: 'session',
    sessionId,
    ...(owner === undefined ? {} : { ownerBotId: owner.id }),
    ...(project === undefined ? {} : { project }),
    ...(task === undefined ? {} : { task }),
    ...(delegation === undefined ? {} : { delegation }),
  }
}

/**
 * Resolve a file recorded as a task or delegation artifact.
 *
 * @param store - Enterprise store containing current task and delegation records.
 * @param rawPath - Absolute or workspace-relative path reported by the preview.
 * @param sessionId - Live preview Session, used when the file is not a registered artifact.
 * @returns A binding when the path is a supported file the Session or an artifact authorizes.
 */
export function resolveCoeditBinding(store: EnterpriseStore, rawPath: string, sessionId?: string): CoeditBinding | undefined {
  if (rawPath.trim() === '') return undefined
  const requested = canonicalPath(isAbsolute(rawPath) ? rawPath : resolve(process.cwd(), rawPath))
  if (documentKindFor(requested) === undefined) return undefined
  const taskBinding = findTaskBinding(store, requested)
  const delegationBinding = findDelegationBinding(store, requested)
  const artifact = newestBinding([
    ...(taskBinding === undefined ? [] : [taskBinding]),
    ...(delegationBinding === undefined ? [] : [delegationBinding]),
  ])
  if (artifact !== undefined) return artifact
  return sessionId === undefined ? undefined : sessionFileBinding(store, requested, sessionId)
}

/**
 * Return the supported editor kind for a file path.
 *
 * @param path - Source file path.
 * @returns The editor kind, or undefined for unsupported extensions.
 */
export function coeditKindFor(path: string): CoeditKind | undefined {
  return documentKindFor(path)
}

function revisionOf(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

/**
 * Read current bytes and a content revision for a bound document.
 *
 * @param binding - Registered document binding.
 * @returns Current file bytes and their SHA-256 revision.
 */
export function readCoeditFile(binding: CoeditBinding): { bytes: Buffer; revision: string } {
  let bytes: Buffer
  try {
    bytes = readFileSync(binding.realPath)
  } catch {
    throw new CoeditError('DOCUMENT_NOT_FOUND', '文档不存在或已无法读取。', 404)
  }
  if (bytes.byteLength > MAX_FILE_BYTES) {
    throw new CoeditError('DOCUMENT_TOO_LARGE', '文档超过 25 MB，暂不支持 AI 共创。', 413)
  }
  return { bytes, revision: revisionOf(bytes) }
}

async function markdownToHtml(text: string): Promise<string> {
  const rendered = await MARKDOWN.parse(text)
  return safeHtml(typeof rendered === 'string' ? rendered : '')
}

function markdownFromHtml(html: string): string {
  return TURNDOWN.turndown(safeHtml(html))
}

function htmlToWord(html: string): Promise<Buffer> {
  const body = safeHtml(html)
  const documentHtml = '<!doctype html><html><head><meta charset="utf-8"><style>' + WORD_EXPORT_CSS + '</style></head><body>' + body + '</body></html>'
  return Promise.resolve(HTMLtoDOCX(documentHtml, undefined, {
    table: { row: { cantSplit: true, repeatTableHeader: true } },
    footer: false,
    pageNumber: false,
    lang: 'zh-CN',
  })).then(async (result) => Buffer.isBuffer(result) ? result : Buffer.from(await result.arrayBuffer()))
}

async function wordToHtml(bytes: Buffer): Promise<string> {
  const result = await mammoth.convertToHtml({ buffer: bytes }, {
    includeDefaultStyleMap: true,
    styleMap: ["highlight[color='yellow'] => mark", 'highlight => mark'],
  })
  return safeHtml(result.value)
}

function columnName(index: number): string {
  let value = index + 1
  let name = ''
  while (value > 0) {
    const remainder = (value - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    value = Math.floor((value - 1) / 26)
  }
  return name
}

function parseCellRef(ref: string): { row: number; col: number } | undefined {
  const match = ref.replace(/\$/g, '').match(/^([A-Z]+)(\d+)$/i)
  if (!match) return undefined
  const letters = match[1]?.toUpperCase() ?? ''
  if (letters === '') return undefined
  let col = 0
  for (const character of letters) col = col * 26 + (character.charCodeAt(0) - 64)
  return { row: Number(match[2]), col: col - 1 }
}

function colorToCss(color: Partial<ExcelJS.Color> | undefined): string | undefined {
  if (!color) return undefined
  if (typeof color.argb === 'string' && /^[0-9a-f]{6,8}$/i.test(color.argb)) {
    return '#' + color.argb.slice(-6)
  }
  return undefined
}

function sheetValueText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'object') {
    if ('formula' in value && typeof value.formula === 'string') return '=' + value.formula
    if ('richText' in value && Array.isArray(value.richText)) return value.richText.map(part => part.text).join('')
    if ('hyperlink' in value && typeof value.hyperlink === 'string') {
      const text = 'text' in value ? value.text : undefined
      return typeof text === 'string' ? text : String(value.hyperlink)
    }
    if ('error' in value) return String(value.error)
    if ('sharedFormula' in value && typeof value.sharedFormula === 'string') return '=' + value.sharedFormula
  }
  return String(value)
}

function sheetStyleFromCell(cell: ExcelJS.Cell): SheetStyle | undefined {
  const style: SheetStyle = {}
  const font = cell.font
  if (font?.name) style.fontFamily = font.name
  if (font?.size !== undefined) style.fontSize = String(font.size) + 'pt'
  if (font?.bold) style.fontWeight = '700'
  if (font?.italic) style.fontStyle = 'italic'
  if (font?.strike) style.textDecoration = 'line-through'
  if (font?.underline && font.underline !== 'none') style.textDecoration = style.textDecoration ? style.textDecoration + ' underline' : 'underline'
  const fontColor = colorToCss(font?.color)
  if (fontColor) style.color = fontColor
  const fillColor = cell.fill?.type === 'pattern' ? colorToCss(cell.fill.fgColor) : undefined
  if (fillColor) style.backgroundColor = fillColor
  if (cell.alignment?.horizontal && ['left', 'center', 'right', 'justify'].includes(cell.alignment.horizontal)) {
    style.textAlign = cell.alignment.horizontal
  }
  return Object.keys(style).length > 0 ? style : undefined
}

function sheetFormatFromCell(cell: ExcelJS.Cell): SheetFormat | undefined {
  const format = cell.numFmt ?? ''
  if (!format) return undefined
  if (format.includes('%')) {
    const decimals = /\.(0+)/.exec(format)?.[1]?.length ?? 0
    return { type: 'percent', ...(decimals > 0 ? { decimals } : {}) }
  }
  if (/[¥￥$]/.test(format)) {
    const decimals = /\.(0+)/.exec(format)?.[1]?.length ?? 2
    return { type: 'currency', decimals }
  }
  if (/^#,##0$|^0$/.test(format.replace(/[;\-]/g, ''))) return { type: 'integer' }
  if (/^#,##0\.0+$|^0\.0+$/.test(format.replace(/[;\-]/g, ''))) {
    return { type: 'number', decimals: /\.(0+)/.exec(format)?.[1]?.length ?? 2 }
  }
  return undefined
}

function sheetColumnWidth(width: number | undefined): number {
  if (width === undefined || !Number.isFinite(width) || width <= 0) return 96
  return Math.max(48, Math.min(320, Math.round(width * 7 + 5)))
}

function loadWorkbook(workbook: ExcelJS.Workbook, bytes: Buffer): Promise<ExcelJS.Workbook> {
  // ExcelJS's bundled Buffer declaration disagrees with the workspace Node typing; JSZip accepts the runtime Buffer.
  // @ts-expect-error incompatible @types/node Buffer declarations across dependency versions.
  return workbook.xlsx.load(bytes)
}

async function excelToEditor(bytes: Buffer): Promise<LoadedCoeditContent> {
  const workbook = new ExcelJS.Workbook()
  await loadWorkbook(workbook, bytes)
  const worksheet = workbook.worksheets[0]
  if (!worksheet) throw new CoeditError('EMPTY_WORKBOOK', '工作簿中没有可编辑的工作表。', 422)
  if (worksheet.actualRowCount > MAX_EDITOR_ROWS || worksheet.actualColumnCount > MAX_EDITOR_COLUMNS) {
    throw new CoeditError('SHEET_TOO_LARGE', '当前仅支持首个工作表 500 行、100 列以内的 AI 共创。', 422)
  }
  const columnCount = Math.max(1, worksheet.actualColumnCount)
  const rowCount = Math.max(1, worksheet.actualRowCount)
  const columns = Array.from({ length: columnCount }, (_, index) => {
    const label = sheetValueText(worksheet.getRow(1).getCell(index + 1).value)
    return {
      key: 'c' + index,
      label: label.trim() === '' ? columnName(index) : label,
      width: sheetColumnWidth(worksheet.getColumn(index + 1).width),
    }
  })
  const rows = Array.from({ length: Math.max(0, rowCount - 1) }, (_, rowIndex) => {
    const row = worksheet.getRow(rowIndex + 2)
    const record: Record<string, string> = {}
    for (let col = 0; col < columnCount; col++) record['c' + col] = sheetValueText(row.getCell(col + 1).value)
    return record
  })
  const styles: [string, SheetStyle][] = []
  const formats: [string, SheetFormat][] = []
  for (let row = 1; row <= rowCount; row++) {
    for (let col = 0; col < columnCount; col++) {
      const cell = worksheet.getCell(row, col + 1)
      const style = sheetStyleFromCell(cell)
      if (style) styles.push([row + ':' + col, style])
      const format = sheetFormatFromCell(cell)
      if (format) formats.push([row + ':' + col, format])
    }
  }
  const merges: SheetMerge[] = []
  for (const merge of worksheet.model.merges ?? []) {
    const [first, second] = merge.split(':')
    const start = first === undefined ? undefined : parseCellRef(first)
    const end = second === undefined ? undefined : parseCellRef(second)
    if (!start || !end) continue
    if (end.col >= columnCount || start.row > rowCount) continue
    merges.push({ row1: start.row, col1: start.col, row2: end.row, col2: end.col })
  }
  return {
    kind: 'excel',
    workbook: { sheets: [worksheet.name], columns, rows },
    sheetName: worksheet.name,
    sheetStyles: styles,
    sheetFormats: formats,
    sheetMerges: merges,
    sheetCount: workbook.worksheets.length,
  }
}

function parseSheetNumber(raw: string): number | undefined {
  const text = raw.trim()
  if (text === '') return undefined
  const percent = text.endsWith('%')
  const numeric = Number((percent ? text.slice(0, -1) : text).replace(/[¥￥$,，\s]/g, ''))
  if (!Number.isFinite(numeric)) return undefined
  if (percent) return numeric / 100
  return numeric
}

function workbookCellValue(raw: string): ExcelJS.CellValue {
  if (raw.startsWith('=')) return { formula: raw.slice(1) }
  const numeric = parseSheetNumber(raw)
  if (numeric !== undefined) return numeric
  return raw
}

async function editorToExcel(bytes: Buffer, payload: CoeditSavePayload): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  await loadWorkbook(workbook, bytes)
  const worksheet = workbook.worksheets[0]
  if (!worksheet) throw new CoeditError('EMPTY_WORKBOOK', '工作簿中没有可编辑的工作表。', 422)
  const model = payload.workbook
  if (!model) throw new CoeditError('EXCEL_CONTENT_REQUIRED', '缺少表格内容。', 400)
  const formats = new Map(payload.sheetFormats ?? [])
  const styles = new Map(payload.sheetStyles ?? [])
  const formulaResults = new Map(payload.sheetFormulaResults ?? [])
  for (let col = 0; col < model.columns.length; col++) {
    const column = model.columns[col]
    if (!column) continue
    const cell = worksheet.getCell(1, col + 1)
    const header = column.label.trim()
    const heading = header === columnName(col) ? '' : header
    if (sheetValueText(cell.value) !== heading) cell.value = heading === '' ? null : heading
    worksheet.getColumn(col + 1).width = Math.max(8, Math.min(60, Math.round((column.width - 5) / 7)))
  }
  for (let rowIndex = 0; rowIndex < model.rows.length; rowIndex++) {
    const row = model.rows[rowIndex]
    if (!row) continue
    for (let col = 0; col < model.columns.length; col++) {
      const key = 'c' + col
      const value = row[key] ?? ''
      const cell = worksheet.getCell(rowIndex + 2, col + 1)
      const result = typeof value === 'string' && value.trim().startsWith('=')
        ? formulaResults.get(`${rowIndex + 2}:${col}`)
        : undefined
      if (result !== undefined) {
        cell.value = { formula: value.trim().slice(1), result }
      } else if (sheetValueText(cell.value) !== value) {
        cell.value = workbookCellValue(value)
      }
    }
  }
  for (const [key, style] of styles) {
    const [rowText, colText] = key.split(':')
    const row = Number(rowText)
    const col = Number(colText)
    if (!Number.isFinite(row) || !Number.isFinite(col)) continue
    const cell = worksheet.getCell(row, col + 1)
    const next = { ...cell.style }
    if (style.fontFamily !== undefined && style.fontFamily !== '') next.font = { ...next.font, name: style.fontFamily }
    if (style.fontSize !== undefined && style.fontSize !== '') {
      const size = Number(style.fontSize.replace('pt', ''))
      if (Number.isFinite(size) && size > 0) next.font = { ...next.font, size }
    }
    if (style.fontWeight !== undefined) next.font = { ...next.font, bold: Number(style.fontWeight) >= 600 || style.fontWeight === 'bold' }
    if (style.fontStyle !== undefined) next.font = { ...next.font, italic: style.fontStyle === 'italic' }
    if (style.textDecoration !== undefined) {
      next.font = {
        ...next.font,
        underline: style.textDecoration.includes('underline') ? 'single' : 'none',
        strike: style.textDecoration.includes('line-through'),
      }
    }
    const color = colorToExcel(style.color)
    if (color) next.font = { ...next.font, color }
    const background = colorToExcel(style.backgroundColor)
    if (background) next.fill = { type: 'pattern', pattern: 'solid', fgColor: background }
    if (style.textAlign !== undefined && style.textAlign !== '') {
      next.alignment = { ...next.alignment, horizontal: style.textAlign as ExcelJS.Alignment['horizontal'] }
    }
    cell.style = next
  }
  for (const [key, format] of formats) {
    const [rowText, colText] = key.split(':')
    const row = Number(rowText)
    const col = Number(colText)
    if (!Number.isFinite(row) || !Number.isFinite(col)) continue
    const decimals = 'decimals' in format && format.decimals !== undefined ? format.decimals : 0
    const numFmt = format.type === 'percent' ? '0' + (decimals > 0 ? '.' + '0'.repeat(decimals) : '') + '%'
      : format.type === 'currency' ? '¥#,##0' + (decimals > 0 ? '.' + '0'.repeat(decimals) : '')
        : format.type === 'number' ? '0' + (decimals > 0 ? '.' + '0'.repeat(decimals) : '')
          : '0'
    worksheet.getCell(row, col + 1).numFmt = numFmt
  }
  const maxRow = model.rows.length + 1
  const maxCol = model.columns.length
  for (const merge of worksheet.model.merges ? [...worksheet.model.merges] : []) {
    const [first, second] = merge.split(':')
    const start = first === undefined ? undefined : parseCellRef(first)
    const end = second === undefined ? undefined : parseCellRef(second)
    if (start && end && start.row <= maxRow && end.row <= maxRow && end.col < maxCol) {
      worksheet.unMergeCells(merge)
    }
  }
  for (const merge of payload.sheetMerges ?? []) {
    if (merge.row2 > maxRow || merge.col1 >= maxCol || merge.col2 >= maxCol) continue
    worksheet.mergeCells(merge.row1, merge.col1 + 1, merge.row2, merge.col2 + 1)
  }
  return Buffer.from(await workbook.xlsx.writeBuffer() as ArrayBuffer)
}

function colorToExcel(value: string | undefined): Partial<ExcelJS.Color> | undefined {
  if (value === undefined) return undefined
  const match = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!match) return undefined
  const hex = match[1]!.length === 3
    ? match[1]!.split('').map(part => part + part).join('')
    : match[1]!
  return { argb: 'FF' + hex.toUpperCase() }
}

/**
 * Convert a bound real file into editor content.
 *
 * @param binding - Registered document binding.
 * @param bytes - Current file bytes.
 * @returns Editor content for Markdown, Word, or Excel.
 */
export async function loadCoeditContent(binding: CoeditBinding, bytes: Buffer): Promise<LoadedCoeditContent> {
  if (binding.kind === 'markdown') return { kind: 'markdown', html: await markdownToHtml(bytes.toString('utf8')) }
  if (binding.kind === 'word') return { kind: 'word', html: await wordToHtml(bytes) }
  return excelToEditor(bytes)
}

/**
 * Convert editor content back to real document bytes.
 *
 * @param binding - Registered document binding.
 * @param bytes - Current file bytes (used to preserve the workbook wrapper).
 * @param payload - Editor content.
 * @returns Real file bytes.
 */
export async function saveCoeditContent(binding: CoeditBinding, bytes: Buffer, payload: CoeditSavePayload): Promise<Buffer> {
  if (binding.kind === 'markdown') {
    if (typeof payload.html !== 'string') throw new CoeditError('MARKDOWN_CONTENT_REQUIRED', '缺少 Markdown 内容。', 400)
    if (payload.html.length > MAX_EDITOR_HTML) throw new CoeditError('DOCUMENT_TOO_LARGE', '文档内容超过编辑器体积上限。', 413)
    return Buffer.from(markdownFromHtml(payload.html) + '\n', 'utf8')
  }
  if (binding.kind === 'word') {
    if (typeof payload.html !== 'string') throw new CoeditError('WORD_CONTENT_REQUIRED', '缺少 Word 内容。', 400)
    if (payload.html.length > MAX_EDITOR_HTML) throw new CoeditError('DOCUMENT_TOO_LARGE', '文档内容超过编辑器体积上限。', 413)
    return htmlToWord(payload.html)
  }
  return editorToExcel(bytes, payload)
}

/**
 * Write converted bytes back to the registered file atomically.
 *
 * @param binding - Registered document binding.
 * @param bytes - New file bytes.
 * @returns New SHA-256 revision.
 */
export function writeCoeditFile(binding: CoeditBinding, bytes: Buffer): string {
  const directory = dirname(binding.realPath)
  try {
    mkdirSync(directory, { recursive: true })
    const temporary = join(directory, '.' + basename(binding.realPath) + '.' + process.pid + '.' + Date.now() + '.tmp')
    writeFileSync(temporary, bytes)
    renameSync(temporary, binding.realPath)
  } catch {
    throw new CoeditError('DOCUMENT_WRITE_FAILED', '文档写入失败，请检查文件权限。', 500)
  }
  return revisionOf(bytes)
}
