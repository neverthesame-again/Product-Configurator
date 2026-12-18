import aadhaarData from '@/data/illustrations/aadhaar_mock.json'
import diseasesData from '@/data/illustrations/diseases.json'
import productsData from '@/data/illustrations/products.json'
import uwRulesData from '@/data/illustrations/uw_rules.json'
import { premiumScriptApi } from '@/api/premiumScriptApi'
import { buildFallbackBancsPolicies } from '@/api/bancsPoliciesFallback'
import { generateWithVertexLlm } from '@/api/llmClient'
import { getRegisteredIllustrationProducts, type IllustrationCatalogProduct } from '@/agents/registeredProductCatalog'
import type {
  AgentEvent,
  AgentEventType,
  DecisionCode,
  DecisionReason,
  DiseaseGroup,
  FetchResult,
  FinancialAssessment,
  FinancialCheck,
  IncomeBand,
  MedicalAssessment,
  OtpSent,
  ProductOption,
  Profile,
  Quote,
  RecommendationView,
  ScoreItem,
  SuggestResult,
} from '@/types/illustration'

type Listener = (ev: AgentEvent) => void

interface LocalSession {
  id: string
  runCounter: number
  eventId: number
  events: AgentEvent[]
  otp: { number: string; expires: number; sentAt: number } | null
  profile: Profile | null
  recommendedCode: string | null
  selectedCode: string | null
}

const sessions = new Map<string, LocalSession>()
const listeners = new Map<string, Set<Listener>>()
const quotes = new Map<string, Quote>()

export const localAgentBus = {
  subscribe(sessionId: string, fn: Listener): () => void {
    const s = sessions.get(sessionId)
    if (s) s.events.forEach(fn)
    let set = listeners.get(sessionId)
    if (!set) {
      set = new Set()
      listeners.set(sessionId, set)
    }
    set.add(fn)
    return () => {
      set?.delete(fn)
    }
  },
}

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms))

function emit(
  s: LocalSession,
  run: string,
  agent: string,
  type: AgentEventType,
  message: string,
  data: Record<string, unknown> | null = null,
  step: string | null = null,
  step_status: 'running' | 'done' | 'warning' | null = null,
) {
  s.eventId += 1
  const ev: AgentEvent = {
    id: s.eventId,
    ts: new Date().toISOString(),
    run,
    agent,
    type,
    message,
    data,
    step,
    step_status,
  }
  s.events.push(ev)
  listeners.get(s.id)?.forEach((fn) => fn(ev))
}

function getSession(sessionId: string): LocalSession {
  let s = sessions.get(sessionId)
  if (!s) {
    s = { id: sessionId, runCounter: 0, eventId: 0, events: [], otp: null, profile: null, recommendedCode: null, selectedCode: null }
    sessions.set(sessionId, s)
  }
  return s
}

function maskAadhaar(num: string): string {
  return `XXXX-XXXX-${num.slice(-4)}`
}

function validateAadhaar(num: string): string | null {
  if (!/^\d{12}$/.test(num)) return 'Aadhaar must be exactly 12 digits.'
  if (uwRulesData.aadhaar.first_digit_not_in.includes(num[0])) {
    return 'Aadhaar numbers cannot start with 0 or 1.'
  }
  return null
}

function hashNum(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h)
}

function buildProfile(number: string): Profile {
  const fixed = aadhaarData.profiles.find((p) => p.number === number) as
    | ((typeof aadhaarData.profiles)[number] & { dob?: string })
    | undefined
  const now = new Date()
  let name: string
  let gender: 'M' | 'F'
  let age: number
  let daysPast: number
  let address: Profile['address']
  let explicitDob: string | undefined

  if (fixed) {
    name = fixed.name
    gender = fixed.gender as 'M' | 'F'
    age = fixed.age
    daysPast = fixed.days_past_birthday
    address = { ...fixed.address }
    explicitDob = fixed.dob
  } else {
    const h = hashNum(number)
    const pool = aadhaarData.generated_pool as typeof aadhaarData.generated_pool & {
      default_dob?: string
      default_gender?: 'M' | 'F'
    }
    gender = pool.default_gender ?? (h % 2 === 0 ? 'M' : 'F')
    const firsts = gender === 'M' ? pool.first_names_m : pool.first_names_f
    name = `${firsts[h % firsts.length]} ${pool.last_names[Math.floor(h / 7) % pool.last_names.length]}`
    age = pool.age_range.min + (h % (pool.age_range.max - pool.age_range.min + 1))
    daysPast = h % 300
    const place = pool.places[Math.floor(h / 13) % pool.places.length] as (typeof pool.places)[number] & { pin?: string }
    address = {
      house: place.house,
      street: place.street,
      locality: place.locality,
      district: place.district,
      state: place.state,
      pin: place.pin ?? `${place.pin_prefix}${String(10 + (h % 89)).padStart(2, '0')}`,
    }
    explicitDob = pool.default_dob
  }

  let dob: string
  if (explicitDob) {
    dob = explicitDob
    const [y, m, d] = explicitDob.split('-').map(Number)
    age = now.getFullYear() - y - (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d) ? 1 : 0)
  } else {
    const dobDate = new Date(now.getFullYear() - age, now.getMonth(), now.getDate() - daysPast)
    dob = dobDate.toISOString().slice(0, 10)
  }
  const bancs = buildFallbackBancsPolicies(name)
  return {
    name,
    gender,
    dob,
    age,
    address,
    aadhaar_masked: maskAadhaar(number),
    aadhaar_ref: `REF-${hashNum(number).toString(16).toUpperCase().slice(0, 10)}`,
    ekyc_verified: true,
    ekyc_source: 'eKYC Verified',
    bancs_customer: bancs.bancs_customer,
    associated_policies: bancs.associated_policies,
    policy_multiplicity: bancs.policy_multiplicity,
  }
}

function getHlv(age: number, annualIncome: number) {
  const row = uwRulesData.hlv_multipliers.find((m) => age >= m.min_age && age <= m.max_age) ?? { multiple: 10 }
  return { annual_income: annualIncome, multiplier: row.multiple, max_hlv: annualIncome * row.multiple }
}

function getAllIllustrationProducts(): IllustrationCatalogProduct[] {
  const builtins = productsData as unknown as IllustrationCatalogProduct[]
  const registered = getRegisteredIllustrationProducts()
  const seen = new Set(builtins.map((b) => b.code))
  return [...registered.filter((r) => !seen.has(r.code)), ...builtins]
}

function scoreProducts(age: number, gender: 'M' | 'F', annualIncome?: number): RecommendationView {
  const rec = uwRulesData.recommendation
  const options: ProductOption[] = getAllIllustrationProducts().map((p) => {
    let eligible = true
    let reason: string | null = null
    if (age < p.entry_age.min || (p.entry_age.max !== null && age > p.entry_age.max)) {
      eligible = false
      reason = `Entry age ${p.entry_age.min}–${p.entry_age.max} yrs (applicant is ${age}).`
    }
    const maxTermByMat = p.maturity_age?.max != null ? p.maturity_age.max - age : p.policy_term.max
    const maxTerm = Math.min(p.policy_term.max, maxTermByMat)
    const minTerm = p.policy_term.min
    if (eligible && maxTerm < minTerm) {
      eligible = false
      reason = `Maximum maturity age ${p.maturity_age?.max} leaves less than ${minTerm}-year minimum term.`
    }
    const term_range = eligible ? { min: minTerm, max: maxTerm } : null
    const breakdown: ScoreItem[] = []
    let score: number | null = null

    if (eligible) {
      let total = 0
      const hasTermNeed =
        annualIncome == null
          ? rec.assume_protection_need_when_income_unknown
          : annualIncome >= rec.min_income_for_term_bonus
      if ((p.category === 'TERM' || p.category === 'HEALTH') && hasTermNeed) {
        total += rec.term_protection_bonus
        breakdown.push({
          rule: 'Core protection priority',
          points: rec.term_protection_bonus,
          max_points: rec.term_protection_bonus,
          detail:
            p.category === 'HEALTH'
              ? 'Fixed-benefit health cover protects household savings against hospital bills.'
              : 'Pure term protection maximizes family cover per rupee.',
        })
      }
      if (p.category === 'SAVINGS' && (age < rec.savings_age_below || (annualIncome != null && annualIncome < rec.savings_income_below))) {
        total += rec.savings_bonus
        breakdown.push({
          rule: 'Savings milestone fit',
          points: rec.savings_bonus,
          max_points: rec.savings_bonus,
          detail: 'Guaranteed savings suits early wealth building or moderate income.',
        })
      }
      const midAge = (p.entry_age.min + (p.entry_age.max ?? 65)) / 2
      const span = Math.max(10, ((p.entry_age.max ?? 65) - p.entry_age.min) / 2)
      const ageFit = Math.max(4, Math.round(rec.age_fit_max * (1 - Math.abs(age - midAge) / (span * 1.4))))
      total += ageFit
      breakdown.push({
        rule: 'Entry age alignment',
        points: ageFit,
        max_points: rec.age_fit_max,
        detail: `Applicant age ${age} sits cleanly within ${p.entry_age.min}–${p.entry_age.max} yrs.`,
      })

      const coverFit = p.sum_assured.max === null ? rec.cover_fit_max : Math.round(rec.cover_fit_max * 0.75)
      total += coverFit
      breakdown.push({
        rule: 'Sum assured headroom',
        points: coverFit,
        max_points: rec.cover_fit_max,
        detail: p.sum_assured.max === null ? 'No upper sum assured cap.' : `Capped at ₹${(p.sum_assured.max / 100000).toFixed(0)}L.`,
      })

      if (annualIncome != null) {
        const afford = rec.affordability_bonus
        total += afford
        breakdown.push({
          rule: 'Income affordability fit',
          points: afford,
          max_points: rec.affordability_bonus,
          detail: `Assessed income ₹${annualIncome.toLocaleString('en-IN')} supports this plan comfortably.`,
        })
      }
      score = total
    }

    return {
      code: p.code,
      name: p.name,
      insurer: p.insurer,
      uin: p.uin,
      type: p.type,
      category: p.category,
      entry_age: p.entry_age,
      maturity_age: p.maturity_age,
      sum_assured: p.sum_assured,
      policy_term: p.policy_term,
      premium_modes: p.premium_modes,
      ppt_options: p.ppt_options,
      min_instalment_premium: p.min_instalment_premium,
      rider: 'rider' in p ? (p as { rider?: string }).rider : undefined,
      addons: 'addons' in p ? (p as { addons?: string[] }).addons : undefined,
      highlights: p.highlights,
      _note: p._note,
      eligible,
      ineligible_reason: reason,
      term_range,
      recommended: false,
      score,
      score_breakdown: breakdown,
    }
  })

  const eligible = options.filter((o) => o.eligible).sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
  let recommended_code: string | null = null
  let confidence: number | null = null
  let reason: string | null = null

  if (eligible.length > 0) {
    const top = eligible[0]
    top.recommended = true
    recommended_code = top.code
    const margin = eligible.length > 1 ? (top.score ?? 0) - (eligible[1].score ?? 0) : 20
    confidence =
      eligible.length === 1
        ? rec.confidence.single_option
        : Math.min(rec.confidence.max, Math.round(rec.confidence.base + margin * rec.confidence.per_point_margin))
    reason = `${top.name} scored highest (${top.score} pts) for a ${age}-year-old ${gender === 'M' ? 'male' : 'female'} applicant based on cover fit, age eligibility, and protection priority.`
  }

  return {
    products: options,
    recommended_code,
    confidence,
    reason,
    income_considered: annualIncome != null,
  }
}

function resolvePptYears(ppt: string, policyTerm: number): number {
  if (ppt === 'SINGLE') return 1
  if (ppt === 'LIMITED_TERM_MINUS_5') return Math.max(5, policyTerm - 5)
  if (ppt === 'LIMITED_10') return Math.min(10, policyTerm)
  if (ppt === 'LIMITED_15') return Math.min(15, policyTerm)
  return policyTerm
}

function assessMedical(diseaseCodes: string[]): MedicalAssessment {
  const items = diseaseCodes
    .map((c) => diseasesData.diseases.find((d) => d.code === c))
    .filter((d): d is typeof diseasesData.diseases[number] => !!d)
    .map((d) => ({ code: d.code, name: d.name, system: d.system, emr_points: d.emr_points, decision_hint: d.decision_hint }))

  const emr_total = items.reduce((s, d) => s + d.emr_points, 0)
  const med = uwRulesData.medical
  let decision: DecisionCode = 'STP_ACCEPT'
  let loading_pct = 0
  const reasons: string[] = []

  if (items.some((d) => d.decision_hint === 'DECLINE')) {
    decision = 'DECLINE'
    reasons.push(`Decline trigger condition disclosed: ${items.filter((d) => d.decision_hint === 'DECLINE').map((d) => d.name).join(', ')}.`)
  } else if (items.some((d) => d.decision_hint === 'MANUAL' || d.decision_hint === 'POSTPONE')) {
    decision = 'MANUAL_REVIEW'
    reasons.push('Disclosed condition requires underwriter medical review / postponement evaluation.')
  } else if (emr_total > med.manual_max_emr) {
    decision = 'DECLINE'
    reasons.push(`Total EMR (${emr_total} pts) exceeds maximum acceptable limit of ${med.manual_max_emr}.`)
  } else if (emr_total > med.rated_max_emr) {
    decision = 'MANUAL_REVIEW'
    loading_pct = med.rated_loading_pct.max
    reasons.push(`Total EMR (${emr_total} pts) falls in Manual Review band (101–150 pts).`)
  } else if (emr_total > med.standard_max_emr) {
    decision = 'RATED'
    loading_pct = emr_total <= 75 ? med.rated_loading_pct.min : med.rated_loading_pct.max
    reasons.push(`Total EMR (${emr_total} pts) attracts +${loading_pct}% medical extra loading.`)
  } else {
    reasons.push(items.length === 0 ? 'No adverse medical conditions declared — Standard health risk.' : `Total EMR (${emr_total} pts) within standard acceptance limit (≤50 pts).`)
  }

  return { emr_total, items, decision, loading_pct, reasons }
}

const SEVERITY: Record<DecisionCode, number> = {
  STP_ACCEPT: 0,
  RATED: 1,
  MANUAL_REVIEW: 2,
  COUNTER_OFFER: 3,
  DECLINE: 4,
}

const DECISION_LABELS: Record<DecisionCode, string> = {
  STP_ACCEPT: 'Straight-Through Accept (STP)',
  RATED: 'Accepted with Health Loading (Rated)',
  MANUAL_REVIEW: 'Referred for Manual Underwriting',
  COUNTER_OFFER: 'Counter-Offer (Adjusted Sum Assured)',
  DECLINE: 'Declined',
}

export const localUnderwritingEngine = {
  async createSession(): Promise<{ session_id: string }> {
    const id = `local-${Math.random().toString(36).slice(2, 10)}`
    getSession(id)
    return { session_id: id }
  },

  async incomeBands(): Promise<IncomeBand[]> {
    return uwRulesData.income_bands as IncomeBand[]
  },

  async diseases(): Promise<{ systems: DiseaseGroup[] }> {
    const map = new Map<string, { code: string; name: string }[]>()
    for (const d of diseasesData.diseases) {
      const list = map.get(d.system) ?? []
      list.push({ code: d.code, name: d.name })
      map.set(d.system, list)
    }
    return { systems: [...map.entries()].map(([system, items]) => ({ system, items })) }
  },

  async sendOtp(sessionId: string, aadhaar: string): Promise<OtpSent> {
    const s = getSession(sessionId)
    const clean = aadhaar.replace(/\s+/g, '')
    const err = validateAadhaar(clean)
    if (err) throw new Error(err)
    const masked = maskAadhaar(clean)
    s.otp = { number: clean, expires: Date.now() + 300_000, sentAt: Date.now() }
    await wait(320)
    emit(s, 'activity', 'KYC Agent', 'TOOL_RESULT', `send_otp: OTP sent to the mobile number linked with ${masked}`, {
      tool: 'send_otp',
      input: { aadhaar: masked },
      output: { sent: true, valid_for_seconds: 300 },
    })
    return { masked, length: 6, expires_in: 300, resend_after: 30 }
  },

  async fetchAadhaar(sessionId: string, aadhaar: string, otp: string): Promise<FetchResult> {
    const s = getSession(sessionId)
    const clean = aadhaar.replace(/\s+/g, '')
    if (!s.otp || s.otp.number !== clean) throw new Error('Request an OTP for this Aadhaar number first.')
    if (!otp.trim()) throw new Error('Enter the 6-digit OTP.')
    s.otp = null
    s.runCounter += 1
    const run = `run-${s.runCounter}`
    emit(s, 'activity', 'KYC Agent', 'DECISION', 'OTP verified')
    emit(
      s,
      run,
      'Orchestrator',
      'PLAN',
      'Plan: 1. Verify Aadhaar eKYC → 2. Score eligible products',
      {
        flow: 'identity',
        steps: [
          { id: 'kyc', agent: 'KYC Agent', label: 'Verify Aadhaar eKYC', status: 'pending' },
          { id: 'recommend', agent: 'Product Recommender', label: 'Score eligible products', status: 'pending' },
        ],
      },
      'plan',
    )
    await wait(240)
    emit(s, run, 'KYC Agent', 'THINKING', 'Fetching verified demographics from UIDAI eKYC vault…', null, 'kyc', 'running')
    await wait(360)
    const profile = buildProfile(clean)
    s.profile = profile
    emit(
      s,
      run,
      'KYC Agent',
      'TOOL_RESULT',
      `eKYC verified: ${profile.name} (${profile.age} yrs, ${profile.gender}, ${profile.address.district})`,
      { aadhaar: profile.aadhaar_masked, age: profile.age },
      'kyc',
      'done',
    )
    await wait(220)
    emit(s, run, 'Product Recommender', 'THINKING', 'Evaluating LIC & Aviva product eligibility and protection scores…', null, 'recommend', 'running')
    await wait(320)
    const rec = scoreProducts(profile.age, profile.gender)
    s.recommendedCode = rec.recommended_code
    s.selectedCode = rec.recommended_code
    emit(
      s,
      run,
      'Product Recommender',
      'DECISION',
      rec.recommended_code ? `Recommended ${rec.recommended_code} (${rec.confidence}% confidence)` : 'No eligible product found for applicant age.',
      { recommended_code: rec.recommended_code, confidence: rec.confidence },
      'recommend',
      rec.recommended_code ? 'done' : 'warning',
    )
    emit(s, run, 'Orchestrator', 'DONE', 'All agents finished', { ok: true, flow: 'identity' }, 'plan')
    return { profile, ...rec }
  },

  async listProducts(age: number, gender: string, annualIncome?: number): Promise<RecommendationView> {
    return scoreProducts(age, (gender === 'F' ? 'F' : 'M'), annualIncome)
  },

  async selectProduct(sessionId: string, productCode: string) {
    const s = getSession(sessionId)
    const overridden = s.recommendedCode !== null && s.recommendedCode !== productCode
    s.selectedCode = productCode
    emit(
      s,
      'activity',
      'Orchestrator',
      'TOOL_RESULT',
      overridden ? `Applicant selected ${productCode} (override of ${s.recommendedCode})` : `Applicant confirmed recommended plan ${productCode}`,
    )
    return { product_code: productCode, overridden }
  },

  async suggest(sessionId: string, productCode: string, incomeBandCode: string): Promise<SuggestResult> {
    const s = getSession(sessionId)
    const age = s.profile?.age ?? 30
    const gender = s.profile?.gender ?? 'M'
    const band = uwRulesData.income_bands.find((b) => b.code === incomeBandCode) ?? uwRulesData.income_bands[uwRulesData.income_bands.length - 1]
    const income = band.assessed_income
    const hlv = getHlv(age, income)
    const rec = scoreProducts(age, gender, income)
    const prod = rec.products.find((p) => p.code === productCode) ?? rec.products[0]
    const floor = uwRulesData.income_floor.find((f) => income >= f.min_income)
    const cap = floor?.sa_cap ?? prod.sum_assured.max ?? hlv.max_hlv
    const rawSuggested = Math.min(hlv.max_hlv, cap ?? hlv.max_hlv, prod.sum_assured.max ?? Infinity)
    const suggested = Math.max(prod.sum_assured.min, Math.floor(rawSuggested / 100000) * 100000)
    return {
      hlv,
      suggested_sum_assured: suggested,
      product_limits: { sum_assured: prod.sum_assured, policy_term: prod.term_range },
      recommendation: { ...rec, differs_from_selected: rec.recommended_code !== null && rec.recommended_code !== productCode },
    }
  },

  async generateQuote(body: {
    session_id: string
    aadhaar_ref: string
    product_code: string
    diseases: string[]
    income_band: string
    smoker: boolean
    sum_assured: number
    policy_term: number
    ppt: string
    mode: string
    existing_premiums: number
  }): Promise<Quote> {
    const s = getSession(body.session_id)
    if (!s.profile) throw new Error('Fetch the Aadhaar profile first.')
    const profile = s.profile
    const allProducts = getAllIllustrationProducts()
    const rawProduct = allProducts.find((p) => p.code === body.product_code) ?? allProducts[0]
    const band = uwRulesData.income_bands.find((b) => b.code === body.income_band) ?? uwRulesData.income_bands[uwRulesData.income_bands.length - 1]
    const income = band.assessed_income

    s.runCounter += 1
    const run = `run-${s.runCounter}`
    emit(
      s,
      run,
      'Orchestrator',
      'PLAN',
      'Plan: 1. Medical Risk → 2. Financial Underwriting → 3. Pricing → 4. Decision',
      {
        flow: 'quote',
        steps: [
          { id: 'medical', agent: 'Medical Risk Agent', label: 'Medical Risk', status: 'pending' },
          { id: 'financial', agent: 'Financial UW Agent', label: 'Financial Underwriting', status: 'pending' },
          { id: 'pricing', agent: 'Pricing Agent', label: 'Pricing', status: 'pending' },
          { id: 'decision', agent: 'Decision Agent', label: 'Decision', status: 'pending' },
        ],
      },
      'plan',
    )

    await wait(200)
    emit(s, run, 'Medical Risk Agent', 'THINKING', 'Evaluating medical disclosures and EMR points…', null, 'medical', 'running')
    await wait(280)
    const medical = assessMedical(body.diseases)
    emit(s, run, 'Medical Risk Agent', 'DECISION', `Medical assessment: ${medical.decision} (EMR ${medical.emr_total} pts)`, { emr_total: medical.emr_total }, 'medical', medical.decision === 'STP_ACCEPT' ? 'done' : 'warning')

    await wait(180)
    emit(s, run, 'Pricing Agent', 'THINKING', `Running the Groovy premium script for ${rawProduct.code}…`, null, 'pricing', 'running')
    const basePremReq = {
      product_code: rawProduct.code,
      age: profile.age,
      gender: profile.gender,
      smoker: body.smoker,
      sum_assured: body.sum_assured,
      policy_term: body.policy_term,
      ppt: body.ppt,
      mode: body.mode,
      medical_loading_pct: medical.loading_pct,
      annual_income: income,
      existing_premiums: body.existing_premiums,
    }
    let premium
    // Never substitute another product's rates: a missing script is an error the user has to fix.
    premium = await premiumScriptApi.calculate(basePremReq)
    emit(
      s,
      run,
      'Pricing Agent',
      'TOOL_RESULT',
      `Premium script computed annual premium ₹${premium.annual_premium_with_gst.toLocaleString('en-IN')} incl. ${premium.gst_pct}% GST`,
      { annual_premium_with_gst: premium.annual_premium_with_gst, gst_pct: premium.gst_pct },
      'pricing',
      'done',
    )

    await wait(180)
    emit(s, run, 'Financial UW Agent', 'THINKING', 'Checking Human Life Value (HLV), Premium-to-Income Ratio (PIR) & income floor…', null, 'financial', 'running')
    await wait(240)
    const hlv = premium.hlv
      ? { annual_income: premium.hlv.annual_income, multiplier: premium.hlv.multiplier, max_hlv: premium.hlv.max_hlv }
      : getHlv(profile.age, income)
    const hlv_ratio = premium.hlv?.hlv_ratio ?? (hlv.max_hlv > 0 ? Number((body.sum_assured / hlv.max_hlv).toFixed(2)) : 99)
    const totalAnnualPrem = (premium.single_premium ? premium.annual_premium_with_gst / body.policy_term : premium.annual_premium_with_gst) + body.existing_premiums
    const pir = premium.hlv?.pir ?? (income > 0 ? Number((totalAnnualPrem / income).toFixed(3)) : 1)

    const checks: FinancialCheck[] = []
    const flags: string[] = []
    const finReasons: string[] = []
    let finDecision: DecisionCode = 'STP_ACCEPT'
    let suggestedSa: number | null = null

    const escalate = (next: DecisionCode) => {
      if (SEVERITY[next] > SEVERITY[finDecision]) finDecision = next
    }

    const floor = uwRulesData.income_floor.find((f) => income >= f.min_income)!
    if (floor.sa_cap === 0) {
      escalate('DECLINE')
      checks.push({ check: 'Income Floor', actual: `₹${income.toLocaleString('en-IN')}`, threshold: '≥ ₹2,00,000', detail: floor.label, decision: 'DECLINE', message: 'Income below minimum eligibility floor.' })
      finReasons.push('Assessed income below ₹2L underwriting floor.')
    } else if (floor.sa_cap !== null && body.sum_assured > floor.sa_cap) {
      escalate('COUNTER_OFFER')
      suggestedSa = floor.sa_cap
      checks.push({ check: 'Income Floor Cap', actual: `₹${body.sum_assured.toLocaleString('en-IN')}`, threshold: `≤ ₹${floor.sa_cap.toLocaleString('en-IN')}`, detail: floor.label, decision: 'COUNTER_OFFER', message: 'Requested cover exceeds income-band cap.' })
      finReasons.push(`Cover capped at ₹${floor.sa_cap.toLocaleString('en-IN')} for this salary range.`)
    } else {
      checks.push({ check: 'Income Floor', actual: `₹${income.toLocaleString('en-IN')}`, threshold: '≥ ₹2,00,000', detail: floor.label, decision: 'STP_ACCEPT', message: 'Meets income floor requirement.' })
    }

    const hlvCfg = uwRulesData.hlv_ratio
    if (hlv_ratio > hlvCfg.counter_offer_max) {
      escalate('DECLINE')
      checks.push({ check: 'HLV Ratio', actual: `${hlv_ratio}×`, threshold: `≤ ${hlvCfg.stp_max}×`, detail: `Max HLV ₹${hlv.max_hlv.toLocaleString('en-IN')}`, decision: 'DECLINE', message: 'Requested cover exceeds 1.5× HLV.' })
      finReasons.push('Requested Sum Assured exceeds 1.5× Human Life Value.')
    } else if (hlv_ratio > hlvCfg.manual_max) {
      escalate('COUNTER_OFFER')
      suggestedSa = Math.min(suggestedSa ?? Infinity, Math.floor(hlv.max_hlv / 100000) * 100000)
      checks.push({ check: 'HLV Ratio', actual: `${hlv_ratio}×`, threshold: `≤ ${hlvCfg.stp_max}×`, detail: `Max HLV ₹${hlv.max_hlv.toLocaleString('en-IN')}`, decision: 'COUNTER_OFFER', message: 'Counter-offer within 1.0× HLV recommended.' })
      finReasons.push(`Sum Assured exceeds 1.25× HLV; counter-offered at ₹${suggestedSa.toLocaleString('en-IN')}.`)
    } else if (hlv_ratio > hlvCfg.stp_max) {
      escalate('MANUAL_REVIEW')
      checks.push({ check: 'HLV Ratio', actual: `${hlv_ratio}×`, threshold: `≤ ${hlvCfg.stp_max}×`, detail: `Max HLV ₹${hlv.max_hlv.toLocaleString('en-IN')}`, decision: 'MANUAL_REVIEW', message: 'Requires income proof review.' })
      finReasons.push('HLV ratio between 1.0× and 1.25× requires manual review.')
    } else {
      checks.push({ check: 'HLV Ratio', actual: `${hlv_ratio}×`, threshold: `≤ ${hlvCfg.stp_max}×`, detail: `Max HLV ₹${hlv.max_hlv.toLocaleString('en-IN')}`, decision: 'STP_ACCEPT', message: 'Within Human Life Value guidelines.' })
    }

    const pirCfg = uwRulesData.pir
    if (pir > pirCfg.elevated_max) {
      escalate('COUNTER_OFFER')
      flags.push('HIGH_PIR')
      checks.push({ check: 'Premium-to-Income (PIR)', actual: `${(pir * 100).toFixed(1)}%`, threshold: '≤ 15%', detail: 'Total annual insurance outlay / assessed income', decision: 'COUNTER_OFFER', message: 'Premium exceeds 20% of assessed income.' })
      finReasons.push('Premium-to-Income ratio exceeds 20% affordability threshold.')
    } else if (pir > pirCfg.acceptable_max) {
      escalate('MANUAL_REVIEW')
      flags.push('ELEVATED_PIR')
      checks.push({ check: 'Premium-to-Income (PIR)', actual: `${(pir * 100).toFixed(1)}%`, threshold: '≤ 15%', detail: 'Total annual insurance outlay / assessed income', decision: 'MANUAL_REVIEW', message: 'Elevated PIR (15%–20%) needs bank statements.' })
      finReasons.push('Elevated PIR between 15% and 20%.')
    } else {
      checks.push({ check: 'Premium-to-Income (PIR)', actual: `${(pir * 100).toFixed(1)}%`, threshold: '≤ 15%', detail: 'Total annual insurance outlay / assessed income', decision: 'STP_ACCEPT', message: 'Affordable premium outlay.' })
    }

    const financial: FinancialAssessment = {
      decision: finDecision,
      hlv,
      hlv_ratio,
      pir,
      checks,
      suggested_sum_assured: suggestedSa,
      flags,
      reasons: finReasons.length ? finReasons : ['All financial underwriting checks passed within STP limits.'],
    }
    emit(s, run, 'Financial UW Agent', 'DECISION', `Financial underwriting: ${finDecision} (HLV ${hlv_ratio}×, PIR ${(pir * 100).toFixed(1)}%)`, { hlv_ratio, pir }, 'financial', finDecision === 'STP_ACCEPT' ? 'done' : 'warning')

    await wait(180)
    emit(s, run, 'Decision Agent', 'THINKING', 'Synthesizing final underwriting decision & required documents…', null, 'decision', 'running')
    await wait(240)

    const finalDecision: DecisionCode =
      SEVERITY[medical.decision] >= SEVERITY[financial.decision] ? medical.decision : financial.decision

    const reasons: DecisionReason[] = [
      ...medical.reasons.map((m) => ({ source: 'Medical Risk', decision: medical.decision, message: m })),
      ...financial.reasons.map((m) => ({ source: 'Financial UW', decision: financial.decision, message: m })),
    ]

    const docBand =
      uwRulesData.documents_by_sa.find((d) => d.max_sa === null || body.sum_assured <= d.max_sa) ??
      uwRulesData.documents_by_sa[0]
    const docs = new Set<string>(docBand.docs)
    if (finalDecision === 'MANUAL_REVIEW') uwRulesData.manual_review_docs.forEach((d) => docs.add(d))
    if (flags.includes('ELEVATED_PIR')) uwRulesData.elevated_pir_docs.forEach((d) => docs.add(d))

    emit(s, run, 'Decision Agent', 'DECISION', `Final Decision: ${DECISION_LABELS[finalDecision]}`, { decision: finalDecision }, 'decision', finalDecision === 'STP_ACCEPT' || finalDecision === 'RATED' ? 'done' : 'warning')
    emit(s, run, 'Orchestrator', 'DONE', 'All agents finished', { ok: true, flow: 'quote' }, 'plan')

    const fallbackNarrative = `${profile.name} (${profile.age} yrs) was evaluated for ${rawProduct.name} with ₹${body.sum_assured.toLocaleString('en-IN')} cover over ${body.policy_term} years.`
    const llmNarrative = await generateWithVertexLlm({
      systemInstruction:
        'You are CoverNova’s life insurance illustration assistant. Write 2 concise, friendly plain-English sentences explaining the calculated premium, HLV adequacy, and key financial/medical inputs. Never invent numbers or alter the premium.',
      prompt: JSON.stringify({
        applicant_age: profile.age,
        product: rawProduct.name,
        insurer: rawProduct.insurer,
        sum_assured_inr: body.sum_assured,
        policy_term_years: body.policy_term,
        mode: body.mode,
        instalment_with_gst_inr: premium?.total_instalment ?? null,
        hlv_max_inr: financial.hlv.max_hlv,
        hlv_ratio: financial.hlv_ratio,
        pir_pct: Number((financial.pir * 100).toFixed(1)),
        medical_emr_points: medical.emr_total,
        medical_loading_pct: medical.loading_pct,
      }),
      maxOutputTokens: 180,
      temperature: 0.2,
      timeoutMs: 9000,
    })

    const quote: Quote = {
      quote_id: `Q-${Math.random().toString(16).slice(2, 12).toUpperCase()}`,
      created_at: new Date().toISOString(),
      run_id: run,
      session_id: s.id,
      disclaimer: 'Illustrative quotation generated by CoverNova agentic engine using policy-aligned rates.',
      product: {
        code: rawProduct.code,
        name: rawProduct.name,
        insurer: rawProduct.insurer,
        uin: rawProduct.uin,
        type: rawProduct.type,
        category: rawProduct.category,
      },
      applicant: {
        name: profile.name,
        age: profile.age,
        gender: profile.gender,
        aadhaar_masked: profile.aadhaar_masked,
        state: profile.address.state,
        district: profile.address.district,
        dob: profile.dob,
        bancs_customer: profile.bancs_customer ?? null,
        associated_policies: profile.associated_policies ?? [],
        policy_multiplicity: profile.policy_multiplicity ?? null,
      },
      inputs: {
        annual_income: income,
        income_band: { code: band.code, label: band.label },
        smoker: body.smoker,
        sum_assured: body.sum_assured,
        policy_term: body.policy_term,
        ppt: body.ppt,
        ppt_years: premium.ppt_years ?? resolvePptYears(body.ppt, body.policy_term),
        mode: premium.mode,
        existing_premiums: body.existing_premiums,
        conditions: medical.items.map(({ code, name, system }) => ({ code, name, system })),
      },
      decision: finalDecision,
      decision_label: DECISION_LABELS[finalDecision],
      reasons,
      documents: [...docs],
      suggested_sum_assured: suggestedSa,
      premium: finalDecision === 'DECLINE' ? null : premium,
      underwriting: { medical, financial },
      assumptions: [
        'Assessed income uses the prudent lower bound of the selected salary range.',
        'GST applied at 18% on base + loading + modal adjustments.',
      ],
      narrative: llmNarrative?.text || fallbackNarrative,
      can_proceed: finalDecision !== 'DECLINE',
    }

    quotes.set(quote.quote_id, quote)
    return quote
  },

  async getQuote(quoteId: string): Promise<Quote> {
    const q = quotes.get(quoteId)
    if (!q) throw new Error('Quote not found in this browser session.')
    return q
  },

  async ask(sessionId: string, question: string, quoteId?: string): Promise<{ answer: string; sources: string[] }> {
    const s = getSession(sessionId)
    const q = quoteId ? quotes.get(quoteId) : undefined

    const llmReply = await generateWithVertexLlm({
      systemInstruction:
        'You are CoverNova’s Insurance Illustrations AI Agent. Answer the user’s question accurately in 2–4 concise, jargon-free sentences using ONLY the provided session/quotation facts. Do not invent numbers.',
      prompt: JSON.stringify({
        question,
        profile: s.profile ? { age: s.profile.age, gender: s.profile.gender, state: s.profile.address.state } : null,
        selected_product_code: s.selectedCode,
        recommended_product_code: s.recommendedCode,
        quote: q
          ? {
              quote_id: q.quote_id,
              product: q.product.name,
              sum_assured: q.inputs.sum_assured,
              policy_term: q.inputs.policy_term,
              mode: q.inputs.mode,
              premium_total_instalment: q.premium?.total_instalment ?? null,
              gst_pct: q.premium?.gst_pct ?? 18,
              hlv_max: q.underwriting.financial.hlv.max_hlv,
              hlv_ratio: q.underwriting.financial.hlv_ratio,
              pir_pct: Number((q.underwriting.financial.pir * 100).toFixed(1)),
              emr_points: q.underwriting.medical.emr_total,
              medical_loading_pct: q.underwriting.medical.loading_pct,
              documents: q.documents,
            }
          : null,
      }),
      maxOutputTokens: 260,
      temperature: 0.2,
      timeoutMs: 10000,
    })

    if (llmReply?.text) {
      return {
        answer: llmReply.text,
        sources: [`Vertex AI · ${llmReply.model}`, q ? `Quote ${q.quote_id}` : 'CoverNova Session Context'],
      }
    }

    const lower = question.toLowerCase()
    if (lower.includes('hlv') || lower.includes('income')) {
      return {
        answer: q
          ? `Your Human Life Value (HLV) multiplier is ${q.underwriting.financial.hlv.multiplier}× on assessed income ₹${q.underwriting.financial.hlv.annual_income.toLocaleString('en-IN')}, giving a max HLV of ₹${q.underwriting.financial.hlv.max_hlv.toLocaleString('en-IN')} (current ratio ${q.underwriting.financial.hlv_ratio}×).`
          : 'Human Life Value multiplies your prudent annual salary band lower bound by an age-based factor (30× up to age 35, 25× for 36–45, 18× for 46–50).',
        sources: ['uw_rules.json · hlv_multipliers'],
      }
    }
    if (lower.includes('medical') || lower.includes('emr') || lower.includes('loading')) {
      return {
        answer: q
          ? `Medical Risk Agent computed ${q.underwriting.medical.emr_total} EMR points (${q.underwriting.medical.decision}) with ${q.underwriting.medical.loading_pct}% health loading.`
          : 'EMR ≤ 50 points qualifies for Standard STP; 51–100 points adds 25%–50% rating; 101–150 triggers Manual Review.',
        sources: ['diseases.json', 'uw_rules.json · medical'],
      }
    }
    if (lower.includes('gst') || lower.includes('premium') || lower.includes('tax')) {
      return {
        answer: q?.premium
          ? `Net annual premium is ₹${q.premium.net_annual_premium.toLocaleString('en-IN')}, plus ${q.premium.gst_pct}% GST (₹${q.premium.gst_amount.toLocaleString('en-IN')}) for a total instalment of ₹${q.premium.total_instalment.toLocaleString('en-IN')}.`
          : 'Premiums are computed per ₹1,000 Sum Assured from the age/gender/smoker rate table, adjusted for high-SA rebates, PPT factor, medical loading, and 18% GST.',
        sources: ['rate_table.json'],
      }
    }
    return {
      answer: q
        ? `Case ${q.quote_id} for ${q.applicant.name} (${q.product.name}) received decision "${q.decision_label}". Required documents: ${q.documents.join(', ')}.`
        : s.profile
          ? `Verified applicant ${s.profile.name} (${s.profile.age} yrs). Recommended product: ${s.recommendedCode ?? 'None'}. Ask about HLV, PIR, medical EMR, GST, or documents!`
          : 'Verify an Aadhaar profile first (e.g. 2468 1357 9026 with any 6-digit OTP) and I can explain every underwriting rule in detail.',
      sources: ['CoverNova Agentic Underwriting Engine'],
    }
  },
}
