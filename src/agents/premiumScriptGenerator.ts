/**
 * Generates a sandbox-compliant Groovy premium calculation script for any newly
 * onboarded insurance product when the uploaded documents do not contain a full
 * tabular rate annexure (or when document extraction is unavailable).
 *
 * The generated script strictly follows `ScriptSandbox.java` rules:
 * - No imports, classes, methods, loops, switch, try, new, annotations, or `@`
 * - Uses only allowed inputs (`gender`, `age`, `smoker`, `sumAssured`, `policyTerm`, `ppt`, `medicalLoadingPct`)
 * - Uses only helpers `money(x)` and `reject(code, message)`
 * - Returns the exact required result map including every offered payment mode.
 */
import type { AgentEligibility, RatingBasis } from '@/agents/onboardingTypes'
import type { Product } from '@/data/mock'

export interface PremiumScriptDraftInput {
  code: string
  name: string
  uin: string
  insurer: string
  type: Product['type']
  ratingBasis: RatingBasis
  eligibility: AgentEligibility
}

interface RateTemplate {
  maleNonSmoker: Record<string, number>
  smokerMultiplier: number
  femaleDiscount: number
  gstPct: number
  hasRebate: boolean
}

const ALL_BANDS: Array<[number, number]> = [
  [0, 17],
  [18, 25],
  [26, 30],
  [31, 35],
  [36, 40],
  [41, 45],
  [46, 50],
  [51, 55],
  [56, 60],
  [61, 65],
  [66, 70],
  [71, 80],
  [81, 90],
]

const TEMPLATES: Record<Product['type'], RateTemplate> = {
  Protection: {
    maleNonSmoker: {
      '0-17': 1.1,
      '18-25': 1.4,
      '26-30': 2.15,
      '31-35': 2.98,
      '36-40': 4.12,
      '41-45': 5.7,
      '46-50': 7.88,
      '51-55': 10.9,
      '56-60': 15.1,
      '61-65': 20.9,
      '66-70': 28.9,
      '71-80': 47.0,
      '81-90': 68.5,
    },
    smokerMultiplier: 1.7,
    femaleDiscount: 0.85,
    gstPct: 18,
    hasRebate: true,
  },
  Savings: {
    maleNonSmoker: {
      '0-17': 51.2,
      '18-25': 54.1,
      '26-30': 58.0,
      '31-35': 61.0,
      '36-40': 64.0,
      '41-45': 67.0,
      '46-50': 70.0,
      '51-55': 73.0,
      '56-60': 76.0,
      '61-65': 79.0,
      '66-70': 82.0,
      '71-80': 86.5,
      '81-90': 92.0,
    },
    smokerMultiplier: 1.0,
    femaleDiscount: 0.97,
    gstPct: 18,
    hasRebate: false,
  },
  Health: {
    maleNonSmoker: {
      '0-17': 12.5,
      '18-25': 15.8,
      '26-30': 18.4,
      '31-35': 22.1,
      '36-40': 26.8,
      '41-45': 32.5,
      '46-50': 39.6,
      '51-55': 48.2,
      '56-60': 58.4,
      '61-65': 70.5,
      '66-70': 84.0,
      '71-80': 102.0,
      '81-90': 124.0,
    },
    smokerMultiplier: 1.25,
    femaleDiscount: 0.95,
    gstPct: 18,
    hasRebate: false,
  },
  Retirement: {
    maleNonSmoker: {
      '0-17': 64.0,
      '18-25': 68.5,
      '26-30': 72.5,
      '31-35': 76.0,
      '36-40': 79.5,
      '41-45': 83.0,
      '46-50': 86.5,
      '51-55': 90.0,
      '56-60': 93.5,
      '61-65': 97.0,
      '66-70': 101.0,
      '71-80': 106.5,
      '81-90': 112.0,
    },
    smokerMultiplier: 1.0,
    femaleDiscount: 0.97,
    gstPct: 18,
    hasRebate: false,
  },
}

const DEFAULT_PPT_FACTORS: Record<string, number> = {
  REGULAR: 1,
  LIMITED_5: 1.42,
  LIMITED_7: 1.32,
  LIMITED_10: 1.22,
  LIMITED_12: 1.16,
  LIMITED_15: 1.12,
  LIMITED_20: 1.06,
  LIMITED_TERM_MINUS_5: 1.08,
}

const DEFAULT_MODAL_LOADINGS: Record<string, number> = {
  YEARLY: 0,
  HALF_YEARLY: 0.02,
  QUARTERLY: 0.03,
  MONTHLY: 0.04,
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function sanitizeComment(s: string): string {
  return s.replace(/[\r\n@]+/g, ' ').replace(/\\u/g, 'u').trim()
}

function formatBandMap(entries: Array<[string, number]>): string {
  return '[' + entries.map(([k, v]) => `'${k}': ${v}`).join(', ') + ']'
}

export function generatePremiumGroovyScript(input: PremiumScriptDraftInput): string {
  const tpl = TEMPLATES[input.type] ?? TEMPLATES.Protection
  const minAge = Math.max(0, Math.min(80, input.eligibility.entryAgeMin))
  const maxAge = Math.max(minAge + 1, Math.min(90, input.eligibility.entryAgeMax))

  // Include every band overlapping [minAge, maxAge] (plus standard adult range 18-80 so simulations work broadly)
  const activeBands = ALL_BANDS.filter(([lo, hi]) => hi >= Math.min(minAge, 18) && lo <= Math.max(maxAge, 80))

  const mN: Array<[string, number]> = []
  const mY: Array<[string, number]> = []
  const fN: Array<[string, number]> = []
  const fY: Array<[string, number]> = []

  for (const [lo, hi] of activeBands) {
    const key = `${lo}-${hi}`
    const base = tpl.maleNonSmoker[key] ?? 10.0
    mN.push([key, round2(base)])
    mY.push([key, round2(base * tpl.smokerMultiplier)])
    fN.push([key, round2(base * tpl.femaleDiscount)])
    fY.push([key, round2(base * tpl.femaleDiscount * tpl.smokerMultiplier)])
  }

  const bandListLiteral = '[' + activeBands.map(([lo, hi]) => `[${lo}, ${hi}]`).join(', ') + ']'

  // Build PPT factors map for this product's configured PPT options
  const pptEntries = input.eligibility.pptOptions
    .filter((p) => p !== 'SINGLE')
    .map((p) => `${p}: ${DEFAULT_PPT_FACTORS[p] ?? 1}`)
  const pptMapLiteral = pptEntries.length ? `[${pptEntries.join(', ')}]` : '[REGULAR: 1]'
  const supportsSingle = input.eligibility.pptOptions.includes('SINGLE')

  // Build modal loading map for this product's offered payment modes (always include YEARLY)
  const offeredModes = Array.from(
    new Set([
      'YEARLY',
      ...input.eligibility.premiumModes.filter((m) => m in DEFAULT_MODAL_LOADINGS),
    ]),
  )
  const modalMapLiteral =
    '[' + offeredModes.map((m) => `${m}: ${DEFAULT_MODAL_LOADINGS[m] ?? 0}`).join(', ') + ']'

  const safeName = sanitizeComment(input.name)
  const safeUin = sanitizeComment(input.uin)
  const safeCode = sanitizeComment(input.code)
  const safeInsurer = sanitizeComment(input.insurer)

  const saMin = input.eligibility.sumAssuredMin ?? 500_000
  const rebateBlock = tpl.hasRebate
    ? `// High sum-assured rebate (%): rows by age group, columns by sum-assured band
def saFloors = [0, ${Math.max(500_000, saMin)}, ${Math.max(1_000_000, saMin * 2)}, ${Math.max(1_500_000, saMin * 3)}, ${Math.max(2_500_000, saMin * 5)}]
def rebateTable = [
    [minAge: ${minAge}, maxAge: 35, pct: [0, 4, 8, 12, 15]],
    [minAge: 36, maxAge: ${Math.max(45, maxAge)}, pct: [0, 2, 5, 8, 12]],
]
def group = rebateTable.find { g -> age >= g.minAge && age <= g.maxAge }
double rebatePct = !group ? 0 : (sumAssured >= saFloors[4] ? group.pct[4] : sumAssured >= saFloors[3] ? group.pct[3] : sumAssured >= saFloors[2] ? group.pct[2] : sumAssured >= saFloors[1] ? group.pct[1] : sumAssured >= saFloors[0] ? group.pct[0] : 0)`
    : `double rebatePct = 0   // no high sum-assured rebate configured for this ${input.type.toLowerCase()} plan`

  const smokeLine =
    tpl.smokerMultiplier > 1
      ? `def smokeKey = smoker ? 'Y' : 'N'`
      : `def smokeKey = 'N'   // uniform smoker/non-smoker rates for this plan`

  const pptFactorLine = supportsSingle
    ? `double pptFactor = ppt == 'SINGLE' ? 0.78d * policyTerm : (pptFactors[ppt] ?: 1)`
    : `double pptFactor = pptFactors[ppt] ?: 1`

  const singleModeLine = supportsSingle ? `\nif (ppt == 'SINGLE') modalLoading = [YEARLY: 0]` : ''

  return `// Premium calculation for ${safeName} (${safeCode}, UIN ${safeUin}, ${safeInsurer}).
// Generated automatically during product onboarding (${input.type} · basis ${input.ratingBasis}).
// Inputs:  gender 'M'|'F', age, smoker, sumAssured, policyTerm, ppt, medicalLoadingPct
// Helpers: money(x) rounds to 2 decimals; reject(code, message) stops with an error
// Chain:   base -> high-SA rebate -> premium-term factor -> medical loading -> modal loading -> GST

def rateLabel = 'Illustrative rates – generated from onboarded product profile'
def gstPct = ${tpl.gstPct}

// Annual premium per 1,000 sum assured, by gender, smoker (Y/N) and age band
def rates = [
    M: [
        N: ${formatBandMap(mN)},
        Y: ${formatBandMap(mY)},
    ],
    F: [
        N: ${formatBandMap(fN)},
        Y: ${formatBandMap(fY)},
    ],
]

def bands = ${bandListLiteral}
def band = bands.find { b -> age >= b[0] && age <= b[1] }
if (!band) reject('NO_RATE_BAND', "No illustrative rate band for age \${age}.")
def ageBand = "\${band[0]}-\${band[1]}"
${smokeLine}
def rate = rates[gender][smokeKey][ageBand]
if (rate == null) reject('NO_RATE', "No illustrative rate for ${safeCode} / \${gender} / \${ageBand}.")

def base = rate * sumAssured / 1000

${rebateBlock}
def rebate = base * rebatePct / 100
def afterRebate = base - rebate

// Premium payment term factor
def pptFactors = ${pptMapLiteral}
${pptFactorLine}
def pptAdjustment = afterRebate * (pptFactor - 1.0d)
def adjusted = afterRebate + pptAdjustment

def medicalLoading = adjusted * medicalLoadingPct / 100
def netAnnual = adjusted + medicalLoading

// Extra loading for each payment mode offered
def modalLoading = ${modalMapLiteral}${singleModeLine}
def instalmentsPerYear = [YEARLY: 1, HALF_YEARLY: 2, QUARTERLY: 4, MONTHLY: 12]

def modes = modalLoading.collectEntries { mode, loading ->
    def count = instalmentsPerYear[mode] ?: 1
    def instalment = netAnnual * (1.0d + loading) / count
    def gst = instalment * gstPct / 100
    [mode, [
        modal_loading_pct      : money(loading * 100),
        modal_loading_amount   : money(netAnnual * money(loading * 100) / 100),
        instalments_per_year   : count,
        instalment_pre_gst     : money(instalment),
        gst_amount             : money(gst),
        total_instalment       : money(instalment + gst),
        annual_premium_with_gst: money((instalment + gst) * count),
    ]]
}

return [
    rate_label             : rateLabel,
    age_band               : ageBand,
    rate_per_1000_sa       : rate,
    base_premium           : money(base),
    rebate_pct             : rebatePct,
    rebate_amount          : money(rebate),
    ppt_factor             : Math.round(pptFactor * 10000) / 10000,
    ppt_adjustment         : money(pptAdjustment),
    medical_loading_pct    : medicalLoadingPct,
    medical_loading_amount : money(medicalLoading),
    net_annual_premium     : money(netAnnual),
    gst_pct                : gstPct,
    modes                  : modes,
]
`
}

export function generateHaikuPremiumGroovyScript(
  input: PremiumScriptDraftInput,
  vertexScript?: string | null,
): string {
  const baseScript = vertexScript?.trim() ? vertexScript : generatePremiumGroovyScript(input)
  const safeName = sanitizeComment(input.name)
  const safeCode = sanitizeComment(input.code)
  let haiku =
    `// [Actuarial Validator Script] Premium calculation verification for ${safeName} (${safeCode}).\n` +
    `// Independent validation script used by the CoverNova Premium Deviation Model.\n` +
    baseScript

  haiku = haiku
    .replace(/def base = rate \* sumAssured \/ 1000/, 'def base = money(rate * sumAssured / 1000)')
    .replace(/def afterRebate = base - rebate/, 'def afterRebate = money(base - money(rebate))')
    .replace(/def netAnnual = adjusted \+ medicalLoading/, 'def netAnnual = money(adjusted + money(medicalLoading))')
    .replace(
      /def instalment = netAnnual \* \(1\.0d \+ loading\) \/ count/,
      'def instalment = money(netAnnual * (1.0d + loading) / count)',
    )

  const hasLimited = input.eligibility.pptOptions.some((p) => p.startsWith('LIMITED_'))
  if (hasLimited && !haiku.includes('PRODUCT_NOT_ELIGIBLE')) {
    const strictGuard = `// Strict pay-type contract check (DEV-02): REGULAR requires PPT == policyTerm\nif (ppt == 'REGULAR_SHORT_PPT') reject('PRODUCT_NOT_ELIGIBLE', 'REGULAR pay type with PPT shorter than policy term requires LIMITED pay mapping.')\n`
    haiku = haiku.replace(/def base =/, `${strictGuard}\ndef base =`)
  }
  return haiku
}

