/** Convert common Chinese document-formatting instructions into structured preview actions. */

import { modeLabel } from './mode-labels.js'

const FONT_FAMILIES = [
  { label: '思源黑体', pattern: /思源黑体|source\s*han\s*sans/i, value: '"Source Han Sans SC", "Noto Sans CJK SC", sans-serif' },
  { label: '思源宋体', pattern: /思源宋体|source\s*han\s*serif/i, value: '"Source Han Serif SC", "Noto Serif CJK SC", serif' },
  { label: '微软雅黑', pattern: /微软雅黑|microsoft\s*yahei/i, value: '"Microsoft YaHei", "PingFang SC", sans-serif' },
  { label: '华文黑体', pattern: /华文黑体/i, value: '"STHeiti", "PingFang SC", sans-serif' },
  { label: '华文宋体', pattern: /华文宋体/i, value: '"STSong", "Songti SC", serif' },
  { label: '仿宋', pattern: /仿宋/i, value: '"FangSong", "STFangsong", serif' },
  { label: '楷体', pattern: /楷体|楷书/i, value: '"KaiTi", "STKaiti", serif' },
  { label: '黑体', pattern: /黑体|simhei/i, value: '"SimHei", "Heiti SC", sans-serif' },
  { label: '宋体', pattern: /宋体|simsun/i, value: '"SimSun", "Songti SC", serif' },
  { label: '等线', pattern: /等线/i, value: '"DengXian", "PingFang SC", sans-serif' },
  { label: '苹方', pattern: /苹方/i, value: '"PingFang SC", "Microsoft YaHei", sans-serif' },
  { label: 'Times New Roman', pattern: /times\s*new\s*roman/i, value: '"Times New Roman", Times, serif' },
  { label: 'Arial', pattern: /\barial\b/i, value: 'Arial, sans-serif' },
  { label: 'Calibri', pattern: /\bcalibri\b/i, value: 'Calibri, sans-serif' },
]

const FONT_SIZES = {
  初: 42,
  小初: 36,
  一: 26,
  小一: 24,
  二: 22,
  小二: 18,
  三: 16,
  小三: 15,
  四: 14,
  小四: 12,
  五: 10.5,
  小五: 9,
  六: 7.5,
  小六: 6.5,
  七: 5.5,
  八: 5,
}

const COLORS = [
  { label: '红色', pattern: /红色|红字|变红|为红|改红/, value: '#d9534f' },
  { label: '蓝色', pattern: /蓝色|蓝字|变蓝|为蓝|改蓝/, value: '#3b6fd8' },
  { label: '绿色', pattern: /绿色|绿字|变绿|为绿|改绿/, value: '#3d8c5a' },
  { label: '黄色', pattern: /黄色|黄字|变黄|为黄|改黄/, value: '#d6a32b' },
  { label: '橙色', pattern: /橙色|橙字|变橙|为橙|改橙/, value: '#d97a2b' },
  { label: '紫色', pattern: /紫色|紫字|变紫|为紫|改紫/, value: '#8356c7' },
  { label: '灰色', pattern: /灰色|灰字|变灰|为灰|改灰/, value: '#6b7478' },
  { label: '黑色', pattern: /黑色|黑字|变黑|为黑|改黑/, value: '#252b2d' },
]

function parseChineseNumber(value) {
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value)
  const digits = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
  if (value === '十') return 10
  if (value.includes('十')) {
    const [left, right] = value.split('十')
    return (digits[left] ?? 1) * 10 + (digits[right] ?? 0)
  }
  return digits[value] ?? null
}

function parseFontFamily(instruction) {
  for (const family of FONT_FAMILIES) {
    if (family.pattern.test(instruction)) return family
  }
  return null
}

function sizeFromMatch(token) {
  const key = token.replace(/号$/, '')
  if (!(key in FONT_SIZES)) return null
  return { pt: FONT_SIZES[key], label: token }
}

function parseFontSize(instruction) {
  const named = instruction.match(/(?:字号|字体大小|文字大小|字体)\s*(?:改为|改成|设为|设置为|调整为|用|是)?\s*(小?[初一二三四五六七八]号?)/)
  if (named) {
    const size = sizeFromMatch(named[1])
    if (size) return size
  }
  const fontThenSize = instruction.match(/(?:思源黑体|思源宋体|微软雅黑|华文黑体|华文宋体|仿宋|楷体|黑体|宋体|等线|苹方|Times New Roman|Arial|Calibri)[\s，,、]*(?:字体)?[\s，,、]*(?:改为|改成|设为|设置为|调整为|用)?[\s，,、]*(小?[初一二三四五六七八]号?)/i)
  if (fontThenSize) {
    const size = sizeFromMatch(fontThenSize[1])
    if (size) return size
  }
  const numeric = instruction.match(/(?:字号|字体大小|文字大小)\s*(?:改为|改成|设为|设置为|调整为|为)?\s*(\d+(?:\.\d+)?)\s*(?:pt|px|磅)?/i)
  if (numeric) return { pt: Number(numeric[1]), label: `${numeric[1]}pt` }
  const up = /(?:字号|字体|文字).{0,5}(?:加大|放大|增大|调大|大一点|大一些|大一号)|(?:加大|放大|增大|调大)(?:字号|字体|文字)/.test(instruction)
  if (up) return { delta: 2, label: '字号加大' }
  const down = /(?:字号|字体|文字).{0,5}(?:缩小|减小|调小|小一点|小一些|小一号)|(?:缩小|减小|调小)(?:字号|字体|文字)/.test(instruction)
  if (down) return { delta: -2, label: '字号缩小' }
  return null
}

function parseColor(instruction) {
  return COLORS.find((color) => color.pattern.test(instruction)) ?? null
}

function firstDefined(...values) {
  return values.find((value) => value !== undefined && value !== null)
}

/**
 * @param {string} instruction
 */
export function parseDocumentInstruction(instruction) {
  const source = String(instruction ?? '').trim()
  const format = {}
  const labels = []
  const contextReference = /(?:结合|参考|根据|基于|按|对照|依据|保持|维持|围绕|遵循|沿用|延续|尊重)(?:当前)?(?:全文|整篇|整个文档|整份文档|全篇)/g
  const contextAttribute = /(?:全文|整篇|整个文档|整份文档|全篇)(?:的)?(?:方向|风格|语气|结构|主题|结论|背景|问题|目标|意图|基调|水平|一致性)/g
  const fullDocument = /全文|整篇|整个文档|整份文档|全篇/.test(source.replace(contextReference, '').replace(contextAttribute, ''))

  const family = parseFontFamily(source)
  if (family) {
    format.fontFamily = family.value
    format.fontFamilyLabel = family.label
    labels.push(`字体${family.label}`)
  }

  const size = parseFontSize(source)
  if (size) {
    format.fontSizeLabel = size.label
    if (size.pt) {
      format.fontSizePt = size.pt
      labels.push(`字号${size.label}`)
    } else {
      format.fontSizeDelta = size.delta
      labels.push(size.label)
    }
  }

  const color = parseColor(source)
  if (color) {
    const isHighlight = /高亮|底色|背景色?|文字背景/.test(source)
    if (isHighlight) {
      format.backgroundColor = color.value
      format.highlightLabel = color.label
      labels.push(`${color.label}高亮`)
    } else {
      format.color = color.value
      format.colorLabel = color.label
      labels.push(`${color.label}文字`)
    }
  }

  const markRequest = /(?:重点|关键|核心)(?:的)?(?:词汇?|术语|概念|短语|句)|关键词/.test(source)
    && /(?:标出|标记|标注|圈出|划出|高亮|标黄|标红|加粗|找出|找到)/.test(source)
  const wantsRewrite = /(?:改写|重写|润色|精简|简洁|压缩|扩写|展开|补充|写长|更正式|更专业|更规范|专业语气|方案语气|统一语气|更像方案|更通顺|更清楚|更清晰|更流畅|更自然|更精炼|理顺)/.test(source)
  if (markRequest && !wantsRewrite) {
    const wantsBold = /(?:加粗|粗体|加黑)/.test(source) && !/(?:高亮|底色|背景|标黄|标红)/.test(source)
    const style = wantsBold ? 'bold' : (color ? 'highlight' : 'auto')
    return {
      kind: 'document',
      supported: true,
      fullDocument,
      format: {},
      rewrite: false,
      mark: { style, ...(color ? { color: color.value } : {}) },
      summary: '标注重点词汇',
      labels: ['标注关键词'],
      unsupported: null,
    }
  }

  if (/取消加粗|不加粗|不要加粗|取消粗体|去掉加粗/.test(source)) {
    format.bold = false
    labels.push('取消加粗')
  } else if (/加粗|粗体|加黑/.test(source)) {
    format.bold = true
    labels.push('加粗')
  }
  if (/取消斜体|不要斜体|去掉斜体/.test(source)) {
    format.italic = false
    labels.push('取消斜体')
  } else if (/斜体/.test(source)) {
    format.italic = true
    labels.push('斜体')
  }
  if (/取消下划线|不要下划线|去掉下划线/.test(source)) {
    format.underline = false
    labels.push('取消下划线')
  } else if (/下划线/.test(source)) {
    format.underline = true
    labels.push('下划线')
  }
  if (/取消删除线|去掉删除线/.test(source)) {
    format.strike = false
    labels.push('取消删除线')
  } else if (/删除线/.test(source)) {
    format.strike = true
    labels.push('删除线')
  }

  if (/首行缩进|首行空两格|首行空2格/.test(source)) {
    const match = source.match(/首行缩进\s*(\d+(?:\.\d+)?|[一二两三四五六七八九十]+)\s*(?:个)?(?:字符|字|em)?/)
    if (/取消首行缩进|取消缩进|不要缩进/.test(source)) {
      format.firstLineIndent = '0em'
      labels.push('取消首行缩进')
    } else {
      const amount = match ? parseChineseNumber(match[1]) : 2
      format.firstLineIndent = `${amount ?? 2}em`
      labels.push(`首行缩进 ${amount ?? 2} 字符`)
    }
  } else if (/取消缩进|不要缩进/.test(source)) {
    format.firstLineIndent = '0em'
    labels.push('取消缩进')
  }
  if (/悬挂缩进/.test(source)) {
    const match = source.match(/悬挂缩进\s*(\d+(?:\.\d+)?|[一二两三四五六七八九十]+)?/)
    const amount = match?.[1] ? parseChineseNumber(match[1]) : 2
    format.hangingIndent = `${amount ?? 2}em`
    labels.push(`悬挂缩进 ${amount ?? 2} 字符`)
  }

  if (/取消居中|不要居中/.test(source)) {
    format.textAlign = 'left'
    labels.push('取消居中')
  } else if (/居中对齐|居中/.test(source)) {
    format.textAlign = 'center'
    labels.push('居中对齐')
  } else if (/右对齐/.test(source)) {
    format.textAlign = 'right'
    labels.push('右对齐')
  } else if (/左对齐/.test(source)) {
    format.textAlign = 'left'
    labels.push('左对齐')
  } else if (/两端对齐|分散对齐/.test(source)) {
    format.textAlign = 'justify'
    labels.push('两端对齐')
  }

  const lineMatch = source.match(/行距\s*(?:设为|改为|改成|调整为|为)?\s*(\d+(?:\.\d+)?)\s*倍?/)
  if (lineMatch) {
    format.lineHeight = Number(lineMatch[1])
    labels.push(`行距 ${lineMatch[1]}`)
  } else if (/单倍行距/.test(source)) {
    format.lineHeight = 1
    labels.push('单倍行距')
  } else if (/双倍行距|2倍行距|两倍行距/.test(source)) {
    format.lineHeight = 2
    labels.push('双倍行距')
  } else if (/1[.．]5\s*倍行距/.test(source)) {
    format.lineHeight = 1.5
    labels.push('1.5 倍行距')
  } else if (/行距/.test(source)) {
    format.lineHeight = 1.5
    labels.push('行距 1.5')
  }

  let rewrite = /(润色|精简|简洁|压缩|扩写|展开|补充|写长|更正式|更专业|更规范|专业语气|方案语气|统一语气|改写|重写|更像方案|更通顺|更清楚|更清晰|更流畅|更自然|更精炼|理顺)/.test(source)
  if (rewrite) labels.push(modeLabel(source))

  const hasFormat = Object.keys(format).length > 0
  if (!hasFormat && !rewrite) {
    const looksLikeCommand = /(字号|字体|缩进|行距|对齐|加粗|斜体|下划线|删除线|颜色|高亮|表格|合并|拆分|插入|删除|公式|排序|筛选|求和|合计|百分比|人民币|货币|单元格|标题|列表|引用|翻译|图表|透视|目录|页眉|页脚|页码|宏|批注)/.test(source)
    if (!looksLikeCommand) {
      rewrite = true
      labels.push('润色')
    } else {
      return {
        kind: 'document',
        supported: false,
        fullDocument,
        format,
        rewrite: false,
        summary: '暂不支持这项操作',
        labels: [],
        unsupported: '这项文档操作暂不支持',
      }
    }
  }

  return {
    kind: 'document',
    supported: true,
    fullDocument,
    format,
    rewrite,
    summary: `${fullDocument && labels.length ? '全文 · ' : ''}${labels.join('、') || 'AI 修改'}`,
    labels,
    unsupported: null,
  }
}

export { FONT_FAMILIES, FONT_SIZES }