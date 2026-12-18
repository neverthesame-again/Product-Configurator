import type { Premium, PremiumMode } from '@/types/illustration'

/**
 * Base URL & Spring Boot context path for the standalone BaNCS Calculation Server.
 *
 * - Set `VITE_CALCULATION_API_URL=https://bancs-calc.your-server.com` when deployed
 *   on a separate BaNCS server.
 * - Default context path is `/bancs-calc` (override via `VITE_CALCULATION_CONTEXT_PATH`).
 * - When `VITE_CALCULATION_API_URL` is unset in local dev, Vite proxies `/bancs-calc`
 *   to `http://127.0.0.1:8081`.
 */
const CALC_API_ORIGIN = (import.meta.env.VITE_CALCULATION_API_URL as string | undefined)?.replace(/\/+$/, '') ?? ''
const CALC_CONTEXT_PATH =
  (import.meta.env.VITE_CALCULATION_CONTEXT_PATH as string | undefined)?.replace(/\/+$/, '') || '/bancs-calc'

export const getCalculationEndpointBase = () => `${CALC_API_ORIGIN}${CALC_CONTEXT_PATH}/api/v1`

async function postCalc<TReq, TRes>(endpoint: string, payload: TReq, signal?: AbortSignal): Promise<TRes> {
  const url = `${getCalculationEndpointBase()}${endpoint}`
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new Error(
      `Unable to reach the BaNCS Calculation Server at ${url}. Ensure the calculation-service is running.`,
    )
  }

  if (!res.ok) {
    let detail = `BaNCS Calculation API error (${res.status})`
    try {
      const errBody = (await res.json()) as { message?: string; fields?: Record<string, string> }
      if (errBody.message) detail = errBody.message
      if (errBody.fields) {
        detail += ` (${Object.entries(errBody.fields).map(([k, v]) => `${k}: ${v}`).join(', ')})`
      }
    } catch {
      /* ignore non-JSON error body */
    }
    throw new Error(detail)
  }

  return (await res.json()) as TRes
}

/* ---------- Generic Product-Code-Driven Benefit Calculation Envelope ---------- */

export type ProductCalcCode = 'LIC-JA' | 'LIC-BJ' | 'AVIVA-LSP' | 'AVIVA-DS'

export interface GenericBenefitRequest {
  productCode: ProductCalcCode | string
  parameters: Record<string, unknown>
}

export interface GenericBenefitEnvelope<TResult> {
  productCode: string
  uin: string
  engine: string
  calculatedAt: string
  result: TResult
}

/* ---------- Typed Product Result Shapes ---------- */

export interface JeevanArogyaCalcResponse {
  uin: string
  idb: number
  policyYear: number
  appliedNcbCycles: number
  autoStepAdd: number
  ncbAdd: number
  adb: number
  stayDaysCapped: number
  annualHcbDayCap: number
  annualIcuDayCap: number
  day1Excluded: boolean
  day1DeductedFrom: 'NONE' | 'WARD' | 'ICU'
  payableDays: number
  payableWardDays: number
  payableIcuDays: number
  hcbPayout: number
  msbSumAssured: number
  surgeryCategory: number
  surgeryCategoryPct: number
  msbPayout: number
  ambulanceBenefit: number
  totalMajorSurgicalPayout: number
  premiumWaiverEligible: boolean
  quickCashAdvance: number
  dayCarePayout: number
  osbAnnualCapDays: number
  payableOsbDays: number
  osbPayout: number
  progression: { policyYear: number; autoStepAdd: number; ncbAdd: number; totalAdb: number }[]
}

export interface BimaJyotiCalcResponse {
  uin: string
  bsa: number
  term: number
  ppt: number
  annualGa: number
  totalGa: number
  maturityTotal: number
  annualisedPremium: number
  annualisedPremiumIllustrative: boolean
  sumAssuredOnDeath: number
  totalPremiumsOverPpt: number
  statutory105PctFloor: number
  statutoryFloorAppliedAtMaturity: boolean
  deathBenefitDay1: number
  maxDeathPayout: number
  settlementYears: number
  settlementMode: string
  settlementInterestRatePct: number
  calculatedInstalment: number
  minimumInstalmentFloor: number
  meetsMinimumFloor: boolean
  fallbackToLumpSum: boolean
  selectedSurrenderYear: number
  selectedPremiumGsvPct: number
  selectedGaGsvPct: number
  estimatedTotalGsv: number
  maxLoanInForce: number
  maxLoanPaidUp: number
  gsvCurve: { policyYear: number; premiumGsvPct: number; gaGsvPct: number }[]
}

export interface AvivaLifeShieldCalcResponse {
  uin: string
  baseSa: number
  planOption: string
  saType: string
  payType: string
  claimYear: number
  term: number
  effectiveSa: number
  immediateLumpSum: number
  monthlyIncome: number
  monthlyInstalmentCount: number
  totalDeathBenefit: number
  terminalIllnessAdvance: number
  terminalIllnessWaivesFuturePremiums: boolean
  adbCover: number
  ptdWaiverCap: number
  earlyExitFactorPct: number
  outstandingMonths: number
  originalTermMonths: number
  estimatedEarlyExitValue: number
  trajectory: { policyYear: number; effectiveSa: number }[]
}

export interface DhanSurakshaCalcResponse {
  uin: string
  allowedPremiumMode: string
  policyTermYears: number
  pptYears: number
  annualPremium: number
  entryAge: number
  annualInstalment: number
  finalLumpSum: number
  gtbPct: number
  gtbAmount: number
  maturitySumAssured: number
  totalGuaranteedPayout: number
  deathBenefitTenTimesAp: number
  deathBenefit105PctFloor: number
  deathBenefitTotalPayout: number
  surrenderYear: number
  gsvPct: number
  premiumsPaidAtSurrender: number
  gsvValue: number
  paidUpTotalBenefit: number
  paidUpAnnualInstalment: number
  paidUpFinalLumpSum: number
  paidUpGtb: number
  lapseReturn1Paid: number
  lapseReturn2Paid: number
  posWaitingPeriodDays: number
  payoutSchedule: { payoutYear: number; label: string; amount: number }[]
}

/* ---------- Generic Premium & Statutory GST Shapes ---------- */

export interface PremiumCalcRequest {
  product_code: string
  age: number
  gender: 'M' | 'F'
  smoker: boolean
  sum_assured: number
  policy_term: number
  ppt: string
  mode: PremiumMode | string
  medical_loading_pct: number
  annual_income?: number
  existing_premiums?: number
}

export interface PremiumCalcResponse extends Premium {
  product_code: string
  ppt_years: number
  renewal_gst_pct: number
  renewal_gst_amount: number
  renewal_total_instalment: number
  renewal_annual_premium_with_gst: number
  hlv?: {
    annual_income: number
    multiplier: number
    max_hlv: number
    hlv_ratio: number
    pir: number
  } | null
}

export const calculationApi = {
  async health(): Promise<{
    status: string
    service: string
    contextPath: string
    runtime: string
    supportedProductCodes: string[]
  }> {
    const res = await fetch(`${getCalculationEndpointBase()}/health`)
    if (!res.ok) throw new Error(`BaNCS Calculation service unhealthy (${res.status})`)
    return res.json()
  },

  /**
   * Generic benefit calculation endpoint — routes purely by `productCode`.
   * POST /bancs-calc/api/v1/benefits/calculate
   */
  async calculateBenefit<TResult>(
    productCode: ProductCalcCode | string,
    parameters: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<TResult> {
    const envelope = await postCalc<GenericBenefitRequest, GenericBenefitEnvelope<TResult>>(
      '/benefits/calculate',
      { productCode, parameters },
      signal,
    )
    return envelope.result
  },

  /**
   * Generic premium, statutory GST, modal loading & HLV/PIR endpoint — routes by `product_code`.
   * POST /bancs-calc/api/v1/premium/calculate
   */
  calculatePremium: (req: PremiumCalcRequest, signal?: AbortSignal) =>
    postCalc<PremiumCalcRequest, PremiumCalcResponse>('/premium/calculate', req, signal),
}
