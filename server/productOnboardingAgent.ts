/**
 * Product Onboarding Agent — server side.
 *
 * Reads uploaded insurance product documents (PDF / images) with Vertex AI Gemini
 * and returns a strictly structured product profile that CoverNova uses to publish
 * the product to the catalogue, the plan detail page, the buyer advisor and the
 * BaNCS premium engine. The agent runs two focused tasks that the browser calls in
 * parallel so the overall analysis stays fast:
 *
 *   - `profile`   → identity, eligibility, positioning, advisor-fit signals
 *   - `structure` → benefits, riders, policy terms, exclusions, formulas, key facts
 */

export type OnboardingTask = 'profile' | 'structure' | 'premium' | 'premium-haiku'

export interface OnboardingFile {
  name: string
  mimeType: string
  dataBase64: string
}

export interface OnboardingRequest {
  task: OnboardingTask
  files: OnboardingFile[]
  documents: Array<{ name: string; category: string; attached: boolean }>
  hints?: Partial<Record<'name' | 'insurer' | 'uin' | 'type' | 'lob', string>>
}

export const POLICY_EVENTS = [
  'Create Proposal',
  'Modify Proposal',
  'Issue Policy',
  'Cancel Policy',
  'Premium Payment',
  'Policy Renewal',
  'Surrender Policy',
  'Claim Registration',
  'Claim Settlement',
]

const DOC_CATEGORIES = [
  'Product Filing Document',
  'Proposal Form',
  'Policy Document',
  'Claim Document',
  'Other Supporting Documents',
]

/* ------------------------------------------------------------------ */
/* Vertex AI response schemas (OpenAPI subset)                         */
/* ------------------------------------------------------------------ */

type Schema = Record<string, unknown>

const str = (description?: string): Schema => ({ type: 'STRING', ...(description ? { description } : {}) })
const strEnum = (values: string[], description?: string): Schema => ({
  type: 'STRING',
  enum: values,
  ...(description ? { description } : {}),
})
const int = (nullable = false): Schema => ({ type: 'INTEGER', ...(nullable ? { nullable: true } : {}) })
const num = (nullable = false): Schema => ({ type: 'NUMBER', ...(nullable ? { nullable: true } : {}) })
const arr = (items: Schema, maxItems?: number, minItems?: number): Schema => ({
  type: 'ARRAY',
  items,
  ...(maxItems !== undefined ? { maxItems } : {}),
  ...(minItems !== undefined ? { minItems } : {}),
})
const obj = (properties: Record<string, Schema>): Schema => ({
  type: 'OBJECT',
  properties,
  required: Object.keys(properties),
  propertyOrdering: Object.keys(properties),
})

const PROFILE_SCHEMA: Schema = obj({
  isInsuranceProduct: { type: 'BOOLEAN' },
  name: str(),
  insurer: str(),
  uin: str(),
  planNumber: str(),
  type: strEnum(['Protection', 'Health', 'Savings', 'Retirement']),
  lob: strEnum(['Individual', 'Group']),
  category: strEnum(['TERM', 'HEALTH', 'SAVINGS', 'PENSION']),
  linkage: strEnum(['Non-Linked', 'Unit-Linked']),
  participation: strEnum(['Participating', 'Non-Participating']),
  tagline: str(),
  summary: str(),
  perks: arr(str(), 2, 2),
  badge: str(),
  keyMetricLabel: str(),
  keyMetricValue: str(),
  bestFor: arr(str(), 3),
  highlights: arr(obj({ label: str(), value: str(), detail: str() }), 3, 3),
  howItWorks: arr(obj({ title: str(), detail: str() }), 3, 3),
  eligibility: obj({
    entryAgeMin: int(),
    entryAgeMax: int(),
    maturityAgeMin: int(true),
    maturityAgeMax: int(true),
    policyTermMin: int(),
    policyTermMax: int(),
    sumAssuredMin: num(true),
    sumAssuredMax: num(true),
    premiumModes: arr(strEnum(['YEARLY', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY', 'SINGLE'])),
    pptOptions: arr(
      strEnum([
        'REGULAR',
        'LIMITED_5',
        'LIMITED_7',
        'LIMITED_10',
        'LIMITED_12',
        'LIMITED_15',
        'LIMITED_20',
        'LIMITED_TERM_MINUS_5',
        'SINGLE',
      ]),
    ),
    minInstalmentPremium: num(true),
  }),
  comparison: obj({
    coverType: str(),
    payoutStyle: str(),
    riders: str(),
    surrenderLoan: str(),
    freeLook: str(),
    gracePeriod: str(),
    waitingPeriod: str(),
  }),
  advisor: obj({
    plainCategory: str(),
    oneLinePlain: str(),
    whatYouGetIfOutlive: str(),
    whatFamilyGets: str(),
    goals: arr(strEnum(['protection', 'savings'])),
    whoFor: arr(strEnum(['spouse-kids', 'child-future', 'parents', 'loan-shield', 'self-milestone'])),
    ageBrackets: arr(strEnum(['18-30', '31-45', '46-50', '51+'])),
    protectionScales: arr(strEnum(['budget-essential', 'high-replacement', 'loan-linked'])),
    payoutPreferences: arr(strEnum(['lump-sum', 'monthly-income', 'split-50-50', 'five-year-stream'])),
    paymentPreferences: arr(strEnum(['limited-pay', 'regular-pay', 'single-pay'])),
    flexibilityPriorities: arr(
      strEnum(['loan-liquidity', 'zero-hassle-pos', 'child-waiver', 'inflation-growth', 'simplicity']),
    ),
  }),
  documents: arr(
    obj({
      name: str(),
      category: strEnum(DOC_CATEGORIES),
      pages: int(true),
      summary: str(),
    }),
    3,
  ),
  confidence: num(),
  warnings: arr(str(), 4),
})

const STRUCTURE_SCHEMA: Schema = obj({
  benefits: arr(
    obj({ name: str(), description: str(), eligibility: str(), conditions: str(), events: str(), page: str() }),
    8,
  ),
  riders: arr(obj({ name: str(), description: str(), eligibility: str(), premiumType: str(), events: str(), page: str() }), 6),
  // NOTE: `event` is a plain string (not an enum) — nested enums inside these arrays push the
  // schema past Vertex AI's complexity limit. Allowed values are given in the prompt and the
  // client normalises the value to the nearest policy event.
  terms: arr(obj({ name: str(), description: str(), event: str(), page: str() }), 10),
  calcRules: arr(
    obj({ name: str(), formula: str(), inputs: str(), output: str(), event: str(), page: str() }),
    6,
  ),
  exclusions: arr(str(), 6),
  keyFacts: arr(obj({ field: str(), value: str(), page: str() }), 12),
})

/* ------------------------------------------------------------------ */
/* Prompts                                                             */
/* ------------------------------------------------------------------ */

const PREMIUM_SCHEMA: Schema = obj({
  hasPremiumLogic: { type: 'BOOLEAN' },
  script: str(),
  notes: arr(str(), 6),
})

const PREMIUM_PROMPT = `Find the premium calculation logic in the attached document(s) and write it as ONE Groovy script.

hasPremiumLogic: true only if the documents state actual premium rates (or a complete premium formula). Otherwise return false and an empty script. NEVER invent, estimate or interpolate a rate, rebate, factor, loading or tax.

Script inputs (already defined): gender ('M'|'F'), age (int), smoker (boolean), sumAssured (number), policyTerm (int), ppt (e.g. 'REGULAR', 'LIMITED_10', 'SINGLE'), medicalLoadingPct (number).
Helpers: money(x) rounds to 2 decimals; reject('NO_RATE', 'message') when the documents give no rate for the inputs.

The script must end with return of this map:
[rate_label: String, age_band: String, rate_per_1000_sa: number, base_premium: number, rebate_pct: number, rebate_amount: number,
 ppt_factor: number, ppt_adjustment: number, medical_loading_pct: medicalLoadingPct, medical_loading_amount: number,
 net_annual_premium: number, gst_pct: number,
 modes: [YEARLY: [modal_loading_pct: number, modal_loading_amount: number, instalments_per_year: int, instalment_pre_gst: number,
                  gst_amount: number, total_instalment: number, annual_premium_with_gst: number]]]
with one entry in modes for every payment mode the product offers (YEARLY, HALF_YEARLY, QUARTERLY, MONTHLY).

Allowed: def, numbers, strings, lists, maps, closures, if/else, ternary, ?:, arithmetic and comparisons, Math.round/ceil/floor/max/min/abs/pow, and the methods find, any, collect, collectEntries, containsKey, get, inject, sum, size.
Not allowed (the script is rejected): imports, classes, methods, loops, switch, try, new, annotations, the '@' character.

notes: up to 6 short notes on assumptions, missing rates or page numbers a reviewer should check.`

export const SYSTEM_INSTRUCTION = [
  'You are the CoverNova Product Onboarding Agent, an expert analyst of Indian life and health insurance products (IRDAI regulated).',
  'You read insurer product documents (policy documents, product filings / File & Use, proposal forms, brochures, claim manuals) and extract a precise, structured product profile for a product catalogue, a buyer advisor and a premium quotation engine.',
  'Rules:',
  '- Use only facts stated in the documents. When a value is not stated, return null for numbers or an empty string / empty array, and add a short warning.',
  '- PRODUCT NAME GUARDRAIL: Always read the official product / plan name printed INSIDE the document (cover page, header, policy schedule, Part A/B, or footer — e.g. "Bharti AXA Life Aajeevan Sampatti+", "LIC\'s Bima Jyoti"). NEVER copy or clean the filename, file extension, UIN code, plan number alone, or financial year (e.g. "130N104V01 2021 22", "PD_Policy_01", "Sample Policy Document") as the product `name`.',
  '- Never invent a UIN. An IRDAI UIN looks like 512N339V01 (3 digits, N or L, 3 digits, V, 2 digits).',
  '- Ages and terms are in years. Money values are Indian Rupees as plain numbers without symbols or commas.',
  '- Customer-facing text must be plain, professional English, accurate, free of exaggeration, and must never mention AI, models or the extraction process.',
  '- Keep every text field short and specific to this product.',
].join('\n')

function documentList(req: OnboardingRequest): string {
  if (!req.documents.length) return '(no documents listed)'
  return req.documents
    .map((d, i) => `${i + 1}. "${d.name}" — ${d.category} — ${d.attached ? 'attached' : 'NOT attached (title only)'}`)
    .join('\n')
}

function hintsLine(req: OnboardingRequest): string {
  const h = req.hints ?? {}
  const parts = (['name', 'insurer', 'uin', 'type', 'lob'] as const)
    .map((k) => (h[k] ? `${k}="${String(h[k]).slice(0, 120)}"` : ''))
    .filter(Boolean)
  return parts.length ? parts.join(', ') : '(none)'
}

function titleOnlyNote(req: OnboardingRequest): string {
  return req.files.length === 0
    ? '\nIMPORTANT: No document content is attached. Derive the profile from the document titles and your general knowledge of this exact product if you know it. Set confidence to 0.5 or lower and add a warning that the values must be verified against the document.'
    : ''
}

export function buildPrompt(req: OnboardingRequest): string {
  if (req.task === 'premium' || req.task === 'premium-haiku') {
    return `${PREMIUM_PROMPT}\n\nDocuments in this batch:\n${documentList(req)}`
  }
  if (req.task === 'structure') {
    return `Analyse the document(s) for ONE insurance product and return its configuration JSON for a policy administration system.

Documents in this batch:
${documentList(req)}
User-provided labels (may be blank or inaccurate; prefer the documents): ${hintsLine(req)}
${titleOnlyNote(req)}

Field guidance:
- benefits: every base benefit payable under the product (death, maturity, survival, guaranteed additions, hospital cash, surgical, day-care, premium waiver, etc.), at most 8. description ≤ 30 words; eligibility ≤ 15 words; conditions ≤ 30 words; events: comma-separated values chosen from [${POLICY_EVENTS.join(', ')}]; page: page number(s) where stated, e.g. "7" or "7-8" ("" if unknown).
- riders: optional riders that can be attached, at most 6 (empty array if none). premiumType e.g. "Level", "Age-banded", "Single".
- terms: the key policy terms and conditions, at most 10 — free-look period, grace period, revival, surrender, policy loan, suicide exclusion, waiting periods, nomination, assignment, Section 45, claim intimation. description ≤ 30 words; event: exactly one value from [${POLICY_EVENTS.join(', ')}].
- calcRules: formulas for premium, sum assured on death, maturity / survival benefit, surrender value (GSV / SSV) and other payouts, at most 6. formula: plain arithmetic using camelCase variable names; inputs: comma-separated camelCase names; output: one camelCase name; event: exactly one value from [${POLICY_EVENTS.join(', ')}].
- exclusions: up to 6 short exclusion statements (≤ 18 words each).
- keyFacts: up to 12 important values stated in the documents, e.g. Minimum Entry Age, Maximum Entry Age, Maximum Maturity Age, Policy Term, Premium Payment Term, Minimum Sum Assured, Free-look Period, Grace Period, Revival Period, Suicide Exclusion, Waiting Period, Claim Intimation. value ≤ 12 words.`
  }

  return `Analyse the document(s) for ONE insurance product and return its product profile JSON.

Documents in this batch:
${documentList(req)}
User-provided labels (may be blank or inaccurate; prefer the documents): ${hintsLine(req)}
${titleOnlyNote(req)}

Field guidance:
- isInsuranceProduct: false only if the documents are clearly not about an insurance product.
- name: the OFFICIAL marketing / registered product name printed INSIDE the document pages (e.g. "LIC's Bima Jyoti", "Bharti AXA Life Aajeevan Sampatti+"). STRICT GUARDRAIL: NEVER use the uploaded filename, UIN code, or year (like "130N104V01 2021 22") as the name. insurer: full official insurer name printed in the document. planNumber: plan / table number if stated, else "".
- type: Protection = term / life cover; Health = hospitalisation, surgical or critical-illness benefit plans; Savings = endowment, money-back, guaranteed or unit-linked savings; Retirement = pension / annuity. category: TERM for Protection, HEALTH for Health, SAVINGS for Savings, PENSION for Retirement.
- tagline: ≤ 12 words. summary: 2 short sentences (≤ 45 words total) on what the plan does and who it suits.
- perks: exactly 2 concrete customer benefits, each ≤ 8 words.
- badge: ≤ 3 words, e.g. "Pure Protection", "Guaranteed Returns", "Health Shield".
- keyMetricLabel / keyMetricValue: the single most useful number for a buyer, e.g. "Guaranteed Addition" / "₹50 per ₹1,000 SA", "Hospital Cash" / "₹1,000/day", "Max Cover Age" / "85 years". keyMetricValue ≤ 18 characters.
- highlights: exactly 3 items {label ≤ 3 words, value ≤ 16 characters, detail ≤ 14 words}.
- howItWorks: exactly 3 steps {title ≤ 5 words, detail ≤ 20 words} describing buying, staying covered and receiving benefits.
- bestFor: up to 3 short audience descriptions (≤ 6 words each).
- eligibility: from the eligibility / policy schedule tables. premiumModes: allowed premium payment modes. pptOptions: REGULAR (pay for the full term), LIMITED_n (pay for n years), LIMITED_TERM_MINUS_5 (term minus 5 years), SINGLE (one-time). minInstalmentPremium: minimum instalment premium if stated.
- comparison: short phrases (≤ 8 words): coverType, payoutStyle, riders (available riders or "None"), surrenderLoan (surrender / loan availability), freeLook (e.g. "30 days"), gracePeriod, waitingPeriod ("None" if not applicable).
- advisor: plain-English explanations for a first-time buyer, each ≤ 25 words. plainCategory e.g. "Family protection", "Guaranteed savings", "Hospital & surgery cover". goals / whoFor / ageBrackets / protectionScales / payoutPreferences / paymentPreferences / flexibilityPriorities: every buyer profile this product genuinely suits, chosen from the allowed values (health plans suit "protection").
- documents: one entry per document in the batch (same order), with category, page count (null if not attached) and a one-sentence summary (≤ 25 words).
- confidence: 0 to 1, your overall confidence in the extracted values.
- warnings: up to 4 short notes about missing, unclear or conflicting information (≤ 16 words each).`
}

export function schemaFor(task: OnboardingTask): Schema {
  if (task === 'premium' || task === 'premium-haiku') return PREMIUM_SCHEMA
  return task === 'structure' ? STRUCTURE_SCHEMA : PROFILE_SCHEMA
}

function templateOf(schema: Schema): unknown {
  switch (schema.type) {
    case 'OBJECT': {
      const props = (schema.properties ?? {}) as Record<string, Schema>
      return Object.fromEntries(Object.entries(props).map(([k, v]) => [k, templateOf(v)]))
    }
    case 'ARRAY':
      return [templateOf(schema.items as Schema)]
    case 'STRING':
      return Array.isArray(schema.enum) ? (schema.enum as string[]).join('|') : 'string'
    case 'INTEGER':
      return schema.nullable ? 'integer|null' : 0
    case 'NUMBER':
      return schema.nullable ? 'number|null' : 0
    case 'BOOLEAN':
      return true
    default:
      return null
  }
}

/**
 * Compact JSON skeleton of the task schema. Used as prompt guidance when the model
 * endpoint rejects structured output, so the reply still has the expected shape.
 */
export function jsonTemplateFor(task: OnboardingTask): string {
  return `\n\nReturn ONLY one JSON object with exactly this shape (no markdown, no extra keys; "a|b" means choose one value):\n${JSON.stringify(templateOf(schemaFor(task)))}`
}

export function maxTokensFor(task: OnboardingTask): number {
  if (task === 'premium' || task === 'premium-haiku') return 12000
  return task === 'structure' ? 7000 : 5000
}

/* ------------------------------------------------------------------ */
/* Validation of the incoming request                                  */
/* ------------------------------------------------------------------ */

const INLINE_MIME = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif'])
const MAX_INLINE_BYTES_TOTAL = 18 * 1024 * 1024

export function parseOnboardingRequest(body: Record<string, unknown>): OnboardingRequest | string {
  const task =
    body.task === 'structure' ||
    body.task === 'profile' ||
    body.task === 'premium' ||
    body.task === 'premium-haiku'
      ? body.task
      : null
  if (!task) return 'task must be "profile", "structure", "premium" or "premium-haiku"'

  const files: OnboardingFile[] = []
  let total = 0
  if (Array.isArray(body.files)) {
    for (const raw of body.files.slice(0, 3)) {
      if (!raw || typeof raw !== 'object') continue
      const f = raw as Record<string, unknown>
      const name = typeof f.name === 'string' ? f.name.slice(0, 260) : 'document'
      const mimeType = typeof f.mimeType === 'string' ? f.mimeType.toLowerCase() : ''
      const dataBase64 = typeof f.dataBase64 === 'string' ? f.dataBase64.replace(/^data:[^,]+,/, '') : ''
      if (!INLINE_MIME.has(mimeType) || !dataBase64) continue
      const bytes = Math.floor((dataBase64.length * 3) / 4)
      if (total + bytes > MAX_INLINE_BYTES_TOTAL) continue
      total += bytes
      files.push({ name, mimeType, dataBase64 })
    }
  }

  const documents: OnboardingRequest['documents'] = []
  if (Array.isArray(body.documents)) {
    for (const raw of body.documents.slice(0, 3)) {
      if (!raw || typeof raw !== 'object') continue
      const d = raw as Record<string, unknown>
      const name = typeof d.name === 'string' ? d.name.slice(0, 260) : 'document'
      documents.push({
        name,
        category: typeof d.category === 'string' ? d.category.slice(0, 60) : 'Policy Document',
        attached: files.some((f) => f.name === name),
      })
    }
  }

  const hints: OnboardingRequest['hints'] = {}
  if (body.hints && typeof body.hints === 'object') {
    const h = body.hints as Record<string, unknown>
    for (const k of ['name', 'insurer', 'uin', 'type', 'lob'] as const) {
      if (typeof h[k] === 'string' && (h[k] as string).trim()) hints[k] = (h[k] as string).trim()
    }
  }

  if (files.length === 0 && documents.length === 0) return 'Provide at least one document (file content or title).'
  return { task, files, documents, hints }
}

/* ------------------------------------------------------------------ */
/* Robust JSON extraction                                              */
/* ------------------------------------------------------------------ */

export function parseModelJson(text: string): Record<string, unknown> | null {
  if (!text) return null
  const attempts: string[] = [text.trim()]
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced) attempts.push(fenced[1].trim())
  const first = text.indexOf('{')
  const last = text.lastIndexOf('}')
  if (first >= 0 && last > first) attempts.push(text.slice(first, last + 1))
  for (const candidate of attempts) {
    try {
      const parsed = JSON.parse(candidate) as unknown
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>
    } catch {
      /* try next */
    }
  }
  return null
}

/* ------------------------------------------------------------------ */
/* Product name guardrail (rejects raw filenames, UIN codes & noise)   */
/* ------------------------------------------------------------------ */

const NOISE_WORDS =
  /\b(sample|policy|document|documents|doc|file|pdf|brochure|filing|proposal|form|claim|claims|manual|schedule|wording|terms|conditions|copy|scan|final|draft|new|with|logo|pd|fu|uin|plan|product|insurance|untitled|download)\b/gi

export function isInvalidProductName(candidate: string, docNames: string[] = []): boolean {
  const trimmed = (candidate || '').trim()
  if (!trimmed) return true
  // Reject file extensions or raw underscore-joined filename tokens
  if (/\.(pdf|docx?|xlsx?|png|jpe?g|webp|tiff?)$/i.test(trimmed)) return true
  if (trimmed.includes('_')) return true

  // Strip UINs, fiscal years (2020-21, 2021 22), standalone numbers & generic document words
  const meaningful = trimmed
    .replace(/(?<![A-Z0-9])\d{3}[NL]\d{3}V\d{2}(?![A-Z0-9])/gi, ' ')
    .replace(/(?<![A-Z0-9])20\d{2}[-/\s]?\d{2,4}(?![A-Z0-9])/g, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(NOISE_WORDS, ' ')
    .replace(/[^a-zA-Z]/g, '')

  // Must have at least 4 alphabetic characters of genuine product name beyond UIN/years/noise
  if (meaningful.length < 4) return true

  // Also reject if it matches a raw filename stem that contains a UIN or year code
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

export const NAME_RECOVERY_PROMPT = [
  'The previous extraction returned a filename or code instead of the real product name.',
  'Read the cover page, policy schedule, headers, footers, and Part A/B of the attached document(s) carefully.',
  'Return ONLY a JSON object with keys: {"name": "<exact official marketing product name printed inside the document>", "insurer": "<official insurer name>", "uin": "<IRDAI UIN like 130N104V01 if printed else empty string>"}.',
  'NEVER return the filename, UIN code, or year as `name`.',
].join('\n')
