import type { PersistedProductRecord } from '@/api/productRegistryApi'
import { getCalculationEndpointBase, type PremiumCalcRequest, type PremiumCalcResponse } from '@/api/calculationApi'
import { toIllustrationProduct } from '@/agents/registeredProductCatalog'
import type { DeviationAnalysisResponse, InputMappingMode } from '@/types/deviationModel'

export interface PremiumScript {
  code: string
  script: string
  haiku_script?: string | null
  built_in: boolean
  file_path?: string
  haiku_file_path?: string | null
}

export interface PremiumSimulationRequest extends PremiumCalcRequest {
  /** Optional unsaved Groovy script to test live before saving. */
  script?: string
}

export interface ConfidenceScenarioResult {
  id: string
  label: string
  category: 'boundary' | 'demographic' | 'pricing' | 'loading'
  inputs: {
    age: number
    gender: 'M' | 'F'
    smoker: boolean
    sum_assured: number
    policy_term: number
    ppt: string
    mode: string
    medical_loading_pct: number
  }
  passed: boolean
  annual_premium_with_gst?: number
  total_instalment?: number
  rate_per_1000_sa?: number
  rebate_pct?: number
  age_band?: string
  error?: string
}

export interface ConfidenceSuiteResponse {
  passed_count: number
  total_count: number
  confidence_pct: number
  scenarios: ConfidenceScenarioResult[]
}

export class PremiumScriptError extends Error {
  code: string
  constructor(message: string, code: string) {
    super(message)
    this.code = code
  }
}

const LOCAL_FALLBACK_BASE = '/api/local-premium-scripts'

/** Maps front-end flagship route IDs to built-in `calculation-service/premium-scripts/` folder codes. */
const BUILTIN_SCRIPT_CODE_ALIASES: Record<string, string> = {
  'aviva-life-shield-premium': 'AVIVA-LSP',
  'aviva-shield-premium': 'AVIVA-LSP',
  'pos-aviva-dhan-suraksha': 'AVIVA-DS',
  'lic-bima-jyoti': 'LIC-BJ',
  'lic-jeevan-raksha': 'LIC-894',
}

export function resolveScriptCode(code: string): string {
  return BUILTIN_SCRIPT_CODE_ALIASES[code] ?? code
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: unknown; data?: T }> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json' },
  })
  const body = await res.json().catch(() => null)
  return { ok: res.ok, status: res.status, body, data: res.ok ? (body as T) : undefined }
}

function isServiceUnavailable(status: number, body: unknown): boolean {
  if (status === 502 || status === 503 || status === 504) return true
  if (status === 404 && !body) return true
  // Vite proxy returns 500 with empty/non-JSON body when :8081 refuses connection
  if (status === 500 && !body) return true
  return false
}

/**
 * Calls the Java calculation-service first (`/bancs-calc/api/v1/premium-scripts`),
 * and automatically falls back to the local Vite file-backed middleware
 * (`/api/local-premium-scripts`) when `:8081` is offline so scripts are still
 * saved to `calculation-service/premium-scripts/<CODE>/premium.groovy` and simulated live.
 */
async function request<T>(path: string, init?: RequestInit, preferLocal = false): Promise<T> {
  const primaryUrl = preferLocal
    ? `${LOCAL_FALLBACK_BASE}${path}`
    : `${getCalculationEndpointBase()}/premium-scripts${path}`
  const fallbackUrl = preferLocal
    ? `${getCalculationEndpointBase()}/premium-scripts${path}`
    : `${LOCAL_FALLBACK_BASE}${path}`

  try {
    const primary = await fetchJson<T>(primaryUrl, init)
    if (primary.ok) return primary.data as T
    if (!isServiceUnavailable(primary.status, primary.body)) {
      const b = primary.body as { detail?: { message?: string; code?: string } } | null
      throw new PremiumScriptError(
        b?.detail?.message ?? `Premium script request failed (${primary.status})`,
        b?.detail?.code ?? 'HTTP',
      )
    }
  } catch (err) {
    if (err instanceof PremiumScriptError) throw err
    // Network error — fall through to fallback endpoint
  }

  const fallback = await fetchJson<T>(fallbackUrl, init)
  if (fallback.ok) return fallback.data as T
  const b = fallback.body as { detail?: { message?: string; code?: string } } | null
  throw new PremiumScriptError(
    b?.detail?.message ?? `Premium script request failed (${fallback.status})`,
    b?.detail?.code ?? 'HTTP',
  )
}

export function buildProductMeta(record: PersistedProductRecord) {
  const { ratingBasis: _unused, ...product } = toIllustrationProduct(record)
  return {
    ...product,
    smoker_rates: true,
    _note: "Premium computed by this product's Groovy script",
  }
}

export const premiumScriptApi = {
  get: (code: string) => request<PremiumScript>(`/${encodeURIComponent(resolveScriptCode(code))}`),

  /**
   * Saves a product's Vertex AI script (`premium.groovy`) and optional Claude Haiku
   * challenger script (`haiku-premium.groovy`) to `calculation-service/premium-scripts/<CODE>/`.
   */
  async save(record: PersistedProductRecord, script: string, haikuScript?: string | null): Promise<PremiumScript> {
    const meta = buildProductMeta(record)
    const targetCode = resolveScriptCode(record.product.id)
    const saved = await request<PremiumScript>(`/${encodeURIComponent(targetCode)}`, {
      method: 'PUT',
      body: JSON.stringify({ script, haiku_script: haikuScript ?? undefined, product: meta }),
    })
    // Also persist haiku-premium.groovy on disk via local middleware if primary was Java (:8081)
    if (haikuScript) {
      void fetchJson(`${LOCAL_FALLBACK_BASE}/${encodeURIComponent(targetCode)}`, {
        method: 'PUT',
        body: JSON.stringify({ script, haiku_script: haikuScript, product: meta }),
      }).catch(() => {})
    }
    return saved
  },

  calculate: (req: PremiumCalcRequest) =>
    request<PremiumCalcResponse>(`/${encodeURIComponent(resolveScriptCode(req.product_code))}/calculate`, {
      method: 'POST',
      body: JSON.stringify(req),
    }),

  /** Simulates either the unsaved script in the editor or the saved Groovy script on disk. */
  simulate: (req: PremiumSimulationRequest) =>
    request<PremiumCalcResponse>(`/${encodeURIComponent(resolveScriptCode(req.product_code))}/simulate`, {
      method: 'POST',
      body: JSON.stringify(req),
    }),

  /** Runs an automated 6-scenario launch confidence suite against the live or saved script. */
  confidenceSuite: (
    code: string,
    payload: { script?: string; product?: ReturnType<typeof buildProductMeta> },
  ) =>
    request<ConfidenceSuiteResponse>(
      `/${encodeURIComponent(resolveScriptCode(code))}/confidence-suite`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true,
    ),

  /** Runs the dual-model Vertex AI vs Claude Haiku Premium Calculator Deviation Model. */
  deviationAnalysis: (
    code: string,
    payload: {
      vertex_script?: string
      haiku_script?: string
      input_mapping?: InputMappingMode
      product?: Record<string, unknown>
    },
  ) =>
    request<DeviationAnalysisResponse>(
      `/${encodeURIComponent(resolveScriptCode(code))}/deviation-analysis`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true,
    ),

  /** Calls live Vertex AI / Claude Haiku using the configured GCP service account to cross-verify the Groovy script and refresh the deviation graphs. */
  liveVerify: (
    code: string,
    payload: {
      vertex_script?: string
      input_mapping?: InputMappingMode
      product?: Record<string, unknown>
    },
  ) =>
    request<DeviationAnalysisResponse>(
      `/${encodeURIComponent(resolveScriptCode(code))}/live-verify`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true,
    ),
}
