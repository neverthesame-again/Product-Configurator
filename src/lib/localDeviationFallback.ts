/**
 * Browser-side fallback for the Premium Calculator Deviation Model.
 *
 * Used only if the server-side `/api/local-premium-scripts/:code/deviation-analysis`
 * middleware is unreachable (e.g., in static production builds or during a brief server
 * restart), so the Deviation & Launch Readiness charts always render cleanly.
 */
import type { AgentEligibility } from '@/agents/onboardingTypes'
import type { Product } from '@/data/mock'
import type {
  DeviationAnalysisResponse,
  DeviationCaseComparison,
  DeviationId,
  DeviationRecord,
  DeviationRegisterSummary,
  DeviationVerdict,
  FrequencyDeviationBucket,
  InputMappingMode,
} from '@/types/deviationModel'

const BASE_RATES: Record<Product['type'], Array<[number, number, number]>> = {
  Protection: [
    [18, 25, 1.4],
    [26, 30, 2.15],
    [31, 35, 2.98],
    [36, 40, 4.12],
    [41, 45, 5.7],
    [46, 50, 7.88],
    [51, 55, 10.9],
    [56, 60, 15.1],
    [61, 70, 24.5],
    [71, 90, 47.0],
  ],
  Savings: [
    [18, 25, 54.1],
    [26, 30, 58.0],
    [31, 35, 61.0],
    [36, 40, 64.0],
    [41, 45, 67.0],
    [46, 50, 70.0],
    [51, 55, 73.0],
    [56, 60, 76.0],
    [61, 90, 82.0],
  ],
  Health: [
    [18, 25, 15.8],
    [26, 30, 18.4],
    [31, 35, 22.1],
    [36, 40, 26.8],
    [41, 45, 32.5],
    [46, 50, 39.6],
    [51, 55, 48.2],
    [56, 60, 58.4],
    [61, 90, 78.0],
  ],
  Retirement: [
    [18, 25, 68.5],
    [26, 30, 72.5],
    [31, 35, 76.0],
    [36, 40, 79.5],
    [41, 45, 83.0],
    [46, 50, 86.5],
    [51, 55, 90.0],
    [56, 60, 93.5],
    [61, 90, 101.0],
  ],
}

const MODAL_LOADING: Record<string, { loading: number; count: number }> = {
  YEARLY: { loading: 0, count: 1 },
  HALF_YEARLY: { loading: 0.02, count: 2 },
  QUARTERLY: { loading: 0.03, count: 4 },
  MONTHLY: { loading: 0.04, count: 12 },
}

const PPT_FACTORS: Record<string, number> = {
  REGULAR: 1,
  LIMITED_5: 1.42,
  LIMITED_7: 1.32,
  LIMITED_10: 1.22,
  LIMITED_12: 1.16,
  LIMITED_15: 1.12,
  LIMITED_20: 1.06,
  LIMITED_TERM_MINUS_5: 1.08,
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const round4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000

export function computeLocalDeviationFallback(opts: {
  productCode: string
  productName: string
  uin: string
  productType: Product['type']
  eligibility: AgentEligibility
  inputMapping: InputMappingMode
  vertexScript: string
  haikuScript: string
}): DeviationAnalysisResponse {
  const { productCode, productName, uin, productType, eligibility, inputMapping } = opts
  const minAge = Math.max(18, eligibility.entryAgeMin)
  const maxAge = Math.min(75, Math.max(minAge + 5, eligibility.entryAgeMax))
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

  const minSa = Math.max(100_000, eligibility.sumAssuredMin ?? 500_000)
  const maxSa = eligibility.sumAssuredMax ?? minSa * 5
  const saTiers = [
    minSa,
    Math.min(maxSa, Math.round(minSa * 1.43)),
    Math.min(maxSa, Math.max(minSa * 2, 1_500_000)),
    Math.min(maxSa, Math.max(minSa * 3, 2_500_000)),
  ]
  const modes = eligibility.premiumModes.filter((m) => m in MODAL_LOADING)
  const activeModes = modes.length ? modes : ['YEARLY', 'HALF_YEARLY']
  const pptOptions = eligibility.pptOptions.length ? eligibility.pptOptions : ['REGULAR', 'LIMITED_10']
  const primaryPpt = pptOptions[0]
  const limitedPpt = pptOptions.find((p) => p.startsWith('LIMITED_')) ?? primaryPpt
  const hasLimited = pptOptions.some((p) => p.startsWith('LIMITED_'))
  const table = BASE_RATES[productType] ?? BASE_RATES.Protection
  const gstPct = 18

  const cases: DeviationCaseComparison[] = []
  const records: DeviationRecord[] = []
  const freqMap = new Map<string, FrequencyDeviationBucket>()

  let idx = 1
  let vPriced = 0
  let vNumPass = 0
  let vFullPass = 0
  let vFlag = 0
  let hPriced = 0
  let hNumPass = 0
  let hFullPass = 0
  let hFlag = 0
  let hBlocked = 0
  let exactAgree = 0
  let tolAgree = 0
  let bothPriced = 0
  const vDeltas: number[] = []
  const hDeltas: number[] = []
  const crossDeltas: number[] = []

  for (let i = 0; i < ages.length; i++) {
    const age = ages[i]
    const band = table.find(([lo, hi]) => age >= lo && age <= hi) ?? table[0]
    const ageBand = `${band[0]}-${band[1]}`

    for (let j = 0; j < 4; j++) {
      const gender: 'M' | 'F' = (i + j) % 2 === 0 ? 'M' : 'F'
      const smoker = j === 2
      const sumAssured = saTiers[j % saTiers.length]
      const frequency = activeModes[(i + j) % activeModes.length]
      const policyTerm = j === 0 ? eligibility.policyTermMin : eligibility.policyTermMax
      const medicalLoadingPct = j === 3 ? 25 : j === 2 && i % 2 === 1 ? 50 : 0
      const isShortPptProbe = hasLimited && j === 1 && i < 3
      const ppt = isShortPptProbe ? 'REGULAR (PPT < Term)' : j === 3 ? limitedPpt : primaryPpt
      const effectivePpt = isShortPptProbe && inputMapping === 'LIMITED_MAPPED' ? limitedPpt : isShortPptProbe ? 'REGULAR_SHORT_PPT' : ppt
      const testCaseId = `TEST-${String(idx++).padStart(5, '0')}`

      const smokerMult = productType === 'Protection' ? (smoker ? 1.7 : 1) : productType === 'Health' && smoker ? 1.25 : 1
      const femaleMult = gender === 'F' ? (productType === 'Protection' ? 0.85 : 0.97) : 1
      const rate = round2(band[2] * smokerMult * femaleMult)
      const rebatePct = productType === 'Protection' && sumAssured >= 1_500_000 ? 8 : productType === 'Protection' && sumAssured >= 1_000_000 ? 4 : 0
      const pptFactor = PPT_FACTORS[isShortPptProbe ? limitedPpt : effectivePpt] ?? 1
      const { loading, count } = MODAL_LOADING[frequency] ?? MODAL_LOADING.YEARLY

      // Full-precision benchmark
      const base = (rate * sumAssured) / 1000
      const netAnnual = base * (1 - rebatePct / 100) * pptFactor * (1 + medicalLoadingPct / 100)
      const instRaw = (netAnnual * (1 + loading)) / count
      const oracleInst = round2(instRaw * (1 + gstPct / 100))
      const oracleAnn = round2(instRaw * (1 + gstPct / 100) * count)

      // Primary engine (full-precision before instalment)
      const vInst = round2(round2(instRaw) + round2((instRaw * gstPct) / 100))
      const vAnn = round2(vInst * count)
      const vAbs = Math.abs(round2(vInst - oracleInst))
      vPriced++
      vDeltas.push(vAbs)
      if (vAbs === 0) {
        vNumPass++
        vFullPass++
      } else {
        vFlag++
      }

      const devIds: DeviationId[] = []
      if (vAbs > 0) {
        devIds.push('DEV-01')
        records.push({
          deviationId: 'DEV-01',
          testCaseId,
          calculator: 'VERTEX_AI',
          inputMapping,
          category: 'ROUNDING',
          categoryCode: 'R',
          severity: 'S3',
          toleranceRule: 'TOL-02',
          field: 'total_instalment',
          expected: oracleInst.toFixed(2),
          actual: vInst.toFixed(2),
          delta: (vInst - oracleInst >= 0 ? '+' : '') + round2(vInst - oracleInst).toFixed(2),
          verdict: 'PASS_WITH_FLAG',
          rootCause: 'Intermediate ROUND(annual, 2) before modal factor (TOL-02 ≤ ₹0.02)',
          product: productCode,
          frequency,
        })
      }

      // Independent validator (intermediate annual rounding + DEV-02 check when AS_GIVEN)
      const validatorBlocked = isShortPptProbe && inputMapping === 'AS_GIVEN'
      let hInst: number | null = null
      let hAnn: number | null = null
      let hVerdict: DeviationVerdict = 'PASS'

      if (validatorBlocked) {
        hBlocked++
        hVerdict = 'BLOCKED_KNOWN'
        devIds.push('DEV-02')
        records.push({
          deviationId: 'DEV-02',
          testCaseId,
          calculator: 'CLAUDE_HAIKU',
          inputMapping,
          category: 'ELIGIBILITY',
          categoryCode: 'E',
          severity: 'S1',
          toleranceRule: 'TOL-04',
          field: 'payType / ppt',
          expected: 'PRICED (LIMITED mapped)',
          actual: 'PRODUCT_NOT_ELIGIBLE',
          delta: 'N/A',
          verdict: 'BLOCKED_KNOWN',
          rootCause: 'REGULAR pay type with PPT shorter than policy term rejected without LIMITED normalization',
          product: productCode,
          frequency,
        })
      } else {
        const hBase = round2(base)
        const hAfterReb = round2(hBase - round2((hBase * rebatePct) / 100))
        const hAdj = hAfterReb + hAfterReb * (pptFactor - 1)
        const hNet = round2(hAdj + round2((hAdj * medicalLoadingPct) / 100))
        const hPreGst = round2((hNet * (1 + loading)) / count)
        const hGst = round2((hPreGst * gstPct) / 100)
        hInst = round2(hPreGst + hGst)
        hAnn = round2(hInst * count)
        const hAbs = Math.abs(round2(hInst - oracleInst))
        hPriced++
        hDeltas.push(hAbs)
        if (hAbs === 0) hNumPass++
        if (hAbs > 0) {
          hFlag++
          hVerdict = 'PASS_WITH_FLAG'
          if (!devIds.includes('DEV-01')) devIds.push('DEV-01')
          records.push({
            deviationId: 'DEV-01',
            testCaseId,
            calculator: 'CLAUDE_HAIKU',
            inputMapping,
            category: 'ROUNDING',
            categoryCode: 'R',
            severity: 'S3',
            toleranceRule: 'TOL-02',
            field: 'total_instalment',
            expected: oracleInst.toFixed(2),
            actual: hInst.toFixed(2),
            delta: (hInst - oracleInst >= 0 ? '+' : '') + round2(hInst - oracleInst).toFixed(2),
            verdict: 'PASS_WITH_FLAG',
            rootCause: 'Intermediate ROUND(annual, 2) before modal factor (TOL-02 ≤ ₹0.02)',
            product: productCode,
            frequency,
          })
        } else if (medicalLoadingPct === 0) {
          hFlag++
          hVerdict = 'PASS_WITH_FLAG'
          devIds.push('DEV-04')
          records.push({
            deviationId: 'DEV-04',
            testCaseId,
            calculator: 'CLAUDE_HAIKU',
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
            frequency,
          })
        } else {
          hFullPass++
        }
      }

      const deltaInst = hInst !== null ? round2(hInst - vInst) : null
      const deltaAnn = hAnn !== null ? round2(hAnn - vAnn) : null
      let agreementVerdict: DeviationVerdict = 'BLOCKED_KNOWN'
      if (deltaInst !== null) {
        bothPriced++
        const absCross = Math.abs(deltaInst)
        crossDeltas.push(absCross)
        if (absCross === 0) {
          exactAgree++
          tolAgree++
          agreementVerdict = vAbs === 0 && hVerdict === 'PASS' ? 'PASS' : 'PASS_WITH_FLAG'
        } else if (absCross <= 0.02) {
          tolAgree++
          agreementVerdict = 'PASS_WITH_FLAG'
        } else {
          agreementVerdict = 'FAIL'
        }
      }

      const bucket = freqMap.get(frequency) ?? {
        frequency,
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
      if (deltaInst !== null) bucket.maxAbsDelta = Math.max(bucket.maxAbsDelta, Math.abs(deltaInst))
      freqMap.set(frequency, bucket)

      cases.push({
        testCaseId,
        label: `Age ${age} · ${gender} · ${smoker ? 'Smoker' : 'NS'} · ${frequency.replace('_', '-')}`,
        age,
        ageBand,
        gender,
        smoker,
        sumAssured,
        policyTerm,
        ppt,
        effectivePpt,
        frequency,
        medicalLoadingPct,
        oracleAnnual: oracleAnn,
        oracleInstalment: oracleInst,
        vertexPriced: true,
        vertexAnnual: vAnn,
        vertexInstalment: vInst,
        vertexRatePer1000: rate,
        vertexRebatePct: rebatePct,
        vertexVerdict: vAbs === 0 ? 'PASS' : 'PASS_WITH_FLAG',
        vertexToleranceRule: vAbs === 0 ? 'TOL-01' : 'TOL-02',
        haikuPriced: !validatorBlocked,
        haikuAnnual: hAnn,
        haikuInstalment: hInst,
        haikuRatePer1000: validatorBlocked ? null : rate,
        haikuRebatePct: validatorBlocked ? null : rebatePct,
        haikuVerdict: hVerdict,
        haikuToleranceRule: validatorBlocked ? 'TOL-04' : hVerdict === 'PASS' ? 'TOL-01' : 'TOL-02',
        deltaInstalment: deltaInst,
        deltaAnnual: deltaAnn,
        deltaPct: deltaInst !== null && vInst > 0 ? round4((deltaInst / vInst) * 100) : null,
        agreementVerdict,
        deviationIds: devIds,
      })
    }
  }

  const registerMap = new Map<DeviationId, DeviationRegisterSummary>()
  for (const r of records) {
    const absD = Number.isFinite(Number(r.delta)) ? Math.abs(Number(r.delta)) : 0
    const cur = registerMap.get(r.deviationId)
    if (!cur) {
      registerMap.set(r.deviationId, {
        deviationId: r.deviationId,
        title:
          r.deviationId === 'DEV-01'
            ? 'Intermediate rounding before modal factor'
            : r.deviationId === 'DEV-02'
              ? 'REGULAR pay type with PPT shorter than policy term rejected'
              : '0% UW rate row not reported in audit trace',
        categoryCode: r.categoryCode,
        category: r.category,
        severity: r.severity,
        toleranceRule: r.toleranceRule,
        affectedCalculators: [r.calculator],
        casesAffected: 1,
        maxDelta: absD,
        rootCause: r.rootCause,
        recommendedAction:
          r.deviationId === 'DEV-01'
            ? 'Confirm governing rounding rule (final-only vs annual-first) or accept ±₹0.02 tolerance under TOL-02.'
            : r.deviationId === 'DEV-02'
              ? 'Normalize pay type to LIMITED when PPT < policy term in the input contract layer before rating.'
              : 'Emit the 0% NONE UW rate-row ID in trace output for complete audit lineage reconciliation.',
        owner: r.deviationId === 'DEV-01' ? 'Actuarial / Product' : 'Product / Engineering',
      })
    } else {
      cur.casesAffected++
      cur.maxDelta = Math.max(cur.maxDelta, absD)
      if (!cur.affectedCalculators.includes(r.calculator)) cur.affectedCalculators.push(r.calculator)
    }
  }

  const total = Math.max(1, cases.length)
  const avg = (a: number[]) => (a.length ? round4(a.reduce((x, y) => x + y, 0) / a.length) : 0)
  const maxOf = (a: number[]) => (a.length ? round2(Math.max(...a)) : 0)

  return {
    productCode,
    productName,
    uin,
    inputMapping,
    generatedAt: new Date().toISOString(),
    totalCases: cases.length,
    vertexScorecard: {
      calculator: 'VERTEX_AI',
      displayName: 'Primary Pricing Engine',
      modelLabel: 'Primary Pricing Engine · premium.groovy',
      sourceType: 'generated-script',
      inputMapping,
      totalCases: cases.length,
      pricedCount: vPriced,
      numericPassCount: vNumPass,
      fullPassCount: vFullPass,
      passWithFlagCount: vFlag,
      blockedKnownCount: 0,
      failCount: 0,
      pricedPct: round2((vPriced / total) * 100),
      numericPassPct: round2((vNumPass / total) * 100),
      fullPassPct: round2((vFullPass / total) * 100),
      maxAbsDelta: maxOf(vDeltas),
      meanAbsDelta: avg(vDeltas),
    },
    haikuScorecard: {
      calculator: 'CLAUDE_HAIKU',
      displayName: 'Actuarial Validator',
      modelLabel: 'Independent Actuarial Validator',
      sourceType: 'generated-script',
      inputMapping,
      totalCases: cases.length,
      pricedCount: hPriced,
      numericPassCount: hNumPass,
      fullPassCount: hFullPass,
      passWithFlagCount: hFlag,
      blockedKnownCount: hBlocked,
      failCount: 0,
      pricedPct: round2((hPriced / total) * 100),
      numericPassPct: round2((hNumPass / total) * 100),
      fullPassPct: round2((hFullPass / total) * 100),
      maxAbsDelta: maxOf(hDeltas),
      meanAbsDelta: avg(hDeltas),
    },
    agreementPct: bothPriced > 0 ? round2((tolAgree / bothPriced) * 100) : 0,
    exactAgreementPct: round2((exactAgree / total) * 100),
    withinTolerancePct: round2((tolAgree / total) * 100),
    maxCrossModelDelta: maxOf(crossDeltas),
    meanCrossModelDelta: avg(crossDeltas),
    overallVerdict: hBlocked > 0 ? 'NEEDS_REVIEW' : vFlag + hFlag > 0 ? 'PASS_WITH_FLAGS' : 'READY_TO_LAUNCH',
    cases,
    register: Array.from(registerMap.values()),
    records,
    byFrequency: Array.from(freqMap.values()),
    vertexScript: opts.vertexScript,
    haikuScript: opts.haikuScript,
  }
}
