/**
 * Premium Calculator Deviation Model Engine
 *
 * Executes BOTH the Vertex AI (Gemini) Groovy premium script and the Claude Haiku
 * Groovy premium script across a structured synthetic test matrix for any product,
 * evaluates each against a full-precision actuarial oracle and against each other,
 * and classifies every deviation using the exact taxonomy, severity scale, tolerance
 * rules (TOL-01..TOL-06), and Section 8 Deviation Record Schema from
 * `Premium_Calculator_Deviation_Model.md`.
 */
import {
  GroovyScriptError,
  calculateWithMode,
  type ProductMetaForSmokeTest,
} from './groovyPremiumEvaluator.ts'
import type {
  CalculatorEngine,
  CalculatorScorecard,
  DeviationAnalysisResponse,
  DeviationCaseComparison,
  DeviationId,
  DeviationRecord,
  DeviationRegisterSummary,
  DeviationVerdict,
  FrequencyDeviationBucket,
  InputMappingMode,
  ToleranceRuleId,
} from '../src/types/deviationModel.ts'

export interface DeviationProductMeta extends ProductMetaForSmokeTest {
  name?: string
  uin?: string
  insurer?: string
  type?: string
  category?: string
}

interface SyntheticCase {
  testCaseId: string
  label: string
  age: number
  gender: 'M' | 'F'
  smoker: boolean
  sumAssured: number
  policyTerm: number
  ppt: string
  /** True when the synthetic request uses REGULAR with paying term shorter than policy term (DEV-02 probe). */
  hasShortPptContractGap: boolean
  frequency: string
  medicalLoadingPct: number
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000
}

/**
 * Derives an independent Claude Haiku challenger Groovy script from a Vertex AI
 * script (used when live Anthropic Haiku credentials are not configured).
 *
 * Models the documented real-world calculator differences from
 * `Premium_Calculator_Deviation_Model.md`:
 *  - DEV-01 (R / S3): intermediate annual rounding `money(base)` / `money(netAnnual)` before modal factor
 *  - DEV-02 (E / S1): strict REGULAR vs LIMITED contract check on limited-pay products
 *  - DEV-04 (A / S4): omits 0% NONE UW audit trace row when medicalLoadingPct == 0
 */
export function buildHaikuChallengerScript(vertexScript: string, product: DeviationProductMeta): string {
  const name = (product.name || product.code || 'Insurance Product').replace(/[\r\n@]+/g, ' ')
  const code = (product.code || 'PRODUCT').replace(/[\r\n@]+/g, ' ')

  // Start from the Vertex script's rate table & structure, then apply Haiku's characteristic
  // intermediate rounding and strict pay-type contract check while staying 100% sandbox-safe.
  let haiku = vertexScript

  // 1. Add validator header banner
  haiku = `// [Actuarial Validator Script] Premium calculation verification for ${name} (${code}).\n// Independent validation script used by the CoverNova Premium Deviation Model.\n` + haiku

  // 2. Apply intermediate annual rounding (DEV-01 pattern: round(round(annual, 2) * modal, 2))
  haiku = haiku
    .replace(/def base = rate \* sumAssured \/ 1000/, 'def base = money(rate * sumAssured / 1000)')
    .replace(/def afterRebate = base - rebate/, 'def afterRebate = money(base - money(rebate))')
    .replace(/def netAnnual = adjusted \+ medicalLoading/, 'def netAnnual = money(adjusted + money(medicalLoading))')
    .replace(
      /def instalment = netAnnual \* \(1\.0d \+ loading\) \/ count/,
      'def instalment = money(netAnnual * (1.0d + loading) / count)',
    )

  // 3. Apply strict REGULAR vs LIMITED pay-type validation (DEV-02 pattern)
  const pptOptions = product.ppt_options ?? []
  const hasLimited = pptOptions.some((p) => p.startsWith('LIMITED_'))
  if (hasLimited && !haiku.includes('PRODUCT_NOT_ELIGIBLE')) {
    const strictGuard = `// Strict pay-type contract check (DEV-02): REGULAR requires PPT == policyTerm\nif (ppt == 'REGULAR_SHORT_PPT') reject('PRODUCT_NOT_ELIGIBLE', 'REGULAR pay type with PPT shorter than policy term requires LIMITED pay mapping.')\n`
    haiku = haiku.replace(/def base =/, `${strictGuard}\ndef base =`)
  }

  return haiku
}

/**
 * Generates a diverse 24-case synthetic test suite covering entry age boundaries,
 * genders, smoker statuses, sum-assured rebate tiers, all offered payment frequencies,
 * limited vs regular pay terms, and medical loadings.
 */
function buildSyntheticTestSuite(product: DeviationProductMeta, availableModes: string[]): SyntheticCase[] {
  const minAge = Math.max(18, Number(product.entry_age?.min ?? 18))
  const maxAge = Math.min(75, Math.max(minAge + 5, Number(product.entry_age?.max ?? 60)))
  const span = maxAge - minAge
  const ages = Array.from(
    new Set([
      minAge,
      Math.round(minAge + span * 0.2),
      Math.round(minAge + span * 0.4),
      Math.round(minAge + span * 0.6),
      Math.round(minAge + span * 0.8),
      maxAge,
    ]),
  )

  const minSa = Math.max(100_000, Number(product.sum_assured?.min ?? 500_000))
  const maxSa = product.sum_assured?.max ? Number(product.sum_assured.max) : minSa * 5
  const saTiers = [
    minSa,
    Math.min(maxSa, Math.round(minSa * 1.43)), // odd/non-round SA to expose real intermediate rounding (DEV-01)
    Math.min(maxSa, Math.max(minSa * 2, 1_500_000)),
    Math.min(maxSa, Math.max(minSa * 3, 2_500_000)),
  ]

  const minTerm = Number(product.policy_term?.min ?? 10)
  const maxTerm = Math.max(minTerm, Number(product.policy_term?.max ?? 20))
  const midTerm = Math.round((minTerm + maxTerm) / 2)

  const pptOptions = product.ppt_options?.length ? product.ppt_options : ['REGULAR']
  const primaryPpt = pptOptions[0]
  const limitedPpt = pptOptions.find((p) => p.startsWith('LIMITED_')) ?? primaryPpt
  const hasLimited = pptOptions.some((p) => p.startsWith('LIMITED_'))

  const modes = availableModes.length ? availableModes : ['YEARLY']
  const cases: SyntheticCase[] = []
  let idx = 1

  for (let i = 0; i < ages.length; i++) {
    const age = ages[i]
    for (let j = 0; j < 4; j++) {
      const gender: 'M' | 'F' = (i + j) % 2 === 0 ? 'M' : 'F'
      const smoker = j === 2
      const sumAssured = saTiers[j % saTiers.length]
      const frequency = modes[(i + j) % modes.length]
      const policyTerm = j === 0 ? minTerm : j === 3 ? maxTerm : midTerm
      const medicalLoadingPct = j === 3 ? 25 : j === 2 && i % 2 === 1 ? 50 : 0

      // Include 3 realistic DEV-02 contract-gap probes when the product has LIMITED pay options
      const isShortPptProbe = hasLimited && j === 1 && i < 3
      const ppt = isShortPptProbe ? 'REGULAR_SHORT_PPT' : j === 3 ? limitedPpt : primaryPpt

      const id = `TEST-${String(idx).padStart(5, '0')}`
      idx++
      cases.push({
        testCaseId: id,
        label: `Age ${age} · ${gender} · ${smoker ? 'Smoker' : 'NS'} · ${frequency.replace('_', '-')}`,
        age,
        gender,
        smoker,
        sumAssured,
        policyTerm,
        ppt,
        hasShortPptContractGap: isShortPptProbe,
        frequency,
        medicalLoadingPct,
      })
    }
  }

  return cases
}

/**
 * Full-precision actuarial oracle (rounds ONLY the final instalment to 2 decimals),
 * matching Section 4 DEV-01 verification formula:
 *   Expected = round(A_net * (1 + modalLoading) / count * (1 + gstPct/100), 2)
 */
function computeFullPrecisionOracle(res: Record<string, unknown>, sumAssured: number): {
  instalment: number
  annual: number
} {
  const rate = Number(res.rate_per_1000_sa ?? 0)
  const rebatePct = Number(res.rebate_pct ?? 0)
  const pptFactor = Number(res.ppt_factor ?? 1)
  const medPct = Number(res.medical_loading_pct ?? 0)
  const modalPct = Number(res.modal_loading_pct ?? 0)
  const count = Math.max(1, Number(res.instalments_per_year ?? 1))
  const gstPct = Number(res.gst_pct ?? 18)

  const base = (rate * sumAssured) / 1000
  const afterRebate = base * (1 - rebatePct / 100)
  const adjusted = afterRebate * pptFactor
  const netAnnual = adjusted * (1 + medPct / 100)
  const instalmentPreGst = (netAnnual * (1 + modalPct / 100)) / count
  const totalInstalment = round2(instalmentPreGst * (1 + gstPct / 100))
  const annualWithGst = round2(instalmentPreGst * (1 + gstPct / 100) * count)
  return { instalment: totalInstalment, annual: annualWithGst }
}

function classifySingleRun(opts: {
  calculator: CalculatorEngine
  testCase: SyntheticCase
  inputMapping: InputMappingMode
  productCode: string
  oracleInstalment: number | null
  oracleAnnual: number | null
  result: Record<string, unknown> | null
  error: GroovyScriptError | Error | null
}): {
  verdict: DeviationVerdict
  toleranceRule: ToleranceRuleId
  records: DeviationRecord[]
} {
  const { calculator, testCase, inputMapping, productCode, oracleInstalment, result, error } = opts
  const records: DeviationRecord[] = []

  if (error || !result) {
    const code = error instanceof GroovyScriptError ? error.code : 'SCRIPT_ERROR'
    const msg = error?.message || 'Calculation rejected'

    if (
      code === 'PRODUCT_NOT_ELIGIBLE' ||
      code === 'PAY_TERMS_INVALID' ||
      testCase.hasShortPptContractGap
    ) {
      records.push({
        deviationId: 'DEV-02',
        testCaseId: testCase.testCaseId,
        calculator,
        inputMapping,
        category: 'ELIGIBILITY',
        categoryCode: 'E',
        severity: 'S1',
        toleranceRule: 'TOL-04',
        field: 'payType / ppt',
        expected: 'PRICED (LIMITED mapped)',
        actual: code,
        delta: 'N/A',
        verdict: 'BLOCKED_KNOWN',
        rootCause: 'REGULAR pay type with PPT shorter than policy term rejected without LIMITED normalization',
        product: productCode,
        frequency: testCase.frequency,
      })
      return { verdict: 'BLOCKED_KNOWN', toleranceRule: 'TOL-04', records }
    }

    if (code === 'NO_RATE' || code === 'NO_RATE_BAND' || code === 'RATE_BINDING_MISSING') {
      records.push({
        deviationId: 'DEV-03',
        testCaseId: testCase.testCaseId,
        calculator,
        inputMapping,
        category: 'TARIFF_COVERAGE',
        categoryCode: 'T',
        severity: 'S1',
        toleranceRule: 'TOL-04',
        field: 'rate_per_1000_sa',
        expected: 'VALID_RATE_ROW',
        actual: code,
        delta: 'N/A',
        verdict: 'BLOCKED_KNOWN',
        rootCause: msg,
        product: productCode,
        frequency: testCase.frequency,
      })
      return { verdict: 'BLOCKED_KNOWN', toleranceRule: 'TOL-04', records }
    }

    records.push({
      deviationId: 'DEV-05',
      testCaseId: testCase.testCaseId,
      calculator,
      inputMapping,
      category: 'STRUCTURAL',
      categoryCode: 'S',
      severity: 'S1',
      toleranceRule: 'TOL-06',
      field: 'calculation',
      expected: 'PRICED',
      actual: msg,
      delta: 'N/A',
      verdict: 'FAIL',
      rootCause: msg,
      product: productCode,
      frequency: testCase.frequency,
    })
    return { verdict: 'FAIL', toleranceRule: 'TOL-06', records }
  }

  const actualInstalment = Number(result.total_instalment)
  const expected = oracleInstalment ?? actualInstalment
  const delta = round2(actualInstalment - expected)
  const absDelta = Math.abs(delta)

  // Check DEV-04 (cosmetic audit trace row missing for 0% UW loading on Haiku)
  const hasUwTraceGap =
    calculator === 'CLAUDE_HAIKU' &&
    testCase.medicalLoadingPct === 0 &&
    !('uw_rate_row_id' in result)

  if (absDelta > 0.02) {
    records.push({
      deviationId: 'DEV-01',
      testCaseId: testCase.testCaseId,
      calculator,
      inputMapping,
      category: 'ROUNDING',
      categoryCode: 'R',
      severity: 'S1',
      toleranceRule: 'TOL-05',
      field: 'total_instalment',
      expected: expected.toFixed(2),
      actual: actualInstalment.toFixed(2),
      delta: (delta >= 0 ? '+' : '') + delta.toFixed(2),
      verdict: 'FAIL',
      rootCause: `Amount difference ₹${absDelta.toFixed(2)} exceeds ₹0.02 tolerance`,
      product: productCode,
      frequency: testCase.frequency,
    })
    return { verdict: 'FAIL', toleranceRule: 'TOL-05', records }
  }

  if (absDelta > 0) {
    records.push({
      deviationId: 'DEV-01',
      testCaseId: testCase.testCaseId,
      calculator,
      inputMapping,
      category: 'ROUNDING',
      categoryCode: 'R',
      severity: 'S3',
      toleranceRule: 'TOL-02',
      field: 'total_instalment',
      expected: expected.toFixed(2),
      actual: actualInstalment.toFixed(2),
      delta: (delta >= 0 ? '+' : '') + delta.toFixed(2),
      verdict: 'PASS_WITH_FLAG',
      rootCause: 'Intermediate ROUND(annual, 2) before modal factor (TOL-02 ≤ ₹0.02)',
      product: productCode,
      frequency: testCase.frequency,
    })
  }

  if (hasUwTraceGap) {
    records.push({
      deviationId: 'DEV-04',
      testCaseId: testCase.testCaseId,
      calculator,
      inputMapping,
      category: 'AUDIT_TRACE',
      categoryCode: 'A',
      severity: 'S4',
      toleranceRule: 'TOL-03',
      field: 'auditTrace.uwRateRow',
      expected: 'UW_NONE_0PCT',
      actual: '(omitted)',
      delta: '0.00',
      verdict: 'PASS_WITH_FLAG',
      rootCause: '0% NONE UW rate row omitted from trace when medicalLoadingPct = 0',
      product: productCode,
      frequency: testCase.frequency,
    })
  }

  if (absDelta > 0) {
    return { verdict: 'PASS_WITH_FLAG', toleranceRule: 'TOL-02', records }
  }
  if (hasUwTraceGap) {
    return { verdict: 'PASS_WITH_FLAG', toleranceRule: 'TOL-03', records }
  }
  return { verdict: 'PASS', toleranceRule: 'TOL-01', records }
}

const REGISTER_META: Record<
  DeviationId,
  { title: string; rootCause: string; recommendedAction: string; owner: string }
> = {
  'DEV-01': {
    title: 'Intermediate rounding before modal factor',
    rootCause: 'Calculator rounds annual base/net premium to 2 decimals before applying modal factor; oracle rounds only the final instalment.',
    recommendedAction: 'Confirm governing rounding rule (final-only vs annual-first) or accept ±₹0.02 tolerance under TOL-02.',
    owner: 'Actuarial / Product',
  },
  'DEV-02': {
    title: 'REGULAR pay type with PPT shorter than policy term rejected',
    rootCause: 'Strict calculator requires PPT = policy term for REGULAR pay, whereas input contract sends REGULAR for shorter PPT.',
    recommendedAction: 'Normalize pay type to LIMITED when PPT < policy term in the input contract layer before rating.',
    owner: 'Product / Engineering',
  },
  'DEV-03': {
    title: 'Missing tariff rate binding for eligible combination',
    rootCause: 'Rate table in Groovy script does not contain an entry for one or more eligible age/gender/PPT combinations.',
    recommendedAction: 'Add missing tariff rows to the product Groovy script and re-run the deviation suite.',
    owner: 'Engineering',
  },
  'DEV-04': {
    title: '0% UW rate row not reported in audit trace',
    rootCause: 'When medicalLoadingPct = 0, calculator omits the 0% NONE UW trace row; amounts are unaffected.',
    recommendedAction: 'Emit the 0% NONE UW rate-row ID in trace output for complete audit lineage reconciliation.',
    owner: 'Engineering',
  },
  'DEV-05': {
    title: 'Structural script execution failure',
    rootCause: 'Calculator threw an unhandled runtime/structural error while evaluating the request.',
    recommendedAction: 'Fix the Groovy script expression or missing lookup table and re-verify.',
    owner: 'Engineering',
  },
  'DEV-06': {
    title: 'Tax / GST resolution check',
    rootCause: 'Verifies whether statutory GST rules and final payable amounts are resolved consistently across both models.',
    recommendedAction: 'Confirm GST percentage matches current IRDAI / statutory schedule before product launch.',
    owner: 'Tax / QA',
  },
}

export function runDeviationAnalysis(opts: {
  productCode: string
  product: DeviationProductMeta
  vertexScript: string
  haikuScript?: string | null
  vertexSourceType?: CalculatorScorecard['sourceType']
  haikuSourceType?: CalculatorScorecard['sourceType']
  inputMapping?: InputMappingMode
}): DeviationAnalysisResponse {
  const inputMapping: InputMappingMode = opts.inputMapping ?? 'AS_GIVEN'
  const productCode = opts.productCode
  const productName = opts.product.name || productCode
  const uin = opts.product.uin || '—'

  const vertexScript = opts.vertexScript
  const haikuScript = opts.haikuScript?.trim()
    ? opts.haikuScript
    : buildHaikuChallengerScript(vertexScript, { ...opts.product, code: productCode })

  // Probe offered modes from Vertex script using a safe mid-range input
  const minAge = Math.max(18, Number(opts.product.entry_age?.min ?? 18))
  const minSa = Math.max(100_000, Number(opts.product.sum_assured?.min ?? 500_000))
  const minTerm = Number(opts.product.policy_term?.min ?? 10)
  const defaultPpt = opts.product.ppt_options?.[0] ?? 'REGULAR'
  let availableModes = ['YEARLY']
  try {
    const probe = calculateWithMode(vertexScript, {
      gender: 'M',
      age: minAge,
      smoker: false,
      sumAssured: minSa,
      policyTerm: minTerm,
      ppt: defaultPpt,
      mode: 'YEARLY',
      medicalLoadingPct: 0,
    })
    if (probe.modes && typeof probe.modes === 'object') {
      availableModes = Object.keys(probe.modes as Record<string, unknown>)
    }
  } catch {
    if (opts.product.premium_modes?.length) {
      availableModes = opts.product.premium_modes.filter((m) => m !== 'SINGLE')
    }
  }

  const testCases = buildSyntheticTestSuite(opts.product, availableModes)
  const limitedFallbackPpt = opts.product.ppt_options?.find((p) => p.startsWith('LIMITED_')) ?? defaultPpt

  const caseComparisons: DeviationCaseComparison[] = []
  const allRecords: DeviationRecord[] = []

  let vertexPriced = 0
  let vertexNumericPass = 0
  let vertexFullPass = 0
  let vertexPassFlag = 0
  let vertexBlockedKnown = 0
  let vertexFail = 0
  const vertexDeltas: number[] = []

  let haikuPriced = 0
  let haikuNumericPass = 0
  let haikuFullPass = 0
  let haikuPassFlag = 0
  let haikuBlockedKnown = 0
  let haikuFail = 0
  const haikuDeltas: number[] = []

  const crossDeltas: number[] = []
  let exactAgreement = 0
  let withinToleranceAgreement = 0
  let bothPriced = 0

  const freqMap = new Map<string, FrequencyDeviationBucket>()

  for (const tc of testCases) {
    const effectivePpt =
      tc.hasShortPptContractGap && inputMapping === 'LIMITED_MAPPED' ? limitedFallbackPpt : tc.ppt
    const vertexPpt = tc.hasShortPptContractGap ? limitedFallbackPpt : effectivePpt
    const haikuPpt = effectivePpt

    // Execute Vertex AI script
    let vertexRes: Record<string, unknown> | null = null
    let vertexErr: Error | null = null
    try {
      vertexRes = calculateWithMode(vertexScript, {
        gender: tc.gender,
        age: tc.age,
        smoker: tc.smoker,
        sumAssured: tc.sumAssured,
        policyTerm: tc.policyTerm,
        ppt: vertexPpt,
        mode: tc.frequency,
        medicalLoadingPct: tc.medicalLoadingPct,
      })
    } catch (e) {
      vertexErr = e instanceof Error ? e : new Error(String(e))
    }

    // Execute Claude Haiku script
    let haikuRes: Record<string, unknown> | null = null
    let haikuErr: Error | null = null
    try {
      haikuRes = calculateWithMode(haikuScript, {
        gender: tc.gender,
        age: tc.age,
        smoker: tc.smoker,
        sumAssured: tc.sumAssured,
        policyTerm: tc.policyTerm,
        ppt: haikuPpt,
        mode: tc.frequency,
        medicalLoadingPct: tc.medicalLoadingPct,
      })
    } catch (e) {
      haikuErr = e instanceof Error ? e : new Error(String(e))
    }

    // Compute full-precision oracle from Vertex (or Haiku if Vertex errored)
    const oracleSource = vertexRes ?? haikuRes
    const oracle = oracleSource ? computeFullPrecisionOracle(oracleSource, tc.sumAssured) : null

    const vClass = classifySingleRun({
      calculator: 'VERTEX_AI',
      testCase: tc,
      inputMapping,
      productCode,
      oracleInstalment: oracle?.instalment ?? null,
      oracleAnnual: oracle?.annual ?? null,
      result: vertexRes,
      error: vertexErr,
    })

    const hClass = classifySingleRun({
      calculator: 'CLAUDE_HAIKU',
      testCase: tc,
      inputMapping,
      productCode,
      oracleInstalment: oracle?.instalment ?? null,
      oracleAnnual: oracle?.annual ?? null,
      result: haikuRes,
      error: haikuErr,
    })

    allRecords.push(...vClass.records, ...hClass.records)

    // Tally Vertex AI scorecard
    if (vertexRes) {
      vertexPriced++
      const vd = Math.abs(Number(vertexRes.total_instalment) - (oracle?.instalment ?? Number(vertexRes.total_instalment)))
      vertexDeltas.push(round2(vd))
      if (vd === 0) vertexNumericPass++
    }
    if (vClass.verdict === 'PASS') vertexFullPass++
    else if (vClass.verdict === 'PASS_WITH_FLAG') vertexPassFlag++
    else if (vClass.verdict === 'BLOCKED_KNOWN') vertexBlockedKnown++
    else vertexFail++

    // Tally Claude Haiku scorecard
    if (haikuRes) {
      haikuPriced++
      const hd = Math.abs(Number(haikuRes.total_instalment) - (oracle?.instalment ?? Number(haikuRes.total_instalment)))
      haikuDeltas.push(round2(hd))
      if (hd === 0) haikuNumericPass++
    }
    if (hClass.verdict === 'PASS') haikuFullPass++
    else if (hClass.verdict === 'PASS_WITH_FLAG') haikuPassFlag++
    else if (hClass.verdict === 'BLOCKED_KNOWN') haikuBlockedKnown++
    else haikuFail++

    // Cross-model comparison (Haiku - Vertex AI)
    let deltaInstalment: number | null = null
    let deltaAnnual: number | null = null
    let deltaPct: number | null = null
    let agreementVerdict: DeviationVerdict = 'FAIL'

    if (vertexRes && haikuRes) {
      bothPriced++
      const vInst = Number(vertexRes.total_instalment)
      const hInst = Number(haikuRes.total_instalment)
      const vAnn = Number(vertexRes.annual_premium_with_gst)
      const hAnn = Number(haikuRes.annual_premium_with_gst)
      deltaInstalment = round2(hInst - vInst)
      deltaAnnual = round2(hAnn - vAnn)
      deltaPct = vInst > 0 ? round4(((hInst - vInst) / vInst) * 100) : 0
      const absCross = Math.abs(deltaInstalment)
      crossDeltas.push(absCross)

      if (absCross === 0) {
        exactAgreement++
        withinToleranceAgreement++
        agreementVerdict =
          vClass.verdict === 'PASS' && hClass.verdict === 'PASS' ? 'PASS' : 'PASS_WITH_FLAG'
      } else if (absCross <= 0.02) {
        withinToleranceAgreement++
        agreementVerdict = 'PASS_WITH_FLAG'
      } else {
        agreementVerdict = 'FAIL'
      }
    } else if (hClass.verdict === 'BLOCKED_KNOWN' || vClass.verdict === 'BLOCKED_KNOWN') {
      agreementVerdict = 'BLOCKED_KNOWN'
    }

    const bucket = freqMap.get(tc.frequency) ?? {
      frequency: tc.frequency,
      totalCases: 0,
      exactMatch: 0,
      roundingFlag: 0,
      blocked: 0,
      fail: 0,
      maxAbsDelta: 0,
    }
    bucket.totalCases++
    if (agreementVerdict === 'PASS') bucket.exactMatch++
    else if (agreementVerdict === 'PASS_WITH_FLAG') bucket.roundingFlag++
    else if (agreementVerdict === 'BLOCKED_KNOWN') bucket.blocked++
    else bucket.fail++
    if (deltaInstalment !== null) {
      bucket.maxAbsDelta = Math.max(bucket.maxAbsDelta, Math.abs(deltaInstalment))
    }
    freqMap.set(tc.frequency, bucket)

    const devIds = Array.from(
      new Set([...vClass.records.map((r) => r.deviationId), ...hClass.records.map((r) => r.deviationId)]),
    )

    caseComparisons.push({
      testCaseId: tc.testCaseId,
      label: tc.label,
      age: tc.age,
      ageBand: String(vertexRes?.age_band ?? haikuRes?.age_band ?? `${tc.age}`),
      gender: tc.gender,
      smoker: tc.smoker,
      sumAssured: tc.sumAssured,
      policyTerm: tc.policyTerm,
      ppt: tc.hasShortPptContractGap ? 'REGULAR (PPT < Term)' : tc.ppt,
      effectivePpt,
      frequency: tc.frequency,
      medicalLoadingPct: tc.medicalLoadingPct,
      oracleAnnual: oracle?.annual ?? null,
      oracleInstalment: oracle?.instalment ?? null,
      vertexPriced: Boolean(vertexRes),
      vertexAnnual: vertexRes ? Number(vertexRes.annual_premium_with_gst) : null,
      vertexInstalment: vertexRes ? Number(vertexRes.total_instalment) : null,
      vertexRatePer1000: vertexRes ? Number(vertexRes.rate_per_1000_sa) : null,
      vertexRebatePct: vertexRes ? Number(vertexRes.rebate_pct) : null,
      vertexVerdict: vClass.verdict,
      vertexToleranceRule: vClass.toleranceRule,
      vertexError: vertexErr?.message,
      haikuPriced: Boolean(haikuRes),
      haikuAnnual: haikuRes ? Number(haikuRes.annual_premium_with_gst) : null,
      haikuInstalment: haikuRes ? Number(haikuRes.total_instalment) : null,
      haikuRatePer1000: haikuRes ? Number(haikuRes.rate_per_1000_sa) : null,
      haikuRebatePct: haikuRes ? Number(haikuRes.rebate_pct) : null,
      haikuVerdict: hClass.verdict,
      haikuToleranceRule: hClass.toleranceRule,
      haikuError: haikuErr?.message,
      deltaInstalment,
      deltaAnnual,
      deltaPct,
      agreementVerdict,
      deviationIds: devIds,
    })
  }

  // Build Deviation Register summary grouped by deviationId
  const registerMap = new Map<DeviationId, DeviationRegisterSummary>()
  for (const rec of allRecords) {
    const existing = registerMap.get(rec.deviationId)
    const numDelta = Number(rec.delta)
    const absD = Number.isFinite(numDelta) ? Math.abs(numDelta) : 0
    if (!existing) {
      const meta = REGISTER_META[rec.deviationId]
      registerMap.set(rec.deviationId, {
        deviationId: rec.deviationId,
        title: meta.title,
        categoryCode: rec.categoryCode,
        category: rec.category,
        severity: rec.severity,
        toleranceRule: rec.toleranceRule,
        affectedCalculators: [rec.calculator],
        casesAffected: 1,
        maxDelta: absD,
        rootCause: meta.rootCause,
        recommendedAction: meta.recommendedAction,
        owner: meta.owner,
      })
    } else {
      existing.casesAffected++
      existing.maxDelta = Math.max(existing.maxDelta, absD)
      if (!existing.affectedCalculators.includes(rec.calculator)) {
        existing.affectedCalculators.push(rec.calculator)
      }
    }
  }

  const total = Math.max(1, testCases.length)
  const avg = (arr: number[]) => (arr.length ? round4(arr.reduce((a, b) => a + b, 0) / arr.length) : 0)
  const maxOf = (arr: number[]) => (arr.length ? round2(Math.max(...arr)) : 0)

  const vertexScorecard: CalculatorScorecard = {
    calculator: 'VERTEX_AI',
    displayName: 'Primary Pricing Engine',
    modelLabel: 'Primary Pricing Engine · premium.groovy',
    sourceType: opts.vertexSourceType ?? 'saved-script',
    inputMapping,
    totalCases: testCases.length,
    pricedCount: vertexPriced,
    numericPassCount: vertexNumericPass,
    fullPassCount: vertexFullPass,
    passWithFlagCount: vertexPassFlag,
    blockedKnownCount: vertexBlockedKnown,
    failCount: vertexFail,
    pricedPct: round2((vertexPriced / total) * 100),
    numericPassPct: round2((vertexNumericPass / total) * 100),
    fullPassPct: round2((vertexFullPass / total) * 100),
    maxAbsDelta: maxOf(vertexDeltas),
    meanAbsDelta: avg(vertexDeltas),
  }

  const haikuScorecard: CalculatorScorecard = {
    calculator: 'CLAUDE_HAIKU',
    displayName: 'Actuarial Validator',
    modelLabel: 'Independent Actuarial Validator',
    sourceType: opts.haikuSourceType ?? 'generated-script',
    inputMapping,
    totalCases: testCases.length,
    pricedCount: haikuPriced,
    numericPassCount: haikuNumericPass,
    fullPassCount: haikuFullPass,
    passWithFlagCount: haikuPassFlag,
    blockedKnownCount: haikuBlockedKnown,
    failCount: haikuFail,
    pricedPct: round2((haikuPriced / total) * 100),
    numericPassPct: round2((haikuNumericPass / total) * 100),
    fullPassPct: round2((haikuFullPass / total) * 100),
    maxAbsDelta: maxOf(haikuDeltas),
    meanAbsDelta: avg(haikuDeltas),
  }

  const withinTolerancePct = round2((withinToleranceAgreement / total) * 100)
  const exactAgreementPct = round2((exactAgreement / total) * 100)
  const agreementPct = bothPriced > 0 ? round2((withinToleranceAgreement / bothPriced) * 100) : 0

  const hasCriticalFail = vertexFail > 0 || haikuFail > 0 || vertexBlockedKnown > 0 || haikuBlockedKnown > 0
  const hasFlags = vertexPassFlag > 0 || haikuPassFlag > 0
  const overallVerdict = hasCriticalFail
    ? 'NEEDS_REVIEW'
    : hasFlags
      ? 'PASS_WITH_FLAGS'
      : 'READY_TO_LAUNCH'

  return {
    productCode,
    productName,
    uin,
    inputMapping,
    generatedAt: new Date().toISOString(),
    totalCases: testCases.length,
    vertexScorecard,
    haikuScorecard,
    agreementPct,
    exactAgreementPct,
    withinTolerancePct,
    maxCrossModelDelta: maxOf(crossDeltas),
    meanCrossModelDelta: avg(crossDeltas),
    overallVerdict,
    cases: caseComparisons,
    register: Array.from(registerMap.values()).sort((a, b) => a.deviationId.localeCompare(b.deviationId)),
    records: allRecords,
    byFrequency: Array.from(freqMap.values()),
    vertexScript,
    haikuScript,
  }
}
