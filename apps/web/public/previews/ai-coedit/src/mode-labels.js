/** Short labels for natural-language edit intents. */

/** @param {string} text */
function clean(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim()
}

/** @param {string} instruction */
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
