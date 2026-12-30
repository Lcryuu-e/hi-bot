/** Document AI co-creation: real files, ownership resolution, model routing, and memory handoff. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ProjectSchema, TaskSchema } from '@ea/shared'
import ExcelJS from 'exceljs'
import HTMLtoDOCX from 'html-to-docx'
import { installEnterpriseApi } from '../src/api.ts'
import { BotMemoryService } from '../src/services/bot-memory.ts'
import { ProjectMemoryService } from '../src/services/memory.ts'
import { createStore, nowIso, type EnterpriseStore } from '../src/store.ts'
import { loadCoeditContent, saveCoeditContent, type CoeditBinding } from '../src/services/document-coedit.ts'

const roots: string[] = []
const servers: ReturnType<typeof createServer>[] = []

function tempStore(): EnterpriseStore {
  const root = mkdtempSync(join(tmpdir(), 'ea-doc-coedit-'))
  roots.push(root)
  return createStore(root)
}

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop()
    if (server !== undefined) await new Promise<void>((resolve) => server.close(() => resolve()))
  }
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) rmSync(root, { recursive: true, force: true })
  }
})

interface ApiFixture {
  base: string
  projectId: string
  workerId: string
  leadId: string
  filePath: string
  sessionPath: string
  sessionId: string
  memory: ProjectMemoryService
  store: EnterpriseStore
  calls: Array<Record<string, unknown>>
  handoffs: Array<Record<string, unknown>>
}

async function apiFixture(): Promise<ApiFixture> {
  const store = tempStore()
  const projectDir = join(roots[roots.length - 1]!, 'project')
  mkdirSync(join(projectDir, 'artifacts'), { recursive: true })
  const at = nowIso()
  const lead = store.createBot({
    name: '主 Bot', kind: 'lead', role: '项目主 Bot', persona: '负责协调。',
    model: { provider: 'deepseek-official', model: 'deepseek-flash' },
    toolPolicy: { allow: '*', deny: [] },
    knowledgeScopes: [], approvalPolicy: 'inherit', maxStepsPerTask: 40, enabled: true,
  })
  const worker = store.createBot({
    name: '写作 Bot', kind: 'worker', role: '文档产出', persona: '负责写作。',
    model: { provider: 'deepseek-official', model: 'deepseek-pro' },
    toolPolicy: { allow: '*', deny: [] },
    knowledgeScopes: [], approvalPolicy: 'inherit', maxStepsPerTask: 40, enabled: true,
  })
  const project = store.createProject(ProjectSchema.parse({
    id: 'project_test', createdAt: at, updatedAt: at,
    name: '文档共创测试项目', goal: '验证真实文件读写。',
    leadBotId: lead.id, memberBotIds: [worker.id], workspacePath: projectDir,
  }))
  const filePath = join(projectDir, 'artifacts', '测试方案.md')
  const sessionPath = join(projectDir, 'artifacts', '会话文件.md')
  const sessionId = 'session_worker_test'
  writeFileSync(filePath, '# 标题\n\n原始文字。\n')
  writeFileSync(sessionPath, '# 会话文件\n\n会话里的内容。\n')
  store.createTask(project.id, TaskSchema.parse({
    id: 'task_test', createdAt: at, updatedAt: at, projectId: project.id,
    title: '编写测试方案', brief: '根据访谈写出方案。', assigneeBotId: worker.id,
    status: 'done', artifacts: [filePath], result: { summary: '已完成', artifacts: [filePath] },
  }))
  store.setSessionLink({ sessionId, botId: worker.id, projectId: project.id, taskId: 'task_test', kind: 'worker', createdAt: at })
  const memory = new ProjectMemoryService(store)
  const botMemory = new BotMemoryService({ botsDir: join(roots[roots.length - 1]!, 'bot-memory') })
  await botMemory.write(worker.id, { layer: 'profile', content: '写作时先给结论，再给依据。', mode: 'replace' })
  const calls: Array<Record<string, unknown>> = []
  const handoffs: Array<Record<string, unknown>> = []
  const llm = {
    stream(options: Record<string, unknown>) {
      calls.push(options)
      const system = String(options.system)
      const memory = system.includes('请生成一份文档记忆')
      const mark = system.includes('只输出 JSON 字符串数组')
      return (async function* () {
        yield {
          type: 'text-delta',
          index: 0,
          text: memory ? '这是一份用于测试的文档记忆。' : mark ? '["原始文字","重点"]' : '改写后的文字。',
        }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  }
  let captured: ((req: unknown, res: unknown) => Promise<void>) | undefined
  const ctx = {
    get(name: string) {
      if (name === 'connection') return { requestRejection: () => undefined }
      if (name === 'llm') return llm
      return undefined
    },
    webServer: { register(route: { handler: (req: unknown, res: unknown) => Promise<void> }) { captured = route.handler; return () => {} } },
  }
  installEnterpriseApi(ctx as never, {
    ctx, store, memory, botMemory,
    orchestrator: {
      async ensureProjectLead() { return { sessionId: 'lead_session', agent: {} } },
      async recordSessionHandoff(target: string, payload: Record<string, unknown>) {
        handoffs.push({ target, ...payload })
      },
    },
    version: 'test', startedAt: at,
  } as never)
  if (captured === undefined) throw new Error('document route was not registered')
  const server = createServer((req, res) => { void captured!(req, res) })
  servers.push(server)
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', () => resolve()) })
  const address = server.address()
  if (typeof address !== 'object' || address === null) throw new Error('test server did not bind')
  return {
    base: 'http://127.0.0.1:' + address.port,
    projectId: project.id,
    workerId: worker.id,
    leadId: lead.id,
    filePath,
    sessionPath,
    sessionId,
    memory,
    store,
    calls,
    handoffs,
  }
}

async function jsonRequest(base: string, method: string, path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const response = await fetch(base + path, {
    method,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })
  return { status: response.status, json: (await response.json()) as Record<string, unknown> }
}

describe('document AI co-creation API', () => {
  it('uses the producing Bot, rejects stale writes, and records one summary', async () => {
    const fixture = await apiFixture()
    const pathQuery = '?path=' + encodeURIComponent(fixture.filePath)
    const load = await jsonRequest(fixture.base, 'GET', '/enterprise/api/documents/load' + pathQuery)
    expect(load.status).toBe(200)
    expect(load.json.ownerBotId).toBe(fixture.workerId)
    expect(load.json.owner).toMatchObject({ name: '写作 Bot' })
    expect(load.json.html).toContain('原始文字。')

    const firstSave = await jsonRequest(fixture.base, 'POST', '/enterprise/api/documents/save', {
      path: fixture.filePath,
      revision: load.json.revision,
      kind: 'markdown',
      html: '<h1>标题</h1><p>改写后的文字。</p>',
    })
    expect(firstSave.status).toBe(200)
    expect(readFileSync(fixture.filePath, 'utf8')).toContain('改写后的文字。')

    const conflict = await jsonRequest(fixture.base, 'POST', '/enterprise/api/documents/save', {
      path: fixture.filePath,
      revision: load.json.revision,
      kind: 'markdown',
      html: '<p>冲突写入</p>',
    })
    expect(conflict.status).toBe(409)
    expect(conflict.json.code).toBe('REVISION_CONFLICT')
    expect(readFileSync(fixture.filePath, 'utf8')).toContain('改写后的文字。')

    const ai = await jsonRequest(fixture.base, 'POST', '/enterprise/api/documents/ai', {
      path: fixture.filePath,
      ownerBotId: fixture.workerId,
      instruction: '润色',
      originalText: '原始文字。',
      documentContext: {
        kind: 'markdown',
        title: '测试方案.md',
        outline: '标题 / 项目背景',
        text: '# 标题\n\n原始文字。\n\n其他段落。',
        currentSection: '原始文字。',
      },
    })
    expect(ai.status).toBe(200)
    expect(ai.json.text).toBe('改写后的文字。')
    expect(ai.json.rationale).toBeUndefined()
    expect(ai.json.documentBrief).toBe('这是一份用于测试的文档记忆。')
    expect(fixture.calls).toHaveLength(2)
    expect(fixture.calls[0]).toMatchObject({ provider: 'deepseek-official', model: 'deepseek-pro' })
    expect(String(fixture.calls[0]!.system)).toContain('写作时先给结论')
    expect(String(fixture.calls[0]!.system)).toContain('其他段落。')
    expect(String(fixture.calls[1]!.system)).toContain('这是一份用于测试的文档记忆。')
    expect(String(fixture.calls[1]!.system)).not.toContain('其他段落。')

    const followup = await jsonRequest(fixture.base, 'POST', '/enterprise/api/documents/ai', {
      path: fixture.filePath,
      ownerBotId: fixture.workerId,
      instruction: '再润色',
      originalText: '改写后的文字。',
      documentContext: {
        kind: 'markdown',
        title: '测试方案.md',
        outline: '标题 / 项目背景',
        currentSection: '原始文字。',
      },
      documentBrief: ai.json.documentBrief,
    })
    expect(followup.status).toBe(200)
    expect(followup.json.text).toBe('改写后的文字。')
    expect(fixture.calls).toHaveLength(3)
    expect(String(fixture.calls[2]!.system)).toContain('这是一份用于测试的文档记忆。')

    const mark = await jsonRequest(fixture.base, 'POST', '/enterprise/api/documents/ai', {
      path: fixture.filePath,
      ownerBotId: fixture.workerId,
      mode: 'mark',
      instruction: '找出重点词汇并标出',
      originalText: '原始文字需要重点保留。',
      documentContext: {
        kind: 'markdown',
        title: '测试方案.md',
        outline: '标题 / 项目背景',
        currentSection: '原始文字需要重点保留。',
      },
      documentBrief: ai.json.documentBrief,
    })
    expect(mark.status).toBe(200)
    expect(mark.json.terms).toEqual(['原始文字', '重点'])
    expect(mark.json.text).toBeUndefined()
    expect(fixture.calls).toHaveLength(4)
    expect(String(fixture.calls[3]!.system)).toContain('只输出 JSON 字符串数组')

    const mismatch = await jsonRequest(fixture.base, 'POST', '/enterprise/api/documents/ai', {
      path: fixture.filePath,
      ownerBotId: fixture.leadId,
      instruction: '润色',
      originalText: '原始文字。',
    })
    expect(mismatch.status).toBe(409)
    expect(mismatch.json.code).toBe('DOCUMENT_OWNER_MISMATCH')

    const latest = await jsonRequest(fixture.base, 'GET', '/enterprise/api/documents/load' + pathQuery)
    const complete = await jsonRequest(fixture.base, 'POST', '/enterprise/api/documents/complete', {
      path: fixture.filePath,
      ownerBotId: fixture.workerId,
      revision: latest.json.revision,
      sessionId: fixture.sessionId,
      changes: ['润色', '扩写'],
    })
    expect(complete.status).toBe(200)
    expect(complete.json).toMatchObject({ memoryWritten: true, leadNotified: true })
    expect(fixture.memory.list(fixture.projectId)).toHaveLength(1)
    expect(fixture.memory.list(fixture.projectId)[0]).toMatchObject({
      kind: 'artifact',
      sourceBotId: fixture.workerId,
      taskId: 'task_test',
    })
    expect(fixture.handoffs).toHaveLength(1)
    expect(fixture.handoffs[0]).toMatchObject({ target: 'lead_session', kind: 'delivered', status: 'done' })
  })

  it('requires an explicit Bot for an unowned artifact and supports session-owned workspace files', async () => {
    const fixture = await apiFixture()
    const unownedPath = join(roots[roots.length - 1]!, 'project', 'artifacts', '未归属.md')
    writeFileSync(unownedPath, '# 未归属\n\n另一段文字。\n')
    const at = nowIso()
    const project = fixture.store.getProject(fixture.projectId)!
    fixture.store.createTask(fixture.projectId, TaskSchema.parse({
      id: 'task_unowned', createdAt: at, updatedAt: at, projectId: project.id,
      title: '未分配任务', brief: '没有负责人。', status: 'done', artifacts: [unownedPath],
      result: { summary: '已完成', artifacts: [unownedPath] },
    }))
    const unowned = await jsonRequest(fixture.base, 'GET', '/enterprise/api/documents/load?path=' + encodeURIComponent(unownedPath))
    expect(unowned.status).toBe(200)
    expect(unowned.json.ownerBotId).toBeNull()
    const missingOwner = await jsonRequest(fixture.base, 'POST', '/enterprise/api/documents/ai', {
      path: unownedPath, instruction: '润色', originalText: '另一段文字。',
    })
    expect(missingOwner.status).toBe(409)
    expect(missingOwner.json.code).toBe('DOCUMENT_OWNER_REQUIRED')
    const chosen = await jsonRequest(fixture.base, 'POST', '/enterprise/api/documents/ai', {
      path: unownedPath, ownerBotId: fixture.leadId, instruction: '润色', originalText: '另一段文字。',
    })
    expect(chosen.status).toBe(200)

    const withoutSession = await jsonRequest(fixture.base, 'GET', '/enterprise/api/documents/load?path=' + encodeURIComponent(fixture.sessionPath))
    expect(withoutSession.status).toBe(404)
    const withSession = await jsonRequest(fixture.base, 'GET', '/enterprise/api/documents/load?path=' + encodeURIComponent(fixture.sessionPath) + '&sessionId=' + fixture.sessionId)
    expect(withSession.status).toBe(200)
    expect(withSession.json.ownerBotId).toBe(fixture.workerId)
    expect(withSession.json.taskId).toBe('task_test')
  })
})

function fileBinding(path: string, kind: CoeditBinding['kind']): CoeditBinding {
  return { requestPath: path, absolutePath: path, realPath: path, fileName: path.slice(path.lastIndexOf('/') + 1), kind, source: 'artifact' }
}

describe('document conversion', () => {
  it('keeps Word text intact and preserves Excel formatting around an edited cell', async () => {
    const root = mkdtempSync(join(tmpdir(), 'ea-doc-roundtrip-'))
    roots.push(root)
    const wordPath = join(root, 'sample.docx')
    const wordBytes = await HTMLtoDOCX('<html><body><h1>Doc title</h1><p><strong>Important</strong> paragraph with <mark>关键</mark> term.</p></body></html>', undefined, { footer: false })
    writeFileSync(wordPath, Buffer.isBuffer(wordBytes) ? wordBytes : Buffer.from(await wordBytes.arrayBuffer()))
    const word = await loadCoeditContent(fileBinding(wordPath, 'word'), readFileSync(wordPath))
    expect(word.html).toContain('<h1>Doc title</h1>')
    expect(word.html).toContain('<strong>Important</strong>')
    expect(word.html).toContain('<mark>关键</mark>')
    const wordSaved = await saveCoeditContent(fileBinding(wordPath, 'word'), readFileSync(wordPath), { kind: 'word', html: word.html ?? '' })
    expect(wordSaved.subarray(0, 2).toString()).toBe('PK')
    const wordReloaded = await loadCoeditContent(fileBinding(wordPath, 'word'), wordSaved)
    expect(wordReloaded.html).toContain('<mark>关键</mark>')

    const xlsxPath = join(root, 'sample.xlsx')
    const input = new ExcelJS.Workbook()
    const sheet = input.addWorksheet('排期')
    sheet.addRow(['阶段', '金额', '进度', '备注'])
    sheet.addRow(['启动', 12000, 0.6, '需要补充说明'])
    sheet.addRow(['试点', 26000, 0.45, '接口字段还没对齐'])
    sheet.getCell('A1').font = { bold: true }
    sheet.getCell('B2').numFmt = '¥#,##0.00'
    sheet.getCell('C2').numFmt = '0%'
    sheet.getCell('D2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } }
    sheet.mergeCells('A4:B4')
    sheet.getCell('C4').value = { formula: 'SUM(B2:B3)' }
    await input.xlsx.writeFile(xlsxPath)
    const excel = await loadCoeditContent(fileBinding(xlsxPath, 'excel'), readFileSync(xlsxPath))
    const workbook = excel.workbook!
    workbook.rows[0]!.c3 = '改写后的文字。'
    workbook.rows[2]!.c2 = '=AVERAGE(C2:C3)'
    const saved = await saveCoeditContent(fileBinding(xlsxPath, 'excel'), readFileSync(xlsxPath), {
      kind: 'excel', workbook,
      sheetStyles: excel.sheetStyles ?? [], sheetFormats: excel.sheetFormats ?? [], sheetMerges: excel.sheetMerges ?? [],
      sheetFormulaResults: [['4:2', 0.55]],
    })
    const output = new ExcelJS.Workbook()
    await output.xlsx.load(saved as never)
    const out = output.worksheets[0]!
    expect(out.getCell('D2').value).toBe('改写后的文字。')
    expect(out.getCell('C4').value).toEqual({ formula: 'AVERAGE(C2:C3)', result: 0.55 })
    expect(out.getCell('A1').font?.bold).toBe(true)
    expect(out.getCell('B2').numFmt).toBe('¥#,##0.00')
    expect(out.getCell('C2').numFmt).toBe('0%')
    expect(out.getCell('D2').fill).toMatchObject({ type: 'pattern', pattern: 'solid' })
    expect(out.model.merges).toEqual(['A4:B4'])
  })
})
