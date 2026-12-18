import type { AssociatedPolicy, BancsCustomerInfo, PolicyMultiplicitySummary } from '@/types/illustration'

export type { AssociatedPolicy, BancsCustomerInfo, PolicyMultiplicitySummary }

export type StepStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'FAILED'
  | 'REQUIRES_USER_ACTION'

export type StepKey =
  | 'basic_details_consents'
  | 'abha_medical_records'
  | 'income_tax_records'
  | 'detailed_questionnaire'
  | 'risk_assessment'
  | 'underwriting_outcome'

export type ConsentType = 'ITR_ACCESS' | 'ABHA_MEDICAL' | 'UNDERWRITING_PROCESSING'

export type FaultMode =
  | 'none'
  | 'itd_timeout'
  | 'partial_download'
  | 'expired_consent'
  | 'missing_document'
  | 'medical_error'

export type UserRole = 'customer' | 'underwriter' | 'admin'

export interface AuthSession {
  access_token: string
  subject: string
  name: string
  role: UserRole
  environment: string
}

export interface CustomerProfile {
  id: string
  full_name: string
  age: number
  gender: string
  masked_pan: string
  masked_aadhaar: string
  abha_address: string
  status: string
}

export interface JourneyStep {
  id: string
  step_key: StepKey
  step_order: number
  title: string
  status: StepStatus
  progress_percentage: number
  started_at: string | null
  completed_at: string | null
  summary: Record<string, unknown>
  error_message: string | null
}

export interface ConsentRecord {
  id: string
  application_id: string
  consent_type: ConsentType
  scope: string
  purpose: string
  status: string
  is_active: boolean
  granted_at: string | null
  expires_at: string | null
  revoked_at: string | null
  revocation_reason: string | null
  artifact_hash: string
}

export interface DocumentItem {
  id: string
  application_id: string
  document_type: string
  assessment_year: string | null
  file_name: string
  mime_type: string
  size_bytes: number
  download_progress: number
  sha256_checksum: string
  extraction_status: string
  source_provider: string
  status: string
  error_message: string | null
  updated_at: string | null
}

export interface ExtractedFinancialYear {
  id: string
  document_id: string | null
  assessment_year: string
  gross_total_income: number
  taxable_income: number
  total_deductions: number
  filing_status: string
  extraction_confidence: number
  income_sources: Record<string, number>
  deductions_breakdown: Record<string, number>
  financial_disclosures: string[]
  source_reference: string
  anomalies: string[]
}

export interface DerivedMetricDetail {
  key: string
  label: string
  value: number
  formatted_value: string
  unit: string
  formula: string
  inputs: Record<string, unknown>
  calculation_date: string
  rule_version: string
  status: 'OPTIMAL' | 'MODERATE' | 'ELEVATED' | 'ALERT'
  indicative_notice: string
}

export interface FinancialIndicatorsPayload {
  rule_version: string
  calculation_date: string
  metrics: DerivedMetricDetail[]
  flags: Array<{ code: string; severity: string; message: string }>
  summary: {
    verified_annual_income?: number
    income_cagr_pct?: number
    elapsed_annual_intervals?: number
    hlv_multiplier?: number
    indicative_hlv?: number
    requested_sum_assured?: number
    hlv_utilisation_pct?: number
    annual_premium?: number
    pir_pct?: number
    latest_assessment_year?: string
    oldest_assessment_year?: string
    indicative_only?: boolean
  }
}

export interface MedicalSummary {
  id: string
  abha_consent_id: string | null
  provider_name: string
  record_date: string
  summary_text: string
  abha_address?: string
  hip_sources?: string[]
  vitals?: Record<string, string | number>
  lab_panels?: Array<{ test: string; value: string; reference_range: string; status: string; date: string }>
  diagnoses?: Array<{ condition: string; icd10: string; status: string; severity: string }>
  medications?: Array<{ name: string; purpose: string; status: string }>
  hospitalizations?: Array<Record<string, unknown>>
  missing_information?: string[]
  conflicts?: string[]
  risk_flags?: Array<{ code?: string; severity?: string; message?: string }>
}

export interface QuestionnaireQuestion {
  id: string
  section: string
  label: string
  type: 'select' | 'radio' | 'number' | 'textarea'
  required: boolean
  options?: string[]
  min?: number
  placeholder?: string
  help_text?: string
  source?: 'ITR' | 'ABHA_MEDICAL'
}

export interface QuestionnaireData {
  template_version: string
  questions: QuestionnaireQuestion[]
  answers: Record<string, unknown>
  ai_followups: Array<{ id: string; label: string; mandatory: boolean; rationale: string }>
  validation_errors: string[]
  is_complete: boolean
  submitted_at: string | null
}

export interface RiskAssessmentData {
  id: string
  rule_version: string
  overall_risk_tier: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL'
  risk_score: number
  indicators: Array<{ dimension: string; score: number; status: string; detail: string }>
  rule_evaluations: Array<{
    rule_id: string
    dimension: string
    name: string
    status: 'PASS' | 'WARN' | 'FAIL'
    observed: string
    threshold: string
    impact_points: number
  }>
  inconsistencies: Array<{ type: string; severity: string; description: string; sources: string[] }>
  missing_evidence: string[]
  explanation_narrative: string
  evidence_references: string[]
  updated_at: string | null
}

export interface CounterOfferDetails {
  required: boolean
  reason: string
  requested_sum_assured: number
  offered_sum_assured: number
  original_annual_premium: number
  revised_annual_premium: number
  loading_pct: number
  conditions: string[]
}

export interface RecommendationData {
  id: string
  category:
    | 'ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION'
    | 'ADDITIONAL_INFORMATION_REQUIRED'
    | 'REFER_TO_HUMAN_UNDERWRITER'
    | 'OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA'
  ml_decision?: 'STP_ACC' | 'AUTO_LOAD' | 'MAN_REF' | 'AUTO_DEC' | null
  decision_status?: 'APPROVED' | 'APPROVED_WITH_COUNTER_OFFER' | 'DECLINED'
  approved_sum_assured?: number
  approved_annual_premium?: number
  counter_offer?: CounterOfferDetails | null
  confidence_score: number
  uncertainty_notes: string[]
  supporting_evidence: Array<{ source: string; detail: string }>
  unresolved_issues: string[]
  recommended_actions: string[]
  report_summary: string
  requires_human_review: boolean
  status: string
  updated_at: string | null
}

export interface HumanReviewRecord {
  id: string
  reviewer_subject: string
  reviewer_name: string
  reviewer_role: string
  decision: 'APPROVE_FOR_ISSUE' | 'REQUEST_ADDITIONAL_INFO' | 'COUNTER_OFFER' | 'DECLINE'
  rationale: string
  conditions: string[]
  counter_offer_sum_assured: number | null
  decided_at: string | null
}

export interface AgentExecutionRecord {
  execution_id: string
  workflow_id: string
  agent_id: string
  agent_name: string
  step_key: StepKey
  status: string
  progress_percentage: number
  attempt_number: number
  max_retries: number
  started_at: string | null
  completed_at: string | null
  output: Record<string, unknown>
  errors: string[]
  evidence_references: string[]
  correlation_id: string
}

export interface UnderwritingEvent {
  id: string
  sequence_no: number
  event_type: string
  application_id: string
  execution_id: string | null
  agent_name: string
  task: string
  description: string
  status: string
  progress_percentage: number
  message: string
  timestamp: string
  data: Record<string, unknown>
}

export interface UnderwritingApplicationSnapshot {
  environment: string
  synthetic_data_notice: string
  id: string
  application_number: string
  quote_id: string | null
  workflow_id: string
  correlation_id: string
  status: string
  is_paused: boolean
  is_running: boolean
  is_demo: boolean
  simulation_speed: number
  fault_mode: FaultMode
  current_step: StepKey
  product_name: string
  requested_sum_assured: number
  annual_premium: number
  declared_annual_income: number | null
  hlv_multiplier: number
  completed_steps: number
  total_steps: number
  overall_progress_percentage: number
  customer: CustomerProfile
  bancs_customer?: BancsCustomerInfo | null
  associated_policies?: AssociatedPolicy[]
  policy_multiplicity?: PolicyMultiplicitySummary | null
  steps: JourneyStep[]
  consents: ConsentRecord[]
  documents: DocumentItem[]
  financial_summary: {
    years: ExtractedFinancialYear[]
    indicators: FinancialIndicatorsPayload | null
  }
  medical_summary: MedicalSummary | null
  questionnaire: QuestionnaireData | null
  risk_assessment: RiskAssessmentData | null
  recommendation: RecommendationData | null
  human_reviews: HumanReviewRecord[]
  executions: AgentExecutionRecord[]
  events: UnderwritingEvent[]
}
