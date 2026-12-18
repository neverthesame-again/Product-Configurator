import * as React from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Bot,
  CheckCircle2,
  HeartPulse,
  Info,
  PiggyBank,
  Server,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import {
  calculationApi,
  type AvivaLifeShieldCalcResponse,
  type BimaJyotiCalcResponse,
  type DhanSurakshaCalcResponse,
  type JeevanArogyaCalcResponse,
} from '@/api/calculationApi'
import type { AgentProfile } from '@/agents/onboardingTypes'
import { FLAGSHIP_CONFIGS, FLAGSHIP_META, FLAGSHIP_PRODUCTS, type FlagshipMeta } from '@/data/flagshipProducts'
import { createConfig, type Product } from '@/data/mock'
import { cn } from '@/lib/utils'
import { formatINR, useAnimatedNumber } from '@/lib/motion'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/form'
import { Modal, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/overlay'
import { ContentPanel, FormField, StatusBadge } from '@/components/page'
import { DeviationModelDashboard } from '@/components/DeviationModelDashboard'
import { PremiumCalculationTab } from '@/components/PremiumCalculationTab'
import { RotatingPlanOrb } from '@/components/Visual3D'

/* ---------- Shared Remote Calculation Hook & Status Pill ---------- */

function useRemoteCalculation<TRes>(
  fetcher: (signal: AbortSignal) => Promise<TRes>,
  deps: React.DependencyList,
) {
  const [data, setData] = React.useState<TRes | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [retryCount, setRetryCount] = React.useState(0)

  React.useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    const timer = window.setTimeout(() => {
      fetcher(controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) {
            setData(res)
            setError(null)
            setLoading(false)
          }
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return
          if (!controller.signal.aborted) {
            setError(err instanceof Error ? err.message : 'Calculation API request failed.')
            setLoading(false)
          }
        })
    }, 80)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, retryCount])

  return { data, loading, error, retry: () => setRetryCount((c) => c + 1) }
}

function CalcApiStatusBar({
  productCode,
  loading,
  error,
  onRetry,
}: {
  productCode: string
  loading: boolean
  error: string | null
  onRetry: () => void
}) {
  if (error) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
        <span className="flex items-center gap-2">
          <AlertTriangle className="size-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </span>
        <Button size="sm" variant="outline" onClick={onRetry}>
          Retry API
        </Button>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-[11px] text-slate-600">
      <span className="flex items-center gap-1.5 font-medium text-navy-800">
        <Server className="size-3.5 text-emerald-600" />
        BaNCS Calculation API · <code className="rounded bg-slate-200/70 px-1 py-0.5 text-[10px]">{productCode}</code>
      </span>
      <span className={cn('font-medium', loading ? 'text-amber-700' : 'text-emerald-700')}>
        {loading ? 'Recalculating…' : 'Live · /bancs-calc/api/v1/benefits/calculate'}
      </span>
    </div>
  )
}

/* ---------- Shared Animated Metric Tile ---------- */

function AnimatedStatTile({
  label,
  value,
  sub,
  highlight = false,
  compact = false,
  formatter,
}: {
  label: string
  value: number
  sub: string
  highlight?: boolean
  compact?: boolean
  formatter?: (v: number) => string
}) {
  const animated = useAnimatedNumber(value)
  const display = formatter ? formatter(animated) : formatINR(animated, compact)
  return (
    <div
      className={cn(
        'rounded-xl border p-4 transition-all duration-200',
        highlight
          ? 'border-navy-800 bg-gradient-to-br from-navy-900 to-navy-800 text-white shadow-md'
          : 'border-slate-200 bg-white text-navy-900',
      )}
    >
      <p className={cn('text-xs font-semibold uppercase tracking-wide', highlight ? 'text-sky-200' : 'text-slate-500')}>
        {label}
      </p>
      <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight">{display}</p>
      <p className={cn('mt-1 text-xs leading-snug', highlight ? 'text-navy-200' : 'text-slate-500')}>{sub}</p>
    </div>
  )
}

/* ---------- 1. LIC's Jeevan Arogya Simulator (Java Spring Boot API) ---------- */

function JeevanArogyaSimulator() {
  const [idb, setIdb] = React.useState(2000)
  const [policyYear, setPolicyYear] = React.useState(4)
  const [ncbCycles, setNcbCycles] = React.useState(1)
  const [stayDays, setStayDays] = React.useState(7)
  const [icuDays, setIcuDays] = React.useState(2)
  const [day1InIcu, setDay1InIcu] = React.useState(false)
  const [surgeryCat, setSurgeryCat] = React.useState<1 | 2 | 3 | 4>(1)
  const [osbDays, setOsbDays] = React.useState(4)

  const cappedIcu = Math.min(icuDays, stayDays)
  const { data, loading, error, retry } = useRemoteCalculation<JeevanArogyaCalcResponse>(
    (signal) =>
      calculationApi.calculateBenefit<JeevanArogyaCalcResponse>(
        'LIC-JA',
        { idb, policyYear, ncbCycles, stayDays, icuDays: cappedIcu, day1InIcu, surgeryCategory: surgeryCat, osbDays },
        signal,
      ),
    [idb, policyYear, ncbCycles, stayDays, cappedIcu, day1InIcu, surgeryCat, osbDays],
  )

  const progression = data?.progression ?? []
  const maxProg = Math.max(1, ...progression.map((p) => p.totalAdb))

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Controls */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-5 lg:col-span-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-navy-900">Customize Health Cover</h3>
          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
            Fixed-Benefit Cash
          </span>
        </div>

        <div>
          <div className="mb-1.5 flex justify-between text-xs font-medium">
            <span className="text-slate-600">Initial Daily Benefit (IDB)</span>
            <span className="font-bold text-navy-900">{formatINR(idb)} / day</span>
          </div>
          <input
            type="range"
            min={1000}
            max={4000}
            step={500}
            value={idb}
            onChange={(e) => setIdb(Number(e.target.value))}
            className="aegis-slider w-full"
          />
          <div className="mt-1 flex justify-between text-[11px] text-slate-400">
            <span>₹1,000</span>
            <span>₹2,500</span>
            <span>₹4,000</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1.5 flex justify-between text-xs font-medium">
              <span className="text-slate-600">Policy Year</span>
              <span className="font-bold text-navy-900">Yr {policyYear}</span>
            </div>
            <input
              type="range"
              min={1}
              max={15}
              value={policyYear}
              onChange={(e) => {
                const yr = Number(e.target.value)
                setPolicyYear(yr)
                setNcbCycles(Math.min(ncbCycles, Math.floor((yr - 1) / 3)))
              }}
              className="aegis-slider w-full"
            />
          </div>
          <div>
            <div className="mb-1.5 flex justify-between text-xs font-medium">
              <span className="text-slate-600">Claim-Free 3-Yr Cycles</span>
              <span className="font-bold text-emerald-700">{ncbCycles} (+{ncbCycles * 5}%)</span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0, Math.floor((policyYear - 1) / 3))}
              value={ncbCycles}
              onChange={(e) => setNcbCycles(Number(e.target.value))}
              className="aegis-slider w-full"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1.5 flex justify-between text-xs font-medium">
              <span className="text-slate-600">Hospital Stay</span>
              <span className="font-bold text-navy-900">{stayDays} days</span>
            </div>
            <input
              type="range"
              min={2}
              max={35}
              value={stayDays}
              onChange={(e) => {
                const d = Number(e.target.value)
                setStayDays(d)
                if (icuDays > d) setIcuDays(d)
              }}
              className="aegis-slider w-full"
            />
          </div>
          <div>
            <div className="mb-1.5 flex justify-between text-xs font-medium">
              <span className="text-slate-600">Of which ICU</span>
              <span className="font-bold text-navy-900">{cappedIcu} days (2×)</span>
            </div>
            <input
              type="range"
              min={0}
              max={stayDays}
              value={cappedIcu}
              onChange={(e) => setIcuDays(Number(e.target.value))}
              className="aegis-slider w-full"
            />
          </div>
        </div>

        {stayDays < 7 && cappedIcu > 0 && (
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
            <span className="font-medium text-slate-700">Admitted to ICU on Day 1? (Day 1 excluded from ICU)</span>
            <input
              type="checkbox"
              checked={day1InIcu}
              onChange={(e) => setDay1InIcu(e.target.checked)}
              className="size-4 accent-emerald-600"
            />
          </label>
        )}

        <div>
          <div className="mb-1.5 flex justify-between text-xs font-medium">
            <span className="text-slate-600">Other Surgical Benefit (OSB) Days (2× ADB)</span>
            <span className="font-bold text-navy-900">{osbDays} days</span>
          </div>
          <input
            type="range"
            min={0}
            max={policyYear === 1 ? 15 : 30}
            value={Math.min(osbDays, policyYear === 1 ? 15 : 30)}
            onChange={(e) => setOsbDays(Number(e.target.value))}
            className="aegis-slider w-full"
          />
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-slate-600">Major Surgery Category (140 Listed Surgeries)</p>
          <div className="grid grid-cols-4 gap-1.5">
            {([1, 2, 3, 4] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSurgeryCat(c)}
                className={cn(
                  'rounded-lg border px-2 py-2 text-center text-xs font-semibold transition-all',
                  surgeryCat === c
                    ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300',
                )}
              >
                Cat {c}
                <span className="block text-[10px] font-normal opacity-85">{[100, 60, 40, 20][c - 1]}%</span>
              </button>
            ))}
          </div>
        </div>

        <p className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs text-emerald-900">
          <Info className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
          {data?.day1Excluded
            ? `Per Part C Cl. 1.I, stays under 7 days exclude Day 1 (deducted from ${data.day1DeductedFrom}). Yr ${policyYear} annual cap: ${data.annualHcbDayCap}d (${data.annualIcuDayCap}d ICU).`
            : `Stay is ≥ 7 continuous days — Day 1 Hospital Cash is included! Yr ${policyYear} annual cap: ${data?.annualHcbDayCap ?? (policyYear === 1 ? 30 : 90)}d (${data?.annualIcuDayCap ?? (policyYear === 1 ? 15 : 45)}d ICU).`}
        </p>
      </div>

      {/* Live Output */}
      <div className="flex flex-col gap-4 lg:col-span-7">
        <CalcApiStatusBar productCode="LIC-JA" loading={loading} error={error} onRetry={retry} />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AnimatedStatTile
            highlight
            label={`Major Surgical Payout (Cat ${surgeryCat})`}
            value={data?.totalMajorSurgicalPayout ?? 0}
            sub={
              data
                ? `100× ADB (${formatINR(data.msbSumAssured)}) × ${data.surgeryCategoryPct}%${data.ambulanceBenefit ? ' + ₹1,000 Ambulance' : ''}`
                : 'Calculating via Spring Boot API…'
            }
          />
          <AnimatedStatTile
            label="Applicable Daily Benefit (ADB)"
            value={data?.adb ?? 0}
            sub={
              data
                ? `Base ${formatINR(data.idb)} + ${formatINR(data.autoStepAdd)} Step-Up + ${formatINR(data.ncbAdd)} NCB`
                : 'Fetching ADB breakdown…'
            }
          />
          <AnimatedStatTile
            label={`Hospital Cash (${data?.payableDays ?? 0} payable days)`}
            value={data?.hcbPayout ?? 0}
            sub={
              data
                ? `${data.payableWardDays} ward days (1×) + ${data.payableIcuDays} ICU days (2×)`
                : 'Calculating HCB…'
            }
          />
          <AnimatedStatTile
            label={data?.premiumWaiverEligible ? '50% Quick Cash Advance + Waiver' : 'Other Surgical Benefit (OSB)'}
            value={data?.premiumWaiverEligible ? (data.quickCashAdvance ?? 0) : (data?.osbPayout ?? 0)}
            sub={
              data?.premiumWaiverEligible
                ? `Paid during hospitalization + 1-Yr Waiver · OSB (${data.payableOsbDays}d): ${formatINR(data.osbPayout)}`
                : `2× ADB × ${data?.payableOsbDays ?? 0}d (cap ${data?.osbAnnualCapDays ?? 45}d) · Day Care: ${formatINR(data?.dayCarePayout ?? 0)}`
            }
          />
        </div>

        {/* Animated ADB Growth Trajectory */}
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Auto Step-Up (+5%/yr) + Uncapped No Claim Benefit Growth
            </p>
            <span className="text-xs font-semibold text-emerald-700">
              Day Care = {formatINR(data?.dayCarePayout ?? 0)} · OSB = {formatINR(data?.osbPayout ?? 0)}
            </span>
          </div>
          <div className="grid h-28 grid-cols-5 items-end gap-3 pt-2">
            {progression.map((p) => (
              <div key={p.policyYear} className="flex h-full flex-col items-center justify-end gap-1.5">
                <span className="text-[11px] font-semibold tabular-nums text-navy-800">{formatINR(p.totalAdb)}</span>
                <div
                  className="animate-grow-bar w-full rounded-t-md bg-gradient-to-t from-emerald-600 to-teal-400 transition-all duration-300"
                  style={{ height: `${Math.max(24, (p.totalAdb / maxProg) * 100)}%` }}
                />
                <span className="text-[11px] text-slate-500">Yr {p.policyYear}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- 2. LIC's Bima Jyoti Simulator (Java Spring Boot API) ---------- */

function BimaJyotiSimulator() {
  const [bsa, setBsa] = React.useState(1_000_000)
  const [term, setTerm] = React.useState(15)
  const [settlementYrs, setSettlementYrs] = React.useState<0 | 5 | 10 | 15>(0)

  const { data, loading, error, retry } = useRemoteCalculation<BimaJyotiCalcResponse>(
    (signal) =>
      calculationApi.calculateBenefit<BimaJyotiCalcResponse>(
        'LIC-BJ',
        { bsa, term, settlementYears: settlementYrs, settlementMode: 'YEARLY' },
        signal,
      ),
    [bsa, term, settlementYrs],
  )

  const gsvCurve = data?.gsvCurve ?? []

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-5 lg:col-span-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-navy-900">Configure Guaranteed Savings</h3>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
            ₹50 / ₹1,000 GA
          </span>
        </div>

        <div>
          <div className="mb-1.5 flex justify-between text-xs font-medium">
            <span className="text-slate-600">Basic Sum Assured</span>
            <span className="font-bold text-navy-900">{formatINR(bsa)}</span>
          </div>
          <input
            type="range"
            min={100_000}
            max={5_000_000}
            step={100_000}
            value={bsa}
            onChange={(e) => setBsa(Number(e.target.value))}
            className="aegis-slider w-full"
          />
          <div className="mt-1 flex justify-between text-[11px] text-slate-400">
            <span>₹1 Lakh</span>
            <span>₹25 Lakhs</span>
            <span>₹50 Lakhs</span>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex justify-between text-xs font-medium">
            <span className="text-slate-600">Policy Term (Annexure-4 Supported)</span>
            <span className="font-bold text-navy-900">{term} Years (PPT = {data?.ppt ?? term - 5} yrs)</span>
          </div>
          <input
            type="range"
            min={15}
            max={20}
            step={1}
            value={term}
            onChange={(e) => setTerm(Number(e.target.value))}
            className="aegis-slider w-full"
          />
          <div className="mt-1 flex justify-between text-[11px] text-slate-400">
            <span>15 yrs</span>
            <span>17 yrs</span>
            <span>20 yrs</span>
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-slate-600">Maturity Settlement Mode (@ 4.71% p.a. effective)</p>
          <div className="grid grid-cols-4 gap-1.5">
            {([0, 5, 10, 15] as const).map((yrs) => (
              <button
                key={yrs}
                type="button"
                onClick={() => setSettlementYrs(yrs)}
                className={cn(
                  'rounded-lg border px-2 py-2 text-center text-xs font-semibold transition-all',
                  settlementYrs === yrs
                    ? 'border-amber-600 bg-amber-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300',
                )}
              >
                {yrs === 0 ? 'Lump Sum' : `${yrs} Yrs`}
              </button>
            ))}
          </div>
        </div>

        {data?.fallbackToLumpSum ? (
          <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50/80 p-2.5 text-xs text-red-900">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-red-600" />
            Calculated instalment ({formatINR(data.calculatedInstalment)}/yr) is below the official <strong>₹50,000/yr</strong> floor (Part D Cl. 9). Proceeds revert to <strong>Lump Sum</strong>.
          </p>
        ) : (
          <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-amber-900">
            <Info className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
            Policy Loan up to <strong>90% of Surrender Value</strong> (in-force) or <strong>80%</strong> (paid-up) is unlocked after 2 full years. Yr {data?.selectedSurrenderYear ?? 10} Est. GSV (Prem + GA): <strong>{formatINR(data?.estimatedTotalGsv ?? 0)}</strong>.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-4 lg:col-span-7">
        <CalcApiStatusBar productCode="LIC-BJ" loading={loading} error={error} onRetry={retry} />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AnimatedStatTile
            highlight
            label="Guaranteed Maturity Benefit"
            value={data?.maturityTotal ?? 0}
            sub={
              data
                ? `Basic SA ${formatINR(data.bsa, true)} + ${formatINR(data.totalGa, true)} Guaranteed Additions`
                : 'Calculating via Spring Boot API…'
            }
          />
          <AnimatedStatTile
            label="Annual Guaranteed Addition"
            value={data?.annualGa ?? 0}
            sub={`₹50 × ${bsa / 1000} thousand added every year for ${term} yrs`}
          />
          <AnimatedStatTile
            label="Minimum Death Cover (Day 1)"
            value={data?.deathBenefitDay1 ?? 0}
            sub={
              data
                ? `Max(125% BSA, 7× AP) · ≥105% TPP floor (${formatINR(data.statutory105PctFloor, true)}) · Max: ${formatINR(data.maxDeathPayout, true)}`
                : 'Calculating death cover…'
            }
          />
          <AnimatedStatTile
            label={
              settlementYrs > 0
                ? data?.fallbackToLumpSum
                  ? 'Reverts to Lump Sum (< ₹50k floor)'
                  : `Yearly Settlement (${settlementYrs} yrs)`
                : 'Accrued Additions Share'
            }
            value={
              settlementYrs > 0
                ? data?.fallbackToLumpSum
                  ? (data.maturityTotal ?? 0)
                  : (data?.calculatedInstalment ?? 0)
                : (data?.totalGa ?? 0)
            }
            sub={
              settlementYrs > 0
                ? data?.fallbackToLumpSum
                  ? `Instalment ${formatINR(data.calculatedInstalment)} < ₹50,000/yr minimum`
                  : `Paid in advance at 4.71% p.a. (meets ₹50,000/yr floor)`
                : `+${Math.round(((data?.totalGa ?? 0) / bsa) * 100)}% guaranteed boost on top of Basic SA`
            }
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Official Annexure-4 GSV Curve (Term {term} · Premiums % / GA %)
            </p>
            <span className="text-xs font-semibold text-amber-700">90% Prem · 35% GA at Maturity</span>
          </div>
          <div className="grid h-32 grid-cols-8 items-end gap-2 pt-2">
            {gsvCurve.map((g) => (
              <div key={g.policyYear} className="flex h-full flex-col items-center justify-end gap-1">
                <span className="text-[10px] font-semibold tabular-nums text-navy-800">{g.premiumGsvPct}%</span>
                <div
                  className="animate-grow-bar w-full rounded-t-md bg-gradient-to-t from-amber-600 to-amber-300"
                  style={{ height: `${g.premiumGsvPct}%` }}
                />
                <span className="text-[9px] font-medium tabular-nums text-amber-700">GA {g.gaGsvPct}%</span>
                <span className="text-[10px] text-slate-500">Y{g.policyYear}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- 3. Aviva Life Shield Premium Simulator (Java Spring Boot API) ---------- */

function AvivaShieldSimulator() {
  const [baseSA, setBaseSA] = React.useState(10_000_000)
  const [planOption, setPlanOption] = React.useState<'lump' | 'income' | '5050'>('5050')
  const [saType, setSaType] = React.useState<'flat' | 'increasing' | 'decreasing'>('increasing')
  const [payType, setPayType] = React.useState<'regular' | 'limited' | 'single'>('limited')
  const [claimYear, setClaimYear] = React.useState(12)
  const [term] = React.useState(30)
  const [adbAddOn, setAdbAddOn] = React.useState(true)

  const { data, loading, error, retry } = useRemoteCalculation<AvivaLifeShieldCalcResponse>(
    (signal) =>
      calculationApi.calculateBenefit<AvivaLifeShieldCalcResponse>(
        'AVIVA-LSP',
        {
          baseSa: baseSA,
          planOption,
          saType,
          payType,
          claimYear,
          term,
          adbAddOn,
          ptdWaiverAddOn: true,
        },
        signal,
      ),
    [baseSA, planOption, saType, payType, claimYear, term, adbAddOn],
  )

  const trajectory = data?.trajectory ?? []

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-5 lg:col-span-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-navy-900">Design Pure Term Fortress</h3>
          <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
            3 Options × 3 SA Modes
          </span>
        </div>

        <div>
          <div className="mb-1.5 flex justify-between text-xs font-medium">
            <span className="text-slate-600">Sum Assured at Inception</span>
            <span className="font-bold text-navy-900">{formatINR(baseSA, true)}</span>
          </div>
          <input
            type="range"
            min={2_500_000}
            max={50_000_000}
            step={2_500_000}
            value={baseSA}
            onChange={(e) => setBaseSA(Number(e.target.value))}
            className="aegis-slider w-full"
          />
          <div className="mt-1 flex justify-between text-[11px] text-slate-400">
            <span>₹25 L</span>
            <span>₹2.5 Cr</span>
            <span>₹5 Cr</span>
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-slate-600">Plan Option (Death Payout Mode)</p>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: 'lump', label: 'Lump-Sum', sub: '100% + TI' },
              { id: 'income', label: 'Income', sub: '1%/mo×10yr' },
              { id: '5050', label: 'Protect 50:50', sub: '50% + Income' },
            ].map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setPlanOption(o.id as typeof planOption)}
                className={cn(
                  'rounded-lg border px-2 py-2 text-center text-xs font-semibold transition-all',
                  planOption === o.id
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300',
                )}
              >
                {o.label}
                <span className="block text-[10px] font-normal opacity-85">{o.sub}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-slate-600">Sum Assured Trajectory (Locked at Inception)</p>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: 'flat', label: 'Flat SA' },
              { id: 'increasing', label: 'Increasing (+50%)' },
              { id: 'decreasing', label: 'Decreasing' },
            ].map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setSaType(o.id as typeof saType)}
                className={cn(
                  'rounded-lg border px-2 py-1.5 text-center text-xs font-semibold transition-all',
                  saType === o.id
                    ? 'border-navy-800 bg-navy-800 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-navy-300',
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1.5 flex justify-between text-xs font-medium">
              <span className="text-slate-600">Simulated Year</span>
              <span className="font-bold text-navy-900">Yr {claimYear} / {term}</span>
            </div>
            <input
              type="range"
              min={1}
              max={term}
              value={claimYear}
              onChange={(e) => setClaimYear(Number(e.target.value))}
              className="aegis-slider w-full"
            />
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-600">Premium Type</p>
            <div className="grid grid-cols-3 gap-1">
              {(['regular', 'limited', 'single'] as const).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => setPayType(pt)}
                  className={cn(
                    'rounded border py-1 text-[11px] font-semibold capitalize',
                    payType === pt ? 'border-indigo-600 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-600',
                  )}
                >
                  {pt}
                </button>
              ))}
            </div>
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
          <span className="font-medium text-slate-700">Include Accidental Death Add-On (capped ₹50 L)</span>
          <input
            type="checkbox"
            checked={adbAddOn}
            onChange={(e) => setAdbAddOn(e.target.checked)}
            className="size-4 accent-indigo-600"
          />
        </label>
      </div>

      <div className="flex flex-col gap-4 lg:col-span-7">
        <CalcApiStatusBar productCode="AVIVA-LSP" loading={loading} error={error} onRetry={retry} />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AnimatedStatTile
            highlight
            compact
            label={`Total Death Benefit (Year ${claimYear})`}
            value={data?.totalDeathBenefit ?? 0}
            sub={
              data
                ? `Effective SA ${formatINR(data.effectiveSa, true)}${data.adbCover ? ` + ${formatINR(data.adbCover, true)} Accidental Add-On` : ''}`
                : 'Calculating via Spring Boot API…'
            }
          />
          <AnimatedStatTile
            compact={(data?.immediateLumpSum ?? 0) >= 1_000_000}
            label="Immediate Lump Sum Payout"
            value={data?.immediateLumpSum ?? 0}
            sub={
              planOption === 'lump'
                ? `Includes ${formatINR(data?.terminalIllnessAdvance ?? 0, true)} Terminal Illness advance + waiver`
                : planOption === '5050'
                  ? '50% paid immediately upon claim admission'
                  : 'Protect Income pays 100% as 10-yr monthly income'
            }
          />
          <AnimatedStatTile
            label="Monthly Family Income (10 Yrs)"
            value={data?.monthlyIncome ?? 0}
            sub={(data?.monthlyIncome ?? 0) > 0 ? 'Paid for 120 months (every monthly anniversary)' : 'Select Income or 50:50 to enable monthly stream'}
          />
          <AnimatedStatTile
            label={`Early Exit Factor (${data?.earlyExitFactorPct ?? 0}%)`}
            value={data?.estimatedEarlyExitValue ?? 0}
            formatter={(v) => ((data?.earlyExitFactorPct ?? 0) > 0 ? formatINR(v) : 'Regular Pay (0%)')}
            sub={
              (data?.earlyExitFactorPct ?? 0) > 0
                ? `${payType === 'single' ? 'Single' : 'Limited'} Pay (${data?.earlyExitFactorPct}% × pro-rata ${data?.outstandingMonths ?? 0}/${data?.originalTermMonths ?? 360} mos)`
                : 'Switch to Limited (60%) or Single Pay (80%) for Early Exit'
            }
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Sum Assured Trajectory Across Policy Term ({saType} SA)
            </p>
            <span className="text-xs font-semibold text-indigo-700">
              Yr {claimYear}: {formatINR(data?.effectiveSa ?? 0, true)}
            </span>
          </div>
          <div className="grid h-28 grid-cols-6 items-end gap-2.5 pt-2">
            {trajectory.map((pt) => {
              const pctOfMax = (pt.effectiveSa / (baseSA * 1.5)) * 100
              return (
                <div key={pt.policyYear} className="flex h-full flex-col items-center justify-end gap-1">
                  <span className="text-[10px] font-semibold tabular-nums text-navy-800">{formatINR(pt.effectiveSa, true)}</span>
                  <div
                    className="animate-grow-bar w-full rounded-t-md bg-gradient-to-t from-indigo-600 to-sky-400 transition-all duration-300"
                    style={{ height: `${Math.max(12, pctOfMax)}%` }}
                  />
                  <span className="text-[10px] text-slate-500">Yr {pt.policyYear}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- 4. POS-Aviva Dhan Suraksha Simulator (Java Spring Boot API) ---------- */

function PosDhanSurakshaSimulator() {
  const [ap, setAp] = React.useState(50_000)
  const [entryAge, setEntryAge] = React.useState(28)
  const [surrenderYr, setSurrenderYr] = React.useState(10)

  const { data, loading, error, retry } = useRemoteCalculation<DhanSurakshaCalcResponse>(
    (signal) =>
      calculationApi.calculateBenefit<DhanSurakshaCalcResponse>(
        'AVIVA-DS',
        { annualPremium: ap, entryAge, surrenderYear: surrenderYr, ppt: 10 },
        signal,
      ),
    [ap, entryAge, surrenderYr],
  )

  const payoutBars = data?.payoutSchedule ?? []
  const maxBar = Math.max(1, ...payoutBars.map((b) => b.amount))

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-5 lg:col-span-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-navy-900">Simulate 5-Yr Assured Income</h3>
          <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-semibold text-violet-800">
            Annual Mode Only · UIN 122N132V01
          </span>
        </div>

        <div>
          <div className="mb-1.5 flex justify-between text-xs font-medium">
            <span className="text-slate-600">Annual Limited Premium (10-Yr PPT)</span>
            <span className="font-bold text-navy-900">{formatINR(ap)} / year</span>
          </div>
          <input
            type="range"
            min={15_000}
            max={200_000}
            step={5_000}
            value={ap}
            onChange={(e) => setAp(Number(e.target.value))}
            className="aegis-slider w-full"
          />
          <div className="mt-1 flex justify-between text-[11px] text-slate-400">
            <span>₹15,000</span>
            <span>₹1,00,000</span>
            <span>₹2,00,000</span>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex justify-between text-xs font-medium">
            <span className="text-slate-600">Entry Age (Drives Terminal Bonus)</span>
            <span className="font-bold text-violet-800">{entryAge} yrs → {data?.gtbPct ?? 0}% GTB</span>
          </div>
          <input
            type="range"
            min={18}
            max={50}
            value={entryAge}
            onChange={(e) => setEntryAge(Number(e.target.value))}
            className="aegis-slider w-full"
          />
          <div className="mt-1 flex justify-between text-[11px] text-slate-400">
            <span>18 yrs (30%)</span>
            <span>35 yrs (20%)</span>
            <span>50 yrs (6%)</span>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex justify-between text-xs font-medium">
            <span className="text-slate-600">Check GSV / Paid-Up Year</span>
            <span className="font-bold text-navy-900">Year {surrenderYr} ({data?.gsvPct ?? 0}% GSV)</span>
          </div>
          <input
            type="range"
            min={3}
            max={11}
            value={surrenderYr}
            onChange={(e) => setSurrenderYr(Number(e.target.value))}
            className="aegis-slider w-full"
          />
          <div className="mt-1 flex justify-between text-[11px] text-slate-400">
            <span>Yr 3 (30%)</span>
            <span>Yr 7 (60%)</span>
            <span>Yr 11 (100%)</span>
          </div>
        </div>

        <p className="flex items-start gap-2 rounded-lg border border-violet-200 bg-violet-50/70 p-2.5 text-xs text-violet-900">
          <Info className="mt-0.5 size-3.5 shrink-0 text-violet-600" />
          Paid-Up Benefit (after {data?.premiumsPaidAtSurrender ?? Math.min(surrenderYr, 10)}/{data?.pptYears ?? 10} paid): <strong>{formatINR(data?.paidUpTotalBenefit ?? 0)}</strong>. If lapsed &lt;3 yrs: returns <strong>{formatINR(data?.lapseReturn1Paid ?? 0)}</strong> (1 paid) or <strong>{formatINR(data?.lapseReturn2Paid ?? 0)}</strong> (2 paid).
        </p>
      </div>

      <div className="flex flex-col gap-4 lg:col-span-7">
        <CalcApiStatusBar productCode="AVIVA-DS" loading={loading} error={error} onRetry={retry} />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AnimatedStatTile
            highlight
            label="Total 5-Year Guaranteed Payout"
            value={data?.totalGuaranteedPayout ?? 0}
            sub={
              data
                ? `5× ${formatINR(data.annualInstalment)} + ${formatINR(data.finalLumpSum)} lump sum + ${formatINR(data.gtbAmount)} GTB`
                : 'Calculating via Spring Boot API…'
            }
          />
          <AnimatedStatTile
            label="Annual Regular Instalment (×5)"
            value={data?.annualInstalment ?? 0}
            sub="1.5× Annual Premium paid each year during 5-yr Payout Period"
          />
          <AnimatedStatTile
            label={`Guaranteed Terminal Benefit (${data?.gtbPct ?? 0}%)`}
            value={data?.gtbAmount ?? 0}
            sub={`Plus ${formatINR(data?.finalLumpSum ?? 0)} (7× AP) lump sum at Payout Year 5`}
          />
          <AnimatedStatTile
            label={`Year ${surrenderYr} Surrender GSV (${data?.gsvPct ?? 0}%)`}
            value={data?.gsvValue ?? 0}
            sub={
              data
                ? `Death Payout ${formatINR(data.deathBenefitTotalPayout)} (≥10× AP & ≥105% TPP ${formatINR(data.deathBenefit105PctFloor)})`
                : 'Calculating GSV…'
            }
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              5-Year Payout Schedule (1.5× AP Yearly + 7× AP &amp; GTB Finale)
            </p>
            <span className="text-xs font-semibold text-violet-700">14.5× AP + {data?.gtbPct ?? 0}% Bonus</span>
          </div>
          <div className="grid h-28 grid-cols-5 items-end gap-3 pt-2">
            {payoutBars.map((b, i) => (
              <div key={b.label} className="flex h-full flex-col items-center justify-end gap-1">
                <span className="text-[10px] font-semibold tabular-nums text-navy-800">{formatINR(b.amount, true)}</span>
                <div
                  className={cn(
                    'animate-grow-bar w-full rounded-t-md transition-all duration-300',
                    i === 4 ? 'bg-gradient-to-t from-violet-700 to-fuchsia-400' : 'bg-gradient-to-t from-violet-500 to-purple-300',
                  )}
                  style={{ height: `${Math.max(18, (b.amount / maxBar) * 100)}%` }}
                />
                <span className="text-[10px] text-slate-500">{b.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- Main Plan Detail Page ---------- */

const HERO_GRADIENTS: Record<string, string> = {
  emerald: 'from-emerald-950 via-teal-900 to-navy-900',
  amber: 'from-amber-950 via-orange-900 to-navy-900',
  indigo: 'from-indigo-950 via-blue-900 to-navy-900',
  violet: 'from-violet-950 via-purple-900 to-navy-900',
}

const PLAN_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  'lic-jeevan-arogya': HeartPulse,
  'lic-bima-jyoti': PiggyBank,
  'aviva-life-shield-premium': Shield,
  'pos-aviva-dhan-suraksha': TrendingUp,
}

function buildCustomMeta(product: Product, sourceFiles: string[], ap?: AgentProfile | null): FlagshipMeta {
  const accent: FlagshipMeta['accent'] =
    product.type === 'Health'
      ? 'emerald'
      : product.type === 'Savings'
        ? 'amber'
        : product.type === 'Retirement'
          ? 'violet'
          : 'indigo'

  if (ap) {
    return {
      id: product.id,
      slug: product.id,
      tagline: ap.tagline || `${ap.linkage} ${ap.participation} ${product.type} Plan`,
      shortDescription: ap.summary,
      accent,
      badge: ap.badge || product.type,
      bestFor: ap.bestFor.length ? ap.bestFor : [`Configured from ${sourceFiles[0] ?? 'uploaded policy document'}`],
      keyMetricLabel: ap.keyMetricLabel || 'Registered UIN',
      keyMetricValue: ap.keyMetricValue || product.uin,
      highlights: ap.highlights.length
        ? ap.highlights
        : [
            { label: 'Entry Age', value: `${ap.eligibility.entryAgeMin}–${ap.eligibility.entryAgeMax} yrs`, detail: 'Eligible age at inception' },
            { label: 'Policy Term', value: `${ap.eligibility.policyTermMin}–${ap.eligibility.policyTermMax} yrs`, detail: ap.eligibility.premiumModes.join(', ') },
            { label: 'Rating Basis', value: ap.ratingBasis, detail: 'BaNCS premium & GST aligned' },
          ],
      howItWorks: ap.howItWorks.map((s, i) => ({
        step: `0${i + 1}`,
        title: s.title,
        detail: s.detail,
      })),
      sourcePdf: sourceFiles.join(', ') || 'Uploaded Policy Document.pdf',
      pdfPages: ap.pagesRead > 0 ? ap.pagesRead : Math.max(12, (sourceFiles.length || 1) * 14),
      pdfSizeBytes: 1_500_000,
      comparison: ap.comparison,
    }
  }

  return {
    id: product.id,
    slug: product.id,
    tagline: `Registered ${product.type} Plan · ${product.lob} (${sourceFiles.length || 1} Source Document${sourceFiles.length === 1 ? '' : 's'})`,
    shortDescription: `Custom insurance product registered via CoverNova Config Studio from uploaded policy documents and persisted locally.`,
    accent,
    badge: `Registered · ${product.type}`,
    bestFor: ['Configured directly from uploaded policy documents', 'Editable rules & rate tables in Config Studio'],
    keyMetricLabel: 'Registered UIN',
    keyMetricValue: product.uin,
    highlights: [
      { label: 'Category', value: product.type, detail: `${product.lob} line of business` },
      { label: 'Status', value: product.status, detail: `Last updated ${product.updated}` },
      { label: 'Source Docs', value: `${sourceFiles.length || 1} File${sourceFiles.length === 1 ? '' : 's'}`, detail: sourceFiles[0] ?? 'Uploaded Policy Document' },
    ],
    howItWorks: [
      { step: '01', title: 'Document Ingestion', detail: `Bundled ${sourceFiles.length || 1} uploaded document${sourceFiles.length === 1 ? '' : 's'} into a single product profile.` },
      { step: '02', title: 'Rule & Benefit Extraction', detail: 'Extracted benefits, validation rules, calculation formulas, and rate tables.' },
      { step: '03', title: 'BaNCS Calculation Ready', detail: 'Simulate payouts below or refine product rules anytime in Config Studio.' },
    ],
    sourcePdf: sourceFiles.join(', ') || 'Uploaded Policy Document.pdf',
    pdfPages: Math.max(12, (sourceFiles.length || 1) * 14),
    pdfSizeBytes: 1_500_000,
    comparison: {
      coverType: `${product.type} (${product.lob})`,
      payoutStyle: 'Configured from uploaded policy documentation',
      riders: 'Configurable in Config Studio',
      surrenderLoan: 'Per extracted policy rules',
      freeLook: '15 days (30 days online)',
      gracePeriod: '30 days',
      waitingPeriod: 'Per policy terms',
    },
  }
}

export default function PlanDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { products, customRecords, openProduct, notify } = useStore()
  const [quoteOpen, setQuoteOpen] = React.useState(false)
  const [submitted, setSubmitted] = React.useState(false)
  const [lead, setLead] = React.useState({ name: '', email: '', phone: '' })
  const [dashboardRefreshNonce, setDashboardRefreshNonce] = React.useState(0)

  const product = products.find((p) => p.id === id) ?? FLAGSHIP_PRODUCTS.find((p) => p.id === id)
  const customRec = id ? customRecords[id] : undefined
  const agentProfile = customRec?.agentProfile ?? null
  const meta = id
    ? (FLAGSHIP_META[id] ?? (product ? buildCustomMeta(product, customRec?.docs.map((d) => d.name) ?? product.sourceFiles ?? [], agentProfile) : undefined))
    : undefined
  const config = id
    ? (FLAGSHIP_CONFIGS[id] ?? customRec?.config ?? (product ? createConfig(product) : undefined))
    : undefined

  const handleRefreshWholeDashboard = React.useCallback(() => {
    setDashboardRefreshNonce((n) => n + 1)
    notify('success', `Refreshed entire dashboard & live premium calculations for ${product?.name ?? 'product'}`)
  }, [notify, product?.name])

  if (!product || !meta || !config) {
    return <Navigate to="/explore" replace />
  }

  const switcherPlans = products.filter((p) => p.featured || p.custom)

  const Icon = PLAN_ICONS[product.id] ?? Shield

  const openStudio = (target = '/workflow/configuration/basic') => {
    openProduct(product)
    navigate(target)
  }

  const submitQuote = (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    notify('success', `Instant benefit illustration ready for ${product.name}!`)
  }

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Quick Plan Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" asChild>
          <Link to="/explore">
            <ArrowLeft className="size-4" /> Back to Explore Plans
          </Link>
        </Button>

        <div className="flex flex-wrap items-center gap-1.5" aria-label="Switch registered product">
          {switcherPlans.map((fp) => (
            <Link
              key={fp.id}
              to={`/plans/${fp.id}`}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-all',
                fp.id === product.id
                  ? 'border-navy-800 bg-navy-900 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-navy-300 hover:text-navy-900',
              )}
            >
              {fp.name}
            </Link>
          ))}
        </div>
      </div>

      {/* Animated 3D Product Hero */}
      <section
        className={cn(
          'animate-aurora relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br px-6 py-8 text-white shadow-xl sm:px-9',
          HERO_GRADIENTS[meta.accent],
        )}
      >
        <div
          aria-hidden
          className="animate-float-slow pointer-events-none absolute -right-10 -top-10 size-60 rounded-full bg-white/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.3) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <RotatingPlanOrb accent={meta.accent} size="lg" />
            <div className="max-w-xl space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
                  <Icon className="size-3.5" /> {meta.badge}
                </span>
                <span className="rounded-full border border-white/15 bg-black/25 px-2.5 py-0.5 font-mono text-xs text-slate-200">
                  UIN: {product.uin}
                </span>
                <StatusBadge status={product.status} />
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">{product.name}</h1>
              <p className="text-sm font-medium text-white/90">{meta.tagline}</p>
              <p className="text-xs text-white/75">{product.insurer} · Source: {meta.sourcePdf} ({meta.pdfPages} pages)</p>
            </div>
          </div>

          <div className="flex flex-col gap-3 lg:items-end">
            <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-right backdrop-blur-md">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-200">{meta.keyMetricLabel}</p>
              <p className="text-lg font-bold text-white">{meta.keyMetricValue}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                onClick={() => navigate('/illustrations')}
                className="btn-shine h-10 bg-white px-4 font-semibold text-navy-950 shadow-md hover:bg-sky-50"
              >
                <Bot className="size-4" /> Get Instant Quote
              </Button>
              <Button
                variant="outline"
                onClick={() => openStudio('/workflow/configuration/basic')}
                className="h-10 border-white/25 bg-white/10 text-white hover:border-white/40 hover:bg-white/20 hover:text-white"
              >
                <SlidersHorizontal className="size-4" /> Open in Studio
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Live Interactive Benefit & Payout Simulator (Front & Center!) */}
      <ContentPanel
        title="Interactive Benefit & Payout Simulator"
        description="Slide the controls below to preview exact policy payouts in real time."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSubmitted(false)
              setQuoteOpen(true)
            }}
          >
            <Sparkles className="size-3.5" /> Request Callback
          </Button>
        }
      >
        <div key={`sim-${product.id}-${dashboardRefreshNonce}`}>
          {product.id === 'lic-jeevan-arogya' && <JeevanArogyaSimulator />}
          {product.id === 'lic-bima-jyoti' && <BimaJyotiSimulator />}
          {product.id === 'aviva-life-shield-premium' && <AvivaShieldSimulator />}
          {product.id === 'pos-aviva-dhan-suraksha' && <PosDhanSurakshaSimulator />}
          {product.custom && (() => {
            const basis = agentProfile?.ratingBasis
            if (basis === 'LIC-JA' || (!basis && product.type === 'Health')) return <JeevanArogyaSimulator />
            if (basis === 'LIC-BJ' || (!basis && product.type === 'Savings')) return <BimaJyotiSimulator />
            if (basis === 'AVIVA-DS' || (!basis && product.type === 'Retirement')) return <PosDhanSurakshaSimulator />
            return <AvivaShieldSimulator />
          })()}
        </div>
      </ContentPanel>

      {/* Actuarial Premium Calculation Deviation & Launch Readiness */}
      <ContentPanel
        title="Premium Calculation Deviation & Launch Readiness"
        description="Graphical actuarial verification of premium calculations across illustrative applicant profiles, classified by R/E/T/A/S taxonomy and TOL-01..TOL-06 tolerance rules."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => openStudio('/workflow/configuration/calculation-rules')}
          >
            <SlidersHorizontal className="size-3.5" /> Open Groovy Logic in Studio
          </Button>
        }
      >
        <DeviationModelDashboard
          productCode={product.id}
          productName={product.name}
          uin={product.uin}
          productType={product.type}
          insurer={product.insurer}
          ratingBasis={agentProfile?.ratingBasis}
          eligibility={agentProfile?.eligibility}
          vertexScript={agentProfile?.premiumScript || undefined}
          haikuScript={agentProfile?.haikuPremiumScript || undefined}
          refreshSignal={dashboardRefreshNonce}
        />
      </ContentPanel>

      {/* Simple 3-Step Summary Strip */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3" aria-label="How this plan works">
        {meta.howItWorks.map((s) => (
          <div key={s.step} className="glass-panel rounded-xl border border-slate-200/90 p-4">
            <div className="flex items-center gap-2.5">
              <span className="flex size-7 items-center justify-center rounded-lg bg-navy-900 text-xs font-bold text-white">
                {s.step}
              </span>
              <h2 className="text-sm font-semibold text-navy-900">{s.title}</h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">{s.detail}</p>
          </div>
        ))}
      </section>

      {/* Plain-English Deep Dive Tabs */}
      <Tabs defaultValue="benefits" className="flex flex-col gap-4">
        <TabsList className="rounded-xl border border-slate-200/90 bg-white px-3 shadow-xs">
          <TabsTrigger value="benefits">
            Benefits &amp; Riders ({config.benefits.length + config.riders.length})
          </TabsTrigger>
          <TabsTrigger value="rules">
            Rules, Terms &amp; Formulas ({config.terms.length + config.calcRules.length})
          </TabsTrigger>
          <TabsTrigger value="tables">
            Official Policy Tables ({config.rateTables.length})
          </TabsTrigger>
          <TabsTrigger value="premium">
            Premium Calculation
          </TabsTrigger>
        </TabsList>

        <TabsContent value="benefits" className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {config.benefits.map((b) => (
              <div key={b.id} className="card-lift rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-navy-900">{b.name}</h3>
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">
                    p.{b.sourcePage}
                  </span>
                </div>
                <p className="mt-1.5 text-[13px] text-slate-600">{b.description}</p>
                <div className="mt-3 space-y-1 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                  <p>
                    <strong className="text-slate-800">Eligibility:</strong> {b.eligibility}
                  </p>
                  <p>
                    <strong className="text-slate-800">Conditions:</strong> {b.conditions}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {config.riders.length > 0 ? (
            <ContentPanel title="Optional Riders & Add-On Covers" description="Enhance base coverage with policy-approved riders.">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {config.riders.map((r) => (
                  <div key={r.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[13px] font-semibold text-navy-900">{r.name}</p>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                        {r.premiumType}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{r.description}</p>
                    <p className="mt-2 text-[11px] text-slate-500">
                      <strong>Eligibility:</strong> {r.eligibility}
                    </p>
                  </div>
                ))}
              </div>
            </ContentPanel>
          ) : (
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
              <ShieldCheck className="size-4 text-violet-600" />
              <span>
                <strong>Streamlined POS Plan:</strong> No external riders required—protection and guaranteed payouts are built directly into the base policy.
              </span>
            </div>
          )}
        </TabsContent>

        <TabsContent value="rules" className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <ContentPanel title="Key Policy Terms & Servicing" description="Plain-English summary of Free-Look, Grace, Revival & Claims.">
            <ul className="divide-y divide-slate-100">
              {config.terms.map((t) => (
                <li key={t.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13px] font-semibold text-navy-900">{t.name}</p>
                    <span className="text-[11px] text-slate-400">p.{t.sourcePage}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{t.description}</p>
                </li>
              ))}
            </ul>
          </ContentPanel>

          <ContentPanel title="Extracted Calculation Formulas" description="Verified calculation rules driving payouts and policy values.">
            <ul className="divide-y divide-slate-100">
              {config.calcRules.map((c) => (
                <li key={c.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-[13px] font-semibold text-navy-900">{c.name}</p>
                  <code className="mt-1.5 block rounded-md bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-navy-800 ring-1 ring-slate-200/80">
                    {c.formula}
                  </code>
                  <p className="mt-1 text-[11px] text-slate-500">Output: {c.output} · Page {c.sourcePage}</p>
                </li>
              ))}
            </ul>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="tables" className="space-y-4">
          {config.rateTables.map((table) => (
            <ContentPanel key={table.id} title={table.name} description={table.description} flush>
              <div className="overflow-x-auto">
                <table className="w-full min-w-max border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b bg-slate-50">
                      {table.columns.map((c) => (
                        <th
                          key={c.key}
                          className={cn(
                            'h-10 px-4 text-xs font-semibold uppercase tracking-wide text-slate-600',
                            c.numeric ? 'text-right' : 'text-left',
                          )}
                        >
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((r) => (
                      <tr key={r.id} className="border-b last:border-0 hover:bg-slate-50/60">
                        {table.columns.map((c) => (
                          <td
                            key={c.key}
                            className={cn('px-4 py-2.5 text-slate-700', c.numeric && 'text-right font-medium tabular-nums text-navy-900')}
                          >
                            {r[c.key]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </ContentPanel>
          ))}
        </TabsContent>

        <TabsContent value="premium">
          <PremiumCalculationTab
            product={product}
            agentProfile={agentProfile}
            onRunRefresh={handleRefreshWholeDashboard}
          />
        </TabsContent>
      </Tabs>

      {/* Instant Quote / Guided Proposal Modal */}
      <Modal
        open={quoteOpen}
        onOpenChange={setQuoteOpen}
        title={submitted ? 'Illustration Generated!' : `Get Instant Quote — ${product.name}`}
        description={
          submitted
            ? 'Your personalized policy illustration and checklist are ready.'
            : 'Enter your contact details for an instant benefit illustration and advisor callback.'
        }
        size="sm"
        footer={
          submitted ? (
            <>
              <Button variant="outline" onClick={() => setQuoteOpen(false)}>
                Close
              </Button>
              <Button onClick={() => { setQuoteOpen(false); openStudio('/workflow/configuration/basic') }}>
                Inspect Full Config <ArrowRight className="size-4" />
              </Button>
            </>
          ) : undefined
        }
      >
        {submitted ? (
          <div className="animate-slide-up flex flex-col items-center py-4 text-center">
            <div className="flex size-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <Award className="size-7" />
            </div>
            <p className="mt-3 text-base font-semibold text-navy-900">Thank you, {lead.name || 'Customer'}!</p>
            <p className="mt-1 text-xs text-slate-600">
              We have prepared your customized <strong>{product.name}</strong> ({product.uin}) benefit illustration with IRDAI Section 39 nomination &amp; free-look summary.
            </p>
            <div className="mt-4 flex w-full items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-left text-xs text-emerald-900">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
              <span>Free-Look Protection: {meta.comparison.freeLook}</span>
            </div>
          </div>
        ) : (
          <form onSubmit={submitQuote} className="space-y-3.5">
            <FormField label="Full Name" htmlFor="lead-name" required>
              <Input
                id="lead-name"
                required
                placeholder="e.g. Aarav Sharma"
                value={lead.name}
                onChange={(e) => setLead({ ...lead, name: e.target.value })}
              />
            </FormField>
            <FormField label="Email Address" htmlFor="lead-email" required>
              <Input
                id="lead-email"
                type="email"
                required
                placeholder="aarav@example.com"
                value={lead.email}
                onChange={(e) => setLead({ ...lead, email: e.target.value })}
              />
            </FormField>
            <FormField label="Mobile Number" htmlFor="lead-phone" required>
              <Input
                id="lead-phone"
                type="tel"
                required
                placeholder="+91 98765 43210"
                value={lead.phone}
                onChange={(e) => setLead({ ...lead, phone: e.target.value })}
              />
            </FormField>
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-700">
              <input
                type="checkbox"
                required
                className="mt-0.5 size-4 shrink-0 rounded border-slate-300 accent-navy-800"
              />
              <span>
                <strong className="text-navy-900">Send me the proposal:</strong> I give my consent to receive the personalized policy proposal for {product.name} via email/SMS.
              </span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setQuoteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="btn-shine">
                Generate Illustration <ArrowRight className="size-4" />
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
