import type {
  DiseaseGroup, FetchResult, IncomeBand, OtpSent, Quote, RecommendationView, SuggestResult,
} from '@/types/illustration'
import { localUnderwritingEngine } from './localUnderwritingEngine'

/** A failed API call, normalised so the UI can show a message, point at a field and offer a fix. */
export class ApiError extends Error {
  status: number
  code?: string
  field?: string | null
  suggestion?: string | null
  constructor(message: string, status: number, extra: { code?: string; field?: string | null; suggestion?: string | null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    Object.assign(this, extra)
  }
}

let useLocalMode = false
export const isUsingLocalEngine = () => useLocalMode

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    })
  } catch {
    throw new ApiError('Cannot reach the Illustrations service.', 0, { code: 'NETWORK' })
  }
  if (res.ok) return (await res.json()) as T

  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    /* non-JSON error body */
  }
  const detail = (body as { detail?: unknown } | null)?.detail
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    const d = detail as { message?: string; code?: string; field?: string | null; suggestion?: string | null }
    throw new ApiError(d.message ?? 'Request failed', res.status, { code: d.code, field: d.field, suggestion: d.suggestion })
  }
  if (Array.isArray(detail)) {
    const first = detail[0] as { msg?: string; loc?: (string | number)[] } | undefined
    const field = first?.loc?.[first.loc.length - 1]
    throw new ApiError(first?.msg ? `${String(field ?? 'Input')}: ${first.msg}` : 'Invalid request', res.status, {
      code: 'VALIDATION',
      field: field == null ? null : String(field),
    })
  }
  if (!detail && res.status >= 500) {
    throw new ApiError('The Illustrations backend is offline.', res.status, { code: 'NETWORK' })
  }
  throw new ApiError(typeof detail === 'string' ? detail : `Request failed (${res.status})`, res.status)
}

async function withFallback<T>(remote: () => Promise<T>, local: () => Promise<T>): Promise<T> {
  if (useLocalMode) {
    try {
      return await local()
    } catch (err) {
      throw new ApiError(err instanceof Error ? err.message : 'Request failed', 400)
    }
  }
  try {
    return await remote()
  } catch (err) {
    if (err instanceof ApiError && err.code === 'NETWORK') {
      useLocalMode = true
      try {
        return await local()
      } catch (localErr) {
        throw new ApiError(localErr instanceof Error ? localErr.message : 'Request failed', 400)
      }
    }
    throw err
  }
}

const post = <T>(path: string, body: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(body) })

export const illustrationsApi = {
  createSession: () =>
    withFallback(
      () => post<{ session_id: string }>('/session', {}),
      () => localUnderwritingEngine.createSession(),
    ),
  sendOtp: (sessionId: string, aadhaar: string) =>
    withFallback(
      () => post<OtpSent>('/aadhaar/otp/send', { session_id: sessionId, aadhaar }),
      () => localUnderwritingEngine.sendOtp(sessionId, aadhaar),
    ),
  fetchAadhaar: (sessionId: string, aadhaar: string, otp: string) =>
    withFallback(
      () => post<FetchResult>('/aadhaar/fetch', { session_id: sessionId, aadhaar, otp }),
      () => localUnderwritingEngine.fetchAadhaar(sessionId, aadhaar, otp),
    ),
  incomeBands: () =>
    withFallback(
      () => request<IncomeBand[]>('/income-bands'),
      () => localUnderwritingEngine.incomeBands(),
    ),
  listProducts: (age: number, gender: string, annualIncome?: number) =>
    withFallback(
      () =>
        request<RecommendationView>(
          `/products?age=${age}&gender=${gender}${annualIncome ? `&annual_income=${annualIncome}` : ''}`,
        ),
      () => localUnderwritingEngine.listProducts(age, gender, annualIncome),
    ),
  selectProduct: (sessionId: string, productCode: string) =>
    withFallback(
      () => post<{ product_code: string; overridden: boolean }>('/product/select', { session_id: sessionId, product_code: productCode }),
      () => localUnderwritingEngine.selectProduct(sessionId, productCode),
    ),
  diseases: () =>
    withFallback(
      () => request<{ systems: DiseaseGroup[] }>('/diseases'),
      () => localUnderwritingEngine.diseases(),
    ),
  suggest: (sessionId: string, productCode: string, incomeBand: string) =>
    withFallback(
      () =>
        post<SuggestResult>('/underwriting/suggest', {
          session_id: sessionId,
          product_code: productCode,
          income_band: incomeBand,
        }),
      () => localUnderwritingEngine.suggest(sessionId, productCode, incomeBand),
    ),
  generateQuote: (body: {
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
  }) =>
    withFallback(
      () => post<Quote>('/quote/generate', body),
      () => localUnderwritingEngine.generateQuote(body),
    ),
  getQuote: (quoteId: string) =>
    withFallback(
      () => request<Quote>(`/quote/${encodeURIComponent(quoteId)}`),
      () => localUnderwritingEngine.getQuote(quoteId),
    ),
  ask: (sessionId: string, question: string, quoteId?: string) =>
    withFallback(
      () => post<{ answer: string; sources: string[] }>('/agent/ask', { session_id: sessionId, question, quote_id: quoteId ?? null }),
      () => localUnderwritingEngine.ask(sessionId, question, quoteId),
    ),
}
