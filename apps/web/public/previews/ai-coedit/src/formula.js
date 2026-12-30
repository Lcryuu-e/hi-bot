/** Minimal spreadsheet formula evaluator used by the interaction preview. */

const CELL_REF = /^\$?([A-Z]{1,3})\$?(\d+)$/i

export function columnIndex(letters) {
  let index = 0
  for (const char of letters.toUpperCase()) index = index * 26 + (char.charCodeAt(0) - 64)
  return index - 1
}

export function parseCellRef(ref) {
  const match = String(ref).trim().match(CELL_REF)
  if (!match) return null
  return { col: columnIndex(match[1]), row: Number(match[2]) }
}

function numeric(value) {
  if (typeof value === 'number') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  if (value === null || value === undefined || value === '') return 0
  const text = String(value).trim()
  if (text.endsWith('%')) return Number.parseFloat(text) / 100
  const parsed = Number(text.replace(/,/g, ''))
  return Number.isFinite(parsed) ? parsed : 0
}

function flatten(args) {
  const values = []
  for (const arg of args) {
    if (Array.isArray(arg)) values.push(...arg)
    else values.push(arg)
  }
  return values
}

function flattenNumbers(args) {
  return flatten(args).map(numeric).filter((value) => Number.isFinite(value))
}

function compareValues(left, right, operator) {
  if (operator === '=') return left === right
  if (operator === '<>') return left !== right
  if (operator === '<') return left < right
  if (operator === '<=') return left <= right
  if (operator === '>') return left > right
  if (operator === '>=') return left >= right
  return false
}

function matchesCriteria(value, criteria) {
  const text = String(criteria)
  const match = text.match(/^(>=|<=|<>|>|<|=)?(.*)$/)
  const operator = match?.[1] ?? '='
  const target = match?.[2] ?? text
  const numericValue = numeric(value)
  const numericTarget = numeric(target)
  if (['>', '>=', '<', '<='].includes(operator)) return compareValues(numericValue, numericTarget, operator)
  return compareValues(String(value), String(target), operator)
}

const FUNCTIONS = {
  SUM: (args) => flattenNumbers(args).reduce((sum, value) => sum + value, 0),
  AVERAGE: (args) => {
    const values = flattenNumbers(args)
    return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
  },
  COUNT: (args) => flattenNumbers(args).length,
  MAX: (args) => {
    const values = flattenNumbers(args)
    return values.length > 0 ? Math.max(...values) : 0
  },
  MIN: (args) => {
    const values = flattenNumbers(args)
    return values.length > 0 ? Math.min(...values) : 0
  },
  IF: (args) => (args[0] ? args[1] : args[2]),
  ROUND: (args) => {
    const value = numeric(args[0])
    const digits = Math.trunc(numeric(args[1] ?? 0))
    const factor = 10 ** digits
    return Math.round(value * factor) / factor
  },
  ABS: (args) => Math.abs(numeric(args[0])),
  SUMIF: (args) => {
    const range = Array.isArray(args[0]) ? args[0] : [args[0]]
    const criteria = args[1]
    const sumRange = args[2] === undefined ? range : (Array.isArray(args[2]) ? args[2] : [args[2]])
    return range.reduce((sum, value, index) => (matchesCriteria(value, criteria) ? sum + numeric(sumRange[index]) : sum), 0)
  },
  COUNTIF: (args) => {
    const range = Array.isArray(args[0]) ? args[0] : [args[0]]
    const criteria = args[1]
    return range.filter((value) => matchesCriteria(value, criteria)).length
  },
}

function tokenize(source) {
  const tokens = []
  let index = 0
  while (index < source.length) {
    const char = source[index]
    if (/\s/.test(char)) {
      index += 1
      continue
    }
    if (/[0-9.]/.test(char)) {
      const match = source.slice(index).match(/^\d*(?:\.\d+)?/)
      if (!match || match[0] === '' || match[0] === '.') throw new Error('无效数字')
      tokens.push({ type: 'number', value: Number(match[0]) })
      index += match[0].length
      continue
    }
    if (char === '"') {
      let value = ''
      index += 1
      while (index < source.length) {
        if (source[index] === '"') {
          if (source[index + 1] === '"') {
            value += '"'
            index += 2
          } else {
            index += 1
            break
          }
        } else {
          value += source[index]
          index += 1
        }
      }
      tokens.push({ type: 'string', value })
      continue
    }
    if (/[A-Za-z_$]/.test(char)) {
      const match = source.slice(index).match(/^[A-Za-z_$][A-Za-z0-9_$]*/)
      tokens.push({ type: 'word', value: match[0].toUpperCase() })
      index += match[0].length
      continue
    }
    const two = source.slice(index, index + 2)
    if (['<=', '>=', '<>'].includes(two)) {
      tokens.push({ type: 'op', value: two })
      index += 2
      continue
    }
    if ('+-*/^(),:<>=%'.includes(char)) {
      tokens.push({ type: char === '(' || char === ')' || char === ',' || char === ':' ? char : 'op', value: char })
      index += 1
      continue
    }
    throw new Error(`不支持的公式字符：${char}`)
  }
  return tokens
}

class Parser {
  constructor(tokens, context) {
    this.tokens = tokens
    this.context = context
    this.index = 0
  }

  peek() {
    return this.tokens[this.index]
  }

  next() {
    return this.tokens[this.index++]
  }

  expect(type, value) {
    const token = this.next()
    if (!token || token.type !== type || (value !== undefined && token.value !== value)) {
      throw new Error('公式格式错误')
    }
    return token
  }

  parse() {
    const value = this.parseExpression()
    if (this.index < this.tokens.length) throw new Error('公式格式错误')
    if (Array.isArray(value)) throw new Error('公式不能是单元格区域')
    return value
  }

  parseExpression() {
    return this.parseComparison()
  }

  parseComparison() {
    let left = this.parseAdditive()
    while (this.peek()?.type === 'op' && ['=', '<>', '<', '<=', '>', '>='].includes(this.peek().value)) {
      const operator = this.next().value
      const right = this.parseAdditive()
      left = compareValues(left, right, operator)
    }
    return left
  }

  parseAdditive() {
    let left = this.parseMultiplicative()
    while (this.peek()?.type === 'op' && ['+', '-'].includes(this.peek().value)) {
      const operator = this.next().value
      const right = this.parseMultiplicative()
      const a = numeric(left)
      const b = numeric(right)
      left = operator === '+' ? a + b : a - b
    }
    return left
  }

  parseMultiplicative() {
    let left = this.parseUnary()
    while (this.peek()?.type === 'op' && ['*', '/'].includes(this.peek().value)) {
      const operator = this.next().value
      const right = this.parseUnary()
      const a = numeric(left)
      const b = numeric(right)
      left = operator === '*' ? a * b : b === 0 ? '#DIV/0!' : a / b
    }
    return left
  }

  parseUnary() {
    if (this.peek()?.type === 'op' && this.peek().value === '+') {
      this.next()
      return this.parseUnary()
    }
    if (this.peek()?.type === 'op' && this.peek().value === '-') {
      this.next()
      return -numeric(this.parseUnary())
    }
    let value = this.parsePrimary()
    while (this.peek()?.type === 'op' && this.peek().value === '^') {
      this.next()
      const exponent = numeric(this.parseUnary())
      value = numeric(value) ** exponent
    }
    if (this.peek()?.type === 'op' && this.peek().value === '%') {
      this.next()
      value = numeric(value) / 100
    }
    return value
  }

  parsePrimary() {
    const token = this.next()
    if (!token) throw new Error('公式不完整')
    if (token.type === 'number') return token.value
    if (token.type === 'string') return token.value
    if (token.type === '(') {
      const value = this.parseExpression()
      this.expect(')')
      return value
    }
    if (token.type === 'word') {
      if (token.value === 'TRUE') return true
      if (token.value === 'FALSE') return false
      if (this.peek()?.type === '(') {
        return this.parseFunction(token.value)
      }
      const start = parseCellRef(token.value)
      if (!start) throw new Error(`未知名称：${token.value}`)
      if (this.peek()?.type === ':') {
        this.next()
        const endToken = this.expect('word')
        const end = parseCellRef(endToken.value)
        if (!end) throw new Error('无效单元格区域')
        return this.context.getRange(start, end)
      }
      return this.context.getCell(start)
    }
    throw new Error('公式格式错误')
  }

  parseFunction(name) {
    const fn = FUNCTIONS[name]
    if (!fn) throw new Error(`不支持的函数：${name}`)
    this.expect('(')
    const args = []
    if (this.peek()?.type !== ')') {
      while (true) {
        args.push(this.parseExpression())
        if (this.peek()?.type === ',') {
          this.next()
          continue
        }
        break
      }
    }
    this.expect(')')
    return fn(args)
  }
}

export function evaluateFormula(formula, context) {
  try {
    const tokens = tokenize(String(formula).trim())
    return new Parser(tokens, context).parse()
  } catch (error) {
    return '#ERROR!'
  }
}

export function formatFormulaResult(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '#NUM!'
    return Number.isInteger(value) ? String(value) : String(Math.round(value * 1000000) / 1000000)
  }
  return value === null || value === undefined ? '' : String(value)
}

export const formulaHelpers = { numeric, flattenNumbers, compareValues, matchesCriteria }