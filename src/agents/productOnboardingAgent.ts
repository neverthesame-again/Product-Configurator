/**
 * Product Onboarding Agent — browser-side orchestrator.
 *
 * Takes 1–3 uploaded documents for a new product, reads their bytes, invokes the
 * server-side agent in parallel (`profile` + `structure`), validates & normalises
 * the extracted fields, maps a BaNCS rating basis & fetches a live sample premium,
 * builds buyer-advisor & underwriting recommendation signals, and generates full
 * ProductConfig & ValidationField structures so the new product behaves identically
 * to CoverNova's flagship plans.
 */
import { calculationApi } from '@/api/calculationApi'
import { generateHaikuPremiumGroovyScript, generatePremiumGroovyScript } from '@/agents/premiumScriptGenerator'
import {
  ATTRIBUTES,
  EVENTS,
  RATE_TABLES,
  type DocCategory,
  type DocSummary,
  type Product,
  type ProductConfig,
  type RateTable,
  type Row,
  type ValidationField,
  type WorkflowDoc,
} from '@/data/mock'
import type {
  AgentAdvisorFit,
  AgentBenefit,
  AgentCalcRule,
  AgentComparison,
  AgentDocumentSummary,
  AgentEligibility,
  AgentHighlight,
  AgentHowItWorksStep,
  AgentKeyFact,
  AgentLogEntry,
  AgentProductCategory,
  AgentProfile,
  AgentRider,
  AgentRunState,
  AgentSamplePremium,
  AgentStepId,
  AgentStepState,
  AgentTerm,
  RatingBasis,
} from './onboardingTypes'

const POLICY_EVENT_NAMES = EVENTS.map((e) => e.name)
const VALID_TYPES: Product['type'][] = ['Protection', 'Health', 'Savings', 'Retirement']
const VALID_LOBS: Product['lob'][] = ['Individual', 'Group']
const VALID_MODES = ['YEARLY', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY', 'SINGLE'] as const
const VALID_PPTS = [
  'REGULAR',
  'LIMITED_5',
  'LIMITED_7',
  'LIMITED_10',
  'LIMITED_12',
  'LIMITED_15',
  'LIMITED_20',
  'LIMITED_TERM_MINUS_5',
  'SINGLE',
] as const

const MAX_INLINE_BYTES = 18 * 1024 * 1024

const NAME_NOISE_WORDS =
  /\b(sample|policy|document|documents|doc|file|pdf|brochure|filing|proposal|form|claim|claims|manual|schedule|wording|terms|conditions|copy|scan|final|draft|new|with|logo|pd|fu|uin|plan|product|insurance|untitled|download)\b/gi

/**
 * Guardrail rejecting raw filenames, UIN codes, fiscal-year codes (e.g. "130N104V01 2021 22"),
 * or generic document labels from being saved as an official product name.
 */
export function isInvalidProductName(candidate: string, docNames: string[] = []): boolean {
  const trimmed = (candidate || '').trim()
  if (!trimmed) return true
  if (/\.(pdf|docx?|xlsx?|png|jpe?g|webp|tiff?)$/i.test(trimmed)) return true
  if (trimmed.includes('_')) return true

  const meaningful = trimmed
    .replace(/(?<![A-Z0-9])\d{3}[NL]\d{3}V\d{2}(?![A-Z0-9])/gi, ' ')
    .replace(/(?<![A-Z0-9])20\d{2}[-/\s]?\d{2,4}(?![A-Z0-9])/g, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(NAME_NOISE_WORDS, ' ')
    .replace(/[^a-zA-Z]/g, '')

  if (meaningful.length < 4) return true

  const norm = (s: string) =>
    s
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-z0-9]+/gi, ' ')
      .trim()
      .toLowerCase()
  const normCandidate = norm(trimmed)
  for (const fn of docNames) {
    if (norm(fn) === normCandidate && (/\d{3}[nl]\d{3}v\d{2}/i.test(trimmed) || /20\d{2}/.test(trimmed))) {
      return true
    }
  }
  return false
}

export function createInitialSteps(): AgentStepState[] {
  return [
    {
      id: 'ingest',
      title: 'Ingest documents',
      description: 'Inspecting uploaded files and preparing PDF / image content for reading.',
      status: 'pending',
      detail: 'Waiting to start',
    },
    {
      id: 'profile',
      title: 'Identify product & eligibility',
      description: 'Reading insurer, UIN, category, entry age, term, sum assured and payment options.',
      status: 'pending',
      detail: 'Waiting',
    },
    {
      id: 'structure',
      title: 'Extract benefits, riders & rules',
      description: 'Capturing base benefits, optional riders, policy terms, exclusions and formulas.',
      status: 'pending',
      detail: 'Waiting',
    },
    {
      id: 'validate',
      title: 'Validate & normalise',
      description: 'Checking IRDAI UIN format, age/term consistency and policy event mappings.',
      status: 'pending',
      detail: 'Waiting',
    },
    {
      id: 'rating',
      title: 'Map rating basis & sample quote',
      description: 'Assigning a BaNCS calculation rating basis and computing an illustrative quote.',
      status: 'pending',
      detail: 'Waiting',
    },
    {
      id: 'recommend',
      title: 'Build recommendation profile',
      description: 'Preparing buyer-advisor fit tags and underwriting catalogue metadata.',
      status: 'pending',
      detail: 'Waiting',
    },
    {
      id: 'publish',
      title: 'Publish to catalogue',
      description: 'Saving the product, configuration and agent profile to the local SQL database.',
      status: 'pending',
      detail: 'Waiting',
    },
  ]
}

export function createInitialAgentRun(): AgentRunState {
  return {
    status: 'idle',
    steps: createInitialSteps(),
    log: [],
    preview: {},
    profile: null,
    productId: null,
    startedAt: null,
    finishedAt: null,
    error: null,
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n))
}

function asStr(v: unknown, fallback = ''): string {
  return typeof v === 'string' && v.trim() ? v.trim() : fallback
}

function asInt(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v)
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v.replace(/[^\d.-]/g, ''))
    if (Number.isFinite(n)) return Math.round(n)
  }
  return null
}

function asNum(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v.replace(/[^\d.-]/g, ''))
    if (Number.isFinite(n)) return n
  }
  return null
}

function asStrArray(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return v.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean)
}

function detectMimeType(file: File): string | null {
  const m = (file.type || '').toLowerCase()
  if (['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif'].includes(m)) return m
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'pdf') return 'application/pdf'
  if (ext === 'png') return 'image/png'
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg'
  if (ext === 'webp') return 'image/webp'
  return null
}

function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const idx = result.indexOf(',')
      resolve(idx >= 0 ? result.slice(idx + 1) : result)
    }
    reader.onerror = () => reject(reader.error ?? new Error(`Failed to read ${file.name}`))
    reader.readAsDataURL(file)
  })
}

function mapPolicyEvent(raw: string): string {
  const s = raw.trim().toLowerCase()
  const exact = POLICY_EVENT_NAMES.find((e) => e.toLowerCase() === s)
  if (exact) return exact
  if (/create|propos|nomina|applic/.test(s)) return 'Create Proposal'
  if (/modif|assign|endorse|alter/.test(s)) return 'Modify Proposal'
  if (/issue|loan|incept|commence/.test(s)) return 'Issue Policy'
  if (/cancel|free.?look/.test(s)) return 'Cancel Policy'
  if (/grace|premium|pay|mode|lapse/.test(s)) return 'Premium Payment'
  if (/renew|reviv|addition|bonus/.test(s)) return 'Policy Renewal'
  if (/surrender|paid.?up|exit/.test(s)) return 'Surrender Policy'
  if (/regist|intimat|section 45|misstate/.test(s)) return 'Claim Registration'
  if (/claim|settl|death|matur|suicid|wait|benefit|payout/.test(s)) return 'Claim Settlement'
  return 'Issue Policy'
}

function normaliseEventsList(raw: string): string {
  const parts = raw
    .split(/[,;/|]+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(mapPolicyEvent)
  const unique = Array.from(new Set(parts))
  return unique.length ? unique.join(', ') : 'Claim Settlement'
}

function typeToCategory(type: Product['type']): AgentProductCategory {
  if (type === 'Health') return 'HEALTH'
  if (type === 'Savings') return 'SAVINGS'
  if (type === 'Retirement') return 'PENSION'
  return 'TERM'
}

export function inferRatingBasis(type: Product['type'], insurer: string, pptOptions: string[]): RatingBasis {
  const ins = insurer.toLowerCase()
  if (type === 'Health') return 'LIC-JA'
  if (type === 'Retirement') return 'AVIVA-DS'
  if (type === 'Savings') {
    if (ins.includes('lic') || ins.includes('life insurance corporation')) return 'LIC-BJ'
    if (pptOptions.includes('LIMITED_TERM_MINUS_5')) return 'LIC-BJ'
    if (ins.includes('aviva') || pptOptions.includes('LIMITED_10')) return 'AVIVA-DS'
    return 'LIC-BJ'
  }
  // Protection
  if (ins.includes('lic') || ins.includes('life insurance corporation')) return 'LIC-894'
  return 'AVIVA-LSP'
}

function defaultEligibilityForType(type: Product['type']): AgentEligibility {
  if (type === 'Health') {
    return {
      entryAgeMin: 18,
      entryAgeMax: 65,
      maturityAgeMin: null,
      maturityAgeMax: 80,
      policyTermMin: 10,
      policyTermMax: 40,
      sumAssuredMin: 100_000,
      sumAssuredMax: 1_000_000,
      premiumModes: ['YEARLY', 'HALF_YEARLY'],
      pptOptions: ['REGULAR'],
      minInstalmentPremium: null,
    }
  }
  if (type === 'Savings') {
    return {
      entryAgeMin: 18,
      entryAgeMax: 60,
      maturityAgeMin: 18,
      maturityAgeMax: 75,
      policyTermMin: 10,
      policyTermMax: 20,
      sumAssuredMin: 100_000,
      sumAssuredMax: null,
      premiumModes: ['YEARLY', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY'],
      pptOptions: ['LIMITED_10', 'LIMITED_TERM_MINUS_5'],
      minInstalmentPremium: null,
    }
  }
  if (type === 'Retirement') {
    return {
      entryAgeMin: 25,
      entryAgeMax: 60,
      maturityAgeMin: 40,
      maturityAgeMax: 75,
      policyTermMin: 10,
      policyTermMax: 25,
      sumAssuredMin: 200_000,
      sumAssuredMax: null,
      premiumModes: ['YEARLY', 'HALF_YEARLY'],
      pptOptions: ['LIMITED_10', 'REGULAR'],
      minInstalmentPremium: null,
    }
  }
  return {
    entryAgeMin: 18,
    entryAgeMax: 65,
    maturityAgeMin: 28,
    maturityAgeMax: 85,
    policyTermMin: 10,
    policyTermMax: 40,
    sumAssuredMin: 500_000,
    sumAssuredMax: null,
    premiumModes: ['YEARLY', 'HALF_YEARLY', 'MONTHLY'],
    pptOptions: ['REGULAR', 'LIMITED_10', 'LIMITED_15'],
    minInstalmentPremium: null,
  }
}

function defaultAdvisorForType(type: Product['type'], name: string, summary: string): AgentAdvisorFit {
  if (type === 'Health') {
    return {
      plainCategory: 'Fixed-benefit hospital & surgical cover',
      oneLinePlain: summary || `${name} pays fixed hospitalisation and surgical benefits directly to you.`,
      whatYouGetIfOutlive: 'Pure health cover — pays fixed cash benefits on hospitalisation or covered surgeries.',
      whatFamilyGets: 'Covers hospital cash, ICU, surgeries and day-care bills independent of actual hospital receipts.',
      goals: ['protection'],
      whoFor: ['spouse-kids', 'parents', 'self-milestone'],
      ageBrackets: ['18-30', '31-45', '46-50', '51+'],
      protectionScales: ['budget-essential', 'high-replacement'],
      payoutPreferences: ['lump-sum'],
      paymentPreferences: ['regular-pay'],
      flexibilityPriorities: ['simplicity', 'inflation-growth'],
    }
  }
  if (type === 'Savings' || type === 'Retirement') {
    return {
      plainCategory: type === 'Retirement' ? 'Guaranteed retirement income & savings' : 'Guaranteed savings with life cover',
      oneLinePlain: summary || `${name} builds a guaranteed future corpus while protecting your family along the way.`,
      whatYouGetIfOutlive: 'Guaranteed maturity payout plus any accrued additions or bonuses stated in the policy.',
      whatFamilyGets: 'Sum Assured on Death plus accrued additions paid to your nominee if you pass away during the term.',
      goals: ['savings'],
      whoFor: ['child-future', 'self-milestone', 'spouse-kids'],
      ageBrackets: ['18-30', '31-45', '46-50'],
      protectionScales: ['budget-essential'],
      payoutPreferences: ['lump-sum', 'five-year-stream'],
      paymentPreferences: ['limited-pay', 'regular-pay'],
      flexibilityPriorities: ['loan-liquidity', 'simplicity'],
    }
  }
  return {
    plainCategory: 'Pure family protection cover',
    oneLinePlain: summary || `${name} provides high-value financial protection for your family against life’s uncertainties.`,
    whatYouGetIfOutlive: 'Pure protection cover — focuses your premium on maximum life cover for your family.',
    whatFamilyGets: 'Full Sum Assured on Death payable to your nominee to replace income or settle liabilities.',
    goals: ['protection'],
    whoFor: ['spouse-kids', 'loan-shield', 'parents'],
    ageBrackets: ['18-30', '31-45', '46-50'],
    protectionScales: ['high-replacement', 'loan-linked', 'budget-essential'],
    payoutPreferences: ['lump-sum', 'monthly-income'],
    paymentPreferences: ['regular-pay', 'limited-pay'],
    flexibilityPriorities: ['simplicity', 'inflation-growth'],
  }
}

function buildFallbackStructure(type: Product['type'], name: string): {
  benefits: AgentBenefit[]
  riders: AgentRider[]
  terms: AgentTerm[]
  calcRules: AgentCalcRule[]
  exclusions: string[]
  keyFacts: AgentKeyFact[]
} {
  const benefits: AgentBenefit[] =
    type === 'Health'
      ? [
          {
            name: 'Hospital Cash Benefit',
            description: `Fixed daily cash benefit for hospitalisation covered under ${name}.`,
            eligibility: 'In-force policy after waiting period',
            conditions: 'Payable per policy schedule for eligible inpatient stays.',
            events: 'Claim Registration, Claim Settlement',
            page: '—',
          },
          {
            name: 'Major Surgical Benefit',
            description: 'Lump-sum payout on undergoing a covered surgical procedure.',
            eligibility: 'In-force policy',
            conditions: 'Percentage of surgical sum assured based on procedure category.',
            events: 'Claim Registration, Claim Settlement',
            page: '—',
          },
        ]
      : type === 'Savings' || type === 'Retirement'
        ? [
            {
              name: 'Maturity / Survival Benefit',
              description: `Guaranteed maturity or survival payout under ${name} upon surviving the policy term.`,
              eligibility: 'All due premiums paid',
              conditions: 'Policy must remain in-force through the maturity date.',
              events: 'Claim Settlement',
              page: '—',
            },
            {
              name: 'Death Benefit',
              description: 'Sum Assured on Death plus accrued additions payable to the nominee.',
              eligibility: 'Policy in-force during policy term',
              conditions: 'Not less than 105% of total premiums paid up to date of death.',
              events: 'Claim Registration, Claim Settlement',
              page: '—',
            },
          ]
        : [
            {
              name: 'Death Benefit',
              description: `Sum Assured on Death payable to the nominee under ${name} if the life assured passes away during the term.`,
              eligibility: 'In-force policy',
              conditions: 'Higher of 10× annualised premium, 105% of premiums paid, or Basic Sum Assured.',
              events: 'Claim Registration, Claim Settlement',
              page: '—',
            },
          ]

  const terms: AgentTerm[] = [
    { name: 'Free-look Period', description: 'Policyholder may return the policy within 15–30 days of receipt per IRDAI norms.', event: 'Cancel Policy', page: '—' },
    { name: 'Grace Period', description: '30 days for yearly/half-yearly/quarterly modes and 15 days for monthly mode.', event: 'Premium Payment', page: '—' },
    { name: 'Revival', description: 'Lapsed policy can be revived within 5 years from first unpaid premium.', event: 'Policy Renewal', page: '—' },
    { name: 'Suicide Exclusion', description: 'Standard IRDAI 12-month suicide clause applies from risk commencement or revival.', event: 'Claim Settlement', page: '—' },
  ]

  const calcRules: AgentCalcRule[] = [
    {
      name: 'Annualised Premium',
      formula: '(sumAssured / 1000) * tabularRate * pptFactor * modalFactor',
      inputs: 'sumAssured, tabularRate, pptFactor, modalFactor',
      output: 'instalmentPremium',
      event: 'Create Proposal',
      page: '—',
    },
    {
      name: 'Death Benefit Minimum Floor',
      formula: 'max(sumAssuredOnDeath, 1.05 * totalPremiumsPaid)',
      inputs: 'sumAssuredOnDeath, totalPremiumsPaid',
      output: 'deathBenefitPayable',
      event: 'Claim Settlement',
      page: '—',
    },
  ]

  return {
    benefits,
    riders: [],
    terms,
    calcRules,
    exclusions: ['Standard IRDAI suicide exclusion within 12 months of risk commencement or revival.'],
    keyFacts: [],
  }
}

/* ------------------------------------------------------------------ */
/* Agent HTTP call                                                     */
/* ------------------------------------------------------------------ */

interface ServerAgentResponse {
  task: 'profile' | 'structure' | 'premium' | 'premium-haiku'
  result: Record<string, unknown>
  elapsedMs: number
  attachedFiles: number
  finishReason: string | null
  usage?: { inputTokens: number | null; outputTokens: number | null }
}

async function callServerAgent(
  task: 'profile' | 'structure' | 'premium' | 'premium-haiku',
  payload: {
    files: Array<{ name: string; mimeType: string; dataBase64: string }>
    documents: Array<{ name: string; category: string }>
    hints: Partial<Record<'name' | 'insurer' | 'uin' | 'type' | 'lob', string>>
  },
  parentSignal?: AbortSignal,
): Promise<ServerAgentResponse> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 120_000)
  const onParentAbort = () => controller.abort()
  parentSignal?.addEventListener('abort', onParentAbort, { once: true })

  try {
    const res = await fetch('/api/agents/product-onboarding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task, ...payload }),
      signal: controller.signal,
    })
    const data = (await res.json().catch(() => ({}))) as ServerAgentResponse & { error?: string }
    if (!res.ok || !data?.result) {
      throw new Error(data?.error || `Agent ${task} task failed (${res.status})`)
    }
    return data
  } finally {
    window.clearTimeout(timer)
    parentSignal?.removeEventListener('abort', onParentAbort)
  }
}

/* ------------------------------------------------------------------ */
/* Main orchestrator                                                   */
/* ------------------------------------------------------------------ */

export interface RunOnboardingOptions {
  docs: WorkflowDoc[]
  getFile: (docId: string) => File | undefined
  /** User-supplied manual overrides (only fields listed in `editedFields` are applied). */
  hints: Partial<Record<'name' | 'insurer' | 'uin' | 'type' | 'lob', string>>
  /** Exact fields the user manually edited in Upload Documents. */
  editedFields: Array<'name' | 'insurer' | 'uin' | 'type' | 'lob'>
  /** Fallback metadata used only if the document cannot be read. */
  fallbackMeta: { name: string; insurer: string; uin: string; type: Product['type']; lob: Product['lob'] }
  onStep: (id: AgentStepId, patch: Partial<AgentStepState>) => void
  onLog: (step: AgentStepId, tone: AgentLogEntry['tone'], message: string) => void
  onPreview: (patch: Partial<AgentProfile>) => void
  signal?: AbortSignal
}

export async function runProductOnboardingAgent(opts: RunOnboardingOptions): Promise<AgentProfile> {
  const startedAt = Date.now()
  const { docs, getFile, hints, editedFields, fallbackMeta, onStep, onLog, onPreview, signal } = opts
  const editedSet = new Set(editedFields)
  const docNames = docs.map((d) => d.name)

  /* ---------------- 1. INGEST ---------------- */
  onStep('ingest', { status: 'running', startedAt: Date.now(), detail: `Inspecting ${docs.length} document(s)…` })

  const inlineFiles: Array<{ name: string; mimeType: string; dataBase64: string }> = []
  const readableDocNames = new Set<string>()
  const skippedReasons: string[] = []
  let totalBytes = 0

  for (const doc of docs.slice(0, 3)) {
    const file = getFile(doc.id)
    if (!file) {
      skippedReasons.push(`${doc.name}: file bytes unavailable (sample / title-only)`)
      continue
    }
    const mimeType = detectMimeType(file)
    if (!mimeType) {
      skippedReasons.push(`${doc.name}: format not directly readable; using document title`)
      continue
    }
    if (totalBytes + file.size > MAX_INLINE_BYTES) {
      skippedReasons.push(`${doc.name}: batch exceeded 18 MB inline limit; using document title`)
      continue
    }
    try {
      const dataBase64 = await readFileBase64(file)
      inlineFiles.push({ name: doc.name, mimeType, dataBase64 })
      readableDocNames.add(doc.name)
      totalBytes += file.size
    } catch {
      skippedReasons.push(`${doc.name}: could not read bytes`)
    }
  }

  const documentsPayload = docs.slice(0, 3).map((d) => ({ name: d.name, category: d.category }))
  const totalMb = (totalBytes / (1024 * 1024)).toFixed(1)

  if (inlineFiles.length > 0) {
    onStep('ingest', {
      status: 'done',
      finishedAt: Date.now(),
      detail: `Loaded ${inlineFiles.length} of ${docs.length} document(s) (${totalMb} MB) for direct reading.`,
      metric: `${inlineFiles.length} file${inlineFiles.length === 1 ? '' : 's'} · ${totalMb} MB`,
    })
    onLog('ingest', 'success', `Prepared ${inlineFiles.length} file(s) (${totalMb} MB) for document analysis.`)
  } else {
    onStep('ingest', {
      status: 'warning',
      finishedAt: Date.now(),
      detail: 'No binary PDF/image content available — analysing from document titles.',
      metric: 'Title-only mode',
    })
    onLog('ingest', 'warning', 'No readable PDF/image bytes found; running in title-only mode.')
  }
  for (const r of skippedReasons) onLog('ingest', 'info', r)

  /* ---------------- 2 & 3. PROFILE + STRUCTURE IN PARALLEL ---------------- */
  onStep('profile', {
    status: 'running',
    startedAt: Date.now(),
    detail: inlineFiles.length ? 'Reading product identity, eligibility & positioning from document(s)…' : 'Inferring product profile from document titles…',
  })
  onStep('structure', {
    status: 'running',
    startedAt: Date.now(),
    detail: inlineFiles.length ? 'Extracting benefits, riders, policy terms & calculation formulas…' : 'Drafting policy structure from document titles…',
  })
  onLog('profile', 'info', 'Dispatched parallel document analysis (profile + structure).')

  const explicitHints: Partial<Record<'name' | 'insurer' | 'uin' | 'type' | 'lob', string>> = {}
  for (const key of editedFields) {
    const val = hints[key]?.trim()
    if (val) explicitHints[key] = val
  }

  const apiPayload = {
    files: inlineFiles,
    documents: documentsPayload,
    hints: explicitHints,
  }

  let rawProfile: Record<string, unknown> | null = null
  let rawStructure: Record<string, unknown> | null = null
  let profileFailed = false
  let structureFailed = false

  const profilePromise = callServerAgent('profile', apiPayload, signal)
    .then((resp) => {
      rawProfile = resp.result
      const sec = (resp.elapsedMs / 1000).toFixed(1)
      const pName = asStr(resp.result.name, fallbackMeta.name)
      const pUin = asStr(resp.result.uin, fallbackMeta.uin)
      const pType = VALID_TYPES.includes(resp.result.type as Product['type'])
        ? (resp.result.type as Product['type'])
        : fallbackMeta.type
      onStep('profile', {
        status: 'done',
        finishedAt: Date.now(),
        detail: `Identified "${pName}" (${pType}${pUin ? ` · ${pUin}` : ''}) in ${sec}s.`,
        metric: `${sec}s`,
      })
      onLog('profile', 'success', `Product identified: ${pName} — ${asStr(resp.result.insurer, fallbackMeta.insurer)} (${pUin || 'UIN pending'}).`)
      onPreview({
        name: pName,
        insurer: asStr(resp.result.insurer, fallbackMeta.insurer),
        uin: pUin,
        type: pType,
        badge: asStr(resp.result.badge),
        tagline: asStr(resp.result.tagline),
        summary: asStr(resp.result.summary),
        perks: asStrArray(resp.result.perks).slice(0, 2),
        keyMetricLabel: asStr(resp.result.keyMetricLabel),
        keyMetricValue: asStr(resp.result.keyMetricValue),
        confidence: typeof resp.result.confidence === 'number' ? resp.result.confidence : undefined,
      })
    })
    .catch((err) => {
      profileFailed = true
      const msg = err instanceof Error ? err.message : 'Profile extraction failed'
      onStep('profile', {
        status: 'warning',
        finishedAt: Date.now(),
        detail: 'Agent endpoint unavailable — using rule-based profile fallback.',
        metric: 'Fallback',
      })
      onLog('profile', 'warning', `Profile extraction fell back to local template: ${msg}`)
    })

  const structurePromise = callServerAgent('structure', apiPayload, signal)
    .then((resp) => {
      rawStructure = resp.result
      const sec = (resp.elapsedMs / 1000).toFixed(1)
      const bCount = Array.isArray(resp.result.benefits) ? resp.result.benefits.length : 0
      const rCount = Array.isArray(resp.result.riders) ? resp.result.riders.length : 0
      const tCount = Array.isArray(resp.result.terms) ? resp.result.terms.length : 0
      const cCount = Array.isArray(resp.result.calcRules) ? resp.result.calcRules.length : 0
      onStep('structure', {
        status: 'done',
        finishedAt: Date.now(),
        detail: `Extracted ${bCount} benefits, ${rCount} riders, ${tCount} policy terms & ${cCount} formulas in ${sec}s.`,
        metric: `${bCount}B · ${rCount}R · ${tCount}T`,
      })
      onLog('structure', 'success', `Structure extracted: ${bCount} benefits, ${rCount} riders, ${tCount} terms, ${cCount} formulas.`)
      onPreview({
        benefits: Array.isArray(resp.result.benefits) ? (resp.result.benefits as AgentBenefit[]) : [],
        riders: Array.isArray(resp.result.riders) ? (resp.result.riders as AgentRider[]) : [],
        terms: Array.isArray(resp.result.terms) ? (resp.result.terms as AgentTerm[]) : [],
        calcRules: Array.isArray(resp.result.calcRules) ? (resp.result.calcRules as AgentCalcRule[]) : [],
      })
    })
    .catch((err) => {
      structureFailed = true
      const msg = err instanceof Error ? err.message : 'Structure extraction failed'
      onStep('structure', {
        status: 'warning',
        finishedAt: Date.now(),
        detail: 'Using standard IRDAI benefit & rule templates.',
        metric: 'Fallback',
      })
      onLog('structure', 'warning', `Structure extraction fell back to local template: ${msg}`)
    })

  // Premium logic: run Vertex AI (Gemini) AND Claude Haiku in parallel for the Deviation Model.
  let premiumScript: string | null = null
  let haikuPremiumScript: string | null = null
  let premiumNotes: string[] = []
  const premiumPromise = inlineFiles.length
    ? callServerAgent('premium', apiPayload, signal)
        .then((resp) => {
          premiumNotes = asStrArray(resp.result.notes)
          if (resp.result.hasPremiumLogic === true) premiumScript = asStr(resp.result.script, '') || null
        })
        .catch((err) => {
          onLog('rating', 'warning', `Premium logic extraction failed: ${err instanceof Error ? err.message : 'unknown error'}`)
        })
    : Promise.resolve()

  const haikuPremiumPromise = inlineFiles.length
    ? callServerAgent('premium-haiku', apiPayload, signal)
        .then((resp) => {
          if (resp.result.hasPremiumLogic === true) haikuPremiumScript = asStr(resp.result.script, '') || null
        })
        .catch(() => {
          // Haiku API optional locally — deterministic challenger script generated below
        })
    : Promise.resolve()

  await Promise.all([profilePromise, structurePromise, premiumPromise, haikuPremiumPromise])

  /* ---------------- 4. VALIDATE & NORMALISE ---------------- */
  onStep('validate', { status: 'running', startedAt: Date.now(), detail: 'Validating UIN, eligibility ranges & policy events…' })

  const rp = (rawProfile ?? {}) as Record<string, unknown>
  const rs = (rawStructure ?? {}) as Record<string, unknown>

  const warnings: string[] = [...asStrArray(rp.warnings)]
  if (rp.isInsuranceProduct === false) {
    warnings.unshift('The uploaded document may not be a standard insurance policy document — please verify all fields.')
  }
  if (profileFailed && structureFailed) {
    warnings.unshift('Document reading service was unreachable — profile was built from filenames and standard templates.')
  } else if (inlineFiles.length === 0) {
    warnings.unshift('Values were derived from document titles only — verify against the official policy wording.')
  }

  let type: Product['type'] = VALID_TYPES.includes(rp.type as Product['type'])
    ? (rp.type as Product['type'])
    : fallbackMeta.type
  let lob: Product['lob'] = VALID_LOBS.includes(rp.lob as Product['lob']) ? (rp.lob as Product['lob']) : fallbackMeta.lob
  let name = asStr(rp.name, '')
  let insurer = asStr(rp.insurer, fallbackMeta.insurer)
  let uin = asStr(rp.uin, '').toUpperCase()

  // Apply ONLY the specific fields the user explicitly edited in Upload Documents
  if (editedSet.has('name') && hints.name?.trim()) name = hints.name.trim()
  if (editedSet.has('insurer') && hints.insurer?.trim()) insurer = hints.insurer.trim()
  if (editedSet.has('uin') && hints.uin?.trim()) uin = hints.uin.trim().toUpperCase()
  if (editedSet.has('type') && hints.type && VALID_TYPES.includes(hints.type as Product['type'])) {
    type = hints.type as Product['type']
  }
  if (editedSet.has('lob') && hints.lob && VALID_LOBS.includes(hints.lob as Product['lob'])) {
    lob = hints.lob as Product['lob']
  }

  // Product Name Guardrail: never allow raw filenames, UIN codes, or fiscal-year tokens as Product Name
  if (isInvalidProductName(name, docNames)) {
    const rawKeyFacts = Array.isArray(rs.keyFacts) ? rs.keyFacts : []
    const kfName = rawKeyFacts
      .map((item) => (item && typeof item === 'object' ? (item as Record<string, unknown>) : null))
      .find(
        (o) =>
          o &&
          typeof o.field === 'string' &&
          /product\s*name|plan\s*name/i.test(o.field) &&
          typeof o.value === 'string' &&
          !isInvalidProductName(o.value, docNames),
      )
    if (kfName && typeof kfName.value === 'string') {
      name = kfName.value.trim()
    } else if (!isInvalidProductName(fallbackMeta.name, docNames)) {
      name = fallbackMeta.name
      warnings.push('Product name was not confirmed inside the document — verify the official plan name in Config Studio.')
    } else {
      const shortInsurer = insurer && insurer !== 'CoverNova Partner Insurer' ? insurer.split(/\s+/).slice(0, 2).join(' ') : ''
      name = shortInsurer ? `${shortInsurer} ${type} Plan` : `Unidentified ${type} Plan (Review Required)`
      warnings.push('Product name guardrail blocked using a filename or UIN code as the product name — please confirm the official name in Config Studio.')
    }
  }

  const uinValid = /^\d{3}[NL]\d{3}V\d{2}$/.test(uin)
  if (!uin) {
    uin = fallbackMeta.uin
    warnings.push('IRDAI UIN was not found in the document — assigned a placeholder UIN for review.')
  } else if (!uinValid && !uin.startsWith('CN-')) {
    warnings.push(`UIN "${uin}" does not match standard IRDAI format (e.g. 512N339V01) — verify in Config Studio.`)
  }

  const category = typeToCategory(type)
  const linkage: AgentProfile['linkage'] =
    rp.linkage === 'Unit-Linked' || (uinValid && uin[3] === 'L') ? 'Unit-Linked' : 'Non-Linked'
  const participation: AgentProfile['participation'] =
    rp.participation === 'Participating' ? 'Participating' : 'Non-Participating'

  // Eligibility normalisation
  const defElig = defaultEligibilityForType(type)
  const rawElig = (rp.eligibility && typeof rp.eligibility === 'object' ? rp.eligibility : {}) as Record<string, unknown>

  const entryAgeMin = clamp(asInt(rawElig.entryAgeMin) ?? defElig.entryAgeMin, 0, 80)
  const entryAgeMax = clamp(Math.max(entryAgeMin + 1, asInt(rawElig.entryAgeMax) ?? defElig.entryAgeMax), 1, 90)
  const maturityAgeMinRaw = asInt(rawElig.maturityAgeMin)
  const maturityAgeMaxRaw = asInt(rawElig.maturityAgeMax)
  const maturityAgeMin = maturityAgeMinRaw !== null ? clamp(maturityAgeMinRaw, 18, 100) : defElig.maturityAgeMin
  const maturityAgeMax =
    maturityAgeMaxRaw !== null ? clamp(Math.max(entryAgeMax, maturityAgeMaxRaw), 18, 105) : defElig.maturityAgeMax
  const policyTermMin = clamp(asInt(rawElig.policyTermMin) ?? defElig.policyTermMin, 1, 60)
  const policyTermMax = clamp(Math.max(policyTermMin, asInt(rawElig.policyTermMax) ?? defElig.policyTermMax), 1, 65)

  const saMinRaw = asNum(rawElig.sumAssuredMin)
  const saMaxRaw = asNum(rawElig.sumAssuredMax)
  const sumAssuredMin = saMinRaw && saMinRaw >= 1000 ? Math.round(saMinRaw) : defElig.sumAssuredMin
  const sumAssuredMax =
    saMaxRaw && sumAssuredMin && saMaxRaw >= sumAssuredMin ? Math.round(saMaxRaw) : defElig.sumAssuredMax

  const modes = asStrArray(rawElig.premiumModes)
    .map((m) => m.toUpperCase())
    .filter((m): m is (typeof VALID_MODES)[number] => (VALID_MODES as readonly string[]).includes(m))
  const premiumModes = modes.length ? Array.from(new Set(modes)) : defElig.premiumModes

  const ppts = asStrArray(rawElig.pptOptions)
    .map((p) => p.toUpperCase())
    .filter((p): p is (typeof VALID_PPTS)[number] => (VALID_PPTS as readonly string[]).includes(p))
  const pptOptions = ppts.length ? Array.from(new Set(ppts)) : defElig.pptOptions

  const minInstalmentPremium = asNum(rawElig.minInstalmentPremium)

  const eligibility: AgentEligibility = {
    entryAgeMin,
    entryAgeMax,
    maturityAgeMin,
    maturityAgeMax,
    policyTermMin,
    policyTermMax,
    sumAssuredMin,
    sumAssuredMax,
    premiumModes,
    pptOptions,
    minInstalmentPremium: minInstalmentPremium && minInstalmentPremium > 0 ? Math.round(minInstalmentPremium) : null,
  }

  // Positioning copy
  const summary = asStr(
    rp.summary,
    `${name} is a ${linkage.toLowerCase()}, ${participation.toLowerCase()} ${type.toLowerCase()} plan from ${insurer} for ${lob.toLowerCase()} policyholders.`,
  )
  const tagline = asStr(rp.tagline, `${linkage} ${participation} ${type} Plan · ${insurer}`)
  const badge = asStr(rp.badge, type === 'Health' ? 'Health Shield' : type === 'Savings' ? 'Guaranteed Savings' : type === 'Retirement' ? 'Retirement Plan' : 'Life Protection')

  const rawPerks = asStrArray(rp.perks)
  const perks: string[] = [
    rawPerks[0] ?? `Entry age ${entryAgeMin}–${entryAgeMax} yrs`,
    rawPerks[1] ?? `Term ${policyTermMin}–${policyTermMax} yrs · ${premiumModes[0].replace('_', ' ').toLowerCase()}`,
  ]

  const keyMetricLabel = asStr(rp.keyMetricLabel, sumAssuredMin ? 'Min Sum Assured' : 'Policy Term')
  const keyMetricValue = asStr(
    rp.keyMetricValue,
    sumAssuredMin
      ? sumAssuredMin >= 100_000
        ? `₹${(sumAssuredMin / 100_000).toFixed(sumAssuredMin % 100_000 === 0 ? 0 : 1)}L+`
        : `₹${sumAssuredMin.toLocaleString('en-IN')}`
      : `${policyTermMin}–${policyTermMax} yrs`,
  )

  const bestFor = asStrArray(rp.bestFor).slice(0, 3)
  if (!bestFor.length) {
    bestFor.push(
      type === 'Health' ? 'Families seeking fixed hospital & surgery cover' : type === 'Savings' ? 'Savers seeking guaranteed milestone payouts' : 'Earners securing their family’s financial future',
      `Applicants aged ${entryAgeMin}–${entryAgeMax} years`,
    )
  }

  const rawHighlights = Array.isArray(rp.highlights) ? rp.highlights : []
  const highlights: AgentHighlight[] = rawHighlights
    .slice(0, 3)
    .map((h) => {
      const o = (h && typeof h === 'object' ? h : {}) as Record<string, unknown>
      return {
        label: asStr(o.label, 'Key Feature'),
        value: asStr(o.value, '—'),
        detail: asStr(o.detail, 'As specified in the policy schedule.'),
      }
    })
    .filter((h) => h.value !== '—')
  while (highlights.length < 3) {
    const fallbacks: AgentHighlight[] = [
      { label: 'Entry Age', value: `${entryAgeMin}–${entryAgeMax} yrs`, detail: maturityAgeMax ? `Cover up to age ${maturityAgeMax}` : 'Eligible age range at inception' },
      { label: 'Policy Term', value: `${policyTermMin}–${policyTermMax} yrs`, detail: `Pay modes: ${premiumModes.slice(0, 3).join(', ').toLowerCase()}` },
      { label: 'Plan Type', value: linkage, detail: `${participation} · ${lob} ${type}` },
    ]
    highlights.push(fallbacks[highlights.length])
  }

  const rawHow = Array.isArray(rp.howItWorks) ? rp.howItWorks : []
  const howItWorks: AgentHowItWorksStep[] = rawHow
    .slice(0, 3)
    .map((s) => {
      const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>
      return { title: asStr(o.title), detail: asStr(o.detail) }
    })
    .filter((s) => s.title && s.detail)
  while (howItWorks.length < 3) {
    const steps: AgentHowItWorksStep[] = [
      { title: 'Choose Cover & Term', detail: `Select your sum assured and a ${policyTermMin}–${policyTermMax} year term suited to your goal.` },
      { title: 'Pay Premiums Your Way', detail: `Choose from ${premiumModes.map((m) => m.replace('_', '-').toLowerCase()).join(', ')} payment options.` },
      { title: 'Receive Policy Benefits', detail: 'Insured benefits are paid to you or your nominee as per policy terms.' },
    ]
    howItWorks.push(steps[howItWorks.length])
  }

  const rawComp = (rp.comparison && typeof rp.comparison === 'object' ? rp.comparison : {}) as Record<string, unknown>
  const comparison: AgentComparison = {
    coverType: asStr(rawComp.coverType, `${type} (${linkage})`),
    payoutStyle: asStr(rawComp.payoutStyle, type === 'Savings' ? 'Maturity & Death Benefit' : 'Lump-sum claim benefit'),
    riders: asStr(rawComp.riders, 'As per policy schedule'),
    surrenderLoan: asStr(rawComp.surrenderLoan, type === 'Savings' ? 'Surrender & loan per policy terms' : 'Per policy terms'),
    freeLook: asStr(rawComp.freeLook, '15–30 days'),
    gracePeriod: asStr(rawComp.gracePeriod, '30 days (15 days monthly)'),
    waitingPeriod: asStr(rawComp.waitingPeriod, type === 'Health' ? 'Per policy schedule' : 'None'),
  }

  // Structure normalisation
  const fbStruct = buildFallbackStructure(type, name)

  const benefits: AgentBenefit[] = Array.isArray(rs.benefits) && rs.benefits.length
    ? rs.benefits.slice(0, 8).map((item) => {
        const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
        return {
          name: asStr(o.name, 'Policy Benefit'),
          description: asStr(o.description, 'Payable as per policy schedule.'),
          eligibility: asStr(o.eligibility, 'In-force policy'),
          conditions: asStr(o.conditions, 'Subject to policy terms and conditions.'),
          events: normaliseEventsList(asStr(o.events, 'Claim Settlement')),
          page: asStr(o.page, '—'),
        }
      })
    : fbStruct.benefits

  const riders: AgentRider[] = Array.isArray(rs.riders)
    ? rs.riders.slice(0, 6).map((item) => {
        const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
        return {
          name: asStr(o.name, 'Optional Rider'),
          description: asStr(o.description, 'Optional rider cover.'),
          eligibility: asStr(o.eligibility, 'At inception'),
          premiumType: asStr(o.premiumType, 'Level'),
          events: normaliseEventsList(asStr(o.events, 'Claim Settlement')),
          page: asStr(o.page, '—'),
        }
      })
    : fbStruct.riders

  const terms: AgentTerm[] = Array.isArray(rs.terms) && rs.terms.length
    ? rs.terms.slice(0, 10).map((item) => {
        const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
        return {
          name: asStr(o.name, 'Policy Condition'),
          description: asStr(o.description, 'As per policy wording.'),
          event: mapPolicyEvent(asStr(o.event, 'Issue Policy')),
          page: asStr(o.page, '—'),
        }
      })
    : fbStruct.terms

  const calcRules: AgentCalcRule[] = Array.isArray(rs.calcRules) && rs.calcRules.length
    ? rs.calcRules.slice(0, 6).map((item) => {
        const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
        return {
          name: asStr(o.name, 'Benefit Formula'),
          formula: asStr(o.formula, 'sumAssured'),
          inputs: asStr(o.inputs, 'sumAssured'),
          output: asStr(o.output, 'benefitAmount'),
          event: mapPolicyEvent(asStr(o.event, 'Claim Settlement')),
          page: asStr(o.page, '—'),
        }
      })
    : fbStruct.calcRules

  const exclusions = asStrArray(rs.exclusions).slice(0, 6)
  const keyFacts: AgentKeyFact[] = Array.isArray(rs.keyFacts)
    ? rs.keyFacts
        .slice(0, 12)
        .map((item) => {
          const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
          return { field: asStr(o.field), value: asStr(o.value), page: asStr(o.page, '—') }
        })
        .filter((k) => k.field && k.value)
    : fbStruct.keyFacts

  // Document summaries
  const rawDocs = Array.isArray(rp.documents) ? rp.documents : []
  const documents: AgentDocumentSummary[] = docs.slice(0, 3).map((d, i) => {
    const o = (rawDocs[i] && typeof rawDocs[i] === 'object' ? rawDocs[i] : {}) as Record<string, unknown>
    return {
      name: d.name,
      category: asStr(o.category, d.category),
      pages: asInt(o.pages),
      summary: asStr(o.summary, `${d.category} for ${name}.`),
      readable: readableDocNames.has(d.name),
    }
  })
  const pagesRead = documents.reduce((acc, d) => acc + (d.pages && d.pages > 0 ? d.pages : 0), 0)

  const ratingBasis = inferRatingBasis(type, insurer, pptOptions)

  const draftCode =
    name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 28) || 'CUSTOM-PLAN'

  if (premiumScript) {
    warnings.unshift('Premium Groovy script was drafted from the document — inspect & verify it under Calculation Rules.')
    for (const note of premiumNotes) onLog('rating', 'info', note)
  } else {
    premiumScript = generatePremiumGroovyScript({
      code: draftCode,
      name,
      uin,
      insurer,
      type,
      ratingBasis,
      eligibility,
    })
    warnings.unshift(
      'Generated Groovy premium calculation & actuarial verification scripts — review under Calculation Rules.',
    )
    onLog('rating', 'info', `Generated Groovy premium calculation script (${type} · basis ${ratingBasis}).`)
  }

  if (!haikuPremiumScript) {
    haikuPremiumScript = generateHaikuPremiumGroovyScript(
      {
        code: draftCode,
        name,
        uin,
        insurer,
        type,
        ratingBasis,
        eligibility,
      },
      premiumScript,
    )
    onLog('rating', 'info', 'Prepared independent actuarial validator script for Deviation Analysis.')
  } else {
    onLog('rating', 'success', 'Independent actuarial verification script generated from uploaded document(s).')
  }

  const uniqueWarnings = Array.from(new Set(warnings)).slice(0, 5)

  onStep('validate', {
    status: uniqueWarnings.length > 0 ? 'warning' : 'done',
    finishedAt: Date.now(),
    detail: uniqueWarnings.length
      ? `Validated product data with ${uniqueWarnings.length} review note${uniqueWarnings.length === 1 ? '' : 's'}.`
      : 'All extracted identity, eligibility & event fields passed validation.',
    metric: uinValid ? `UIN ${uin}` : `${uniqueWarnings.length} note${uniqueWarnings.length === 1 ? '' : 's'}`,
  })
  onLog(
    'validate',
    uniqueWarnings.length ? 'warning' : 'success',
    `Normalised eligibility: age ${entryAgeMin}–${entryAgeMax}, term ${policyTermMin}–${policyTermMax} yrs, modes ${premiumModes.join('/')}.`,
  )

  /* ---------------- 5. RATING BASIS & SAMPLE QUOTE ---------------- */
  onStep('rating', {
    status: 'running',
    startedAt: Date.now(),
    detail: `Mapping to BaNCS rating basis ${ratingBasis} & running sample quote…`,
  })

  const sampleAge = clamp(30, Math.max(18, entryAgeMin), Math.min(65, entryAgeMax))
  const defaultSa = type === 'Health' ? 200_000 : type === 'Savings' || type === 'Retirement' ? 500_000 : 2_500_000
  const saMinEff = sumAssuredMin ?? 100_000
  const saMaxEff = sumAssuredMax ?? Number.POSITIVE_INFINITY
  const sampleSa = Math.min(saMaxEff, Math.max(saMinEff, defaultSa))
  const sampleTerm = clamp(type === 'Savings' ? 15 : 20, policyTermMin, policyTermMax)
  const samplePpt =
    ratingBasis === 'LIC-BJ'
      ? 'LIMITED_TERM_MINUS_5'
      : ratingBasis === 'AVIVA-DS'
        ? 'LIMITED_10'
        : pptOptions.find((p) => ['REGULAR', 'LIMITED_10', 'LIMITED_15', 'LIMITED_TERM_MINUS_5', 'SINGLE'].includes(p)) ?? 'REGULAR'
  const sampleMode =
    ratingBasis === 'AVIVA-DS'
      ? 'YEARLY'
      : premiumModes.find((m) => ['YEARLY', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY'].includes(m)) ?? 'YEARLY'

  let samplePremium: AgentSamplePremium | null = null
  try {
    const prem = await calculationApi.calculatePremium(
      {
        product_code: ratingBasis,
        age: sampleAge,
        gender: 'M',
        smoker: false,
        sum_assured: sampleSa,
        policy_term: sampleTerm,
        ppt: samplePpt,
        mode: sampleMode,
        medical_loading_pct: 0,
      },
      signal,
    )
    const modeRows = Object.entries(prem.modes ?? {}).map(([mode, m]) => ({
      mode,
      instalments: m.instalments_per_year,
      instalment: m.total_instalment,
      annual: m.annual_premium_with_gst,
    }))
    samplePremium = {
      ratingBasis,
      age: sampleAge,
      gender: 'M',
      sumAssured: sampleSa,
      policyTerm: sampleTerm,
      ppt: samplePpt,
      mode: prem.mode,
      annualPremiumWithGst: prem.annual_premium_with_gst,
      instalment: prem.total_instalment,
      gstPct: prem.gst_pct,
      modes: modeRows,
    }
    onStep('rating', {
      status: 'done',
      finishedAt: Date.now(),
      detail: `Mapped to BaNCS basis ${ratingBasis} · sample ₹${prem.annual_premium_with_gst.toLocaleString('en-IN')}/yr (incl. ${prem.gst_pct}% GST).`,
      metric: `₹${prem.annual_premium_with_gst.toLocaleString('en-IN')}/yr`,
    })
    onLog(
      'rating',
      'success',
      `BaNCS rating basis ${ratingBasis} active (sample: age ${sampleAge}, SA ₹${sampleSa.toLocaleString('en-IN')}, term ${sampleTerm}y → ₹${prem.annual_premium_with_gst.toLocaleString('en-IN')}/yr).`,
    )
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'BaNCS calculation service unreachable'
    onStep('rating', {
      status: 'warning',
      finishedAt: Date.now(),
      detail: `Assigned rating basis ${ratingBasis} (live sample quote unavailable offline).`,
      metric: ratingBasis,
    })
    onLog('rating', 'warning', `Assigned rating basis ${ratingBasis}; live quote skipped: ${msg}`)
  }

  /* ---------------- 6. RECOMMENDATION PROFILE ---------------- */
  onStep('recommend', {
    status: 'running',
    startedAt: Date.now(),
    detail: 'Indexing buyer-advisor tags & underwriting recommendation rules…',
  })

  const defAdv = defaultAdvisorForType(type, name, summary)
  const rawAdv = (rp.advisor && typeof rp.advisor === 'object' ? rp.advisor : {}) as Record<string, unknown>
  const goalsRaw = asStrArray(rawAdv.goals).filter((g): g is 'protection' | 'savings' => g === 'protection' || g === 'savings')

  const advisor: AgentAdvisorFit = {
    plainCategory: asStr(rawAdv.plainCategory, defAdv.plainCategory),
    oneLinePlain: asStr(rawAdv.oneLinePlain, defAdv.oneLinePlain),
    whatYouGetIfOutlive: asStr(rawAdv.whatYouGetIfOutlive, defAdv.whatYouGetIfOutlive),
    whatFamilyGets: asStr(rawAdv.whatFamilyGets, defAdv.whatFamilyGets),
    goals: goalsRaw.length ? goalsRaw : defAdv.goals,
    whoFor: asStrArray(rawAdv.whoFor).length ? asStrArray(rawAdv.whoFor) : defAdv.whoFor,
    ageBrackets: asStrArray(rawAdv.ageBrackets).length ? asStrArray(rawAdv.ageBrackets) : defAdv.ageBrackets,
    protectionScales: asStrArray(rawAdv.protectionScales).length ? asStrArray(rawAdv.protectionScales) : defAdv.protectionScales,
    payoutPreferences: asStrArray(rawAdv.payoutPreferences).length ? asStrArray(rawAdv.payoutPreferences) : defAdv.payoutPreferences,
    paymentPreferences: asStrArray(rawAdv.paymentPreferences).length ? asStrArray(rawAdv.paymentPreferences) : defAdv.paymentPreferences,
    flexibilityPriorities: asStrArray(rawAdv.flexibilityPriorities).length ? asStrArray(rawAdv.flexibilityPriorities) : defAdv.flexibilityPriorities,
  }

  const source: AgentProfile['source'] =
    profileFailed && structureFailed ? 'fallback' : inlineFiles.length > 0 ? 'document' : 'title'

  const rawConf = typeof rp.confidence === 'number' && Number.isFinite(rp.confidence) ? rp.confidence : source === 'document' ? 0.85 : source === 'title' ? 0.45 : 0.3
  const confidence = Number(clamp(source === 'document' ? rawConf : Math.min(rawConf, 0.5), 0.1, 0.99).toFixed(2))

  const profile: AgentProfile = {
    version: 1,
    name,
    insurer,
    uin,
    planNumber: asStr(rp.planNumber),
    type,
    lob,
    category,
    linkage,
    participation,
    tagline,
    summary,
    perks,
    badge,
    keyMetricLabel,
    keyMetricValue,
    bestFor,
    highlights,
    howItWorks,
    eligibility,
    comparison,
    advisor,
    benefits,
    riders,
    terms,
    calcRules,
    exclusions,
    keyFacts,
    documents,
    ratingBasis,
    samplePremium,
    premiumScript,
    haikuPremiumScript,
    confidence,
    source,
    warnings: uniqueWarnings,
    extractedAt: new Date().toISOString(),
    elapsedMs: Date.now() - startedAt,
    pagesRead,
  }

  onStep('recommend', {
    status: 'done',
    finishedAt: Date.now(),
    detail: `Ready for Guided Buyer Advisor (${advisor.goals.join(' & ')}) & Instant Illustrations.`,
    metric: `${Math.round(confidence * 100)}% conf`,
  })
  onLog('recommend', 'success', `Recommendation profile ready — indexed for Explore Plans, Advisor & Illustrations.`)
  onPreview(profile)

  return profile
}

/* ------------------------------------------------------------------ */
/* ProductConfig, ValidationField & DocSummary builders                */
/* ------------------------------------------------------------------ */

export function buildConfigFromProfile(product: Product, profile: AgentProfile, docs: WorkflowDoc[]): ProductConfig {
  const primaryDoc = docs[0]?.category ?? 'Policy Document'
  const todayStr = new Date().toISOString().slice(0, 10)

  const basic: Record<string, string> = {
    insurer: product.insurer,
    name: product.name,
    uin: product.uin,
    launchDate: todayStr,
    approvedOn: todayStr,
    type: product.type,
    lob: product.lob,
    unitLinked: profile.linkage === 'Unit-Linked' ? 'ULIP' : 'Non-ULIP',
    participation: profile.participation,
  }

  const benefits: Row[] = profile.benefits.map((b, i) => ({
    id: `b-${i + 1}`,
    name: b.name,
    description: b.description,
    eligibility: b.eligibility,
    conditions: b.conditions,
    events: b.events,
    sourceDoc: primaryDoc,
    sourcePage: b.page || '—',
  }))

  const riders: Row[] = profile.riders.map((r, i) => ({
    id: `r-${i + 1}`,
    name: r.name,
    description: r.description,
    eligibility: r.eligibility,
    premiumType: r.premiumType,
    events: r.events,
    sourceDoc: primaryDoc,
    sourcePage: r.page || '—',
  }))

  const terms: Row[] = profile.terms.map((t, i) => ({
    id: `t-${i + 1}`,
    name: t.name,
    description: t.description,
    event: t.event,
    sourceDoc: primaryDoc,
    sourcePage: t.page || '—',
  }))

  const calcRules: Row[] = profile.calcRules.map((c, i) => ({
    id: `CR-${String(i + 1).padStart(3, '0')}`,
    name: c.name,
    formula: c.formula,
    inputs: c.inputs,
    output: c.output,
    event: c.event,
    sourceDoc: primaryDoc,
    sourcePage: c.page || '—',
  }))

  const e = profile.eligibility
  const validationRules: Row[] = [
    {
      id: 'VR-001',
      name: 'Entry Age Limit',
      description: `Life assured entry age must be between ${e.entryAgeMin} and ${e.entryAgeMax} years.`,
      condition: `entryAge >= ${e.entryAgeMin} AND entryAge <= ${e.entryAgeMax}`,
      errorMessage: `Entry age must be between ${e.entryAgeMin} and ${e.entryAgeMax} years.`,
      event: 'Create Proposal',
      sourceDoc: primaryDoc,
      sourcePage: '1',
    },
    {
      id: 'VR-002',
      name: 'Policy Term Range',
      description: `Policy term must fall between ${e.policyTermMin} and ${e.policyTermMax} years.`,
      condition: `policyTerm >= ${e.policyTermMin} AND policyTerm <= ${e.policyTermMax}`,
      errorMessage: `Policy term must be between ${e.policyTermMin} and ${e.policyTermMax} years.`,
      event: 'Create Proposal',
      sourceDoc: primaryDoc,
      sourcePage: '1',
    },
    ...(e.maturityAgeMax
      ? [
          {
            id: 'VR-003',
            name: 'Maximum Maturity Age',
            description: `Entry age plus policy term cannot exceed ${e.maturityAgeMax} years.`,
            condition: `entryAge + policyTerm <= ${e.maturityAgeMax}`,
            errorMessage: `Maximum maturity age is ${e.maturityAgeMax} years.`,
            event: 'Create Proposal',
            sourceDoc: primaryDoc,
            sourcePage: '1',
          },
        ]
      : []),
    ...(e.sumAssuredMin
      ? [
          {
            id: 'VR-004',
            name: 'Minimum Sum Assured',
            description: `Base sum assured cannot be below ₹${e.sumAssuredMin.toLocaleString('en-IN')}.`,
            condition: `sumAssured >= ${e.sumAssuredMin}`,
            errorMessage: `Minimum sum assured is ₹${e.sumAssuredMin.toLocaleString('en-IN')}.`,
            event: 'Create Proposal',
            sourceDoc: primaryDoc,
            sourcePage: '1',
          },
        ]
      : []),
    {
      id: 'VR-005',
      name: 'Allowed Premium Payment Modes',
      description: `Permitted modes: ${e.premiumModes.join(', ')}.`,
      condition: `paymentMode IN (${e.premiumModes.join(', ')})`,
      errorMessage: `Select an allowed payment mode (${e.premiumModes.join(', ')}).`,
      event: 'Premium Payment',
      sourceDoc: primaryDoc,
      sourcePage: '1',
    },
    {
      id: 'VR-006',
      name: 'First Premium Realisation',
      description: 'Policy issuance requires realisation of the first instalment premium.',
      condition: 'firstPremiumStatus == "REALISED"',
      errorMessage: 'First premium has not been realised.',
      event: 'Issue Policy',
      sourceDoc: primaryDoc,
      sourcePage: '—',
    },
    {
      id: 'VR-007',
      name: 'Grace Period Check',
      description: `Renewal premium due within ${profile.comparison.gracePeriod}.`,
      condition: 'paymentDate <= premiumDueDate + gracePeriodDays',
      errorMessage: 'Policy has lapsed beyond the grace period. Revival is required.',
      event: 'Premium Payment',
      sourceDoc: primaryDoc,
      sourcePage: '—',
    },
    {
      id: 'VR-008',
      name: 'Early Claim Investigation',
      description: 'Claims within 3 years of issuance require Section 45 verification.',
      condition: 'dateOfEvent - riskCommencementDate < 3 years',
      errorMessage: 'Early claim — investigation report required.',
      event: 'Claim Settlement',
      sourceDoc: primaryDoc,
      sourcePage: '—',
    },
  ]

  const rateTables: RateTable[] = profile.samplePremium?.modes.length
    ? [
        {
          id: 'bancs-sample',
          name: `Illustrative Premium by Payment Mode (BaNCS ${profile.ratingBasis})`,
          description: `Age ${profile.samplePremium.age} Male, Non-Smoker · Sum Assured ₹${profile.samplePremium.sumAssured.toLocaleString('en-IN')} · Term ${profile.samplePremium.policyTerm} yrs · PPT ${profile.samplePremium.ppt} · GST ${profile.samplePremium.gstPct}%`,
          columns: [
            { key: 'mode', label: 'Payment Mode' },
            { key: 'instalments', label: 'Instalments / Yr', numeric: true },
            { key: 'instalment', label: 'Instalment (incl. GST)', numeric: true },
            { key: 'annual', label: 'Annual Outlay (incl. GST)', numeric: true },
          ],
          filterKey: 'mode',
          sourcePage: 'BaNCS',
          rows: profile.samplePremium.modes.map((m, i) => ({
            id: `bm-${i + 1}`,
            mode: m.mode.replace('_', ' '),
            instalments: String(m.instalments),
            instalment: `₹${m.instalment.toLocaleString('en-IN')}`,
            annual: `₹${m.annual.toLocaleString('en-IN')}`,
          })),
        },
      ]
    : structuredClone(RATE_TABLES.slice(0, 2))

  return {
    basic,
    benefits,
    riders,
    attributes: structuredClone(ATTRIBUTES),
    validationRules,
    calcRules,
    terms,
    rateTables,
  }
}

export function buildValidationFromProfile(
  product: Product,
  profile: AgentProfile,
  docs: WorkflowDoc[],
): ValidationField[] {
  const primaryDoc = docs[0]?.category ?? 'Policy Document'
  const verifiedStatus: ValidationField['status'] = profile.source === 'document' ? 'Verified' : 'Needs Review'
  const noteIfNotDoc =
    profile.source === 'document' ? undefined : 'Derived without direct document text — verify against the official policy wording.'

  const e = profile.eligibility
  const nameBlocked = isInvalidProductName(product.name, docs.map((d) => d.name)) || /review required/i.test(product.name)
  const fields: ValidationField[] = [
    { id: 'vf-insurer', field: 'Insurer Name', value: product.insurer, sourceDoc: primaryDoc, page: '1', status: verifiedStatus, note: noteIfNotDoc },
    {
      id: 'vf-name',
      field: 'Product Name',
      value: product.name,
      sourceDoc: primaryDoc,
      page: '1',
      status: nameBlocked ? 'Needs Review' : verifiedStatus,
      note: nameBlocked ? 'Guardrail prevented using a filename or UIN code — confirm official product name from document.' : noteIfNotDoc,
    },
    {
      id: 'vf-uin',
      field: 'IRDAI UIN',
      value: product.uin,
      sourceDoc: primaryDoc,
      page: '1',
      status: /^\d{3}[NL]\d{3}V\d{2}$/.test(product.uin) && profile.source === 'document' ? 'Verified' : 'Needs Review',
      note: /^\d{3}[NL]\d{3}V\d{2}$/.test(product.uin) ? noteIfNotDoc : 'Verify UIN against the IRDAI product filing.',
    },
    { id: 'vf-type', field: 'Product Category', value: `${product.type} (${profile.linkage}, ${profile.participation})`, sourceDoc: primaryDoc, page: '1', status: verifiedStatus, note: noteIfNotDoc },
    { id: 'vf-age', field: 'Entry Age Range', value: `${e.entryAgeMin} – ${e.entryAgeMax} years`, sourceDoc: primaryDoc, page: '1', status: verifiedStatus, note: noteIfNotDoc },
    { id: 'vf-term', field: 'Policy Term Range', value: `${e.policyTermMin} – ${e.policyTermMax} years`, sourceDoc: primaryDoc, page: '1', status: verifiedStatus, note: noteIfNotDoc },
    {
      id: 'vf-mat-age',
      field: 'Maximum Maturity Age',
      value: e.maturityAgeMax ? `${e.maturityAgeMax} years` : '',
      sourceDoc: primaryDoc,
      page: '1',
      status: e.maturityAgeMax ? verifiedStatus : 'Missing',
      note: e.maturityAgeMax ? noteIfNotDoc : 'Maximum maturity age was not stated in the uploaded document.',
    },
    {
      id: 'vf-sa-min',
      field: 'Minimum Sum Assured',
      value: e.sumAssuredMin ? `₹${e.sumAssuredMin.toLocaleString('en-IN')}` : '',
      sourceDoc: primaryDoc,
      page: '1',
      status: e.sumAssuredMin ? verifiedStatus : 'Missing',
      note: e.sumAssuredMin ? noteIfNotDoc : 'Minimum sum assured not stated — verify in filing.',
    },
    {
      id: 'vf-sa-max',
      field: 'Maximum Sum Assured',
      value: e.sumAssuredMax ? `₹${e.sumAssuredMax.toLocaleString('en-IN')}` : 'No upper limit / BAUP',
      sourceDoc: primaryDoc,
      page: '1',
      status: verifiedStatus,
      note: noteIfNotDoc,
    },
    { id: 'vf-modes', field: 'Premium Payment Modes', value: e.premiumModes.join(', '), sourceDoc: primaryDoc, page: '1', status: verifiedStatus, note: noteIfNotDoc },
    { id: 'vf-ppt', field: 'Premium Payment Term Options', value: e.pptOptions.join(', '), sourceDoc: primaryDoc, page: '1', status: verifiedStatus, note: noteIfNotDoc },
    { id: 'vf-rating', field: 'BaNCS Rating Basis', value: profile.ratingBasis, sourceDoc: 'BaNCS Engine', page: '—', status: 'Verified' },
  ]

  const existingNames = new Set(fields.map((f) => f.field.toLowerCase()))
  for (let i = 0; i < profile.keyFacts.length; i++) {
    const kf = profile.keyFacts[i]
    if (existingNames.has(kf.field.toLowerCase())) continue
    existingNames.add(kf.field.toLowerCase())
    fields.push({
      id: `vf-kf-${i + 1}`,
      field: kf.field,
      value: kf.value,
      sourceDoc: primaryDoc,
      page: kf.page || '—',
      status: verifiedStatus,
      note: noteIfNotDoc,
    })
  }

  for (let i = 0; i < profile.warnings.length; i++) {
    fields.push({
      id: `vf-warn-${i + 1}`,
      field: `Agent Review Note ${i + 1}`,
      value: profile.warnings[i],
      sourceDoc: primaryDoc,
      page: '—',
      status: 'Needs Review',
      note: profile.warnings[i],
    })
  }

  return fields
}

export function buildDocSummaryFromProfile(
  category: DocCategory,
  product: Product,
  profile: AgentProfile,
): DocSummary {
  const matchedDoc = profile.documents.find((d) => d.category === category) ?? profile.documents[0]
  return {
    pages: matchedDoc?.pages ?? Math.max(8, profile.pagesRead || 12),
    description: matchedDoc?.summary || profile.summary,
    keyInfo: [
      `${product.name} (${product.uin}) — ${profile.linkage}, ${profile.participation} ${product.type} plan.`,
      `Entry age ${profile.eligibility.entryAgeMin}–${profile.eligibility.entryAgeMax} yrs · Policy term ${profile.eligibility.policyTermMin}–${profile.eligibility.policyTermMax} yrs.`,
      `${profile.benefits.length} base benefits, ${profile.riders.length} riders, ${profile.terms.length} policy terms & ${profile.calcRules.length} calculation rules extracted.`,
      ...profile.perks,
    ],
    clauses: profile.terms.slice(0, 6).map((t, i) => ({
      ref: `Cl. ${i + 1}`,
      title: t.name,
      text: t.description,
      page: Number.parseInt(t.page, 10) || 1,
    })),
    extracted: [
      { label: 'Product Name', value: product.name, page: 1 },
      { label: 'Insurer', value: product.insurer, page: 1 },
      { label: 'UIN', value: product.uin, page: 1 },
      ...profile.keyFacts.slice(0, 8).map((k) => ({
        label: k.field,
        value: k.value,
        page: Number.parseInt(k.page, 10) || 1,
      })),
    ],
  }
}
