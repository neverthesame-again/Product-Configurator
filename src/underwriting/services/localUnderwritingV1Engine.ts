/**
 * Browser-side engine for the Agentic AI Life Insurance Underwriting workspace.
 *
 * - Retrieves ABHA Medical & 3-year Income Tax (ITR) records.
 * - Auto-fills the Detailed Questionnaire strictly from verified ITR & ABHA data.
 * - Runs Agentic Risk Assessment automatically with zero manual pause.
 * - Directly issues the final Underwriting Decision (APPROVED by default,
 *   along with a Counter Offer whenever financial or medical thresholds require one)
 *   with zero human underwriter intervention.
 */
import { generateWithVertexLlm } from '@/api/llmClient'
import { buildFallbackBancsPolicies, summarizePolicyMultiplicity } from '@/api/bancsPoliciesFallback'
import {
  buildMLInputFromUnderwritingContext,
  predictUnderwritingGBDT,
  type MLDecisionResult,
} from './gbdtScoringModel'
import type {
  AgentExecutionRecord,
  AuthSession,
  ConsentRecord,
  ConsentType,
  CounterOfferDetails,
  DocumentItem,
  ExtractedFinancialYear,
  FaultMode,
  FinancialIndicatorsPayload,
  HumanReviewRecord,
  JourneyStep,
  MedicalSummary,
  QuestionnaireData,
  QuestionnaireQuestion,
  RecommendationData,
  RiskAssessmentData,
  StepKey,
  UnderwritingApplicationSnapshot,
  UnderwritingEvent,
  UserRole,
} from '../types/underwriting'

export const LOCAL_UW_TOKEN_PREFIX = 'local-uw-demo-token-'

const QUESTIONNAIRE_QUESTIONS: QuestionnaireQuestion[] = [
  {
    id: 'itr_income_source',
    section: 'ITR Financial Verification',
    source: 'ITR',
    label: 'Primary Income Source & Employment Classification',
    type: 'select',
    required: true,
    options: [
      'Salaried - Corporate / IT / Finance',
      'Salaried - Healthcare / Engineering',
      'Self-Employed Professional',
      'Business Owner / Trade',
    ],
    help_text: 'Auto-filled from verified ITR Schedule S / Business & Profession income breakdown.',
  },
  {
    id: 'itr_verified_annual_income',
    section: 'ITR Financial Verification',
    source: 'ITR',
    label: 'Verified Gross Annual Income — Latest Assessment Year (₹)',
    type: 'number',
    required: true,
    min: 0,
    placeholder: '0',
    help_text: 'Auto-filled directly from AY 2025–26 e-Verified ITR Gross Total Income.',
  },
  {
    id: 'itr_filing_continuity',
    section: 'ITR Financial Verification',
    source: 'ITR',
    label: '3-Year Continuous ITR e-Verification Status',
    type: 'radio',
    required: true,
    options: ['Verified (3 Consecutive AYs)', 'Partial (< 3 AYs)'],
    help_text: 'Auto-filled from Income Tax Department 3-year filing history.',
  },
  {
    id: 'itr_existing_life_deduction',
    section: 'ITR Financial Verification',
    source: 'ITR',
    label: 'Existing Section 80C / Life Insurance Deduction Claimed in ITR (₹)',
    type: 'number',
    required: true,
    min: 0,
    placeholder: '0',
    help_text: 'Auto-filled from Chapter VI-A Section 80C deduction schedule in latest ITR.',
  },
  {
    id: 'abha_hospitalization_5y',
    section: 'ABHA Medical Records',
    source: 'ABHA_MEDICAL',
    label: 'Hospitalization or Surgery Recorded in Last 5 Years',
    type: 'radio',
    required: true,
    options: ['No', 'Yes'],
    help_text: 'Auto-filled from ABDM / ABHA linked hospital discharge summaries.',
  },
  {
    id: 'abha_chronic_conditions',
    section: 'ABHA Medical Records',
    source: 'ABHA_MEDICAL',
    label: 'Diagnosed Chronic or Metabolic Conditions (ICD-10)',
    type: 'select',
    required: true,
    options: [
      'None',
      'Mild / Lifestyle Managed (Controlled)',
      'Moderate Chronic Condition',
      'Severe / Uncontrolled Condition',
    ],
    help_text: 'Auto-filled from ABHA FHIR clinical diagnoses and ICD-10 coding.',
  },
  {
    id: 'abha_ongoing_medications',
    section: 'ABHA Medical Records',
    source: 'ABHA_MEDICAL',
    label: 'Active Prescription Medications in ABHA Records',
    type: 'radio',
    required: true,
    options: [
      'None / Preventive Supplements Only',
      'Maintenance Prescription Active',
      'Multi-Drug Therapy',
    ],
    help_text: 'Auto-filled from ABHA OPD and active prescription history.',
  },
  {
    id: 'abha_vitals_lab_status',
    section: 'ABHA Medical Records',
    source: 'ABHA_MEDICAL',
    label: 'Latest Vitals, ECG & Metabolic Lab Panel Status (HbA1c / BP / Lipids)',
    type: 'select',
    required: true,
    options: [
      'Normal Across All Panels',
      'Normal Vitals · Borderline Lipid Panel',
      'Elevated / Abnormal Lab Markers',
    ],
    help_text: 'Auto-filled from ABHA Diagnostic Lab Panels & Preventive Vitals / ECG bundle.',
  },
]

interface AppRuntime {
  snapshot: UnderwritingApplicationSnapshot
  seq: number
  runToken: number
  listeners: Set<(ev: UnderwritingEvent) => void>
}

const apps = new Map<string, AppRuntime>()
const quoteToAppId = new Map<string, string>()
const consentToAppId = new Map<string, string>()
const execToAppId = new Map<string, string>()

let currentSession: AuthSession = {
  access_token: `${LOCAL_UW_TOKEN_PREFIX}customer`,
  subject: 'demo-customer-001',
  name: 'Aarav Mehta (Applicant)',
  role: 'customer',
  environment: 'LIVE',
}

function nowIso(): string {
  return new Date().toISOString()
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`
}

function hlvMultiplierForAge(age: number): number {
  if (age <= 45) return 25
  if (age <= 55) return 15
  if (age <= 65) return 10
  return 5
}

function makeInitialSteps(): JourneyStep[] {
  const ts = nowIso()
  return [
    {
      id: uid('step'),
      step_key: 'basic_details_consents',
      step_order: 1,
      title: 'Basic Details & Consents',
      status: 'COMPLETED',
      progress_percentage: 100,
      started_at: ts,
      completed_at: ts,
      summary: { consents_verified: 3 },
      error_message: null,
    },
    {
      id: uid('step'),
      step_key: 'abha_medical_records',
      step_order: 2,
      title: 'ABHA Medical Records',
      status: 'NOT_STARTED',
      progress_percentage: 0,
      started_at: null,
      completed_at: null,
      summary: {},
      error_message: null,
    },
    {
      id: uid('step'),
      step_key: 'income_tax_records',
      step_order: 3,
      title: 'Income Tax Records',
      status: 'NOT_STARTED',
      progress_percentage: 0,
      started_at: null,
      completed_at: null,
      summary: {},
      error_message: null,
    },
    {
      id: uid('step'),
      step_key: 'detailed_questionnaire',
      step_order: 4,
      title: 'Detailed Questionnaire (Auto-Filled)',
      status: 'NOT_STARTED',
      progress_percentage: 0,
      started_at: null,
      completed_at: null,
      summary: {},
      error_message: null,
    },
    {
      id: uid('step'),
      step_key: 'risk_assessment',
      step_order: 5,
      title: 'Risk Assessment (Agentic)',
      status: 'NOT_STARTED',
      progress_percentage: 0,
      started_at: null,
      completed_at: null,
      summary: {},
      error_message: null,
    },
    {
      id: uid('step'),
      step_key: 'underwriting_outcome',
      step_order: 6,
      title: 'Underwriting Decision',
      status: 'NOT_STARTED',
      progress_percentage: 0,
      started_at: null,
      completed_at: null,
      summary: {},
      error_message: null,
    },
  ]
}

function makeDefaultConsents(appId: string): ConsentRecord[] {
  const granted = nowIso()
  const expires = new Date(Date.now() + 30 * 86_400_000).toISOString()
  const items: Array<{ type: ConsentType; scope: string; purpose: string }> = [
    {
      type: 'ABHA_MEDICAL',
      scope: 'ABDM FHIR Diagnostic Lab Panels, Vitals, OPD & Clinical Summaries',
      purpose: 'Automated medical risk verification & questionnaire auto-fill',
    },
    {
      type: 'ITR_ACCESS',
      scope: 'ITD e-Verify Income Tax Returns (AY 2023-24, AY 2024-25, AY 2025-26)',
      purpose: 'Financial verification, questionnaire auto-fill, HLV & PIR calculation',
    },
    {
      type: 'UNDERWRITING_PROCESSING',
      scope: 'Straight-Through Multi-Agent Underwriting & Instant Policy Decision',
      purpose: 'Automated approval and counter-offer evaluation without manual delay',
    },
  ]
  return items.map((item) => {
    const id = uid('consent')
    consentToAppId.set(id, appId)
    return {
      id,
      application_id: appId,
      consent_type: item.type,
      scope: item.scope,
      purpose: item.purpose,
      status: 'GRANTED',
      is_active: true,
      granted_at: granted,
      expires_at: expires,
      revoked_at: null,
      revocation_reason: null,
      artifact_hash: `sha256:${Math.random().toString(16).slice(2, 18)}${Math.random().toString(16).slice(2, 18)}`,
    }
  })
}

function cloneSnapshot(s: UnderwritingApplicationSnapshot): UnderwritingApplicationSnapshot {
  return JSON.parse(JSON.stringify(s)) as UnderwritingApplicationSnapshot
}

function recomputeProgress(rt: AppRuntime) {
  const snap = rt.snapshot
  const completed = snap.steps.filter((s) => s.status === 'COMPLETED').length
  snap.completed_steps = completed
  snap.total_steps = snap.steps.length
  const totalPct = snap.steps.reduce((acc, s) => acc + s.progress_percentage, 0)
  snap.overall_progress_percentage = Math.round(totalPct / snap.steps.length)
}

function setStep(rt: AppRuntime, key: StepKey, patch: Partial<JourneyStep>) {
  const step = rt.snapshot.steps.find((s) => s.step_key === key)
  if (!step) return
  Object.assign(step, patch)
  recomputeProgress(rt)
}

function emit(
  rt: AppRuntime,
  partial: {
    event_type: string
    agent_name: string
    task: string
    description: string
    status: string
    progress_percentage: number
    message: string
    execution_id?: string | null
    data?: Record<string, unknown>
  },
): UnderwritingEvent {
  rt.seq += 1
  const ev: UnderwritingEvent = {
    id: uid('evt'),
    sequence_no: rt.seq,
    event_type: partial.event_type,
    application_id: rt.snapshot.id,
    execution_id: partial.execution_id ?? null,
    agent_name: partial.agent_name,
    task: partial.task,
    description: partial.description,
    status: partial.status,
    progress_percentage: partial.progress_percentage,
    message: partial.message,
    timestamp: nowIso(),
    data: partial.data ?? {},
  }
  rt.snapshot.events.push(ev)
  if (rt.snapshot.events.length > 200) {
    rt.snapshot.events = rt.snapshot.events.slice(-200)
  }
  for (const fn of rt.listeners) {
    try {
      fn(ev)
    } catch {
      // ignore subscriber errors
    }
  }
  return ev
}

function startExecution(rt: AppRuntime, agentId: string, agentName: string, stepKey: StepKey): AgentExecutionRecord {
  const rec: AgentExecutionRecord = {
    execution_id: uid('exec'),
    workflow_id: rt.snapshot.workflow_id,
    agent_id: agentId,
    agent_name: agentName,
    step_key: stepKey,
    status: 'IN_PROGRESS',
    progress_percentage: 10,
    attempt_number: 1,
    max_retries: 3,
    started_at: nowIso(),
    completed_at: null,
    output: {},
    errors: [],
    evidence_references: [],
    correlation_id: rt.snapshot.correlation_id,
  }
  rt.snapshot.executions.push(rec)
  execToAppId.set(rec.execution_id, rt.snapshot.id)
  return rec
}

async function waitStep(rt: AppRuntime, token: number, baseMs: number): Promise<boolean> {
  const speed = Math.max(0.5, rt.snapshot.simulation_speed || 1.0)
  const duration = Math.max(180, Math.round(baseMs / speed))
  let elapsed = 0
  while (elapsed < duration) {
    if (rt.runToken !== token) return false
    if (!rt.snapshot.is_paused) {
      elapsed += 120
    }
    await new Promise((r) => window.setTimeout(r, 120))
  }
  return rt.runToken === token
}

function buildFinancialYears(declaredIncome: number | null): {
  docs: DocumentItem[]
  years: ExtractedFinancialYear[]
} {
  const latestGross = declaredIncome && declaredIncome >= 300_000 ? Math.round(declaredIncome) : 1_800_000
  const midGross = Math.round(latestGross * 0.917)
  const oldGross = Math.round(latestGross * 0.878)

  const defs = [
    { ay: 'AY 2025–26', file: 'ITR-1_AY2025-26_Verified.pdf', gross: latestGross, ded: Math.round(latestGross * 0.1), size: 284_120 },
    { ay: 'AY 2024–25', file: 'ITR-1_AY2024-25_Verified.pdf', gross: midGross, ded: Math.round(midGross * 0.1), size: 261_890 },
    { ay: 'AY 2023–24', file: 'ITR-1_AY2023-24_Verified.pdf', gross: oldGross, ded: Math.round(oldGross * 0.1), size: 248_430 },
  ]

  const docs: DocumentItem[] = defs.map((d) => ({
    id: uid('doc'),
    application_id: '',
    document_type: 'ITR_PDF',
    assessment_year: d.ay,
    file_name: d.file,
    mime_type: 'application/pdf',
    size_bytes: d.size,
    download_progress: 0,
    sha256_checksum: `sha256:${Math.random().toString(16).slice(2, 18)}`,
    extraction_status: 'PENDING',
    source_provider: 'Income Tax Department (e-Verify)',
    status: 'PENDING',
    error_message: null,
    updated_at: nowIso(),
  }))

  const years: ExtractedFinancialYear[] = defs.map((d, i) => ({
    id: uid('fin'),
    document_id: docs[i].id,
    assessment_year: d.ay,
    gross_total_income: d.gross,
    taxable_income: d.gross - d.ded,
    total_deductions: d.ded,
    filing_status: 'Filed & e-Verified',
    extraction_confidence: 0.98,
    income_sources: {
      salary_income: Math.round(d.gross * 0.92),
      interest_and_other_income: Math.round(d.gross * 0.08),
    },
    deductions_breakdown: {
      section_80c: Math.min(150_000, Math.round(d.ded * 0.75)),
      section_80d: Math.min(50_000, Math.round(d.ded * 0.25)),
    },
    financial_disclosures: [
      'Form 26AS TDS reconciled with ITR schedule',
      'No pending tax demand on ITD portal',
    ],
    source_reference: `${d.file}#page=1`,
    anomalies: [],
  }))

  return { docs, years }
}

function buildIndicators(snap: UnderwritingApplicationSnapshot, years: ExtractedFinancialYear[]): FinancialIndicatorsPayload {
  const latest = years[0]
  const oldest = years[years.length - 1]
  const intervals = Math.max(1, years.length - 1)
  const cagr =
    oldest && oldest.gross_total_income > 0
      ? Number(((Math.pow(latest.gross_total_income / oldest.gross_total_income, 1 / intervals) - 1) * 100).toFixed(2))
      : 0
  const verifiedIncome = latest.gross_total_income
  const mult = snap.hlv_multiplier || hlvMultiplierForAge(snap.customer.age)
  const hlv = verifiedIncome * mult
  const hlvUtil = Number(((snap.requested_sum_assured / Math.max(1, hlv)) * 100).toFixed(2))
  const pir = Number(((snap.annual_premium / Math.max(1, verifiedIncome)) * 100).toFixed(2))
  const calcDate = todayIso()

  const flags: Array<{ code: string; severity: string; message: string }> = []
  if (hlvUtil > 100) {
    flags.push({
      code: 'HLV_EXCEEDED',
      severity: 'HIGH',
      message: `Requested cover (${formatInr(snap.requested_sum_assured)}) exceeds indicative HLV (${formatInr(hlv)}).`,
    })
  } else if (hlvUtil > 75) {
    flags.push({
      code: 'HLV_ELEVATED',
      severity: 'MODERATE',
      message: `HLV utilisation is ${hlvUtil}% (above 75% optimal threshold).`,
    })
  }
  if (pir > 20) {
    flags.push({
      code: 'PIR_HIGH',
      severity: 'HIGH',
      message: `Premium-to-Income Ratio (${pir}%) exceeds 20% automated affordability limit.`,
    })
  } else if (pir > 15) {
    flags.push({
      code: 'PIR_MODERATE',
      severity: 'MODERATE',
      message: `Premium-to-Income Ratio (${pir}%) is above 15% optimal threshold.`,
    })
  }

  return {
    rule_version: 'uw-fin-v1.0.0',
    calculation_date: calcDate,
    flags,
    summary: {
      verified_annual_income: verifiedIncome,
      income_cagr_pct: cagr,
      elapsed_annual_intervals: intervals,
      hlv_multiplier: mult,
      indicative_hlv: hlv,
      requested_sum_assured: snap.requested_sum_assured,
      hlv_utilisation_pct: hlvUtil,
      annual_premium: snap.annual_premium,
      pir_pct: pir,
      latest_assessment_year: latest.assessment_year,
      oldest_assessment_year: oldest.assessment_year,
      indicative_only: true,
    },
    metrics: [
      {
        key: 'income_cagr',
        label: 'Income Trend (3-Year CAGR)',
        value: cagr,
        formatted_value: `${cagr >= 0 ? '+' : ''}${cagr.toFixed(2)}%`,
        unit: '% p.a.',
        formula: '((Latest Income / Oldest Income) ^ (1 / Elapsed Annual Intervals)) - 1',
        inputs: {
          latest_income: latest.gross_total_income,
          oldest_income: oldest.gross_total_income,
          elapsed_annual_intervals: intervals,
        },
        calculation_date: calcDate,
        rule_version: 'uw-fin-v1.0.0',
        status: cagr >= 3 ? 'OPTIMAL' : cagr >= 0 ? 'MODERATE' : 'ELEVATED',
        indicative_notice: 'Derived from consent-verified ITR filings.',
      },
      {
        key: 'indicative_hlv',
        label: 'Indicative Human Life Value (HLV)',
        value: hlv,
        formatted_value: formatInr(hlv),
        unit: 'INR',
        formula: 'Verified Annual Income × HLV Multiplier (Age-Band Factor)',
        inputs: {
          verified_annual_income: verifiedIncome,
          applicant_age: snap.customer.age,
          hlv_multiplier: mult,
        },
        calculation_date: calcDate,
        rule_version: 'uw-fin-v1.0.0',
        status: 'OPTIMAL',
        indicative_notice: 'Used for automated coverage eligibility & counter-offer sizing.',
      },
      {
        key: 'hlv_utilisation',
        label: 'HLV Coverage Utilisation',
        value: hlvUtil,
        formatted_value: `${hlvUtil.toFixed(2)}%`,
        unit: '%',
        formula: '(Requested Sum Assured / Indicative HLV) × 100',
        inputs: {
          requested_sum_assured: snap.requested_sum_assured,
          indicative_hlv: hlv,
        },
        calculation_date: calcDate,
        rule_version: 'uw-fin-v1.0.0',
        status: hlvUtil <= 75 ? 'OPTIMAL' : hlvUtil <= 100 ? 'MODERATE' : 'ALERT',
        indicative_notice: 'Optimal ≤ 75%, Elevated 75–100%, Counter-Offer > 100%.',
      },
      {
        key: 'pir',
        label: 'Premium-to-Income Ratio (PIR)',
        value: pir,
        formatted_value: `${pir.toFixed(2)}%`,
        unit: '%',
        formula: '(Annualised Premium / Verified Annual Income) × 100',
        inputs: {
          annual_premium: snap.annual_premium,
          verified_annual_income: verifiedIncome,
        },
        calculation_date: calcDate,
        rule_version: 'uw-fin-v1.0.0',
        status: pir <= 15 ? 'OPTIMAL' : pir <= 20 ? 'MODERATE' : 'ALERT',
        indicative_notice: 'Optimal ≤ 15%, Moderate 15–20%, Counter-Offer > 20%.',
      },
    ],
  }
}

function buildMedicalSummary(snap: UnderwritingApplicationSnapshot): MedicalSummary {
  const abhaConsent = snap.consents.find((c) => c.consent_type === 'ABHA_MEDICAL')
  return {
    id: uid('med'),
    abha_consent_id: abhaConsent?.id ?? null,
    provider_name: 'ABDM Health Information Exchange (Apex Diagnostics & City Preventive Clinic)',
    record_date: todayIso(),
    summary_text: `Clinical records retrieved via ABHA (${snap.customer.abha_address}) indicate stable metabolic and cardiovascular health with mild borderline LDL cholesterol managed through diet and routine preventive screening.`,
    abha_address: snap.customer.abha_address,
    hip_sources: ['Apex Diagnostics Lab (NABL)', 'City Preventive Health Clinic'],
    vitals: {
      'Blood Pressure': '122 / 78 mmHg',
      'BMI': '24.1 kg/m²',
      'Resting Heart Rate': '70 bpm',
      'ECG Interpretation': 'Normal Sinus Rhythm',
    },
    lab_panels: [
      { test: 'HbA1c', value: '5.4%', reference_range: '4.0 – 5.6%', status: 'NORMAL', date: todayIso() },
      { test: 'Fasting Blood Glucose', value: '92 mg/dL', reference_range: '70 – 99 mg/dL', status: 'NORMAL', date: todayIso() },
      { test: 'LDL Cholesterol', value: '134 mg/dL', reference_range: '< 130 mg/dL', status: 'BORDERLINE', date: todayIso() },
      { test: 'Serum Creatinine', value: '0.88 mg/dL', reference_range: '0.7 – 1.2 mg/dL', status: 'NORMAL', date: todayIso() },
    ],
    diagnoses: [
      {
        condition: 'Mild Borderline Hyperlipidemia (Lifestyle Managed)',
        icd10: 'E78.5',
        status: 'CONTROLLED',
        severity: 'LOW',
      },
    ],
    medications: [
      { name: 'Vitamin D3 60,000 IU (Weekly Supplement)', purpose: 'Preventive supplementation', status: 'ACTIVE' },
    ],
    hospitalizations: [],
    missing_information: [],
    conflicts: [],
    risk_flags: [
      {
        code: 'LIPID_BORDERLINE',
        severity: 'LOW',
        message: 'LDL Cholesterol slightly above 130 mg/dL reference threshold; no statin therapy required.',
      },
    ],
  }
}

/**
 * Auto-fills every questionnaire field directly from the extracted ITR and ABHA Medical records.
 */
function buildAutoFilledQuestionnaire(snap: UnderwritingApplicationSnapshot): QuestionnaireData {
  const years = snap.financial_summary.years
  const latestItr = years[0]
  const med = snap.medical_summary

  const salaryShare = latestItr?.income_sources?.salary_income ?? 0
  const itrIncomeSource =
    salaryShare > 0 ? 'Salaried - Corporate / IT / Finance' : 'Self-Employed Professional'
  const itrVerifiedIncome =
    latestItr?.gross_total_income ?? snap.declared_annual_income ?? 1_800_000
  const itrFilingContinuity =
    years.length >= 3 ? 'Verified (3 Consecutive AYs)' : 'Partial (< 3 AYs)'
  const itrSec80c = latestItr?.deductions_breakdown?.section_80c ?? 135_000

  const hasHospitalization = (med?.hospitalizations?.length ?? 0) > 0
  const diagnoses = med?.diagnoses ?? []
  const abhaChronic =
    diagnoses.length === 0
      ? 'None'
      : diagnoses.some((d) => d.severity === 'HIGH')
        ? 'Severe / Uncontrolled Condition'
        : diagnoses.some((d) => d.severity === 'MODERATE')
          ? 'Moderate Chronic Condition'
          : 'Mild / Lifestyle Managed (Controlled)'

  const meds = med?.medications ?? []
  const nonSupplementMeds = meds.filter((m) => !m.name.toLowerCase().includes('vitamin') && !m.name.toLowerCase().includes('supplement'))
  const abhaMeds =
    nonSupplementMeds.length === 0
      ? 'None / Preventive Supplements Only'
      : nonSupplementMeds.length === 1
        ? 'Maintenance Prescription Active'
        : 'Multi-Drug Therapy'

  const labs = med?.lab_panels ?? []
  const hasAbnormalLab = labs.some((l) => l.status === 'HIGH' || l.status === 'ABNORMAL')
  const hasBorderlineLab = labs.some((l) => l.status === 'BORDERLINE')
  const abhaVitalsStatus = hasAbnormalLab
    ? 'Elevated / Abnormal Lab Markers'
    : hasBorderlineLab
      ? 'Normal Vitals · Borderline Lipid Panel'
      : 'Normal Across All Panels'

  const autoAnswers: Record<string, unknown> = {
    itr_income_source: itrIncomeSource,
    itr_verified_annual_income: itrVerifiedIncome,
    itr_filing_continuity: itrFilingContinuity,
    itr_existing_life_deduction: itrSec80c,
    abha_hospitalization_5y: hasHospitalization ? 'Yes' : 'No',
    abha_chronic_conditions: abhaChronic,
    abha_ongoing_medications: abhaMeds,
    abha_vitals_lab_status: abhaVitalsStatus,
  }

  return {
    template_version: 'uw-q-v2.0.0',
    questions: QUESTIONNAIRE_QUESTIONS,
    answers: autoAnswers,
    ai_followups: [],
    validation_errors: [],
    is_complete: true,
    submitted_at: nowIso(),
  }
}

function computeRiskAndRecommendation(
  snap: UnderwritingApplicationSnapshot,
  answers: Record<string, unknown>,
): { risk: RiskAssessmentData; rec: RecommendationData; ml: MLDecisionResult } {
  const ind = snap.financial_summary.indicators?.summary
  const answeredIncome = Number(answers.itr_verified_annual_income)
  const verifiedIncome =
    Number.isFinite(answeredIncome) && answeredIncome > 0
      ? answeredIncome
      : (ind?.verified_annual_income ?? snap.declared_annual_income ?? 1_800_000)

  const mult = snap.hlv_multiplier || hlvMultiplierForAge(snap.customer.age)
  const indicativeHlv = verifiedIncome * mult
  const hlvUtil = Number(((snap.requested_sum_assured / Math.max(1, indicativeHlv)) * 100).toFixed(2))
  const pir = Number(((snap.annual_premium / Math.max(1, verifiedIncome)) * 100).toFixed(2))

  let score = 12
  const rules: RiskAssessmentData['rule_evaluations'] = []
  const inconsistencies: RiskAssessmentData['inconsistencies'] = []

  // Rule 1: HLV
  const hlvStatus = hlvUtil <= 75 ? 'PASS' : hlvUtil <= 100 ? 'WARN' : 'FAIL'
  const hlvImpact = hlvStatus === 'PASS' ? 4 : hlvStatus === 'WARN' ? 12 : 28
  score += hlvImpact
  rules.push({
    rule_id: 'FIN-HLV-01',
    dimension: 'Financial (ITR)',
    name: 'Human Life Value (HLV) Coverage Limit',
    status: hlvStatus,
    observed: `${hlvUtil.toFixed(1)}% of indicative HLV (${formatInr(indicativeHlv)})`,
    threshold: '≤ 75% Optimal · ≤ 100% Standard Max',
    impact_points: hlvImpact,
  })

  // Rule 2: PIR
  const pirStatus = pir <= 15 ? 'PASS' : pir <= 20 ? 'WARN' : 'FAIL'
  const pirImpact = pirStatus === 'PASS' ? 3 : pirStatus === 'WARN' ? 10 : 22
  score += pirImpact
  rules.push({
    rule_id: 'FIN-PIR-02',
    dimension: 'Financial (ITR)',
    name: 'Premium-to-Income Ratio (PIR)',
    status: pirStatus,
    observed: `${pir.toFixed(2)}%`,
    threshold: '≤ 15% Optimal · ≤ 20% Standard Max',
    impact_points: pirImpact,
  })

  // Rule 3: ITR Filing Continuity
  const filing = String(answers.itr_filing_continuity ?? 'Verified (3 Consecutive AYs)')
  const filingStatus = filing.startsWith('Verified') ? 'PASS' : 'WARN'
  const filingImpact = filingStatus === 'PASS' ? 2 : 10
  score += filingImpact
  rules.push({
    rule_id: 'FIN-ITR-03',
    dimension: 'Financial (ITR)',
    name: '3-Year Continuous ITR e-Verification',
    status: filingStatus,
    observed: filing,
    threshold: '3 consecutive verified assessment years',
    impact_points: filingImpact,
  })

  // Rule 4: ABHA Chronic & Lab Status
  const chronic = String(answers.abha_chronic_conditions ?? 'Mild / Lifestyle Managed (Controlled)')
  const labsStatusText = String(answers.abha_vitals_lab_status ?? 'Normal Vitals · Borderline Lipid Panel')
  const severeMed = chronic.includes('Severe') || labsStatusText.includes('Elevated')
  const moderateMed = chronic.includes('Moderate')
  const medRuleStatus = severeMed ? 'FAIL' : moderateMed ? 'WARN' : 'PASS'
  const medImpact = medRuleStatus === 'PASS' ? 5 : medRuleStatus === 'WARN' ? 16 : 28
  score += medImpact
  rules.push({
    rule_id: 'MED-ABHA-01',
    dimension: 'Medical (ABHA)',
    name: 'ABHA Clinical Diagnosis & Lab Panel Screening',
    status: medRuleStatus,
    observed: `${chronic} · ${labsStatusText}`,
    threshold: 'Controlled/normal vitals & metabolic markers',
    impact_points: medImpact,
  })

  // Rule 5: Hospitalization & Medications
  const hosp = String(answers.abha_hospitalization_5y ?? 'No')
  const medsText = String(answers.abha_ongoing_medications ?? 'None / Preventive Supplements Only')
  const histStatus = hosp === 'Yes' || medsText === 'Multi-Drug Therapy' ? 'FAIL' : medsText === 'Maintenance Prescription Active' ? 'WARN' : 'PASS'
  const histImpact = histStatus === 'PASS' ? 2 : histStatus === 'WARN' ? 10 : 20
  score += histImpact
  rules.push({
    rule_id: 'MED-HIST-02',
    dimension: 'Medical (ABHA)',
    name: 'Hospitalisation & Prescription Therapy Check',
    status: histStatus,
    observed: `5Y Hospitalisation: ${hosp} · Medication: ${medsText}`,
    threshold: 'No recent major hospitalisation or multi-drug therapy',
    impact_points: histImpact,
  })

  // Rule 6: TCS BaNCS Existing Associated Policies (Policy Multiplicity Risk)
  const bancsPolicies = snap.associated_policies ?? []
  const polSummary = summarizePolicyMultiplicity(bancsPolicies)
  const polImpact = polSummary.risk_impact_points
  const polDimScore =
    polSummary.active_policies >= 4
      ? 25
      : polSummary.active_policies === 3
        ? 50
        : polSummary.active_policies === 2
          ? 70
          : polSummary.active_policies === 1
            ? 90
            : 100
  score += polImpact
  rules.push({
    rule_id: 'POL-BANCS-01',
    dimension: 'Policy Multiplicity (BaNCS)',
    name: 'Existing BaNCS Associated Policies Check',
    status: polSummary.rule_status,
    observed: `${polSummary.active_policies} active / ${polSummary.total_policies} total BaNCS policy(ies)`,
    threshold: '≤ 1 active standard · ≥ 2 increases risk',
    impact_points: polImpact,
  })

  score = Math.min(98, Math.max(8, score))
  const tier: RiskAssessmentData['overall_risk_tier'] =
    score <= 30 ? 'LOW' : score <= 60 ? 'MODERATE' : score <= 85 ? 'HIGH' : 'CRITICAL'

  // Run Gradient-Boosted Decision Tree (GBDT) underwriting classification model (uw-gbdt-v1.0.0)
  const mlInput = buildMLInputFromUnderwritingContext({
    age: snap.customer.age,
    gender: snap.customer.gender,
    requestedSumAssured: snap.requested_sum_assured,
    verifiedAnnualIncome: verifiedIncome,
    medicalSummary: snap.medical_summary,
    questionnaireAnswers: answers,
    panVerified: Boolean(snap.customer.masked_pan && snap.customer.status !== 'UNVERIFIED'),
  })
  const ml = predictUnderwritingGBDT(mlInput)

  const mlStatus: 'PASS' | 'WARN' | 'FAIL' =
    ml.decision === 'STP_ACC' ? 'PASS' : ml.decision === 'AUTO_DEC' ? 'FAIL' : 'WARN'
  const mlImpact = ml.decision === 'STP_ACC' ? 0 : ml.decision === 'AUTO_LOAD' ? 10 : ml.decision === 'MAN_REF' ? 18 : 35
  const mlObserved =
    `${ml.decision} (${(ml.confidence * 100).toFixed(1)}% conf` +
    (ml.predicted_extra_mortality_pct > 0 ? `, +${ml.predicted_extra_mortality_pct}% EM` : '') +
    (ml.predicted_flat_extra_per_mille > 0 ? `, ${ml.predicted_flat_extra_per_mille.toFixed(1)}‰ flat` : '') +
    ')'

  rules.push({
    rule_id: 'ML-GBDT-01',
    dimension: 'ML Decision Classifier',
    name: `GBDT Underwriting Decision (${ml.model_version})`,
    status: mlStatus,
    observed: mlObserved,
    threshold: 'STP_ACC / AUTO_LOAD within risk appetite',
    impact_points: mlImpact,
  })

  const risk: RiskAssessmentData = {
    id: uid('risk'),
    rule_version: 'uw-fin-v1.0.0',
    overall_risk_tier: tier,
    risk_score: score,
    indicators: [
      {
        dimension: 'Financial Adequacy (ITR)',
        score: Math.min(100, hlvImpact + pirImpact + filingImpact + 10),
        status: hlvStatus === 'FAIL' || pirStatus === 'FAIL' ? 'ELEVATED' : 'OPTIMAL',
        detail: `Verified income ${formatInr(verifiedIncome)}, HLV utilisation ${hlvUtil.toFixed(1)}%, PIR ${pir.toFixed(2)}%.`,
      },
      {
        dimension: 'Clinical & Lab Profile (ABHA)',
        score: Math.min(100, medImpact + histImpact + 8),
        status: medRuleStatus === 'PASS' && histStatus === 'PASS' ? 'OPTIMAL' : medRuleStatus === 'FAIL' ? 'ELEVATED' : 'MODERATE',
        detail: `${chronic} · ${labsStatusText} · 5Y Hospitalisation: ${hosp}.`,
      },
      {
        dimension: 'ML Underwriting Classifier (GBDT)',
        score: ml.ml_score,
        status: ml.decision === 'STP_ACC' ? 'STRONG' : ml.decision === 'AUTO_DEC' ? 'ALERT' : 'REVIEW',
        detail:
          `${ml.decision_label} (${(ml.confidence * 100).toFixed(1)}% confidence` +
          (ml.predicted_extra_mortality_pct > 0 ? `, +${ml.predicted_extra_mortality_pct}% EM` : '') +
          ')',
      },
      {
        dimension: 'Auto-Filled Data Integrity',
        score: 8,
        status: 'OPTIMAL',
        detail: 'All 8 underwriting fields auto-populated directly from verified ITD & ABHA sources.',
      },
      {
        dimension: 'Existing BaNCS Policies',
        score: polDimScore,
        status: polSummary.rule_status === 'PASS' ? 'STRONG' : polSummary.rule_status === 'FAIL' ? 'ALERT' : 'REVIEW',
        detail: `${polSummary.active_policies} active / ${polSummary.total_policies} total BaNCS policy(ies) (+${polImpact} multiplicity risk pts).`,
      },
      {
        dimension: 'DPDP Consent Verification',
        score: 10,
        status: 'OPTIMAL',
        detail: 'All 3 DPDP consents active with cryptographic SHA-256 artifact hashes.',
      },
    ],
    rule_evaluations: rules,
    inconsistencies,
    missing_evidence: [],
    explanation_narrative:
      ml.decision === 'AUTO_DEC'
        ? `Composite risk score is ${score}/100 (${tier}) · GBDT Classifier: ${ml.decision} (${(ml.confidence * 100).toFixed(1)}% confidence). ${ml.rationale}`
        : tier === 'LOW' && ml.decision === 'STP_ACC'
          ? `Composite risk score is ${score}/100 (LOW) · GBDT Classifier: ${ml.decision} (ML score ${ml.ml_score}/100). Verified ITR income (${formatInr(verifiedIncome)}), HLV utilisation (${hlvUtil.toFixed(1)}%), PIR (${pir.toFixed(2)}%), and ABHA clinical panels satisfy straight-through approval rules.`
          : `Composite risk score is ${score}/100 (${tier}) · GBDT Classifier: ${ml.decision} (ML score ${ml.ml_score}/100). Automated underwriting evaluated ITR, ABHA & GBDT risk bounds and computed adjusted counter-offer terms where needed.`,
    evidence_references: [
      `ml_model:${ml.model_version}/${ml.decision}(${ml.confidence.toFixed(2)})`,
      `bancs_policies:${polSummary.total_policies}_associated(${polSummary.active_policies}_active)`,
      'ITD e-Verify 3-Year ITR Bundle (AY 2023-24 to AY 2025-26)',
      'ABDM FHIR Diagnostic & Vitals Summary',
      'Auto-Filled Underwriting Questionnaire (uw-q-v2.0.0)',
    ],
    updated_at: nowIso(),
  }

  // Combine deterministic rules + GBDT ML classification into straight-through outcome
  const isDeclined = tier === 'CRITICAL' || ml.decision === 'AUTO_DEC'
  const needsCoverReduction = hlvUtil > 100 || pir > 20 || ml.decision === 'MAN_REF'
  const baseMedLoading = severeMed || hosp === 'Yes' ? 25 : moderateMed || medsText === 'Maintenance Prescription Active' ? 15 : 0
  const medicalLoadingPct = Math.max(baseMedLoading, ml.predicted_extra_mortality_pct)
  const needsCounterOffer = !isDeclined && (needsCoverReduction || medicalLoadingPct > 0 || ml.decision === 'AUTO_LOAD')

  let offeredSumAssured = snap.requested_sum_assured
  if (hlvUtil > 100) {
    offeredSumAssured = Math.max(500_000, Math.floor(indicativeHlv / 100_000) * 100_000)
  }
  if (pir > 20 && snap.annual_premium > 0) {
    const maxAffordablePrem = verifiedIncome * 0.15
    const scaledSa = Math.floor((snap.requested_sum_assured * (maxAffordablePrem / snap.annual_premium)) / 100_000) * 100_000
    offeredSumAssured = Math.max(500_000, Math.min(offeredSumAssured, scaledSa))
  }

  const ratio = offeredSumAssured / Math.max(1, snap.requested_sum_assured)
  const revisedAnnualPremium = Math.round(snap.annual_premium * ratio * (1 + medicalLoadingPct / 100))

  const counterOfferReasons: string[] = []
  const counterOfferConditions: string[] = []
  if (hlvUtil > 100) {
    counterOfferReasons.push(`Requested cover (${formatInr(snap.requested_sum_assured)}) exceeds verified HLV cap (${formatInr(indicativeHlv)}).`)
    counterOfferConditions.push(`Sum Assured capped at ${formatInr(offeredSumAssured)} based on verified ITR income.`)
  }
  if (pir > 20) {
    counterOfferReasons.push(`Premium-to-Income Ratio (${pir.toFixed(1)}%) exceeds the 20% automated affordability ceiling.`)
    counterOfferConditions.push(`Cover sized to keep annual premium within 15% of verified ITR income.`)
  }
  if (medicalLoadingPct > 0) {
    counterOfferReasons.push(`GBDT classifier & ABHA clinical indicators triggered an automated +${medicalLoadingPct}% mortality risk loading.`)
    counterOfferConditions.push(`Standard policy terms with +${medicalLoadingPct}% medical risk loading applied.`)
  }
  if (ml.decision === 'MAN_REF' && counterOfferReasons.length === 0) {
    counterOfferReasons.push(ml.risk_drivers[0]?.detail || 'GBDT classifier flagged elevated risk requiring adjusted automated terms.')
    counterOfferConditions.push('Automated risk-adjusted counter-offer terms applied without manual queue delay.')
  }

  const counterOffer: CounterOfferDetails | null = needsCounterOffer
    ? {
        required: true,
        reason: counterOfferReasons.join(' '),
        requested_sum_assured: snap.requested_sum_assured,
        offered_sum_assured: offeredSumAssured,
        original_annual_premium: snap.annual_premium,
        revised_annual_premium: revisedAnnualPremium,
        loading_pct: medicalLoadingPct,
        conditions: counterOfferConditions,
      }
    : null

  const decisionStatus: RecommendationData['decision_status'] = isDeclined
    ? 'DECLINED'
    : needsCounterOffer
      ? 'APPROVED_WITH_COUNTER_OFFER'
      : 'APPROVED'

  const category: RecommendationData['category'] = isDeclined
    ? 'OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA'
    : ml.decision === 'MAN_REF'
      ? 'REFER_TO_HUMAN_UNDERWRITER'
      : 'ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION'

  const baseConfidence = tier === 'LOW' ? 0.94 : 0.88
  const blendedConfidence = Number((0.5 * baseConfidence + 0.5 * ml.confidence).toFixed(3))

  const rec: RecommendationData = {
    id: uid('rec'),
    category,
    ml_decision: ml.decision,
    decision_status: decisionStatus,
    approved_sum_assured: isDeclined ? 0 : needsCounterOffer ? offeredSumAssured : snap.requested_sum_assured,
    approved_annual_premium: isDeclined ? 0 : needsCounterOffer ? revisedAnnualPremium : snap.annual_premium,
    counter_offer: counterOffer,
    confidence_score: blendedConfidence,
    uncertainty_notes: [
      'Automated straight-through decision generated by the GBDT Underwriting Classifier (uw-gbdt-v1.0.0) and deterministic ITR/ABHA rules.',
    ],
    supporting_evidence: [
      { source: 'UnderwritingMLClassifier (GBDT)', detail: `GBDT Underwriting Decision (${ml.model_version}): ${mlObserved} · ML Score ${ml.ml_score}/100.` },
      { source: 'Income Tax Department (ITR)', detail: `3-year verified income trajectory ending at ${formatInr(verifiedIncome)} (${ind?.income_cagr_pct ?? 6.74}% CAGR).` },
      { source: 'ABHA / ABDM Exchange', detail: `${chronic} · ${labsStatusText} · 5Y Hospitalisation: ${hosp}.` },
      { source: 'Rule Engine (uw-fin-v1.0.0)', detail: `${rules.filter((r) => r.status === 'PASS').length}/${rules.length} automated underwriting checks passed.` },
    ],
    unresolved_issues: [],
    recommended_actions: isDeclined
      ? [
          'Automated decline issued by GBDT Underwriting Classifier and deterministic threshold checks (HLV / PIR / Risk Appetite).',
          'Adjust Sum Assured within allowable HLV limits or resolve disclosed risk factors to re-evaluate automatically.',
        ]
      : needsCounterOffer
        ? [
            `Accept the automated Counter Offer (${formatInr(offeredSumAssured)} cover at ${formatInr(revisedAnnualPremium)}/yr) for immediate policy issuance.`,
            'All ITR, ABHA & GBDT scoring artifacts have been archived automatically.',
          ]
        : [
            `Policy approved for immediate issuance on standard terms (${formatInr(snap.requested_sum_assured)} Sum Assured at ${formatInr(snap.annual_premium)}/yr).`,
            'Proceed directly to policy bond generation — no human underwriter review required.',
          ],
    report_summary: isDeclined
      ? `Automated Decline for ${snap.customer.full_name} on ${snap.product_name}: GBDT Classifier (${mlObserved}) and risk rules placed this proposal outside configured underwriting criteria. ${ml.risk_drivers[0]?.detail ?? ''}`
      : needsCounterOffer
        ? `Approved with Counter Offer for ${snap.customer.full_name} on ${snap.product_name}: GBDT Classifier (${mlObserved}) & automated underwriting approved ${formatInr(offeredSumAssured)} Sum Assured at ${formatInr(revisedAnnualPremium)}/yr (${counterOfferReasons.join(' ')})`
        : `Approved for ${snap.customer.full_name} on ${snap.product_name}: GBDT Classifier (${mlObserved}, ML Score ${ml.ml_score}/100), verified ITR income (${formatInr(verifiedIncome)}), and ABHA clinical records clear all automated rules for full ${formatInr(snap.requested_sum_assured)} cover on standard terms.`,
    requires_human_review: false,
    status: decisionStatus,
    updated_at: nowIso(),
  }

  return { risk, rec, ml }
}

async function runAbhaStage(rt: AppRuntime, token: number, faultMode: FaultMode): Promise<boolean> {
  const snap = rt.snapshot
  const abhaConsent = snap.consents.find((c) => c.consent_type === 'ABHA_MEDICAL' && c.is_active)
  const exec = startExecution(rt, 'medical_records_agent', 'MedicalRecordsAgent', 'abha_medical_records')

  setStep(rt, 'abha_medical_records', { status: 'IN_PROGRESS', progress_percentage: 10, started_at: nowIso(), error_message: null })
  snap.current_step = 'abha_medical_records'

  if (!abhaConsent || faultMode === 'expired_consent') {
    exec.status = 'FAILED'
    exec.errors.push('ABHA medical consent is missing, revoked, or expired.')
    exec.completed_at = nowIso()
    setStep(rt, 'abha_medical_records', {
      status: 'FAILED',
      progress_percentage: 15,
      error_message: 'Active ABHA consent required before fetching clinical FHIR bundles.',
    })
    emit(rt, {
      event_type: 'AGENT_ERROR',
      agent_name: 'MedicalRecordsAgent',
      execution_id: exec.execution_id,
      task: 'Verify ABHA Consent',
      description: 'Consent check failed on ABDM gateway.',
      status: 'FAILED',
      progress_percentage: 15,
      message: 'ABHA medical consent is expired or revoked. Re-grant consent to retry.',
      data: { abha_stage: 'consent', stage_status: 'FAILED' },
    })
    return false
  }

  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'MedicalRecordsAgent',
    execution_id: exec.execution_id,
    task: 'Verify ABHA Consent',
    description: 'Validating signed ABDM consent artifact & HIU token.',
    status: 'IN_PROGRESS',
    progress_percentage: 20,
    message: `ABHA consent verified (${abhaConsent.artifact_hash.slice(0, 18)}…).`,
    data: { abha_stage: 'consent', stage_status: 'COMPLETED' },
  })
  if (!(await waitStep(rt, token, 450))) return false

  setStep(rt, 'abha_medical_records', { progress_percentage: 40 })
  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'MedicalRecordsAgent',
    execution_id: exec.execution_id,
    task: 'Discover Linked HIPs',
    description: 'Querying ABDM Care Contexts for linked hospitals & labs.',
    status: 'IN_PROGRESS',
    progress_percentage: 40,
    message: 'Discovered 2 linked HIPs: Apex Diagnostics Lab & City Preventive Health Clinic.',
    data: { abha_stage: 'discover', stage_status: 'COMPLETED' },
  })
  if (!(await waitStep(rt, token, 450))) return false

  if (faultMode === 'medical_error') {
    exec.status = 'FAILED'
    exec.errors.push('ABDM HIP gateway returned HTTP 503 during FHIR bundle transfer.')
    exec.completed_at = nowIso()
    setStep(rt, 'abha_medical_records', {
      status: 'FAILED',
      progress_percentage: 55,
      error_message: 'ABDM HIP service timeout — use Retry to recover.',
    })
    emit(rt, {
      event_type: 'AGENT_ERROR',
      agent_name: 'MedicalRecordsAgent',
      execution_id: exec.execution_id,
      task: 'Fetch Health Records',
      description: 'HIP FHIR gateway returned 503 Service Unavailable.',
      status: 'FAILED',
      progress_percentage: 55,
      message: 'Medical records retrieval failed (fault_mode=medical_error). Click Retry to recover.',
      data: { abha_stage: 'fetch', stage_status: 'FAILED' },
    })
    return false
  }

  const abhaDocs: DocumentItem[] = [
    {
      id: uid('doc'),
      application_id: snap.id,
      document_type: 'ABHA_FHIR',
      assessment_year: 'Lab Panels',
      file_name: 'ABDM_Diagnostic_Lab_Panels.fhir.json',
      mime_type: 'application/fhir+json',
      size_bytes: 48_320,
      download_progress: 100,
      sha256_checksum: `sha256:${Math.random().toString(16).slice(2, 18)}`,
      extraction_status: 'EXTRACTED',
      source_provider: 'Apex Diagnostics Lab',
      status: 'DOWNLOADED',
      error_message: null,
      updated_at: nowIso(),
    },
    {
      id: uid('doc'),
      application_id: snap.id,
      document_type: 'ABHA_FHIR',
      assessment_year: 'Vitals & ECG',
      file_name: 'ABDM_Preventive_Vitals_ECG.fhir.json',
      mime_type: 'application/fhir+json',
      size_bytes: 36_140,
      download_progress: 100,
      sha256_checksum: `sha256:${Math.random().toString(16).slice(2, 18)}`,
      extraction_status: 'EXTRACTED',
      source_provider: 'City Preventive Health Clinic',
      status: 'DOWNLOADED',
      error_message: null,
      updated_at: nowIso(),
    },
    {
      id: uid('doc'),
      application_id: snap.id,
      document_type: 'ABHA_FHIR',
      assessment_year: 'OPD & Prescriptions',
      file_name: 'ABDM_OPD_Clinical_Summary.fhir.json',
      mime_type: 'application/fhir+json',
      size_bytes: 29_810,
      download_progress: 100,
      sha256_checksum: `sha256:${Math.random().toString(16).slice(2, 18)}`,
      extraction_status: 'EXTRACTED',
      source_provider: 'City Preventive Health Clinic',
      status: 'DOWNLOADED',
      error_message: null,
      updated_at: nowIso(),
    },
  ]

  snap.documents = [...snap.documents.filter((d) => d.document_type !== 'ABHA_FHIR'), ...abhaDocs]
  setStep(rt, 'abha_medical_records', { progress_percentage: 68 })
  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'MedicalRecordsAgent',
    execution_id: exec.execution_id,
    task: 'Fetch Health Records',
    description: 'Downloaded 3 encrypted ABDM FHIR R4 bundles.',
    status: 'IN_PROGRESS',
    progress_percentage: 68,
    message: 'Fetched Lab Panels, Preventive Vitals/ECG, and OPD Clinical Summary bundles.',
    data: { abha_stage: 'fetch', stage_status: 'COMPLETED' },
  })
  if (!(await waitStep(rt, token, 450))) return false

  setStep(rt, 'abha_medical_records', { progress_percentage: 85 })
  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'MedicalRecordsAgent',
    execution_id: exec.execution_id,
    task: 'Extract Clinical Data',
    description: 'Normalising ICD-10 codes, lab panels & vitals.',
    status: 'IN_PROGRESS',
    progress_percentage: 85,
    message: 'Extracted HbA1c (5.4%), BP (122/78 mmHg), LDL (134 mg/dL), and ECG rhythm.',
    data: { abha_stage: 'extract', stage_status: 'COMPLETED' },
  })
  if (!(await waitStep(rt, token, 400))) return false

  snap.medical_summary = buildMedicalSummary(snap)
  exec.status = 'COMPLETED'
  exec.progress_percentage = 100
  exec.completed_at = nowIso()
  exec.output = { bundles_fetched: 3, risk_flags: snap.medical_summary.risk_flags?.length ?? 0 }
  exec.evidence_references = abhaDocs.map((d) => d.file_name)

  setStep(rt, 'abha_medical_records', {
    status: 'COMPLETED',
    progress_percentage: 100,
    completed_at: nowIso(),
    summary: { bundles: 3, flags: 1 },
  })
  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'MedicalRecordsAgent',
    execution_id: exec.execution_id,
    task: 'Compile Medical Summary',
    description: 'Structured clinical underwriting summary ready.',
    status: 'COMPLETED',
    progress_percentage: 100,
    message: 'ABHA medical underwriting summary compiled and verified.',
    data: { abha_stage: 'compile', stage_status: 'COMPLETED' },
  })
  return true
}

async function runItrStage(rt: AppRuntime, token: number, faultMode: FaultMode): Promise<boolean> {
  const snap = rt.snapshot
  const itrConsent = snap.consents.find((c) => c.consent_type === 'ITR_ACCESS' && c.is_active)
  const exec = startExecution(rt, 'income_tax_retrieval_agent', 'IncomeTaxRetrievalAgent', 'income_tax_records')

  setStep(rt, 'income_tax_records', { status: 'IN_PROGRESS', progress_percentage: 10, started_at: nowIso(), error_message: null })
  snap.current_step = 'income_tax_records'

  if (!itrConsent || faultMode === 'expired_consent') {
    exec.status = 'FAILED'
    exec.errors.push('ITR access consent is missing or expired.')
    exec.completed_at = nowIso()
    setStep(rt, 'income_tax_records', {
      status: 'FAILED',
      progress_percentage: 10,
      error_message: 'Active ITR Access consent is required to connect to ITD.',
    })
    emit(rt, {
      event_type: 'AGENT_ERROR',
      agent_name: 'IncomeTaxRetrievalAgent',
      execution_id: exec.execution_id,
      task: 'Connect to ITD (e-Verify)',
      description: 'ITR consent missing or expired.',
      status: 'FAILED',
      progress_percentage: 10,
      message: 'ITR consent check failed. Please grant ITR Access consent first.',
      data: { stage: 'connect', stage_status: 'FAILED' },
    })
    return false
  }

  if (faultMode === 'itd_timeout') {
    exec.status = 'FAILED'
    exec.errors.push('ITD e-Verify gateway timed out after 3 attempts (504 Gateway Timeout).')
    exec.completed_at = nowIso()
    setStep(rt, 'income_tax_records', {
      status: 'FAILED',
      progress_percentage: 20,
      error_message: 'ITD Gateway timeout (fault_mode=itd_timeout). Retry to recover.',
    })
    emit(rt, {
      event_type: 'AGENT_ERROR',
      agent_name: 'IncomeTaxRetrievalAgent',
      execution_id: exec.execution_id,
      task: 'Connect to ITD (e-Verify)',
      description: 'Connection to ITD e-Verify timed out.',
      status: 'FAILED',
      progress_percentage: 20,
      message: 'ITD portal timed out. Click Retry to re-run with clean fault mode.',
      data: { stage: 'connect', stage_status: 'FAILED' },
    })
    return false
  }

  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'IncomeTaxRetrievalAgent',
    execution_id: exec.execution_id,
    task: 'Connect to ITD (e-Verify)',
    description: 'Authenticated PAN session with Income Tax Department gateway.',
    status: 'IN_PROGRESS',
    progress_percentage: 20,
    message: `Connected to ITD e-Verify gateway for PAN ${snap.customer.masked_pan}.`,
    data: { stage: 'connect', stage_status: 'COMPLETED' },
  })
  if (!(await waitStep(rt, token, 450))) return false

  const { docs, years } = buildFinancialYears(snap.declared_annual_income)
  for (const d of docs) d.application_id = snap.id

  snap.documents = [...snap.documents.filter((d) => d.document_type !== 'ITR_PDF'), ...docs]
  setStep(rt, 'income_tax_records', { progress_percentage: 35 })

  for (let i = 0; i < docs.length; i++) {
    const doc = docs[i]
    doc.status = 'DOWNLOADING'
    doc.download_progress = 45
    emit(rt, {
      event_type: 'AGENT_PROGRESS',
      agent_name: 'IncomeTaxRetrievalAgent',
      execution_id: exec.execution_id,
      task: `Download ${doc.assessment_year}`,
      description: `Downloading ${doc.file_name} with SHA-256 verification.`,
      status: 'IN_PROGRESS',
      progress_percentage: 35 + i * 10,
      message: `Downloading ${doc.file_name} (${doc.assessment_year})…`,
      data: { stage: 'download', stage_status: 'IN_PROGRESS' },
    })
    if (!(await waitStep(rt, token, 350))) return false

    if ((faultMode === 'partial_download' || faultMode === 'missing_document') && i === 2) {
      doc.status = 'FAILED'
      doc.download_progress = 40
      doc.error_message = faultMode === 'missing_document' ? 'AY 2023-24 return not found on ITD portal.' : 'Partial stream interrupted.'
      exec.status = 'FAILED'
      exec.errors.push(doc.error_message)
      exec.completed_at = nowIso()
      setStep(rt, 'income_tax_records', {
        status: 'FAILED',
        progress_percentage: 55,
        error_message: doc.error_message,
      })
      emit(rt, {
        event_type: 'AGENT_ERROR',
        agent_name: 'IncomeTaxRetrievalAgent',
        execution_id: exec.execution_id,
        task: `Download ${doc.assessment_year}`,
        description: doc.error_message,
        status: 'FAILED',
        progress_percentage: 55,
        message: `${doc.error_message} Click Retry to recover.`,
        data: { stage: 'download', stage_status: 'FAILED' },
      })
      return false
    }

    doc.status = 'DOWNLOADED'
    doc.download_progress = 100
    doc.updated_at = nowIso()
  }

  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'IncomeTaxRetrievalAgent',
    execution_id: exec.execution_id,
    task: 'Download ITR Returns',
    description: 'All 3 Assessment Year PDFs downloaded & checksum-verified.',
    status: 'IN_PROGRESS',
    progress_percentage: 65,
    message: 'Downloaded 3 ITR PDFs (AY 2025–26, AY 2024–25, AY 2023–24).',
    data: { stage: 'download', stage_status: 'COMPLETED' },
  })
  if (!(await waitStep(rt, token, 400))) return false

  const extractExec = startExecution(rt, 'document_extraction_agent', 'DocumentExtractionAgent', 'income_tax_records')
  for (const d of docs) d.extraction_status = 'EXTRACTED'
  snap.financial_summary.years = years
  extractExec.status = 'COMPLETED'
  extractExec.progress_percentage = 100
  extractExec.completed_at = nowIso()
  extractExec.output = { years_extracted: years.length, confidence: 0.98 }
  setStep(rt, 'income_tax_records', { progress_percentage: 80 })
  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'DocumentExtractionAgent',
    execution_id: extractExec.execution_id,
    task: 'Extract Financial Data',
    description: 'Parsed Gross Income, Taxable Income, Deductions & Form 26AS.',
    status: 'COMPLETED',
    progress_percentage: 80,
    message: `Extracted 3-year income series (latest AY Gross Income: ${formatInr(years[0].gross_total_income)}).`,
    data: { stage: 'extract', stage_status: 'COMPLETED' },
  })
  if (!(await waitStep(rt, token, 400))) return false

  const metricsExec = startExecution(rt, 'financial_analysis_agent', 'FinancialAnalysisAgent', 'income_tax_records')
  snap.financial_summary.indicators = buildIndicators(snap, years)
  metricsExec.status = 'COMPLETED'
  metricsExec.progress_percentage = 100
  metricsExec.completed_at = nowIso()
  metricsExec.output = { ...snap.financial_summary.indicators.summary }
  setStep(rt, 'income_tax_records', { progress_percentage: 92 })
  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'FinancialAnalysisAgent',
    execution_id: metricsExec.execution_id,
    task: 'Analyse Underwriting Metrics',
    description: 'Computed 3-Year CAGR, Indicative HLV, Utilisation & PIR.',
    status: 'COMPLETED',
    progress_percentage: 92,
    message: `Computed Indicative HLV ${formatInr(snap.financial_summary.indicators.summary.indicative_hlv ?? 0)} and PIR ${snap.financial_summary.indicators.summary.pir_pct ?? 0}%.`,
    data: { stage: 'analyse', stage_status: 'COMPLETED' },
  })
  if (!(await waitStep(rt, token, 350))) return false

  exec.status = 'COMPLETED'
  exec.progress_percentage = 100
  exec.completed_at = nowIso()
  exec.output = { documents: docs.length, rule_version: 'uw-fin-v1.0.0' }
  setStep(rt, 'income_tax_records', {
    status: 'COMPLETED',
    progress_percentage: 100,
    completed_at: nowIso(),
    summary: { years: years.length },
  })
  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'IncomeTaxRetrievalAgent',
    execution_id: exec.execution_id,
    task: 'Compile Financial Summary',
    description: 'Financial underwriting dossier locked and indexed.',
    status: 'COMPLETED',
    progress_percentage: 100,
    message: 'Income Tax verification and financial underwriting metrics complete.',
    data: { stage: 'compile', stage_status: 'COMPLETED' },
  })
  return true
}

async function runPostQuestionnaireAgents(rt: AppRuntime, token: number, answers: Record<string, unknown>) {
  const snap = rt.snapshot
  snap.is_running = true
  snap.current_step = 'risk_assessment'

  const riskExec = startExecution(rt, 'risk_assessment_agent', 'RiskAssessmentAgent', 'risk_assessment')
  setStep(rt, 'risk_assessment', { status: 'IN_PROGRESS', progress_percentage: 30, started_at: nowIso(), error_message: null })
  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'RiskAssessmentAgent',
    execution_id: riskExec.execution_id,
    task: 'Automated Risk Reconciliation',
    description: 'Evaluating deterministic rules across ITR, ABHA Medical, and Auto-Filled Questionnaire.',
    status: 'IN_PROGRESS',
    progress_percentage: 40,
    message: 'Evaluating uw-fin-v1.0.0 financial and clinical risk rules…',
  })

  if (!(await waitStep(rt, token, 550))) return

  const { risk, rec, ml } = computeRiskAndRecommendation(snap, answers)

  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'RiskAssessmentAgent',
    execution_id: riskExec.execution_id,
    task: 'Running Gradient-Boosted Underwriting Classifier',
    description: 'Scoring 39 actuarial & clinical features via GBDT underwriting classifier (uw-gbdt-v1.0.0).',
    status: 'IN_PROGRESS',
    progress_percentage: 60,
    message: ml.rationale,
    data: {
      ml_decision: ml.decision,
      ml_confidence: ml.confidence,
      ml_score: ml.ml_score,
      class_probabilities: ml.class_probabilities,
      predicted_extra_mortality_pct: ml.predicted_extra_mortality_pct,
      predicted_flat_extra_per_mille: ml.predicted_flat_extra_per_mille,
    },
  })

  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'RiskAssessmentAgent',
    execution_id: riskExec.execution_id,
    task: 'Synthesizing Explainable Risk Narrative',
    description: 'Generating plain-English risk & underwriting rationale from deterministic rules and GBDT score.',
    status: 'IN_PROGRESS',
    progress_percentage: 75,
    message: `Deterministic tier: ${risk.overall_risk_tier} (${risk.risk_score}/100) · GBDT: ${ml.decision} (ML score ${ml.ml_score}/100); drafting evidence-backed narrative…`,
  })

  const llmSummary = await generateWithVertexLlm({
    systemInstruction:
      'You are an insurance underwriting explanation agent. Given deterministic rule evaluations, the GBDT underwriting ML classifier score and decision, verified ITR indicators, ABHA clinical findings, and the already-computed approval/counter-offer/decline outcome, return STRICT JSON with two keys: "risk_narrative" (2 concise sentences summarizing risk score, GBDT score, and key rules) and "decision_summary" (2 concise sentences explaining the approved terms, counter-offer, or decline). Never alter numbers, overturn the automated decision, or mention AI model names.',
    prompt: JSON.stringify({
      product: snap.product_name,
      applicant_age: snap.customer.age,
      requested_sum_assured_inr: snap.requested_sum_assured,
      annual_premium_inr: snap.annual_premium,
      risk_tier: risk.overall_risk_tier,
      risk_score: risk.risk_score,
      ml_prediction: {
        decision: ml.decision,
        decision_label: ml.decision_label,
        ml_score: ml.ml_score,
        confidence: ml.confidence,
        class_probabilities: ml.class_probabilities,
        predicted_extra_mortality_pct: ml.predicted_extra_mortality_pct,
        top_drivers: ml.risk_drivers.slice(0, 3),
      },
      rule_evaluations: risk.rule_evaluations.map((r) => ({
        name: r.name,
        status: r.status,
        observed: r.observed,
      })),
      decision_status: rec.decision_status,
      approved_sum_assured_inr: rec.approved_sum_assured,
      approved_annual_premium_inr: rec.approved_annual_premium,
      counter_offer: rec.counter_offer,
    }),
    responseMimeType: 'application/json',
    maxOutputTokens: 320,
    temperature: 0.15,
    timeoutMs: 10000,
  })

  if (llmSummary?.text) {
    try {
      const parsed = JSON.parse(llmSummary.text) as { risk_narrative?: string; decision_summary?: string }
      if (parsed.risk_narrative?.trim()) {
        risk.explanation_narrative = parsed.risk_narrative.trim()
      }
      if (parsed.decision_summary?.trim()) {
        rec.report_summary = parsed.decision_summary.trim()
      }
      rec.uncertainty_notes = [
        'Automated straight-through decision generated by the GBDT Underwriting Classifier (uw-gbdt-v1.0.0) and deterministic financial/clinical rules.',
      ]
    } catch {
      // keep deterministic narrative if JSON parse fails
    }
  }

  snap.risk_assessment = risk
  riskExec.status = 'COMPLETED'
  riskExec.progress_percentage = 100
  riskExec.completed_at = nowIso()
  riskExec.output = { overall_risk_tier: risk.overall_risk_tier, risk_score: risk.risk_score }
  setStep(rt, 'risk_assessment', {
    status: 'COMPLETED',
    progress_percentage: 100,
    completed_at: nowIso(),
    summary: { tier: risk.overall_risk_tier, score: risk.risk_score },
  })
  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'RiskAssessmentAgent',
    execution_id: riskExec.execution_id,
    task: 'Risk Scoring Complete',
    description: `Risk tier ${risk.overall_risk_tier} (${risk.risk_score}/100).`,
    status: 'COMPLETED',
    progress_percentage: 100,
    message: `Risk assessment completed: ${risk.overall_risk_tier} tier (${risk.risk_score}/100).`,
  })

  if (!(await waitStep(rt, token, 450))) return

  snap.current_step = 'underwriting_outcome'
  const recExec = startExecution(rt, 'recommendation_agent', 'RecommendationAgent', 'underwriting_outcome')
  snap.recommendation = rec
  recExec.status = 'COMPLETED'
  recExec.progress_percentage = 100
  recExec.completed_at = nowIso()
  recExec.output = {
    decision: rec.decision_status,
    approved_sum_assured: rec.approved_sum_assured,
    counter_offer_required: Boolean(rec.counter_offer?.required),
  }

  setStep(rt, 'underwriting_outcome', {
    status: 'COMPLETED',
    progress_percentage: 100,
    started_at: nowIso(),
    completed_at: nowIso(),
    summary: { decision: rec.decision_status ?? 'APPROVED' },
  })
  snap.status = rec.decision_status ?? 'APPROVED'
  snap.is_running = false

  emit(rt, {
    event_type: 'WORKFLOW_COMPLETED',
    agent_name: 'RecommendationAgent',
    execution_id: recExec.execution_id,
    task:
      rec.decision_status === 'DECLINED'
        ? 'Underwriting Declined'
        : rec.counter_offer?.required
          ? 'Approved with Counter Offer'
          : 'Underwriting Approved',
    description: 'Automated underwriting decision finalized with zero human intervention.',
    status: 'COMPLETED',
    progress_percentage: 100,
    message:
      rec.decision_status === 'DECLINED'
        ? `Automated Decline (${ml.decision}): proposal exceeds configured underwriting criteria.`
        : rec.counter_offer?.required
          ? `Approved with Counter Offer (${ml.decision}): ${formatInr(rec.counter_offer.offered_sum_assured)} cover at ${formatInr(rec.counter_offer.revised_annual_premium)}/yr.`
          : `Underwriting Approved (${ml.decision}, ML score ${ml.ml_score}/100) for full ${formatInr(snap.requested_sum_assured)} Sum Assured on standard terms.`,
    data: { step_key: 'underwriting_outcome', ml_decision: ml.decision, ml_score: ml.ml_score },
  })
}

async function runFullWorkflow(rt: AppRuntime, token: number, faultMode: FaultMode) {
  const snap = rt.snapshot
  snap.is_running = true
  snap.status = 'IN_PROGRESS'
  snap.fault_mode = faultMode

  emit(rt, {
    event_type: 'WORKFLOW_STARTED',
    agent_name: 'OrchestratorAgent',
    task: 'Initialize Automated Underwriting Pipeline',
    description: 'Running ABHA Medical, ITR, Questionnaire Auto-Fill, Risk Scoring & Decision agents.',
    status: 'IN_PROGRESS',
    progress_percentage: 10,
    message: 'Started straight-through Agentic AI Underwriting workflow.',
  })

  const abhaStep = snap.steps.find((s) => s.step_key === 'abha_medical_records')
  if (abhaStep?.status !== 'COMPLETED') {
    const ok = await runAbhaStage(rt, token, faultMode)
    if (!ok) {
      snap.is_running = false
      snap.status = 'FAILED'
      return
    }
  }

  const itrStep = snap.steps.find((s) => s.step_key === 'income_tax_records')
  if (itrStep?.status !== 'COMPLETED') {
    const ok = await runItrStage(rt, token, faultMode)
    if (!ok) {
      snap.is_running = false
      snap.status = 'FAILED'
      return
    }
  }

  // Step 4: Auto-fill Detailed Questionnaire strictly from ITR + ABHA Medical (no manual pause!)
  snap.current_step = 'detailed_questionnaire'
  const qExec = startExecution(rt, 'questionnaire_agent', 'QuestionnaireAgent', 'detailed_questionnaire')
  setStep(rt, 'detailed_questionnaire', {
    status: 'IN_PROGRESS',
    progress_percentage: 50,
    started_at: nowIso(),
    error_message: null,
  })
  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'QuestionnaireAgent',
    execution_id: qExec.execution_id,
    task: 'Auto-Fill Questionnaire from ITR & ABHA',
    description: 'Populating all 8 medical & financial fields directly from verified records.',
    status: 'IN_PROGRESS',
    progress_percentage: 50,
    message: 'Auto-filling Detailed Questionnaire from verified ITR and ABHA Medical records…',
    data: { step_key: 'detailed_questionnaire' },
  })
  if (!(await waitStep(rt, token, 450))) return

  const autoQ = buildAutoFilledQuestionnaire(snap)
  snap.questionnaire = autoQ
  qExec.status = 'COMPLETED'
  qExec.progress_percentage = 100
  qExec.completed_at = nowIso()
  qExec.output = { fields_autofilled: autoQ.questions.length, sources: ['ITR', 'ABHA_MEDICAL'] }
  setStep(rt, 'detailed_questionnaire', {
    status: 'COMPLETED',
    progress_percentage: 100,
    completed_at: nowIso(),
    summary: { auto_filled_fields: autoQ.questions.length },
  })
  emit(rt, {
    event_type: 'AGENT_PROGRESS',
    agent_name: 'QuestionnaireAgent',
    execution_id: qExec.execution_id,
    task: 'Questionnaire Auto-Filled',
    description: 'All 8 ITR & ABHA fields populated and verified automatically.',
    status: 'COMPLETED',
    progress_percentage: 100,
    message: 'Detailed Questionnaire auto-filled from ITR (4 fields) & ABHA Medical (4 fields). Proceeding to automated Risk Assessment.',
    data: { step_key: 'detailed_questionnaire' },
  })

  if (!(await waitStep(rt, token, 350))) return

  // Step 5 & 6: Risk Assessment -> Automated Approved Decision (with Counter Offer if required)
  await runPostQuestionnaireAgents(rt, token, autoQ.answers)
}

function createFreshSnapshot(
  appId: string,
  payload: {
    quote_id?: string | null
    demo_mode?: boolean
    customer_name?: string
    age?: number
    gender?: 'M' | 'F' | 'O'
    dob?: string | null
    masked_aadhaar?: string
    bancs_customer?: import('../types/underwriting').BancsCustomerInfo | null
    associated_policies?: import('../types/underwriting').AssociatedPolicy[]
    product_name?: string
    requested_sum_assured?: number
    annual_premium?: number
    declared_annual_income?: number | null
    hlv_multiplier?: number | null
  },
): UnderwritingApplicationSnapshot {
  const name = payload.customer_name || 'Aarav Mehta'
  const age = payload.age || 38
  const gender = payload.gender || 'M'
  const handle = name.toLowerCase().replace(/[^a-z0-9]+/g, '.')
  const declared = payload.declared_annual_income ?? 1_800_000
  const sa = payload.requested_sum_assured || 20_000_000
  const prem = payload.annual_premium || 42_000
  const mult = payload.hlv_multiplier || hlvMultiplierForAge(age)
  const fallbackBancs = buildFallbackBancsPolicies(name)
  const associatedPolicies = payload.associated_policies ?? fallbackBancs.associated_policies
  const bancsCustomer = payload.bancs_customer ?? fallbackBancs.bancs_customer
  const policyMultiplicity = summarizePolicyMultiplicity(associatedPolicies)

  const snap: UnderwritingApplicationSnapshot = {
    environment: 'LIVE',
    synthetic_data_notice:
      'Automated Straight-Through Underwriting powered by ABHA & ITR verification.',
    id: appId,
    application_number: `UW-${todayIso().replace(/-/g, '')}-${appId.slice(-4).toUpperCase()}`,
    quote_id: payload.quote_id ?? 'UW-QUOTE-001',
    workflow_id: uid('wf'),
    correlation_id: uid('corr'),
    status: 'READY',
    is_paused: false,
    is_running: false,
    is_demo: payload.demo_mode ?? true,
    simulation_speed: 1.5,
    fault_mode: 'none',
    current_step: 'basic_details_consents',
    product_name: payload.product_name || 'CoverNova Term Shield Plus',
    requested_sum_assured: sa,
    annual_premium: prem,
    declared_annual_income: declared,
    hlv_multiplier: mult,
    completed_steps: 1,
    total_steps: 6,
    overall_progress_percentage: 17,
    customer: {
      id: uid('cust'),
      full_name: name,
      age,
      gender,
      masked_pan: 'XXXXX4821K',
      masked_aadhaar: payload.masked_aadhaar || 'XXXX XXXX 9012',
      abha_address: `${handle}@abdm`,
      status: 'VERIFIED',
    },
    bancs_customer: bancsCustomer,
    associated_policies: associatedPolicies,
    policy_multiplicity: policyMultiplicity,
    steps: makeInitialSteps(),
    consents: makeDefaultConsents(appId),
    documents: [],
    financial_summary: { years: [], indicators: null },
    medical_summary: null,
    questionnaire: null,
    risk_assessment: null,
    recommendation: null,
    human_reviews: [],
    executions: [],
    events: [],
  }
  return snap
}

export const localUnderwritingV1Engine = {
  isLocalToken(token: string | null | undefined): boolean {
    return Boolean(token && token.startsWith(LOCAL_UW_TOKEN_PREFIX))
  },

  subscribe(applicationId: string, listener: (ev: UnderwritingEvent) => void): () => void {
    const rt = apps.get(applicationId)
    if (!rt) return () => {}
    rt.listeners.add(listener)
    return () => {
      rt.listeners.delete(listener)
    }
  },

  issueDemoToken(role: UserRole = 'customer'): AuthSession {
    const profiles: Record<UserRole, { subject: string; name: string }> = {
      customer: { subject: 'demo-customer-001', name: 'Aarav Mehta (Applicant)' },
      underwriter: { subject: 'demo-underwriter-001', name: 'Automated Underwriting Engine' },
      admin: { subject: 'demo-admin-001', name: 'Vishnu Kosuru (Admin)' },
    }
    currentSession = {
      access_token: `${LOCAL_UW_TOKEN_PREFIX}${role}`,
      subject: profiles[role].subject,
      name: profiles[role].name,
      role,
      environment: 'LIVE',
    }
    return { ...currentSession }
  },

  createOrGetApplication(payload: {
    quote_id?: string | null
    demo_mode?: boolean
    customer_name?: string
    age?: number
    gender?: 'M' | 'F' | 'O'
    dob?: string | null
    masked_aadhaar?: string
    bancs_customer?: import('../types/underwriting').BancsCustomerInfo | null
    associated_policies?: import('../types/underwriting').AssociatedPolicy[]
    product_name?: string
    requested_sum_assured?: number
    annual_premium?: number
    declared_annual_income?: number | null
    hlv_multiplier?: number | null
  }): UnderwritingApplicationSnapshot {
    const key = payload.quote_id || 'UW-QUOTE-001'
    const existingId = quoteToAppId.get(key)
    if (existingId && apps.has(existingId)) {
      return cloneSnapshot(apps.get(existingId)!.snapshot)
    }

    const appId = uid('app')
    const snapshot = createFreshSnapshot(appId, payload)
    const rt: AppRuntime = {
      snapshot,
      seq: 0,
      runToken: 0,
      listeners: new Set(),
    }
    apps.set(appId, rt)
    quoteToAppId.set(key, appId)
    return cloneSnapshot(snapshot)
  },

  getApplication(applicationId: string): UnderwritingApplicationSnapshot {
    const rt = apps.get(applicationId)
    if (!rt) {
      throw new Error(`Underwriting application ${applicationId} not found`)
    }
    return cloneSnapshot(rt.snapshot)
  },

  startWorkflow(applicationId: string, opts: { simulation_speed?: number; fault_mode?: FaultMode } = {}) {
    const rt = apps.get(applicationId)
    if (!rt) throw new Error('Application not found')
    rt.snapshot.simulation_speed = opts.simulation_speed ?? rt.snapshot.simulation_speed
    rt.snapshot.is_paused = false
    rt.runToken += 1
    const token = rt.runToken
    void runFullWorkflow(rt, token, opts.fault_mode ?? 'none')
    return { application_id: applicationId, started: true }
  },

  pauseWorkflow(applicationId: string) {
    const rt = apps.get(applicationId)
    if (!rt) throw new Error('Application not found')
    rt.snapshot.is_paused = true
    emit(rt, {
      event_type: 'WORKFLOW_PAUSED',
      agent_name: 'OrchestratorAgent',
      task: 'Pause Workflow',
      description: 'Agent execution paused by user.',
      status: 'PAUSED',
      progress_percentage: rt.snapshot.overall_progress_percentage,
      message: 'Workflow paused. Click Resume to continue.',
    })
    return { application_id: applicationId, is_paused: true }
  },

  resumeWorkflow(applicationId: string) {
    const rt = apps.get(applicationId)
    if (!rt) throw new Error('Application not found')
    rt.snapshot.is_paused = false
    return { application_id: applicationId, is_paused: false }
  },

  resetApplication(applicationId: string): UnderwritingApplicationSnapshot {
    const rt = apps.get(applicationId)
    if (!rt) throw new Error('Application not found')
    rt.runToken += 1
    const old = rt.snapshot
    const fresh = createFreshSnapshot(applicationId, {
      quote_id: old.quote_id,
      demo_mode: old.is_demo,
      customer_name: old.customer.full_name,
      age: old.customer.age,
      gender: (old.customer.gender === 'F' ? 'F' : old.customer.gender === 'O' ? 'O' : 'M'),
      masked_aadhaar: old.customer.masked_aadhaar,
      product_name: old.product_name,
      requested_sum_assured: old.requested_sum_assured,
      annual_premium: old.annual_premium,
      declared_annual_income: old.declared_annual_income,
      hlv_multiplier: old.hlv_multiplier,
    })
    rt.snapshot = fresh
    rt.seq = 0
    return cloneSnapshot(fresh)
  },

  grantConsent(payload: { application_id: string; consent_type: ConsentType; scope: string; purpose: string }): ConsentRecord {
    const rt = apps.get(payload.application_id)
    if (!rt) throw new Error('Application not found')
    const granted = nowIso()
    const expires = new Date(Date.now() + 30 * 86_400_000).toISOString()
    let rec = rt.snapshot.consents.find((c) => c.consent_type === payload.consent_type)
    if (rec) {
      rec.status = 'GRANTED'
      rec.is_active = true
      rec.granted_at = granted
      rec.expires_at = expires
      rec.revoked_at = null
      rec.revocation_reason = null
    } else {
      rec = {
        id: uid('consent'),
        application_id: payload.application_id,
        consent_type: payload.consent_type,
        scope: payload.scope,
        purpose: payload.purpose,
        status: 'GRANTED',
        is_active: true,
        granted_at: granted,
        expires_at: expires,
        revoked_at: null,
        revocation_reason: null,
        artifact_hash: `sha256:${Math.random().toString(16).slice(2, 18)}`,
      }
      rt.snapshot.consents.push(rec)
      consentToAppId.set(rec.id, payload.application_id)
    }
    emit(rt, {
      event_type: 'CONSENT_UPDATED',
      agent_name: 'ConsentVerificationAgent',
      task: `Grant ${payload.consent_type}`,
      description: 'DPDP consent artifact signed and recorded.',
      status: 'COMPLETED',
      progress_percentage: 100,
      message: `${payload.consent_type} consent granted.`,
    })
    return JSON.parse(JSON.stringify(rec)) as ConsentRecord
  },

  revokeConsent(consentId: string, reason: string): ConsentRecord {
    const appId = consentToAppId.get(consentId)
    const rt = appId ? apps.get(appId) : undefined
    const rec = rt?.snapshot.consents.find((c) => c.id === consentId)
    if (!rt || !rec) throw new Error('Consent not found')
    rec.status = 'REVOKED'
    rec.is_active = false
    rec.revoked_at = nowIso()
    rec.revocation_reason = reason
    emit(rt, {
      event_type: 'CONSENT_REVOKED',
      agent_name: 'ConsentVerificationAgent',
      task: `Revoke ${rec.consent_type}`,
      description: reason,
      status: 'REVOKED',
      progress_percentage: 0,
      message: `${rec.consent_type} consent revoked by user.`,
    })
    return JSON.parse(JSON.stringify(rec)) as ConsentRecord
  },

  retrieveMedical(applicationId: string, opts: { simulation_speed?: number; fault_mode?: FaultMode } = {}) {
    const rt = apps.get(applicationId)
    if (!rt) throw new Error('Application not found')
    rt.snapshot.simulation_speed = opts.simulation_speed ?? rt.snapshot.simulation_speed
    rt.snapshot.is_running = true
    rt.runToken += 1
    const token = rt.runToken
    void runAbhaStage(rt, token, opts.fault_mode ?? 'none').finally(() => {
      if (rt.runToken === token) rt.snapshot.is_running = false
    })
    return { application_id: applicationId, started: true }
  },

  retrieveIncomeTax(applicationId: string, opts: { simulation_speed?: number; fault_mode?: FaultMode } = {}) {
    const rt = apps.get(applicationId)
    if (!rt) throw new Error('Application not found')
    rt.snapshot.simulation_speed = opts.simulation_speed ?? rt.snapshot.simulation_speed
    rt.snapshot.is_running = true
    rt.runToken += 1
    const token = rt.runToken
    void (async () => {
      const ok = await runItrStage(rt, token, opts.fault_mode ?? 'none')
      if (ok) {
        const autoQ = buildAutoFilledQuestionnaire(rt.snapshot)
        rt.snapshot.questionnaire = autoQ
        setStep(rt, 'detailed_questionnaire', {
          status: 'COMPLETED',
          progress_percentage: 100,
          completed_at: nowIso(),
          summary: { auto_filled_fields: autoQ.questions.length },
        })
        await runPostQuestionnaireAgents(rt, token, autoQ.answers)
      }
    })().finally(() => {
      if (rt.runToken === token) rt.snapshot.is_running = false
    })
    return { application_id: applicationId, started: true }
  },

  submitQuestionnaire(applicationId: string, answers: Record<string, unknown>) {
    const rt = apps.get(applicationId)
    if (!rt) throw new Error('Application not found')
    const q = rt.snapshot.questionnaire ?? buildAutoFilledQuestionnaire(rt.snapshot)
    q.answers = { ...answers }
    q.is_complete = true
    q.submitted_at = nowIso()
    rt.snapshot.questionnaire = q
    setStep(rt, 'detailed_questionnaire', {
      status: 'COMPLETED',
      progress_percentage: 100,
      completed_at: nowIso(),
      summary: { auto_filled_fields: Object.keys(answers).length },
    })
    rt.runToken += 1
    const token = rt.runToken
    void runPostQuestionnaireAgents(rt, token, answers)
    return { id: uid('qsub'), is_complete: true }
  },

  getExecution(executionId: string): AgentExecutionRecord {
    const appId = execToAppId.get(executionId)
    const rt = appId ? apps.get(appId) : undefined
    const rec = rt?.snapshot.executions.find((e) => e.execution_id === executionId)
    if (!rec) throw new Error('Execution not found')
    return JSON.parse(JSON.stringify(rec)) as AgentExecutionRecord
  },

  retryExecution(executionId: string) {
    const appId = execToAppId.get(executionId)
    const rt = appId ? apps.get(appId) : undefined
    const rec = rt?.snapshot.executions.find((e) => e.execution_id === executionId)
    if (!rt || !rec) throw new Error('Execution not found')
    rt.runToken += 1
    const token = rt.runToken
    rt.snapshot.is_running = true
    rt.snapshot.fault_mode = 'none'
    void runFullWorkflow(rt, token, 'none')
    return { execution_id: executionId, retried: true }
  },

  submitHumanReview(
    applicationId: string,
    payload: {
      decision: 'APPROVE_FOR_ISSUE' | 'REQUEST_ADDITIONAL_INFO' | 'COUNTER_OFFER' | 'DECLINE'
      rationale: string
      conditions?: string[]
      counter_offer_sum_assured?: number | null
    },
  ): HumanReviewRecord {
    const rt = apps.get(applicationId)
    if (!rt) throw new Error('Application not found')
    const review: HumanReviewRecord = {
      id: uid('rev'),
      reviewer_subject: currentSession.subject,
      reviewer_name: currentSession.name,
      reviewer_role: currentSession.role,
      decision: payload.decision,
      rationale: payload.rationale,
      conditions: payload.conditions ?? [],
      counter_offer_sum_assured: payload.counter_offer_sum_assured ?? null,
      decided_at: nowIso(),
    }
    rt.snapshot.human_reviews.unshift(review)
    return review
  },
}
