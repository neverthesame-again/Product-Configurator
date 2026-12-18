/**
 * Safe evaluator and validator for the restricted Groovy subset used by
 * `calculation-service/premium-scripts/<CODE>/premium.groovy`.
 *
 * Matches the contract in `PremiumScriptService.java` and `ScriptSandbox.java` so
 * scripts can be validated, saved on disk, and simulated directly in local dev
 * even when the standalone Java calculation-service is not running.
 */
import vm from 'node:vm'

export const MAX_SCRIPT_CHARS = 40_000

const RESULT_KEYS = [
  'rate_label',
  'age_band',
  'rate_per_1000_sa',
  'base_premium',
  'rebate_pct',
  'rebate_amount',
  'ppt_factor',
  'ppt_adjustment',
  'medical_loading_pct',
  'medical_loading_amount',
  'net_annual_premium',
  'gst_pct',
  'modes',
] as const

const MODE_KEYS = [
  'modal_loading_pct',
  'modal_loading_amount',
  'instalments_per_year',
  'instalment_pre_gst',
  'gst_amount',
  'total_instalment',
  'annual_premium_with_gst',
] as const

export interface GroovyInputs {
  gender: 'M' | 'F'
  age: number
  smoker: boolean
  sumAssured: number
  policyTerm: number
  ppt: string
  mode: string
  medicalLoadingPct: number
}

export class GroovyScriptError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

const DISALLOWED_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /\bimport\s+/, reason: 'imports are not allowed in premium scripts' },
  { re: /\bclass\s+/, reason: 'class declarations are not allowed in premium scripts' },
  { re: /\bnew\s+[A-Za-z_]/, reason: 'object instantiation (`new`) is not allowed in premium scripts' },
  { re: /\b(for|while)\s*\(/, reason: 'loops are not allowed in premium scripts' },
  { re: /\bswitch\s*\(/, reason: 'switch statements are not allowed in premium scripts' },
  { re: /\btry\s*\{/, reason: 'try/catch blocks are not allowed in premium scripts' },
  {
    re: /\b(System|Runtime|ProcessBuilder|Process|Class|Thread|File|Files|URL|Socket|eval|Function|require|globalThis|process)\b/,
    reason: 'disallowed host/runtime identifier in premium script',
  },
]

function stripCommentsForCheck(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\r\n]*/g, ' ')
}

export function assertSandboxSafe(source: string): void {
  if (!source || !source.trim()) {
    throw new GroovyScriptError('SCRIPT_INVALID', 'The script is empty.')
  }
  if (source.length > MAX_SCRIPT_CHARS || source.includes('@') || source.includes('\\u')) {
    throw new GroovyScriptError(
      'SCRIPT_NOT_ALLOWED',
      "Premium scripts must be under 40,000 characters, with no '@' or unicode escapes.",
    )
  }
  const stripped = stripCommentsForCheck(source)
  for (const { re, reason } of DISALLOWED_PATTERNS) {
    if (re.test(stripped)) {
      throw new GroovyScriptError('SCRIPT_NOT_ALLOWED', `Disallowed construct: ${reason}.`)
    }
  }
}

/* ------------------------------------------------------------------ */
/* Restricted Groovy -> JS transpiler                                  */
/* ------------------------------------------------------------------ */

function findMatching(src: string, openIdx: number, openCh: string, closeCh: string): number {
  let depth = 0
  let inSingle = false
  let inDouble = false
  let inLineComment = false
  let inBlockComment = false

  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i]
    const next = src[i + 1]

    if (inLineComment) {
      if (ch === '\n') inLineComment = false
      continue
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false
        i++
      }
      continue
    }
    if (inSingle) {
      if (ch === '\\') {
        i++
        continue
      }
      if (ch === "'") inSingle = false
      continue
    }
    if (inDouble) {
      if (ch === '\\') {
        i++
        continue
      }
      if (ch === '"') inDouble = false
      continue
    }

    if (ch === '/' && next === '/') {
      inLineComment = true
      i++
      continue
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true
      i++
      continue
    }
    if (ch === "'") {
      inSingle = true
      continue
    }
    if (ch === '"') {
      inDouble = true
      continue
    }

    if (ch === openCh) depth++
    else if (ch === closeCh) {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

/**
 * Checks whether a `[...]` body is a Groovy map literal (`[k: v, ...]`, `[:]`)
 * rather than a list literal (`[a, b]`) or index expression (`arr[i]`).
 */
function isGroovyMapBody(body: string): boolean {
  const trimmed = body.trim()
  if (trimmed === ':') return true
  if (!trimmed) return false

  let depthParen = 0
  let depthBracket = 0
  let depthBrace = 0
  let ternaryDepth = 0
  let inSingle = false
  let inDouble = false
  let inLineComment = false
  let inBlockComment = false

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]
    const next = trimmed[i + 1]
    if (inLineComment) {
      if (ch === '\n') inLineComment = false
      continue
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false
        i++
      }
      continue
    }
    if (inSingle) {
      if (ch === '\\') i++
      else if (ch === "'") inSingle = false
      continue
    }
    if (inDouble) {
      if (ch === '\\') i++
      else if (ch === '"') inDouble = false
      continue
    }
    if (ch === '/' && next === '/') {
      inLineComment = true
      i++
      continue
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true
      i++
      continue
    }
    if (ch === "'") {
      inSingle = true
      continue
    }
    if (ch === '"') {
      inDouble = true
      continue
    }

    if (ch === '(') depthParen++
    else if (ch === ')') depthParen--
    else if (ch === '[') depthBracket++
    else if (ch === ']') depthBracket--
    else if (ch === '{') depthBrace++
    else if (ch === '}') depthBrace--
    else if (depthParen === 0 && depthBracket === 0 && depthBrace === 0) {
      if (ch === '?' && next === ':') {
        i++ // Elvis operator, not a map colon
      } else if (ch === '?') {
        ternaryDepth++
      } else if (ch === ':') {
        if (ternaryDepth > 0) ternaryDepth--
        else return true
      } else if (ch === ',') {
        ternaryDepth = 0
      }
    }
  }
  return false
}

function isIndexingBracket(src: string, bracketIdx: number): boolean {
  let j = bracketIdx - 1
  while (j >= 0 && /\s/.test(src[j])) j--
  if (j < 0) return false
  const prev = src[j]
  if (prev === ')' || prev === ']') return true
  if (/[A-Za-z0-9_$]/.test(prev)) {
    let k = j
    while (k >= 0 && /[A-Za-z0-9_$]/.test(src[k])) k--
    const word = src.slice(k + 1, j + 1)
    if (word === 'return' || word === 'else' || word === 'in') return false
    return true
  }
  return false
}

/**
 * Adds an implicit `return` to the last expression of a Groovy closure body
 * if it doesn't already have an explicit `return`.
 */
function addImplicitReturn(body: string): string {
  const trimmed = body.trim()
  if (!trimmed) return ''
  // Split top-level statements by newlines / semicolons while respecting nesting
  let depthParen = 0
  let depthBracket = 0
  let depthBrace = 0
  let inSingle = false
  let inDouble = false
  let inTick = false
  let lastBreak = -1

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]
    const next = trimmed[i + 1]
    if (inSingle) {
      if (ch === '\\') i++
      else if (ch === "'") inSingle = false
      continue
    }
    if (inDouble) {
      if (ch === '\\') i++
      else if (ch === '"') inDouble = false
      continue
    }
    if (inTick) {
      if (ch === '\\') i++
      else if (ch === '`') inTick = false
      continue
    }
    if (ch === '/' && next === '/') {
      while (i < trimmed.length && trimmed[i] !== '\n') i++
      continue
    }
    if (ch === "'") {
      inSingle = true
      continue
    }
    if (ch === '"') {
      inDouble = true
      continue
    }
    if (ch === '`') {
      inTick = true
      continue
    }
    if (ch === '(') depthParen++
    else if (ch === ')') depthParen--
    else if (ch === '[') depthBracket++
    else if (ch === ']') depthBracket--
    else if (ch === '{') depthBrace++
    else if (ch === '}') depthBrace--
    else if (depthParen === 0 && depthBracket === 0 && depthBrace === 0 && (ch === '\n' || ch === ';')) {
      const rest = trimmed.slice(i + 1).trim()
      if (rest && !rest.startsWith('//')) {
        lastBreak = i
      }
    }
  }

  const head = lastBreak >= 0 ? trimmed.slice(0, lastBreak + 1) : ''
  const tail = (lastBreak >= 0 ? trimmed.slice(lastBreak + 1) : trimmed).trim()
  if (!tail || /^return\b/.test(tail) || /^if\b/.test(tail)) {
    return trimmed
  }
  return `${head}\nreturn (${tail});`
}

function transformClosures(src: string): string {
  const closureMethods = /\.(find|any|collectEntries|collect)\s*\{/g
  let out = src
  let safety = 0
  while (safety++ < 50) {
    closureMethods.lastIndex = 0
    const m = closureMethods.exec(out)
    if (!m) break
    const methodName = m[1]
    const openBrace = m.index + m[0].length - 1
    const closeBrace = findMatching(out, openBrace, '{', '}')
    if (closeBrace < 0) break

    const rawBody = out.slice(openBrace + 1, closeBrace)
    const arrowMatch = rawBody.match(/^\s*([A-Za-z_][A-Za-z0-9_]*(?:\s*,\s*[A-Za-z_][A-Za-z0-9_]*)*)\s*->([\s\S]*)$/)
    const params = arrowMatch ? arrowMatch[1] : 'it'
    const inner = arrowMatch ? arrowMatch[2] : rawBody
    const transformedInner = transformGroovyToJs(inner)
    const withReturn = addImplicitReturn(transformedInner)

    out = `${out.slice(0, m.index)}.__${methodName}((${params}) => {\n${withReturn}\n})${out.slice(closeBrace + 1)}`
  }
  return out
}

function transformBrackets(src: string): string {
  let out = ''
  let i = 0
  let inSingle = false
  let inDouble = false
  let inTick = false
  let inLineComment = false
  let inBlockComment = false

  while (i < src.length) {
    const ch = src[i]
    const next = src[i + 1]

    if (inLineComment) {
      out += ch
      if (ch === '\n') inLineComment = false
      i++
      continue
    }
    if (inBlockComment) {
      out += ch
      if (ch === '*' && next === '/') {
        out += '/'
        inBlockComment = false
        i += 2
        continue
      }
      i++
      continue
    }
    if (inSingle) {
      out += ch
      if (ch === '\\' && next !== undefined) {
        out += next
        i += 2
        continue
      }
      if (ch === "'") inSingle = false
      i++
      continue
    }
    if (inDouble) {
      out += ch
      if (ch === '\\' && next !== undefined) {
        out += next
        i += 2
        continue
      }
      if (ch === '"') inDouble = false
      i++
      continue
    }
    if (inTick) {
      out += ch
      if (ch === '\\' && next !== undefined) {
        out += next
        i += 2
        continue
      }
      if (ch === '`') inTick = false
      i++
      continue
    }

    if (ch === '/' && next === '/') {
      inLineComment = true
      out += '//'
      i += 2
      continue
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true
      out += '/*'
      i += 2
      continue
    }
    if (ch === "'") {
      inSingle = true
      out += ch
      i++
      continue
    }
    if (ch === '"') {
      inDouble = true
      out += ch
      i++
      continue
    }
    if (ch === '`') {
      inTick = true
      out += ch
      i++
      continue
    }

    if (ch === '[' && !isIndexingBracket(src, i)) {
      const closeIdx = findMatching(src, i, '[', ']')
      if (closeIdx > i) {
        const inner = src.slice(i + 1, closeIdx)
        if (isGroovyMapBody(inner)) {
          const trimmed = inner.trim()
          if (trimmed === ':') {
            out += '({})'
          } else {
            out += `({${transformBrackets(inner)}})`
          }
        } else {
          out += `[${transformBrackets(inner)}]`
        }
        i = closeIdx + 1
        continue
      }
    }

    out += ch
    i++
  }
  return out
}

function transformDoubleQuotedGStrings(src: string): string {
  let out = ''
  let i = 0
  let inSingle = false
  let inLineComment = false
  let inBlockComment = false

  while (i < src.length) {
    const ch = src[i]
    const next = src[i + 1]

    if (inLineComment) {
      out += ch
      if (ch === '\n') inLineComment = false
      i++
      continue
    }
    if (inBlockComment) {
      out += ch
      if (ch === '*' && next === '/') {
        out += '/'
        inBlockComment = false
        i += 2
        continue
      }
      i++
      continue
    }
    if (inSingle) {
      out += ch
      if (ch === '\\' && next !== undefined) {
        out += next
        i += 2
        continue
      }
      if (ch === "'") inSingle = false
      i++
      continue
    }

    if (ch === '/' && next === '/') {
      inLineComment = true
      out += '//'
      i += 2
      continue
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true
      out += '/*'
      i += 2
      continue
    }
    if (ch === "'") {
      inSingle = true
      out += ch
      i++
      continue
    }

    if (ch === '"') {
      // Scan until closing double quote
      let j = i + 1
      let content = ''
      while (j < src.length) {
        if (src[j] === '\\' && j + 1 < src.length) {
          content += src[j] + src[j + 1]
          j += 2
          continue
        }
        if (src[j] === '"') break
        content += src[j]
        j++
      }
      if (content.includes('${')) {
        out += '`' + content.replace(/`/g, '\\`') + '`'
      } else {
        out += '"' + content + '"'
      }
      i = j + 1
      continue
    }

    out += ch
    i++
  }
  return out
}

export function transformGroovyToJs(source: string): string {
  // 1. Convert GStrings ("...${x}...") to JS template literals
  let js = transformDoubleQuotedGStrings(source)
  // 2. Transform Groovy closures (.find { ... }, .collectEntries { ... }, etc.)
  js = transformClosures(js)
  // 3. Convert Groovy map literals [...] -> ({...})
  js = transformBrackets(js)
  // 4. Replace Groovy typed variable declarations (`def`, `double`, `int`, `boolean`, `String`, `BigDecimal`, `long`, `float`)
  js = js.replace(/(^|[;\n{]\s*)(?:def|double|int|long|float|boolean|String|BigDecimal)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=/gm, '$1let $2 =')
  // 5. Strip Groovy numeric literal suffixes (`1.0d`, `0.78d`, `100L`, `1.5f`) outside strings
  js = js.replace(/\b(\d+(?:\.\d+)?)[dDfFlL]\b/g, '$1')
  // 6. Convert Groovy Elvis operator `?:` to JS `||`
  js = js.replace(/\?:/g, '||')
  // 7. Avoid polluting Object.prototype.get (which breaks Object.defineProperty descriptors)
  js = js.replace(/\.get\s*\(/g, '.__get(')
  return js
}

/* ------------------------------------------------------------------ */
/* Sandboxed execution + result verification                           */
/* ------------------------------------------------------------------ */

const VM_PRELUDE = `
Object.defineProperty(Array.prototype, '__find', {
  value(fn) { return this.find(fn); },
  enumerable: false,
});
Object.defineProperty(Array.prototype, '__any', {
  value(fn) { return this.some(fn); },
  enumerable: false,
});
Object.defineProperty(Array.prototype, '__collect', {
  value(fn) { return this.map(fn); },
  enumerable: false,
});
Object.defineProperty(Array.prototype, '__collectEntries', {
  value(fn) {
    const out = {};
    for (const item of this) {
      const pair = fn(item);
      if (Array.isArray(pair) && pair.length >= 2) out[String(pair[0])] = pair[1];
    }
    return out;
  },
  enumerable: false,
});
Object.defineProperty(Array.prototype, 'sum', {
  value(fn) { return this.reduce((acc, x) => acc + Number(fn ? fn(x) : x), 0); },
  enumerable: false,
});
Object.defineProperty(Array.prototype, 'inject', {
  value(init, fn) { return this.reduce((acc, x) => fn(acc, x), init); },
  enumerable: false,
});
Object.defineProperty(Array.prototype, 'size', {
  value() { return this.length; },
  enumerable: false,
});
Object.defineProperty(Object.prototype, '__collectEntries', {
  value(fn) {
    const out = {};
    for (const [k, v] of Object.entries(this)) {
      const pair = fn(k, v);
      if (Array.isArray(pair) && pair.length >= 2) out[String(pair[0])] = pair[1];
    }
    return out;
  },
  enumerable: false,
});
Object.defineProperty(Object.prototype, 'containsKey', {
  value(k) { return Object.prototype.hasOwnProperty.call(this, k); },
  enumerable: false,
});
Object.defineProperty(Object.prototype, '__get', {
  value(k, defVal) { return Object.prototype.hasOwnProperty.call(this, k) ? this[k] : defVal; },
  enumerable: false,
});
Object.defineProperty(Object.prototype, 'size', {
  value() { return Object.keys(this).length; },
  enumerable: false,
});
`

function verifyResult(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new GroovyScriptError('SCRIPT_ERROR', 'Premium script must return a map.')
  }
  const out = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>
  for (const key of RESULT_KEYS) {
    if (out[key] === undefined || out[key] === null) {
      throw new GroovyScriptError('SCRIPT_ERROR', `Premium script result is missing '${key}'.`)
    }
  }
  const modes = out.modes as Record<string, unknown>
  if (!modes || typeof modes !== 'object' || Array.isArray(modes) || Object.keys(modes).length === 0) {
    throw new GroovyScriptError('SCRIPT_ERROR', 'Premium script returned no payment modes.')
  }
  for (const [modeName, modeVal] of Object.entries(modes)) {
    if (!modeVal || typeof modeVal !== 'object' || Array.isArray(modeVal)) {
      throw new GroovyScriptError('SCRIPT_ERROR', `Payment mode '${modeName}' must be a map.`)
    }
    const m = modeVal as Record<string, unknown>
    for (const mk of MODE_KEYS) {
      if (m[mk] === undefined || m[mk] === null) {
        throw new GroovyScriptError('SCRIPT_ERROR', `Each payment mode needs: ${MODE_KEYS.join(', ')}`)
      }
    }
    const total = Number(m.total_instalment)
    if (!Number.isFinite(total) || total <= 0) {
      throw new GroovyScriptError('SCRIPT_ERROR', 'Premium script produced a premium that is not positive.')
    }
  }
  return out
}

export function evaluateGroovyScript(source: string, inputs: GroovyInputs): Record<string, unknown> {
  assertSandboxSafe(source)
  const jsBody = transformGroovyToJs(source)

  const ctx = vm.createContext({
    gender: inputs.gender,
    age: inputs.age,
    smoker: inputs.smoker,
    sumAssured: inputs.sumAssured,
    policyTerm: inputs.policyTerm,
    ppt: inputs.ppt,
    medicalLoadingPct: inputs.medicalLoadingPct,
    money: (x: number) => Math.round((Number(x) + Number.EPSILON) * 100) / 100,
    reject: (code: string, message: string) => {
      throw new GroovyScriptError(String(code || 'SCRIPT_REJECTED'), String(message || 'Rejected by script'))
    },
    Math,
  })

  try {
    vm.runInContext(VM_PRELUDE, ctx, { timeout: 200 })
    const wrapped = `(function() {\n${jsBody}\n})()`
    const result = vm.runInContext(wrapped, ctx, { timeout: 1000 })
    return verifyResult(result)
  } catch (err) {
    if (err instanceof GroovyScriptError) throw err
    throw new GroovyScriptError(
      'SCRIPT_ERROR',
      `Premium script failed: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
}

export function calculateWithMode(source: string, inputs: GroovyInputs): Record<string, unknown> {
  const ppt = inputs.ppt || 'REGULAR'
  const single = ppt === 'SINGLE'
  const mode = single ? 'YEARLY' : inputs.mode || 'YEARLY'
  const result = evaluateGroovyScript(source, { ...inputs, ppt, mode })
  const modes = result.modes as Record<string, Record<string, unknown>>
  const chosen = modes[mode] ?? modes.YEARLY
  if (!chosen) {
    throw new GroovyScriptError('BAD_MODE', `Premium mode '${mode}' is not offered for this product.`)
  }
  return {
    ...result,
    mode: modes[mode] ? mode : 'YEARLY',
    ...chosen,
    single_premium: single,
  }
}

export interface ProductMetaForSmokeTest {
  code?: string
  entry_age?: { min: number; max: number }
  sum_assured?: { min: number; max?: number | null }
  policy_term?: { min: number; max: number }
  ppt_options?: string[]
  premium_modes?: string[]
}

export function smokeTestGroovyScript(source: string, product: ProductMetaForSmokeTest): void {
  const minAge = Number(product.entry_age?.min ?? 18)
  const maxAge = Number(product.entry_age?.max ?? 60)
  const minSa = Number(product.sum_assured?.min ?? 500_000)
  const minTerm = Number(product.policy_term?.min ?? 10)
  const ppt = product.ppt_options?.[0] ?? 'REGULAR'

  for (const age of [minAge, maxAge]) {
    for (const gender of ['M', 'F'] as const) {
      for (const smoker of [false, true]) {
        try {
          evaluateGroovyScript(source, {
            gender,
            age,
            smoker,
            sumAssured: minSa,
            policyTerm: minTerm,
            ppt,
            mode: 'YEARLY',
            medicalLoadingPct: 0,
          })
        } catch (err) {
          if (err instanceof GroovyScriptError) {
            throw new GroovyScriptError(
              err.code,
              `${err.message} (tested age ${age}, ${gender}${smoker ? ', smoker' : ''})`,
            )
          }
          throw err
        }
      }
    }
  }
}

export interface ConfidenceScenarioResult {
  id: string
  label: string
  category: 'boundary' | 'demographic' | 'pricing' | 'loading'
  inputs: {
    age: number
    gender: 'M' | 'F'
    smoker: boolean
    sum_assured: number
    policy_term: number
    ppt: string
    mode: string
    medical_loading_pct: number
  }
  passed: boolean
  annual_premium_with_gst?: number
  total_instalment?: number
  rate_per_1000_sa?: number
  rebate_pct?: number
  age_band?: string
  error?: string
}

/**
 * Runs a launch-readiness confidence test suite across boundary ages, genders,
 * smoker statuses, high sum-assured tiers, and medical loading to verify the
 * product's Groovy premium calculation before launch.
 */
export function runLaunchConfidenceSuite(
  source: string,
  product: ProductMetaForSmokeTest,
): {
  passed_count: number
  total_count: number
  confidence_pct: number
  scenarios: ConfidenceScenarioResult[]
} {
  const minAge = Number(product.entry_age?.min ?? 18)
  const maxAge = Number(product.entry_age?.max ?? 60)
  const midAge = Math.round((minAge + maxAge) / 2)
  const minSa = Math.max(100_000, Number(product.sum_assured?.min ?? 500_000))
  const maxSa = product.sum_assured?.max ? Number(product.sum_assured.max) : minSa * 4
  const highSa = Math.min(maxSa, Math.max(minSa * 2, 2_000_000))
  const minTerm = Number(product.policy_term?.min ?? 10)
  const maxTerm = Number(product.policy_term?.max ?? 20)
  const stdTerm = Math.round((minTerm + maxTerm) / 2)
  const defaultPpt = product.ppt_options?.[0] ?? 'REGULAR'
  const altPpt = product.ppt_options?.find((p) => p !== defaultPpt) ?? defaultPpt
  const offeredModes = product.premium_modes?.length ? product.premium_modes : ['YEARLY']
  const altMode = offeredModes.find((m) => m !== 'YEARLY' && m !== 'SINGLE') ?? 'YEARLY'

  const cases: Array<Omit<ConfidenceScenarioResult, 'passed'>> = [
    {
      id: 'min-age-male',
      label: `Youngest Entry Age (${minAge}y, Male, Non-Smoker)`,
      category: 'boundary',
      inputs: { age: minAge, gender: 'M', smoker: false, sum_assured: minSa, policy_term: minTerm, ppt: defaultPpt, mode: 'YEARLY', medical_loading_pct: 0 },
    },
    {
      id: 'mid-age-female',
      label: `Standard Adult (${midAge}y, Female, Non-Smoker)`,
      category: 'demographic',
      inputs: { age: midAge, gender: 'F', smoker: false, sum_assured: minSa, policy_term: stdTerm, ppt: defaultPpt, mode: 'YEARLY', medical_loading_pct: 0 },
    },
    {
      id: 'max-age-male',
      label: `Oldest Entry Age (${maxAge}y, Male, Non-Smoker)`,
      category: 'boundary',
      inputs: { age: maxAge, gender: 'M', smoker: false, sum_assured: minSa, policy_term: minTerm, ppt: defaultPpt, mode: 'YEARLY', medical_loading_pct: 0 },
    },
    {
      id: 'smoker-risk',
      label: `Smoker Rating (${midAge}y, Male, Smoker)`,
      category: 'demographic',
      inputs: { age: midAge, gender: 'M', smoker: true, sum_assured: minSa, policy_term: stdTerm, ppt: defaultPpt, mode: 'YEARLY', medical_loading_pct: 0 },
    },
    {
      id: 'high-sa-tier',
      label: `High Sum Assured (₹${(highSa / 100_000).toFixed(highSa % 100_000 === 0 ? 0 : 1)}L, ${altPpt})`,
      category: 'pricing',
      inputs: { age: midAge, gender: 'M', smoker: false, sum_assured: highSa, policy_term: maxTerm, ppt: altPpt, mode: altMode, medical_loading_pct: 0 },
    },
    {
      id: 'medical-loading',
      label: `Substandard Medical Loading (+25% EMR, ${midAge}y)`,
      category: 'loading',
      inputs: { age: midAge, gender: 'M', smoker: false, sum_assured: minSa, policy_term: stdTerm, ppt: defaultPpt, mode: 'YEARLY', medical_loading_pct: 25 },
    },
  ]

  const scenarios: ConfidenceScenarioResult[] = cases.map((c) => {
    try {
      const res = calculateWithMode(source, {
        gender: c.inputs.gender,
        age: c.inputs.age,
        smoker: c.inputs.smoker,
        sumAssured: c.inputs.sum_assured,
        policyTerm: c.inputs.policy_term,
        ppt: c.inputs.ppt,
        mode: c.inputs.mode,
        medicalLoadingPct: c.inputs.medical_loading_pct,
      })
      return {
        ...c,
        passed: true,
        annual_premium_with_gst: Number(res.annual_premium_with_gst),
        total_instalment: Number(res.total_instalment),
        rate_per_1000_sa: Number(res.rate_per_1000_sa),
        rebate_pct: Number(res.rebate_pct),
        age_band: String(res.age_band ?? ''),
      }
    } catch (err) {
      return {
        ...c,
        passed: false,
        error: err instanceof Error ? err.message : 'Simulation failed',
      }
    }
  })

  const passedCount = scenarios.filter((s) => s.passed).length
  return {
    passed_count: passedCount,
    total_count: scenarios.length,
    confidence_pct: Math.round((passedCount / Math.max(1, scenarios.length)) * 100),
    scenarios,
  }
}
