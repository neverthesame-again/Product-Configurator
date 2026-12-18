export type DecisionCode = 'STP_ACCEPT' | 'RATED' | 'MANUAL_REVIEW' | 'COUNTER_OFFER' | 'DECLINE'
export type PremiumMode = 'YEARLY' | 'HALF_YEARLY' | 'QUARTERLY' | 'MONTHLY'

export interface Address {
  house: string
  street: string
  locality: string
  district: string
  state: string
  pin: string
}

export interface BancsCustomerInfo {
  party_id?: number | null
  party_cust_no?: string | null
  party_bancs_cust_no?: string | null
  party_name?: string | null
  investor_status?: string | null
  sanctioned_entity?: string | null
  vulnerability_flag?: string | null
  source?: string | null
}

export interface AssociatedPolicy {
  bancs_policy_no: string
  legacy_policy_no?: string | null
  policy_id?: number
  product_code: string
  product_name: string
  legal_entity: string
  commencement_date?: string | null
  status_code: string
  status: string
  is_active: boolean
  line_of_business: string
  product_type: string
  roles: string[]
  estimated_death_benefit?: number | null
  sum_of_premium_paid?: number | null
  currency?: string | null
  source?: string | null
}

export interface PolicyMultiplicitySummary {
  total_policies: number
  active_policies: number
  inactive_policies: number
  life_assured_active_count: number
  risk_level: 'NONE' | 'LOW' | 'MODERATE' | 'ELEVATED' | 'HIGH'
  risk_impact_points: number
  rule_status: 'PASS' | 'WARN' | 'FAIL'
  summary: string
}

export interface Profile {
  name: string
  gender: 'M' | 'F'
  dob: string
  age: number
  address: Address
  aadhaar_masked: string
  aadhaar_ref: string
  ekyc_verified: boolean
  ekyc_source: string
  bancs_customer?: BancsCustomerInfo | null
  associated_policies?: AssociatedPolicy[]
  policy_multiplicity?: PolicyMultiplicitySummary | null
}

export interface ScoreItem {
  rule: string
  points: number
  max_points: number
  detail: string
}

export interface Range {
  min: number
  max: number | null
}

export interface ProductOption {
  code: string
  name: string
  insurer: string
  uin: string
  type: string
  category: 'TERM' | 'SAVINGS' | 'HEALTH'
  entry_age: Range
  maturity_age?: Range
  sum_assured: Range
  policy_term?: Range
  premium_modes: string[]
  ppt_options: string[]
  min_instalment_premium?: number
  rider?: string
  addons?: string[]
  highlights: string[]
  _note?: string
  eligible: boolean
  ineligible_reason: string | null
  term_range: { min: number; max: number } | null
  recommended: boolean
  score: number | null
  score_breakdown: ScoreItem[]
}

export interface RecommendationView {
  products: ProductOption[]
  recommended_code: string | null
  confidence: number | null
  reason: string | null
  income_considered: boolean
}

export interface FetchResult extends RecommendationView {
  profile: Profile
}

export interface SuggestResult {
  hlv: { annual_income: number; multiplier: number; max_hlv: number }
  suggested_sum_assured: number
  product_limits: { sum_assured: Range; policy_term: { min: number; max: number } | null }
  recommendation: RecommendationView & { differs_from_selected: boolean }
}

export interface DiseaseGroup {
  system: string
  items: { code: string; name: string }[]
}

export interface OtpSent {
  masked: string
  length: number
  expires_in: number
  resend_after: number
}

export interface IncomeBand {
  code: string
  label: string
  min: number
  max: number | null
  /** What underwriting uses: the lower end of the range. */
  assessed_income: number
}

export interface ModePremium {
  modal_loading_pct: number
  instalments_per_year: number
  instalment_pre_gst: number
  gst_amount: number
  total_instalment: number
  annual_premium_with_gst: number
  renewal_gst_pct?: number
  renewal_gst_amount?: number
  renewal_total_instalment?: number
  renewal_annual_premium_with_gst?: number
}

export interface Premium {
  rate_label: string
  age_band: string
  rate_per_1000_sa: number
  base_premium: number
  rebate_pct: number
  rebate_amount: number
  ppt_factor: number
  ppt_adjustment: number
  medical_loading_pct: number
  medical_loading_amount: number
  net_annual_premium: number
  mode: PremiumMode
  modal_loading_pct: number
  modal_loading_amount: number
  instalments_per_year: number
  instalment_pre_gst: number
  gst_pct: number
  gst_amount: number
  renewal_gst_pct?: number
  renewal_gst_amount?: number
  renewal_total_instalment?: number
  renewal_annual_premium_with_gst?: number
  total_instalment: number
  annual_premium_with_gst: number
  modes: Record<string, ModePremium>
  single_premium: boolean
}

export interface DecisionReason {
  source: string
  decision: DecisionCode
  message: string
}

export interface FinancialCheck {
  check: string
  actual: string | number
  threshold: string
  detail: string
  decision: DecisionCode
  message: string
}

export interface MedicalAssessment {
  emr_total: number
  items: { code: string; name: string; system: string; emr_points: number; decision_hint: string | null }[]
  decision: DecisionCode
  loading_pct: number
  reasons: string[]
}

export interface FinancialAssessment {
  decision: DecisionCode
  hlv: { annual_income: number; multiplier: number; max_hlv: number }
  hlv_ratio: number
  pir: number
  checks: FinancialCheck[]
  suggested_sum_assured: number | null
  flags: string[]
  reasons: string[]
}

export interface Quote {
  quote_id: string
  created_at: string
  run_id: string
  session_id: string
  disclaimer: string
  product: { code: string; name: string; insurer: string; uin: string; type: string; category: string }
  applicant: {
    name: string
    age: number
    gender: string
    dob?: string | null
    aadhaar_masked: string
    state: string
    district: string
    bancs_customer?: BancsCustomerInfo | null
    associated_policies?: AssociatedPolicy[]
    policy_multiplicity?: PolicyMultiplicitySummary | null
  }
  inputs: {
    annual_income: number
    income_band: { code: string; label: string } | null
    smoker: boolean
    sum_assured: number
    policy_term: number
    ppt: string
    ppt_years: number
    mode: string
    existing_premiums: number
    conditions: { code: string; name: string; system: string }[]
  }
  decision: DecisionCode
  decision_label: string
  reasons: DecisionReason[]
  documents: string[]
  suggested_sum_assured: number | null
  premium: Premium | null
  underwriting: { medical: MedicalAssessment; financial: FinancialAssessment }
  assumptions: string[]
  narrative: string | null
  can_proceed: boolean
}

export type AgentEventType = 'PLAN' | 'THINKING' | 'TOOL_CALL' | 'TOOL_RESULT' | 'DECISION' | 'WARNING' | 'DONE'

export interface AgentEvent {
  id: number
  ts: string
  run: string
  agent: string
  type: AgentEventType
  message: string
  data: Record<string, unknown> | null
  step: string | null
  step_status: 'running' | 'done' | 'warning' | null
}

export interface PlanStep {
  id: string
  agent: string
  label: string
  status: string
}
