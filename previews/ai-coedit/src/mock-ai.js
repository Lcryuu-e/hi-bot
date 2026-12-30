/**
 * Deterministic stand-ins for model-written local rewrites.
 * This file exists only for the interaction preview; it is not used by the product.
 */

const FORMAL_REPLACEMENTS = [
  [/现在，/g, '当前，'],
  [/现在/g, '当前'],
  [/我们希望/g, '项目组计划在首期'],
  [/我们准备/g, '项目组计划'],
  [/我们/g, '项目组'],
  [/大家/g, '团队成员'],
  [/很花时间/g, '耗时较长'],
  [/花时间/g, '耗时'],
  [/很多/g, '较多'],
  [/比较/g, '相对'],
  [/而且/g, '，同时'],
  [/所以/g, '因此'],
  [/不然/g, '否则'],
  [/慢慢/g, '逐步'],
  [/补齐/g, '完善'],
  [/这件事不只是/g, '这项工作并非仅是'],
  [/更关键的是/g, '更关键的是'],
  [/很快会过期/g, '容易迅速失效'],
  [/进来之前/g, '入库前'],
  [/找资料/g, '检索资料'],
  [/同一个问题经常得到不同的答案/g, '同一问题常出现不一致的答复'],
  [/额外的工作/g, '额外负担'],
  [/顺手的事/g, '常规工作的一部分'],
  [/大家都觉得/g, '团队普遍认为'],
  [/准备用/g, '计划采用'],
  [/做试点/g, '开展试点'],
  [/做一次/g, '组织一次'],
  [/先让/g, '优先让'],
  [/发版以后/g, '上线后'],
  [/做得好/g, '表现突出'],
  [/给个/g, '提供'],
  [/看一下/g, '查看'],
  [/先讲/g, '重点说明'],
  [/怎么搜、怎么改、怎么反馈/g, '检索、修改与反馈方式'],
  [/不要太多/g, '宜精简'],
  [/聊一下/g, '进行一次访谈'],
  [/看看/g, '了解'],
  [/平时都查什么/g, '日常检索需求'],
  [/先找/g, '优先对接'],
  [/还没对齐/g, '尚未对齐'],
  [/先让 IT/g, '需先由 IT'],
  [/把分类标准发到群里/g, '将分类标准发送至群内'],
  [/提意见/g, '征集意见'],
  [/谁负责更新要写清楚/g, '需明确内容更新责任人'],
  [/没人管/g, '无人维护'],
  [/不能只看/g, '不能仅关注'],
  [/先把/g, '优先将'],
  [/做成标准卡片/g, '整理为标准卡片'],
  [/最大的风险不是技术/g, '最大风险并非技术'],
  [/及时认可/g, '及时认可'],
  [/买一套/g, '采购一套'],
  [/嵌进现有的工作流程/g, '融入现有工作流程'],
  [/而不是再增加一套系统/g, '而非新增一套系统'],
  [/每天的工作群里能直接提问和跳转/g, '在日常工作群中直接提问与跳转'],
  [/单独做一个门户/g, '单独建设门户'],
  [/重点看三件事/g, '重点评估三项指标'],
  [/只统计访问量是不够的/g, '仅统计访问量并不充分'],
  [/安排每周一次/g, '设置每周一次'],
  [/把没人看的内容归档/g, '将长期无人访问的内容归档'],
  [/把经常被问到的问题补成标准卡片/g, '将高频问题补充为标准卡片'],
  [/所以要在试点期就把/g, '因此需在试点期将'],
  [/纳入流程/g, '纳入流程'],
]

const EXPANSION_LIBRARY = [
  {
    pattern: /知识|检索|资料|内容/,
    sentence: '通过统一的知识治理与责任机制，确保内容可检索、可追溯、可持续更新。',
  },
  {
    pattern: /目标|验收|指标|标准/,
    sentence: '相关结果将纳入阶段验收，以可验证的交付物和清晰的验收口径为准。',
  },
  {
    pattern: /培训|推广|一线|员工/,
    sentence: '同步建立使用指引与反馈通道，降低一线人员的学习成本，并及时收集使用意见。',
  },
  {
    pattern: /风险|过期|退化|安全/,
    sentence: '项目组将按周复盘风险清单，明确应对责任人、完成时限与升级路径。',
  },
  {
    pattern: /流程|系统|接口|数据/,
    sentence: '同时明确接口责任人与数据质量检查点，避免接口变化影响后续运行。',
  },
]

/** @param {string} text */
function clean(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim()
}

/** @param {string} text */
export function detectMode(instruction) {
  const value = clean(instruction)
  if (/精简|简洁|压缩|缩短|简洁些|短一点/.test(value)) return 'concise'
  if (/扩写|展开|补充|补全|详细|写长|继续|续写/.test(value)) return 'expand'
  if (/更专业|专业|润色|方案语气|方案|正式|规范|重写|改写/.test(value)) return 'formal'
  return 'formal'
}

/** @param {string} instruction */
export function modeLabel(instruction) {
  const mode = detectMode(instruction)
  if (mode === 'concise') return '精简'
  if (mode === 'expand') return '扩写'
  return '润色'
}

/** @param {string} text */
export function polishText(text) {
  let result = clean(text)
  for (const [pattern, replacement] of FORMAL_REPLACEMENTS) {
    result = result.replace(pattern, replacement)
  }
  result = result
    .replace(/，同时，/g, '，同时')
    .replace(/，，/g, '，')
    .replace(/。。/g, '。')
  return result
}

/** @param {string} text */
export function shortenText(text) {
  const source = clean(text)
  const sentences = source.split('。').map((part) => part.trim()).filter(Boolean)
  if (sentences.length > 1) {
    const first = sentences[0]
    if (first.length >= 24) return first + '。'
    return sentences.slice(0, 2).join('。') + '。'
  }
  const clauses = source.split(/，/).map((part) => part.trim()).filter(Boolean)
  if (clauses.length > 2) return clauses.slice(0, 2).join('，') + '。'
  return source.length > 38 ? source.slice(0, Math.round(source.length * 0.72)).replace(/[，、；：]$/, '') + '。' : source
}

/** @param {string} text */
export function expandText(text) {
  const source = clean(text)
  const hit = EXPANSION_LIBRARY.find((entry) => entry.pattern.test(source))
  const addition = hit?.sentence ?? '这一调整将进一步降低跨团队协作成本，并提升方案落地的可验证性。'
  if (source.includes(addition)) return source
  const withDot = /[。！？.!?]$/.test(source) ? source : source + '。'
  return withPunctuation(withDot) + addition
}

/** @param {string} text */
function withPunctuation(text) {
  return /[。！？.!?]$/.test(text) ? text : text + '。'
}

/**
 * Produce a simulated local rewrite of a selected passage.
 * @param {string} text - current selected text.
 * @param {string} instruction - user instruction or preset chip.
 * @param {{ fallback?: 'formal' | 'concise' | 'expand' }} [context]
 * @returns {{ text: string, mode: 'formal' | 'concise' | 'expand' }}
 */
export function rewriteText(text, instruction, context = {}) {
  const source = clean(text)
  const mode = detectMode(instruction)
  let result = mode === 'concise' ? shortenText(source) : mode === 'expand' ? expandText(source) : polishText(source)
  if (result === source || result.trim() === '') {
    if (mode === 'expand') {
      result = polishText(source) + ' 通过明确责任人与验收口径，进一步保证执行过程可跟踪、可复盘。'
    } else if (mode === 'concise') {
      const clauses = source.split(/[，。；]/).map((part) => part.trim()).filter(Boolean)
      result = clauses.slice(0, Math.max(1, Math.ceil(clauses.length / 2))).join('，') + '。'
    } else {
      result = source + ' 相关责任与验收口径将在执行中持续对齐。'
    }
  }
  return { text: result, mode }
}

const STATUS_MAP = new Map([
  ['已完成', '已完成'],
  ['完成', '已完成'],
  ['做完了', '已完成'],
  ['进行中', '进行中'],
  ['在办', '进行中'],
  ['未开始', '未开始'],
  ['待开始', '未开始'],
  ['待确认', '待确认'],
])

/**
 * Produce simulated cell updates for an Excel selection.
 * @param {Array<{ row: number, col: number, key: string, value: string }>} cells
 * @param {string} instruction
 * @returns {{ updates: Array<{ row: number, col: number, value: string }>, mode: string }}
 */
export function rewriteCells(cells, instruction) {
  const mode = detectMode(instruction)
  const normalized = clean(instruction)
  const updates = []
  for (const cell of cells) {
    const original = clean(cell.value)
    if (original === '') continue
    let next = original
    if (/状态|规范|统一/.test(normalized) && /状态/.test(cell.key)) {
      next = STATUS_MAP.get(original) ?? original
    }
    if (/百分比|百分数|%/.test(normalized) && /进度/.test(cell.key)) {
      const numeric = Number(original.replace('%', ''))
      next = Number.isFinite(numeric) ? String(numeric).replace(/^0\./, '0.') + '%' : original
    }
    if (/^(\d|\s|%|[¥￥$]|[-–—])/.test(original) && !/[\u4e00-\u9fff]/.test(original)) continue
    if (/[\u4e00-\u9fff]/.test(original) && next === original) {
      next = mode === 'concise' ? shortenText(original) : mode === 'expand' ? expandText(original) : polishText(original)
    }
    if (next !== original) updates.push({ row: cell.row, col: cell.col, value: next })
  }
  return { updates, mode }
}

/**
 * Build a short, preview-only summary of an AI edit.
 * @param {string} before
 * @param {string} after
 * @param {string} instruction
 */
export function previewSummary(before, after, instruction) {
  const source = clean(before)
  return {
    label: modeLabel(instruction),
    charsBefore: source.length,
    charsAfter: clean(after).length,
  }
}
