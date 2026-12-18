/**
 * Types for the Premium Calculator Deviation Model
 * Based on Premium_Calculator_Deviation_Model.md (Taxonomy R/E/T/A/S,
 * Severity S1-S4, Tolerance Rules TOL-01..TOL-06, and Section 8 Deviation Record Schema).
 */

export type DeviationCategoryCode = 'R' | 'E' | 'T' | 'A' | 'S'

export type DeviationCategoryName =
  | 'ROUNDING'
  | 'ELIGIBILITY'
  | 'TARIFF_COVERAGE'
  | 'AUDIT_TRACE'
  | 'STRUCTURAL'

export type DeviationSeverity = 'S1' | 'S2' | 'S3' | 'S4' | 'INFO'

export type ToleranceRuleId = 'TOL-01' | 'TOL-02' | 'TOL-03' | 'TOL-04' | 'TOL-05' | 'TOL-06'

export type DeviationVerdict = 'PASS' | 'PASS_WITH_FLAG' | 'BLOCKED_KNOWN' | 'FAIL'

export type DeviationId = 'DEV-01' | 'DEV-02' | 'DEV-03' | 'DEV-04' | 'DEV-05' | 'DEV-06'

export type InputMappingMode = 'AS_GIVEN' | 'LIMITED_MAPPED'

export type CalculatorEngine = 'VERTEX_AI' | 'CLAUDE_HAIKU'

/** Section 8: Deviation Record Schema (for automation & audit export) */
export interface DeviationRecord {
  deviationId: DeviationId
  testCaseId: string
  calculator: CalculatorEngine
  inputMapping: InputMappingMode
  category: DeviationCategoryName
  categoryCode: DeviationCategoryCode
  severity: DeviationSeverity
  toleranceRule: ToleranceRuleId
  field: string
  expected: string
  actual: string
  delta: string
  verdict: DeviationVerdict
  rootCause: string
  product: string
  frequency: string
}

export interface DeviationCaseComparison {
  testCaseId: string
  label: string
  age: number
  ageBand: string
  gender: 'M' | 'F'
  smoker: boolean
  sumAssured: number
  policyTerm: number
  ppt: string
  effectivePpt: string
  frequency: string
  medicalLoadingPct: number
  /** Full-precision oracle annualised premium with GST */
  oracleAnnual: number | null
  oracleInstalment: number | null
  /** Vertex AI Gemini Groovy script output */
  vertexPriced: boolean
  vertexAnnual: number | null
  vertexInstalment: number | null
  vertexRatePer1000: number | null
  vertexRebatePct: number | null
  vertexVerdict: DeviationVerdict
  vertexToleranceRule: ToleranceRuleId
  vertexError?: string
  /** Claude Haiku Groovy script output */
  haikuPriced: boolean
  haikuAnnual: number | null
  haikuInstalment: number | null
  haikuRatePer1000: number | null
  haikuRebatePct: number | null
  haikuVerdict: DeviationVerdict
  haikuToleranceRule: ToleranceRuleId
  haikuError?: string
  /** Cross-model delta (Haiku - Vertex AI) on instalment & annual */
  deltaInstalment: number | null
  deltaAnnual: number | null
  deltaPct: number | null
  agreementVerdict: DeviationVerdict
  deviationIds: DeviationId[]
}

export interface CalculatorScorecard {
  calculator: CalculatorEngine
  displayName: string
  modelLabel: string
  sourceType: 'live-llm' | 'generated-script' | 'saved-script'
  inputMapping: InputMappingMode
  totalCases: number
  pricedCount: number
  numericPassCount: number
  fullPassCount: number
  passWithFlagCount: number
  blockedKnownCount: number
  failCount: number
  pricedPct: number
  numericPassPct: number
  fullPassPct: number
  maxAbsDelta: number
  meanAbsDelta: number
}

export interface DeviationRegisterSummary {
  deviationId: DeviationId
  title: string
  categoryCode: DeviationCategoryCode
  category: DeviationCategoryName
  severity: DeviationSeverity
  toleranceRule: ToleranceRuleId
  affectedCalculators: CalculatorEngine[]
  casesAffected: number
  maxDelta: number
  rootCause: string
  recommendedAction: string
  owner: string
}

export interface FrequencyDeviationBucket {
  frequency: string
  totalCases: number
  exactMatch: number
  roundingFlag: number
  blocked: number
  fail: number
  maxAbsDelta: number
}

export interface DeviationAnalysisResponse {
  productCode: string
  productName: string
  uin: string
  inputMapping: InputMappingMode
  generatedAt: string
  totalCases: number
  vertexScorecard: CalculatorScorecard
  haikuScorecard: CalculatorScorecard
  agreementPct: number
  exactAgreementPct: number
  withinTolerancePct: number
  maxCrossModelDelta: number
  meanCrossModelDelta: number
  overallVerdict: 'READY_TO_LAUNCH' | 'PASS_WITH_FLAGS' | 'NEEDS_REVIEW'
  cases: DeviationCaseComparison[]
  register: DeviationRegisterSummary[]
  records: DeviationRecord[]
  byFrequency: FrequencyDeviationBucket[]
  vertexScript: string
  haikuScript: string
  liveVerification?: {
    verified: boolean
    primaryModel: string
    challengerModel: string
    provider: 'anthropic-haiku' | 'vertex-anthropic-haiku' | 'vertex-challenger-pro'
    elapsedMs: number
    notes: string[]
  }
}
