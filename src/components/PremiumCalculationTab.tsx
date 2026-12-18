import * as React from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  BarChart3,
  Calculator,
  CheckCircle2,
  Info,
  LoaderCircle,
  Percent,
  PieChart as PieChartIcon,
  Play,
  ReceiptText,
  ShieldCheck,
} from 'lucide-react'
import type { AgentProfile } from '@/agents/onboardingTypes'
import { calculationApi, type PremiumCalcResponse } from '@/api/calculationApi'
import { premiumScriptApi } from '@/api/premiumScriptApi'
import type { Product } from '@/data/mock'
import { CHART_COLORS, SEMANTIC_COLORS } from '@/lib/designTokens'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { ContentPanel } from '@/components/page'

type ApiPayMode = 'YEARLY' | 'HALF_YEARLY' | 'QUARTERLY' | 'MONTHLY'

interface ModeMeta {
  id: ApiPayMode
  label: string
  instalmentsPerYear: number
  defaultLoadingPct: number
}

const ALL_MODES: Record<ApiPayMode, ModeMeta> = {
  YEARLY: { id: 'YEARLY', label: 'Annual', instalmentsPerYear: 1, defaultLoadingPct: 0 },
  HALF_YEARLY: { id: 'HALF_YEARLY', label: 'Half-Yearly', instalmentsPerYear: 2, defaultLoadingPct: 2 },
  QUARTERLY: { id: 'QUARTERLY', label: 'Quarterly', instalmentsPerYear: 4, defaultLoadingPct: 3 },
  MONTHLY: { id: 'MONTHLY', label: 'Monthly (ECS)', instalmentsPerYear: 12, defaultLoadingPct: 4 },
}

const MODE_ORDER: ApiPayMode[] = ['YEARLY', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY']
const BENCHMARK_AGES = [25, 30, 35, 40, 45] as const

interface ModeComputedValues {
  id: ApiPayMode
  label: string
  instalmentsPerYear: number
  modalLoadingPct: number
  instalmentPreGst: number
  gstAmount: number
  totalInstalment: number
  annualPremiumWithGst: number
  renewalGstPct: number
  renewalGstAmount: number
  renewalTotalInstalment: number
  renewalAnnualPremiumWithGst: number
}

interface AgeCalculationSnapshot {
  age: number
  ageBand: string
  ratePer1000: number
  basePremium: number
  rebatePct: number
  rebateAmount: number
  pptYears: number
  pptFactor: number
  pptAdjustment: number
  netAnnualPreGst: number
  gstYear1Pct: number
  gstRenewalPct: number
  modes: Record<ApiPayMode, ModeComputedValues | undefined>
  availableModes: ApiPayMode[]
}

interface ProductPremiumModel {
  bancsCode: string | null
  planClass: string
  profileLabel: string
  coverLabel: string
  coverValue: number
  policyTerm: number
  pptCode: string
  pptYears: number
  pptFactor: number
  unitRateLabel: string
  ratePer1000ByAge: Record<number, number>
  allowedModes: ApiPayMode[]
  modalLoadingByMode: Partial<Record<ApiPayMode, number>>
  gstYear1Pct: number
  gstRenewalPct: number
  taxSection: string
  matrixHeaders: [string, string, string]
  tierSums: [number, number, number]
  rebateNotes: string[]
  regulatoryNotes: string[]
}

const FLAGSHIP_PREMIUM_MODELS: Record<string, ProductPremiumModel> = {
  'lic-jeevan-arogya': {
    bancsCode: 'LIC-JA',
    planClass: 'Health · Fixed-Benefit Hospital & Surgical Cash',
    profileLabel: 'Principal Insured · Initial Daily Benefit (IDB) ₹2,000/day · Major Surgery Cover ₹2,00,000 · 30-Yr Term',
    coverLabel: 'Major Surgical Benefit (100× IDB)',
    coverValue: 200_000,
    policyTerm: 30,
    pptCode: 'REGULAR',
    pptYears: 30,
    pptFactor: 1.0,
    unitRateLabel: 'BaNCS Health Tariff per ₹1,000 MSB Cover',
    ratePer1000ByAge: { 25: 9.2, 30: 11.4, 35: 13.8, 40: 17.5, 45: 22.9 },
    allowedModes: ['YEARLY', 'HALF_YEARLY'],
    modalLoadingByMode: { YEARLY: 0, HALF_YEARLY: 2.0 },
    gstYear1Pct: 18,
    gstRenewalPct: 18,
    taxSection: 'Section 80D eligible (up to ₹25,000 / ₹50,000 for senior citizens)',
    matrixHeaders: ['IDB ₹1,000/day', 'IDB ₹2,000/day', 'IDB ₹4,000/day'],
    tierSums: [100_000, 200_000, 400_000],
    rebateNotes: [
      'Permitted Payment Modes: Annual (0% loading) and Half-Yearly (+2.0% modal loading) per policy rules.',
      'Auto Step-Up Benefit: +5% of Initial Daily Benefit added automatically every year (up to 150% of IDB).',
      'No Claim Benefit (NCB): +5% of IDB added every 3 claim-free years without increasing renewal premium.',
    ],
    regulatoryNotes: [
      'Health insurance premiums attract 18% GST uniformly across Year 1 and renewal instalments.',
      'Premium rates are guaranteed for the first 3 policy years and reviewable thereafter per IRDAI approval.',
      'Fixed-benefit payouts are disbursed independently of any indemnity mediclaim policy.',
    ],
  },
  'lic-bima-jyoti': {
    bancsCode: 'LIC-BJ',
    planClass: 'Guaranteed Savings · Non-Linked Endowment',
    profileLabel: 'Basic Sum Assured ₹10,00,000 · Policy Term 20 Yrs · PPT 15 Yrs (Term − 5)',
    coverLabel: 'Basic Sum Assured',
    coverValue: 1_000_000,
    policyTerm: 20,
    pptCode: 'LIMITED_TERM_MINUS_5',
    pptYears: 15,
    pptFactor: 1.15,
    unitRateLabel: 'BaNCS Endowment Tariff per ₹1,000 SA',
    ratePer1000ByAge: { 25: 54.1, 30: 58.0, 35: 61.0, 40: 64.0, 45: 67.0 },
    allowedModes: ['YEARLY', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY'],
    modalLoadingByMode: { YEARLY: 0, HALF_YEARLY: 2.0, QUARTERLY: 3.0, MONTHLY: 4.0 },
    gstYear1Pct: 4.5,
    gstRenewalPct: 2.25,
    taxSection: 'Section 80C deduction on premiums & Section 10(10D) tax-exempt maturity proceeds',
    matrixHeaders: ['SA ₹5,00,000', 'SA ₹10,00,000', 'SA ₹20,00,000'],
    tierSums: [500_000, 1_000_000, 2_000_000],
    rebateNotes: [
      'Limited Premium Payment Term (Term − 5): 1.15× PPT adjustment reflects paying over 15 years for 20 years of cover.',
      'Annual Mode Advantage: Annual payment carries 0% modal loading versus +2% Half-Yearly, +3% Quarterly, and +4% Monthly.',
      'Guaranteed Additions: ₹50 per ₹1,000 Basic SA accrued at the end of every policy year (₹10,00,000 total over 20 yrs).',
    ],
    regulatoryNotes: [
      'Traditional endowment plans attract 4.5% GST in Policy Year 1 and 2.25% GST from Policy Year 2 onwards.',
      'Minimum Death Benefit is 125% of Basic Sum Assured plus accrued Guaranteed Additions.',
      'Surrender Value & Policy Loan (up to 90% of SV) unlock after 2 full years of premium payment.',
    ],
  },
  'aviva-life-shield-premium': {
    bancsCode: 'AVIVA-LSP',
    planClass: 'Pure Term Protection · Non-Linked Life Cover',
    profileLabel: 'Sum Assured ₹1,00,00,000 (₹1 Cr) · Policy Term 30 Yrs · Regular Pay · Level Cover',
    coverLabel: 'Life Cover (Sum Assured)',
    coverValue: 10_000_000,
    policyTerm: 30,
    pptCode: 'REGULAR',
    pptYears: 30,
    pptFactor: 1.0,
    unitRateLabel: 'BaNCS Pure Term Tariff per ₹1,000 SA',
    ratePer1000ByAge: { 25: 1.32, 30: 2.02, 35: 2.79, 40: 3.87, 45: 5.35 },
    allowedModes: ['YEARLY', 'HALF_YEARLY', 'MONTHLY'],
    modalLoadingByMode: { YEARLY: 0, HALF_YEARLY: 2.0, MONTHLY: 4.0 },
    gstYear1Pct: 18,
    gstRenewalPct: 18,
    taxSection: 'Section 80C eligible on premiums & Section 10(10D) tax-free death benefit',
    matrixHeaders: ['SA ₹50 Lakh', 'SA ₹1 Crore', 'SA ₹2 Crore'],
    tierSums: [5_000_000, 10_000_000, 20_000_000],
    rebateNotes: [
      'Permitted Payment Modes: Annual (0%), Half-Yearly (+2.0%), and Monthly ECS (+4.0%) per filed product rules.',
      'Female Life Preferential Tariff: 15% preferential rate discount automatically applied for female lives insured.',
      'Non-Smoker Preferred Class: Standard non-tobacco underwriting avoids the 1.75× smoker mortality loading.',
    ],
    regulatoryNotes: [
      'Pure term protection plans attract 18% GST on every instalment throughout the payment term.',
      '50% Terminal Illness acceleration benefit is built into base cover without extra rider cost.',
      'Supports Lump-Sum, 10-Year Monthly Family Income, or 50:50 Hybrid payout election.',
    ],
  },
  'pos-aviva-dhan-suraksha': {
    bancsCode: 'AVIVA-DS',
    planClass: 'POS Guaranteed Income · Simplified Issuance',
    profileLabel: 'Basic Sum Assured ₹3,50,000 · Policy Term 11 Yrs · Limited PPT 10 Yrs · Annual Mode',
    coverLabel: 'Basic Sum Assured',
    coverValue: 350_000,
    policyTerm: 11,
    pptCode: 'LIMITED_10',
    pptYears: 10,
    pptFactor: 1.22,
    unitRateLabel: 'BaNCS POS Guaranteed Tariff per ₹1,000 SA',
    ratePer1000ByAge: { 25: 70.45, 30: 75.0, 35: 78.5, 40: 82.0, 45: 85.5 },
    allowedModes: ['YEARLY'],
    modalLoadingByMode: { YEARLY: 0 },
    gstYear1Pct: 4.5,
    gstRenewalPct: 2.25,
    taxSection: 'Section 80C eligible · Guaranteed payouts exempt under Section 10(10D) conditions',
    matrixHeaders: ['SA ₹2,00,000', 'SA ₹3,50,000', 'SA ₹5,00,000'],
    tierSums: [200_000, 350_000, 500_000],
    rebateNotes: [
      'Single Annual Mode Only: Per IRDAI POS policy guidelines, premiums are collected annually with 0% modal loading.',
      '10-Year Limited Pay (1.22× PPT factor): Complete all contributions in 10 annual instalments for 11-year guaranteed benefits.',
      'Guaranteed Terminal Benefit: Additional 6%–30% loyalty enhancement paid alongside final maturity payout.',
    ],
    regulatoryNotes: [
      'Attracts 4.5% GST in Year 1 and 2.25% GST in Years 2–10 across renewal instalments.',
      '90-day waiting period applies for non-accidental death claims per IRDAI POS product guidelines.',
      'Guaranteed Surrender Value scales up across the policy term once 2 full years of premiums are paid.',
    ],
  },
}

function bandForAge(age: number): string {
  if (age <= 25) return '18-25'
  if (age <= 30) return '26-30'
  if (age <= 35) return '31-35'
  if (age <= 40) return '36-40'
  return '41-45'
}

function buildCustomModel(product: Product, agentProfile?: AgentProfile | null): ProductPremiumModel {
  const isHealth = product.type === 'Health'
  const isSavingsOrRetire = product.type === 'Savings' || product.type === 'Retirement'
  const sample = agentProfile?.samplePremium
  const elig = agentProfile?.eligibility
  const sa =
    sample?.sumAssured ??
    (elig?.sumAssuredMin ? Math.max(elig.sumAssuredMin, isHealth ? 500_000 : isSavingsOrRetire ? 1_000_000 : 5_000_000) : isHealth ? 500_000 : isSavingsOrRetire ? 1_000_000 : 5_000_000)
  const baseMid = sample
    ? Math.round(sample.annualPremiumWithGst / (1 + (sample.gstPct || 0) / 100))
    : isHealth
      ? 6_400
      : isSavingsOrRetire
        ? 48_000
        : 14_500
  const midRate = Number(((baseMid / Math.max(1, sa)) * 1000).toFixed(2))
  const term = elig?.policyTermMin ? Math.max(15, elig.policyTermMin) : 20
  const pptYears = isSavingsOrRetire ? Math.max(10, term - 5) : term
  const pptCode = isSavingsOrRetire ? 'LIMITED_10' : 'REGULAR'
  const pptFactor = isSavingsOrRetire ? 1.15 : 1.0
  const gst1 = sample?.gstPct ?? (isSavingsOrRetire ? 4.5 : 18)
  const gst2 = isSavingsOrRetire ? 2.25 : gst1

  const rawModes = elig?.premiumModes?.length ? elig.premiumModes : ['YEARLY', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY']
  const allowedModes = MODE_ORDER.filter((m) => rawModes.includes(m))
  const safeModes: ApiPayMode[] = allowedModes.length > 0 ? allowedModes : ['YEARLY']

  const lowTier = Math.round(sa * 0.5)
  const highTier = Math.round(sa * 2)

  return {
    bancsCode: null,
    planClass: `${product.type} · ${product.lob} (UIN ${product.uin})`,
    profileLabel: `Indicative Cover ₹${sa.toLocaleString('en-IN')} · Policy Term ${term} Yrs · PPT ${pptYears} Yrs`,
    coverLabel: 'Indicative Sum Assured',
    coverValue: sa,
    policyTerm: term,
    pptCode,
    pptYears,
    pptFactor,
    unitRateLabel: `BaNCS Tabular Rate (${sample?.ratingBasis ?? product.type})`,
    ratePer1000ByAge: {
      25: Number((midRate * 0.82).toFixed(2)),
      30: Number((midRate * 0.91).toFixed(2)),
      35: midRate,
      40: Number((midRate * 1.18).toFixed(2)),
      45: Number((midRate * 1.42).toFixed(2)),
    },
    allowedModes: safeModes,
    modalLoadingByMode: { YEARLY: 0, HALF_YEARLY: 2.0, QUARTERLY: 3.0, MONTHLY: 4.0 },
    gstYear1Pct: gst1,
    gstRenewalPct: gst2,
    taxSection: isHealth
      ? 'Section 80D eligible on health premiums'
      : 'Section 80C & Section 10(10D) tax benefits subject to prevailing Income Tax Act rules',
    matrixHeaders: [
      `SA ₹${lowTier.toLocaleString('en-IN')}`,
      `SA ₹${sa.toLocaleString('en-IN')}`,
      `SA ₹${highTier.toLocaleString('en-IN')}`,
    ],
    tierSums: [lowTier, sa, highTier],
    rebateNotes: [
      'Annual Payment Preference: Selecting Annual mode avoids half-yearly, quarterly, and monthly modal loading.',
      'Extracted policy parameters and Groovy pricing rules remain editable inside Product Config Studio.',
      'Live BaNCS calculation runs automatically across standard entry-age bands on every refresh.',
    ],
    regulatoryNotes: [
      gst2 !== gst1
        ? `GST applies at ${gst1}% in Policy Year 1 and ${gst2}% on renewal instalments from Year 2 onwards.`
        : `GST applies at ${gst1}% across all policy instalments under current tax guidelines.`,
      'Free-look cancellation window: 15 days (30 days for electronic/distance-mode policies).',
      'Grace period: 30 days for Annual/Half-Yearly/Quarterly modes; 15 days for Monthly mode.',
    ],
  }
}

function buildSnapshotFromFallback(model: ProductPremiumModel, age: number): AgeCalculationSnapshot {
  const rate = model.ratePer1000ByAge[age] ?? model.ratePer1000ByAge[35]
  const basePremium = Math.round((model.coverValue / 1000) * rate)
  const pptAdjustment = Math.round(basePremium * (model.pptFactor - 1))
  const netAnnualPreGst = basePremium + pptAdjustment

  const modes: Record<ApiPayMode, ModeComputedValues | undefined> = {
    YEARLY: undefined,
    HALF_YEARLY: undefined,
    QUARTERLY: undefined,
    MONTHLY: undefined,
  }

  for (const modeId of model.allowedModes) {
    const meta = ALL_MODES[modeId]
    const loadingPct = model.modalLoadingByMode[modeId] ?? meta.defaultLoadingPct
    const annualWithLoad = netAnnualPreGst + Math.round((netAnnualPreGst * loadingPct) / 100)
    const instPre = Math.round(annualWithLoad / meta.instalmentsPerYear)
    const gst1 = Math.round((instPre * model.gstYear1Pct) / 100)
    const gstRen = Math.round((instPre * model.gstRenewalPct) / 100)
    const totalInst = instPre + gst1
    const renInst = instPre + gstRen
    modes[modeId] = {
      id: modeId,
      label: meta.label,
      instalmentsPerYear: meta.instalmentsPerYear,
      modalLoadingPct: loadingPct,
      instalmentPreGst: instPre,
      gstAmount: gst1,
      totalInstalment: totalInst,
      annualPremiumWithGst: totalInst * meta.instalmentsPerYear,
      renewalGstPct: model.gstRenewalPct,
      renewalGstAmount: gstRen,
      renewalTotalInstalment: renInst,
      renewalAnnualPremiumWithGst: renInst * meta.instalmentsPerYear,
    }
  }

  return {
    age,
    ageBand: bandForAge(age),
    ratePer1000: rate,
    basePremium,
    rebatePct: 0,
    rebateAmount: 0,
    pptYears: model.pptYears,
    pptFactor: model.pptFactor,
    pptAdjustment,
    netAnnualPreGst,
    gstYear1Pct: model.gstYear1Pct,
    gstRenewalPct: model.gstRenewalPct,
    modes,
    availableModes: model.allowedModes,
  }
}

function buildSnapshotFromApi(
  res: PremiumCalcResponse,
  model: ProductPremiumModel,
  age: number,
): AgeCalculationSnapshot {
  const modes: Record<ApiPayMode, ModeComputedValues | undefined> = {
    YEARLY: undefined,
    HALF_YEARLY: undefined,
    QUARTERLY: undefined,
    MONTHLY: undefined,
  }

  const availableModes: ApiPayMode[] = []
  const rawModes = res.modes as Record<
    string,
    {
      modal_loading_pct?: number
      instalments_per_year?: number
      instalment_pre_gst?: number
      gst_amount?: number
      total_instalment?: number
      annual_premium_with_gst?: number
      renewal_gst_pct?: number
      renewal_gst_amount?: number
      renewal_total_instalment?: number
      renewal_annual_premium_with_gst?: number
    }
  > | undefined

  const renGstPct = typeof res.renewal_gst_pct === 'number' ? res.renewal_gst_pct : res.gst_pct

  for (const modeId of MODE_ORDER) {
    const entry = rawModes?.[modeId]
    if (!entry) continue
    const meta = ALL_MODES[modeId]
    const instPerYr = entry.instalments_per_year ?? meta.instalmentsPerYear
    const instPre = Math.round(entry.instalment_pre_gst ?? res.instalment_pre_gst)
    const gst1 = Math.round(entry.gst_amount ?? res.gst_amount)
    const totalInst = Math.round(entry.total_instalment ?? instPre + gst1)
    const entryRenGstPct = typeof entry.renewal_gst_pct === 'number' ? entry.renewal_gst_pct : renGstPct
    const renGst = Math.round(entry.renewal_gst_amount ?? (instPre * entryRenGstPct) / 100)
    const renInst = Math.round(entry.renewal_total_instalment ?? instPre + renGst)

    modes[modeId] = {
      id: modeId,
      label: meta.label,
      instalmentsPerYear: instPerYr,
      modalLoadingPct: entry.modal_loading_pct ?? meta.defaultLoadingPct,
      instalmentPreGst: instPre,
      gstAmount: gst1,
      totalInstalment: totalInst,
      annualPremiumWithGst: Math.round(entry.annual_premium_with_gst ?? totalInst * instPerYr),
      renewalGstPct: entryRenGstPct,
      renewalGstAmount: renGst,
      renewalTotalInstalment: renInst,
      renewalAnnualPremiumWithGst: Math.round(entry.renewal_annual_premium_with_gst ?? renInst * instPerYr),
    }
    availableModes.push(modeId)
  }

  if (availableModes.length === 0) {
    const instPre = Math.round(res.instalment_pre_gst)
    const gst1 = Math.round(res.gst_amount)
    const renGst = Math.round(res.renewal_gst_amount ?? (instPre * renGstPct) / 100)
    modes.YEARLY = {
      id: 'YEARLY',
      label: ALL_MODES.YEARLY.label,
      instalmentsPerYear: 1,
      modalLoadingPct: res.modal_loading_pct ?? 0,
      instalmentPreGst: instPre,
      gstAmount: gst1,
      totalInstalment: Math.round(res.total_instalment),
      annualPremiumWithGst: Math.round(res.annual_premium_with_gst),
      renewalGstPct: renGstPct,
      renewalGstAmount: renGst,
      renewalTotalInstalment: Math.round(res.renewal_total_instalment ?? instPre + renGst),
      renewalAnnualPremiumWithGst: Math.round(res.renewal_annual_premium_with_gst ?? instPre + renGst),
    }
    availableModes.push('YEARLY')
  }

  return {
    age,
    ageBand: res.age_band || bandForAge(age),
    ratePer1000: res.rate_per_1000_sa,
    basePremium: Math.round(res.base_premium),
    rebatePct: res.rebate_pct ?? 0,
    rebateAmount: Math.round(res.rebate_amount ?? 0),
    pptYears: res.ppt_years || model.pptYears,
    pptFactor: res.ppt_factor ?? model.pptFactor,
    pptAdjustment: Math.round(res.ppt_adjustment ?? 0),
    netAnnualPreGst: Math.round(res.net_annual_premium),
    gstYear1Pct: res.gst_pct,
    gstRenewalPct: renGstPct,
    modes,
    availableModes,
  }
}

const fmtINR = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

function formatTimeNow(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
}

export function PremiumCalculationTab({
  product,
  agentProfile,
  onRunRefresh,
}: {
  product: Product
  agentProfile?: AgentProfile | null
  onRunRefresh?: () => void
}) {
  const model = React.useMemo(
    () => FLAGSHIP_PREMIUM_MODELS[product.id] ?? buildCustomModel(product, agentProfile),
    [product, agentProfile],
  )

  const [age, setAge] = React.useState<number>(35)
  const [mode, setMode] = React.useState<ApiPayMode>('YEARLY')
  const [running, setRunning] = React.useState<boolean>(false)
  const [runKey, setRunKey] = React.useState<number>(0)
  const [lastRunAt, setLastRunAt] = React.useState<string>('')
  const [engineSource, setEngineSource] = React.useState<'live' | 'tabular'>('tabular')
  const [snapshotsByAge, setSnapshotsByAge] = React.useState<Record<number, AgeCalculationSnapshot>>(() => {
    const initial: Record<number, AgeCalculationSnapshot> = {}
    for (const a of BENCHMARK_AGES) {
      initial[a] = buildSnapshotFromFallback(model, a)
    }
    return initial
  })

  // Keep fallback map synchronized when switching products
  React.useEffect(() => {
    const initial: Record<number, AgeCalculationSnapshot> = {}
    for (const a of BENCHMARK_AGES) {
      initial[a] = buildSnapshotFromFallback(model, a)
    }
    setSnapshotsByAge(initial)
    setAge(35)
    setMode('YEARLY')
  }, [model])

  const onRunRefreshRef = React.useRef(onRunRefresh)
  React.useEffect(() => {
    onRunRefreshRef.current = onRunRefresh
  }, [onRunRefresh])

  const requestIdRef = React.useRef(0)

  const executeCalculation = React.useCallback(
    async (triggerWholeDashboard: boolean) => {
      const reqId = ++requestIdRef.current
      setRunning(true)
      const startedAt = Date.now()
      let liveHits = 0
      const nextMap: Record<number, AgeCalculationSnapshot> = {}

      await Promise.all(
        BENCHMARK_AGES.map(async (targetAge) => {
          const payload = {
            product_code: model.bancsCode ?? product.id,
            age: targetAge,
            gender: 'M' as const,
            smoker: false,
            sum_assured: model.coverValue,
            policy_term: model.policyTerm,
            ppt: model.pptCode,
            mode: 'YEARLY' as const,
            medical_loading_pct: 0,
          }
          try {
            const res = model.bancsCode
              ? await calculationApi.calculatePremium(payload)
              : await premiumScriptApi.calculate(payload)
            nextMap[targetAge] = buildSnapshotFromApi(res, model, targetAge)
            liveHits += 1
          } catch {
            nextMap[targetAge] = buildSnapshotFromFallback(model, targetAge)
          }
        }),
      )

      // Give a brief visual refresh cue on explicit Run clicks so chart re-animation is clear
      if (triggerWholeDashboard) {
        const elapsed = Date.now() - startedAt
        if (elapsed < 260) {
          await new Promise((resolve) => setTimeout(resolve, 260 - elapsed))
        }
      }

      if (reqId !== requestIdRef.current) return

      setSnapshotsByAge(nextMap)
      setEngineSource(liveHits > 0 ? 'live' : 'tabular')
      setLastRunAt(formatTimeNow())
      setRunKey((k) => k + 1)
      setRunning(false)

      if (triggerWholeDashboard) {
        onRunRefreshRef.current?.()
      }
    },
    [model, product.id],
  )

  // Initial live calculation load when mounting or switching products
  React.useEffect(() => {
    void executeCalculation(false)
  }, [executeCalculation])

  const activeSnap = snapshotsByAge[age] ?? buildSnapshotFromFallback(model, age)
  const effectiveMode: ApiPayMode = activeSnap.modes[mode] ? mode : activeSnap.availableModes[0] ?? 'YEARLY'
  const activeModeCalc = activeSnap.modes[effectiveMode] ?? buildSnapshotFromFallback(model, age).modes.YEARLY!

  // Keep selected mode valid for the active product
  React.useEffect(() => {
    if (!activeSnap.modes[mode]) {
      setMode(activeSnap.availableModes[0] ?? 'YEARLY')
    }
  }, [activeSnap, mode])

  const hasRenewalGst = Math.abs(activeModeCalc.renewalGstPct - activeSnap.gstYear1Pct) > 0.001
  const annualModalLoadingAmt = Math.round((activeSnap.netAnnualPreGst * activeModeCalc.modalLoadingPct) / 100)
  const annualWithModal = activeSnap.netAnnualPreGst + annualModalLoadingAmt
  const payableYear1Instalment = activeModeCalc.totalInstalment
  const payableRenewalInstalment = activeModeCalc.renewalTotalInstalment

  const totalOutlayOverPpt =
    activeModeCalc.annualPremiumWithGst +
    activeModeCalc.renewalAnnualPremiumWithGst * Math.max(0, activeSnap.pptYears - 1)

  const modeBreakdown = activeSnap.availableModes
    .map((mId) => activeSnap.modes[mId])
    .filter((m): m is ModeComputedValues => Boolean(m))

  const instalmentModalShare = Math.round(annualModalLoadingAmt / activeModeCalc.instalmentsPerYear)
  const instalmentBaseShare = Math.max(0, activeModeCalc.instalmentPreGst - instalmentModalShare)

  const compositionData = [
    { name: 'Net Base Premium', value: instalmentBaseShare, color: CHART_COLORS.seriesPrimary },
    ...(instalmentModalShare > 0
      ? [{ name: 'Modal Loading', value: instalmentModalShare, color: CHART_COLORS.seriesSecondary }]
      : []),
    { name: `GST (${activeSnap.gstYear1Pct}%)`, value: activeModeCalc.gstAmount, color: CHART_COLORS.scoreLow },
  ]

  const baseSharePct =
    payableYear1Instalment > 0 ? Math.round((instalmentBaseShare / payableYear1Instalment) * 100) : 100

  const ageChartData = BENCHMARK_AGES.map((a) => {
    const snap = snapshotsByAge[a] ?? buildSnapshotFromFallback(model, a)
    const mCalc = snap.modes[effectiveMode] ?? snap.modes.YEARLY!
    return {
      age: a,
      label: `${a}y`,
      annualPayable: mCalc.annualPremiumWithGst,
    }
  })

  const matrixRows = BENCHMARK_AGES.map((a) => {
    const snap = snapshotsByAge[a] ?? buildSnapshotFromFallback(model, a)
    const factor = snap.pptFactor || 1
    const calcSlab = (saAmount: number) => {
      if (saAmount === model.coverValue) return snap.netAnnualPreGst
      const raw = (saAmount / 1000) * snap.ratePer1000
      return Math.round(raw * factor)
    }
    return {
      age: a,
      ratePerUnit: `₹${snap.ratePer1000.toFixed(2)} / ₹1k SA`,
      tier1: calcSlab(model.tierSums[0]),
      tier2: calcSlab(model.tierSums[1]),
      tier3: calcSlab(model.tierSums[2]),
    }
  })

  // Dynamic sequential step numbering for the Step-by-Step Instalment Computation ledger
  let stepCounter = 1
  const baseStepNum = stepCounter++
  const rebateStepNum = activeSnap.rebateAmount > 0 ? stepCounter++ : null
  const pptStepNum = activeSnap.pptAdjustment > 0 ? stepCounter++ : null

  return (
    <div className="space-y-5">
      {/* 1. Live Premium Calculation Ledger & Visual Analytics */}
      <ContentPanel
        title="Premium Calculation Breakdown"
        description={`${model.planClass} · ${model.profileLabel}`}
        actions={
          <div className="flex items-center gap-2.5">
            {lastRunAt && (
              <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 sm:inline-flex">
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
                {engineSource === 'live' ? 'BaNCS Live' : 'Calculated'} · {lastRunAt}
              </span>
            )}
            <Button
              size="sm"
              className="btn-shine"
              onClick={() => void executeCalculation(true)}
              disabled={running}
            >
              {running ? (
                <>
                  <LoaderCircle className="size-3.5 animate-spin" />
                  Running…
                </>
              ) : (
                <>
                  <Play className="size-3.5" />
                  Run
                </>
              )}
            </Button>
          </div>
        }
      >
        {/* Step-by-Step Ledger + Graphical Right Panel */}
        <div
          key={runKey}
          className={cn(
            'grid grid-cols-1 gap-5 transition-opacity duration-200 lg:grid-cols-12',
            running && 'opacity-60',
          )}
        >
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
              <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-navy-900">
                <Calculator className="size-4 text-sky-600" aria-hidden />
                Step-by-Step Instalment Computation
              </span>
              <span className="text-xs text-slate-500">
                Age {age} yrs ({activeSnap.ageBand}) · {activeModeCalc.label} · {activeSnap.pptYears}-Yr PPT
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="w-10 px-3 py-2.5">
                      <span className="inline-flex size-5 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">
                        {baseStepNum}
                      </span>
                    </td>
                    <td className="px-2 py-2.5">
                      <p className="font-medium text-slate-900">Base Tabular Annual Premium</p>
                      <p className="font-mono text-xs text-slate-500">
                        {model.unitRateLabel} · ₹{activeSnap.ratePer1000.toFixed(2)} / ₹1k SA ×{' '}
                        {(model.coverValue / 1000).toLocaleString('en-IN')}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {fmtINR(activeSnap.basePremium)}
                    </td>
                  </tr>

                  {activeSnap.rebateAmount > 0 && rebateStepNum !== null && (
                    <tr>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex size-5 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">
                          {rebateStepNum}
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        <p className="font-medium text-slate-900">High Sum Assured Rebate</p>
                        <p className="font-mono text-xs text-slate-500">
                          − {activeSnap.rebatePct}% × {fmtINR(activeSnap.basePremium)}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-700">
                        − {fmtINR(activeSnap.rebateAmount)}
                      </td>
                    </tr>
                  )}

                  {activeSnap.pptAdjustment > 0 && pptStepNum !== null && (
                    <tr>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex size-5 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">
                          {pptStepNum}
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        <p className="font-medium text-slate-900">
                          Limited Pay PPT Factor ({activeSnap.pptYears}-Yr PPT)
                        </p>
                        <p className="font-mono text-xs text-slate-500">
                          +{Math.round((activeSnap.pptFactor - 1) * 100)}% (×{activeSnap.pptFactor.toFixed(2)} limited payment adjustment)
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-amber-700">
                        + {fmtINR(activeSnap.pptAdjustment)}
                      </td>
                    </tr>
                  )}

                  <tr className="bg-navy-50/50">
                    <td className="px-3 py-2.5">
                      <span className="inline-flex size-5 items-center justify-center rounded-full bg-navy-900 text-[11px] font-bold text-white">
                        Σ
                      </span>
                    </td>
                    <td className="px-2 py-2.5">
                      <p className="font-semibold text-navy-900">Net Annual Premium (Pre-GST)</p>
                      <p className="font-mono text-xs text-slate-500">
                        {activeSnap.pptAdjustment > 0
                          ? 'Tabular Base + Limited PPT Adjustment'
                          : 'Tabular Base − Applicable Rebates'}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono font-bold tabular-nums text-navy-900">
                      {fmtINR(activeSnap.netAnnualPreGst)}
                    </td>
                  </tr>

                  {annualModalLoadingAmt > 0 && (
                    <tr>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex size-5 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">
                          +
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        <p className="font-medium text-slate-900">
                          Modal Conversion Loading ({activeModeCalc.label})
                        </p>
                        <p className="font-mono text-xs text-slate-500">
                          +{activeModeCalc.modalLoadingPct}% × {fmtINR(activeSnap.netAnnualPreGst)} ÷{' '}
                          {activeModeCalc.instalmentsPerYear} instalments
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-amber-700">
                        + {fmtINR(annualModalLoadingAmt)} / yr
                      </td>
                    </tr>
                  )}

                  <tr>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex size-5 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">
                        ÷
                      </span>
                    </td>
                    <td className="px-2 py-2.5">
                      <p className="font-medium text-slate-900">
                        {activeModeCalc.label} Instalment (Before GST)
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        {fmtINR(annualWithModal)} ÷ {activeModeCalc.instalmentsPerYear} instalment
                        {activeModeCalc.instalmentsPerYear > 1 ? 's' : ''}/yr
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {fmtINR(activeModeCalc.instalmentPreGst)}
                    </td>
                  </tr>

                  <tr>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex size-5 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">
                        %
                      </span>
                    </td>
                    <td className="px-2 py-2.5">
                      <p className="font-medium text-slate-900">
                        Goods &amp; Services Tax (GST @ {activeSnap.gstYear1Pct}%{hasRenewalGst ? ' Yr 1' : ''})
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        {hasRenewalGst
                          ? `Yr 2+ Renewal GST @ ${activeModeCalc.renewalGstPct}% → ${fmtINR(payableRenewalInstalment)} / instalment`
                          : `${fmtINR(activeModeCalc.instalmentPreGst)} × ${activeSnap.gstYear1Pct}%`}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-amber-700">
                      + {fmtINR(activeModeCalc.gstAmount)}
                    </td>
                  </tr>

                  <tr className="bg-navy-50/70">
                    <td className="px-3 py-3">
                      <span className="inline-flex size-5 items-center justify-center rounded-full bg-navy-900 text-[11px] font-bold text-white">
                        =
                      </span>
                    </td>
                    <td className="px-2 py-3">
                      <p className="font-bold text-navy-900">
                        Final Payable per {activeModeCalc.label} Instalment
                      </p>
                      <p className="font-mono text-xs text-slate-600">
                        Total Outlay over {activeSnap.pptYears} yrs (incl. GST): {fmtINR(totalOutlayOverPpt)}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-base font-bold tabular-nums text-navy-900">
                      {fmtINR(payableYear1Instalment)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Visual Analytics & Payable Summary */}
          <div className="flex flex-col gap-3.5 lg:col-span-5">
            <div className="rounded-xl border border-navy-800 bg-gradient-to-br from-navy-900 to-navy-800 p-4 text-white shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-sky-200">
                {activeModeCalc.label} Payable (Incl. GST)
              </p>
              <p className="mt-1 text-3xl font-bold tabular-nums tracking-tight text-white">
                {fmtINR(payableYear1Instalment)}
              </p>
              <p className="mt-1 text-xs text-navy-200">
                {model.coverLabel}: <strong className="text-white">{fmtINR(model.coverValue)}</strong>
              </p>
              {hasRenewalGst && (
                <p className="mt-2 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-sky-100">
                  Renewal Year 2+: <strong>{fmtINR(payableRenewalInstalment)}</strong> ({activeModeCalc.renewalGstPct}% GST)
                </p>
              )}
            </div>

            {/* Graph 1: Instalment Breakdown Donut Chart */}
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-navy-900">
                  <PieChartIcon className="size-3.5 text-sky-600" aria-hidden />
                  Premium Split ({activeModeCalc.label})
                </p>
                {activeSnap.rebateAmount > 0 && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                    Saved {fmtINR(activeSnap.rebateAmount)}/yr
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12">
                <div className="relative h-36 sm:col-span-5">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={compositionData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={38}
                        outerRadius={58}
                        paddingAngle={3}
                        stroke="none"
                      >
                        {compositionData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val) => fmtINR(Number(val))} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-mono text-xs font-bold text-navy-900">{baseSharePct}%</span>
                    <span className="text-[10px] font-medium text-slate-500">Base</span>
                  </div>
                </div>

                <ul className="space-y-2 text-xs sm:col-span-7">
                  {compositionData.map((item) => (
                    <li key={item.name} className="flex items-center justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-slate-600">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: item.color }}
                          aria-hidden
                        />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="shrink-0 font-mono font-semibold tabular-nums text-navy-900">
                        {fmtINR(item.value)}
                      </span>
                    </li>
                  ))}
                  {activeSnap.rebateAmount > 0 && (
                    <li className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5">
                      <span className="inline-flex items-center gap-1.5 text-emerald-700">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: SEMANTIC_COLORS.success }}
                          aria-hidden
                        />
                        Annual Rebates
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-emerald-700">
                        − {fmtINR(activeSnap.rebateAmount)}
                      </span>
                    </li>
                  )}
                </ul>
              </div>
            </div>

            {/* Graph 2: Entry-Age Premium Trend Bar Chart */}
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-navy-900">
                  <BarChart3 className="size-3.5 text-sky-600" aria-hidden />
                  Annual Cost by Entry Age
                </p>
                <span className="text-[11px] text-slate-500">Click bar to inspect age</span>
              </div>
              <div className="h-36 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={ageChartData} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.gridStroke} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: CHART_COLORS.axisText }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: CHART_COLORS.axisText }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => (Number(v) >= 1000 ? `₹${Math.round(Number(v) / 1000)}k` : `₹${v}`)}
                    />
                    <Tooltip
                      formatter={(v) => [fmtINR(Number(v)), 'Annual Payable (incl. GST)']}
                      labelFormatter={(l) => `Entry Age ${String(l).replace('y', ' yrs')}`}
                    />
                    <Bar
                      dataKey="annualPayable"
                      radius={[6, 6, 0, 0]}
                      cursor="pointer"
                      onClick={(_, index) => {
                        const clicked = ageChartData[index]
                        if (clicked) setAge(clicked.age)
                      }}
                    >
                      {ageChartData.map((entry) => (
                        <Cell
                          key={entry.age}
                          fill={entry.age === age ? CHART_COLORS.seriesSecondary : CHART_COLORS.seriesPrimary}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Permitted Payment Modes Breakdown */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Permitted Payment Modes (Year 1)
              </p>
              <div className={cn('grid gap-2', modeBreakdown.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}>
                {modeBreakdown.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={cn(
                      'rounded-lg border px-2.5 py-2 text-left transition-colors',
                      m.id === effectiveMode
                        ? 'border-navy-900 bg-white shadow-xs'
                        : 'border-slate-200 bg-white/70 hover:bg-white',
                    )}
                  >
                    <span className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                      <span>{m.label}</span>
                      <span>{m.modalLoadingPct > 0 ? `+${m.modalLoadingPct}%` : 'Base'}</span>
                    </span>
                    <span className="block font-mono text-sm font-bold tabular-nums text-navy-900">
                      {fmtINR(m.totalInstalment)}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
              <span>
                <strong>Tax Benefit:</strong> {model.taxSection}
              </span>
            </div>
          </div>
        </div>
      </ContentPanel>

      {/* 2. Indicative Premium Rate Schedule by Entry Age */}
      <ContentPanel
        title="Indicative Annual Premium Schedule by Entry Age"
        description="Pre-GST annual net premiums across standard coverage slabs. Click any row to inspect that age above."
        flush
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="h-10 px-4 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Entry Age
                </th>
                <th className="h-10 px-4 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  BaNCS Rate Basis
                </th>
                {model.matrixHeaders.map((h) => (
                  <th
                    key={h}
                    className="h-10 px-4 text-right text-xs font-semibold uppercase tracking-wide text-slate-600"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matrixRows.map((row) => {
                const isSelected = row.age === age
                return (
                  <tr
                    key={row.age}
                    onClick={() => setAge(row.age)}
                    className={cn(
                      'cursor-pointer transition-colors hover:bg-navy-50/60',
                      isSelected && 'bg-navy-50/80 font-semibold',
                    )}
                  >
                    <td className="px-4 py-2.5 text-navy-900">
                      <span className="inline-flex items-center gap-2">
                        {row.age} years
                        {isSelected && (
                          <span className="rounded-full bg-navy-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                            Active
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{row.ratePerUnit}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">{fmtINR(row.tier1)}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-navy-900">
                      {fmtINR(row.tier2)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">{fmtINR(row.tier3)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </ContentPanel>

      {/* 3. Rebates, Modal Factors & Tax Notes */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ContentPanel
          title="Rebates & Modal Conversion Factors"
          description="Published rebate rules and permitted instalment loading factors applied by the BaNCS calculation engine."
        >
          <ul className="space-y-2.5 text-xs text-slate-700">
            {model.rebateNotes.map((note) => (
              <li key={note} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
                <span className="leading-relaxed">{note}</span>
              </li>
            ))}
          </ul>
          <div
            className={cn(
              'mt-4 grid gap-2 border-t border-slate-100 pt-3',
              modeBreakdown.length === 1
                ? 'grid-cols-1 sm:grid-cols-2'
                : modeBreakdown.length === 2
                  ? 'grid-cols-2'
                  : modeBreakdown.length === 3
                    ? 'grid-cols-3'
                    : 'grid-cols-2 sm:grid-cols-4',
            )}
          >
            {modeBreakdown.map((m) => (
              <div key={m.id} className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2">
                <p className="flex items-center gap-1 text-[11px] font-semibold text-navy-900">
                  <Percent className="size-3 text-sky-600" aria-hidden /> {m.label}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                  {m.modalLoadingPct > 0 ? `+${m.modalLoadingPct.toFixed(1)}% loading` : '0.0% (Base)'}
                </p>
              </div>
            ))}
          </div>
        </ContentPanel>

        <ContentPanel
          title="GST & Policy Pricing Guidelines"
          description="Applicable tax treatment and servicing rules governing premium payments."
        >
          <ul className="space-y-2.5 text-xs text-slate-700">
            {model.regulatoryNotes.map((note) => (
              <li key={note} className="flex items-start gap-2">
                <ReceiptText className="mt-0.5 size-4 shrink-0 text-sky-600" aria-hidden />
                <span className="leading-relaxed">{note}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <Info className="mt-0.5 size-3.5 shrink-0 text-slate-500" aria-hidden />
            <span>
              Figures above are computed from standard healthy-life policy tariffs. Final payable premium depends on verified age, medical disclosures, and chosen riders.
            </span>
          </p>
        </ContentPanel>
      </div>
    </div>
  )
}
