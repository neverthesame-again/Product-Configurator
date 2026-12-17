import type {
  DiseaseGroup, FetchResult, IncomeBand, OtpSent, Quote, RecommendationView, SuggestResult,
} from '@/types/illustration'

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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    })
  } catch {
    throw new ApiError('Cannot reach the Illustrations service. Is the backend running on port 8000?', 0, { code: 'NETWORK' })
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
  // The Vite dev proxy answers a refused connection with a bare 500/502/503/504 and no JSON body.
  if (!detail && res.status >= 500) {
    throw new ApiError('The Illustrations service is not responding. Is the backend running on port 8000?', res.status, { code: 'NETWORK' })
  }
  throw new ApiError(typeof detail === 'string' ? detail : `Request failed (${res.status})`, res.status)
}

const post = <T>(path: string, body: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(body) })

export const illustrationsApi = {
  createSession: () => post<{ session_id: string }>('/session', {}),
  sendOtp: (sessionId: string, aadhaar: string) =>
    post<OtpSent>('/aadhaar/otp/send', { session_id: sessionId, aadhaar }),
  fetchAadhaar: (sessionId: string, aadhaar: string, otp: string) =>
    post<FetchResult>('/aadhaar/fetch', { session_id: sessionId, aadhaar, otp }),
  incomeBands: () => request<IncomeBand[]>('/income-bands'),
  listProducts: (age: number, gender: string, annualIncome?: number) =>
    request<RecommendationView>(
      `/products?age=${age}&gender=${gender}${annualIncome ? `&annual_income=${annualIncome}` : ''}`,
    ),
  selectProduct: (sessionId: string, productCode: string) =>
    post<{ product_code: string; overridden: boolean }>('/product/select', { session_id: sessionId, product_code: productCode }),
  diseases: () => request<{ systems: DiseaseGroup[] }>('/diseases'),
  suggest: (sessionId: string, productCode: string, incomeBand: string) =>
    post<SuggestResult>('/underwriting/suggest', {
      session_id: sessionId, product_code: productCode, income_band: incomeBand,
    }),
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
  }) => post<Quote>('/quote/generate', body),
  getQuote: (quoteId: string) => request<Quote>(`/quote/${encodeURIComponent(quoteId)}`),
  ask: (sessionId: string, question: string, quoteId?: string) =>
    post<{ answer: string; sources: string[] }>('/agent/ask', { session_id: sessionId, question, quote_id: quoteId ?? null }),
}
