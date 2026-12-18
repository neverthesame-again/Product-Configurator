import type { FetchResult, ProductOption, Profile, Quote, SuggestResult } from '@/types/illustration'

export type StepKey = 'identity' | 'product' | 'health' | 'financials' | 'quotation' | 'proceed'

export interface FinancialsState {
  incomeBand: string // code of the chosen annual salary range
  smoker: boolean | null
  sumAssured: string // digits only
  saTouched: boolean // the user typed an SA, so never overwrite it with the agent suggestion
  policyTerm: string
  ppt: string
  mode: string
  existingPremiums: string
}

export interface QuoteIssue {
  message: string
  field?: string | null
  suggestion?: string | null
}

export interface IllustrationState {
  sessionId: string | null
  aadhaar: string // digits only
  otpStatus: 'idle' | 'sending' | 'sent'
  otp: string // digits the user typed
  otpResendAt: number | null // epoch ms when "Resend" becomes available
  fetchStatus: 'idle' | 'loading' | 'error'
  fetchError: string | null
  profile: Profile | null
  products: ProductOption[]
  recommendedCode: string | null
  confidence: number | null
  recommendationReason: string | null
  selectedCode: string | null
  hasConditions: boolean | null // Yes / No: any pre-existing medical condition?
  conditions: string[] // only used when hasConditions is true
  fin: FinancialsState
  suggestion: SuggestResult | null
  quote: Quote | null
  quoteStatus: 'idle' | 'loading' | 'error'
  quoteIssue: QuoteIssue | null
}

const emptyFin: FinancialsState = {
  incomeBand: '', smoker: null, sumAssured: '', saTouched: false, policyTerm: '', ppt: '', mode: '', existingPremiums: '',
}

export const initialState: IllustrationState = {
  sessionId: null,
  aadhaar: '',
  otpStatus: 'idle',
  otp: '',
  otpResendAt: null,
  fetchStatus: 'idle',
  fetchError: null,
  profile: null,
  products: [],
  recommendedCode: null,
  confidence: null,
  recommendationReason: null,
  selectedCode: null,
  hasConditions: null,
  conditions: [],
  fin: emptyFin,
  suggestion: null,
  quote: null,
  quoteStatus: 'idle',
  quoteIssue: null,
}

export type Action =
  | { type: 'session'; id: string }
  | { type: 'aadhaar/input'; value: string }
  | { type: 'otp/sending' }
  | { type: 'otp/sent'; resendAfterSeconds: number }
  | { type: 'otp/input'; value: string }
  | { type: 'otp/error'; message: string }
  | { type: 'fetch/start' }
  | { type: 'fetch/success'; result: FetchResult }
  | { type: 'fetch/error'; message: string; resetOtp: boolean }
  | { type: 'product/select'; code: string }
  | { type: 'conditions/answer'; value: boolean }
  | { type: 'conditions/toggle'; code: string }
  | { type: 'fin/set'; patch: Partial<FinancialsState> }
  | { type: 'suggestion'; value: SuggestResult }
  | { type: 'quote/start' }
  | { type: 'quote/success'; quote: Quote }
  | { type: 'quote/error'; issue: QuoteIssue }
  | { type: 'reset'; sessionId: string | null }

export const selectedProduct = (s: IllustrationState): ProductOption | null =>
  s.products.find((p) => p.code === s.selectedCode) ?? null

/** Config-driven defaults for the product-specific inputs. */
function defaultsFor(p: ProductOption): Pick<FinancialsState, 'policyTerm' | 'ppt' | 'mode'> {
  const tr = p.term_range
  const term = tr ? Math.min(Math.max(20, tr.min), tr.max) : ''
  return {
    policyTerm: String(term),
    ppt: p.ppt_options.includes('REGULAR') ? 'REGULAR' : (p.ppt_options[0] ?? ''),
    mode: p.premium_modes.includes('YEARLY') ? 'YEARLY' : (p.premium_modes[0] ?? ''),
  }
}

const clearQuote = { quote: null, quoteStatus: 'idle', quoteIssue: null } as const

export function reducer(state: IllustrationState, action: Action): IllustrationState {
  switch (action.type) {
    case 'session':
      return { ...state, sessionId: action.id }

    case 'aadhaar/input':
      // Editing the first step invalidates everything after it.
      if (action.value === state.aadhaar) return state
      return { ...initialState, sessionId: state.sessionId, aadhaar: action.value }

    case 'otp/sending':
      return { ...state, otpStatus: 'sending', fetchError: null }
    case 'otp/sent':
      return {
        ...state,
        otpStatus: 'sent',
        otp: '',
        otpResendAt: Date.now() + action.resendAfterSeconds * 1000,
        fetchStatus: 'idle',
        fetchError: null,
      }
    case 'otp/input':
      return { ...state, otp: action.value, fetchError: null }
    case 'otp/error':
      return { ...state, otpStatus: state.otpStatus === 'sending' ? 'idle' : state.otpStatus, fetchStatus: 'error', fetchError: action.message }

    case 'fetch/start':
      return { ...state, fetchStatus: 'loading', fetchError: null }

    case 'fetch/success': {
      const r = action.result
      return {
        ...initialState,
        sessionId: state.sessionId,
        aadhaar: state.aadhaar,
        profile: r.profile,
        products: r.products,
        recommendedCode: r.recommended_code,
        confidence: r.confidence,
        recommendationReason: r.reason,
        // The Recommender Agent auto-selects its pick; the user may override it.
        selectedCode: r.recommended_code,
        fin: r.recommended_code
          ? { ...emptyFin, ...defaultsFor(r.products.find((p) => p.code === r.recommended_code)!) }
          : emptyFin,
      }
    }

    case 'fetch/error':
      // A locked / expired OTP is gone on the server, so send the user back to "Send OTP".
      return {
        ...state,
        fetchStatus: 'error',
        fetchError: action.message,
        ...(action.resetOtp ? { otpStatus: 'idle' as const, otp: '', otpResendAt: null } : { otp: '' }),
      }

    case 'product/select': {
      if (action.code === state.selectedCode) return state
      const p = state.products.find((x) => x.code === action.code)
      if (!p || !p.eligible) return state // ineligible products can never be selected
      return {
        ...state,
        selectedCode: p.code,
        suggestion: null,
        ...clearQuote,
        fin: { ...state.fin, ...defaultsFor(p), sumAssured: '', saTouched: false },
      }
    }

    case 'conditions/answer':
      // "No" means nothing to rate, so any earlier picks are dropped.
      return { ...state, ...clearQuote, hasConditions: action.value, conditions: action.value ? state.conditions : [] }

    case 'conditions/toggle': {
      const has = state.conditions.includes(action.code)
      return {
        ...state,
        ...clearQuote,
        hasConditions: true,
        conditions: has ? state.conditions.filter((c) => c !== action.code) : [...state.conditions, action.code],
      }
    }

    case 'fin/set': {
      const next = { ...state.fin, ...action.patch }
      if (action.patch.sumAssured !== undefined && action.patch.saTouched === undefined) next.saTouched = true
      return { ...state, ...clearQuote, fin: next }
    }

    case 'suggestion': {
      const fin = state.fin.saTouched || state.fin.sumAssured
        ? state.fin
        : { ...state.fin, sumAssured: String(action.value.suggested_sum_assured) }
      return { ...state, suggestion: action.value, fin }
    }

    case 'quote/start':
      return { ...state, quoteStatus: 'loading', quoteIssue: null }
    case 'quote/success':
      return { ...state, quote: action.quote, quoteStatus: 'idle', quoteIssue: null }
    case 'quote/error':
      return { ...state, quote: null, quoteStatus: 'error', quoteIssue: action.issue }

    case 'reset':
      return { ...initialState, sessionId: action.sessionId }
  }
}

/* ---------- derived state ---------- */

/** "No" is complete on its own; "Yes" needs at least one condition so it can be rated. */
export const healthDone = (s: IllustrationState) => s.hasConditions === false || (s.hasConditions === true && s.conditions.length > 0)

export type FinErrors = Partial<Record<'incomeBand' | 'smoker' | 'sumAssured' | 'policyTerm' | 'ppt' | 'mode' | 'existingPremiums', string>>

/** Only bounds that come from the product config; every business rule is enforced by the backend. */
export function validateFinancials(s: IllustrationState): FinErrors {
  const p = selectedProduct(s)
  const f = s.fin
  const e: FinErrors = {}
  if (!f.incomeBand) e.incomeBand = 'Select the annual salary range'
  if (f.smoker === null) e.smoker = 'Select Yes or No'
  const sa = Number(f.sumAssured)
  if (!f.sumAssured || sa <= 0) e.sumAssured = 'Enter the sum assured'
  else if (p) {
    if (sa < p.sum_assured.min) e.sumAssured = `Minimum is ${p.sum_assured.min.toLocaleString('en-IN')}`
    else if (p.sum_assured.max !== null && sa > p.sum_assured.max) e.sumAssured = `Maximum is ${p.sum_assured.max.toLocaleString('en-IN')}`
  }
  const term = Number(f.policyTerm)
  if (!f.policyTerm) e.policyTerm = 'Enter the policy term'
  else if (p?.term_range && (term < p.term_range.min || term > p.term_range.max || !Number.isInteger(term))) {
    e.policyTerm = `Between ${p.term_range.min} and ${p.term_range.max} years`
  }
  if (!f.ppt) e.ppt = 'Select a premium payment term'
  if (!f.mode) e.mode = 'Select a premium mode'
  return e
}

export const financialsValid = (s: IllustrationState) => Object.keys(validateFinancials(s)).length === 0

export function currentStep(s: IllustrationState): StepKey {
  if (!s.profile) return 'identity'
  if (!s.selectedCode) return 'product'
  if (!healthDone(s)) return 'health'
  if (!s.quote) return 'financials'
  return 'proceed'
}

export const STEPS: { key: StepKey; label: string }[] = [
  { key: 'identity', label: 'Identity' },
  { key: 'product', label: 'Product' },
  { key: 'health', label: 'Health' },
  { key: 'financials', label: 'Financials' },
  { key: 'quotation', label: 'Premium Calculation' },
  { key: 'proceed', label: 'Proceed' },
]

export function stepDone(s: IllustrationState, key: StepKey): boolean {
  switch (key) {
    case 'identity': return !!s.profile
    case 'product': return !!s.selectedCode
    case 'health': return healthDone(s)
    case 'financials': return healthDone(s) && financialsValid(s)
    case 'quotation': return !!s.quote
    case 'proceed': return false
  }
}
