import type { PersistedProductRecord } from '@/api/productRegistryApi'
import { getCalculationEndpointBase, type PremiumCalcRequest, type PremiumCalcResponse } from '@/api/calculationApi'
import { toIllustrationProduct } from '@/agents/registeredProductCatalog'

export interface PremiumScript {
  code: string
  script: string
  built_in: boolean
}

export class PremiumScriptError extends Error {
  code: string
  constructor(message: string, code: string) {
    super(message)
    this.code = code
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getCalculationEndpointBase()}/premium-scripts${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json' },
  })
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    throw new PremiumScriptError(body?.detail?.message ?? `Premium script request failed (${res.status})`, body?.detail?.code ?? 'HTTP')
  }
  return body as T
}

export const premiumScriptApi = {
  get: (code: string) => request<PremiumScript>(`/${encodeURIComponent(code)}`),

  /** Saves a product's script; the service rejects it unless it compiles and prices sample applicants. */
  save(record: PersistedProductRecord, script: string): Promise<PremiumScript> {
    const { ratingBasis: _unused, ...product } = toIllustrationProduct(record)
    const meta = {
      ...product,
      smoker_rates: true,
      _note: "Premium computed by this product's Groovy script",
    }
    return request<PremiumScript>(`/${encodeURIComponent(record.product.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ script, product: meta }),
    })
  },

  calculate: (req: PremiumCalcRequest) =>
    request<PremiumCalcResponse>(`/${encodeURIComponent(req.product_code)}/calculate`, {
      method: 'POST',
      body: JSON.stringify(req),
    }),
}
