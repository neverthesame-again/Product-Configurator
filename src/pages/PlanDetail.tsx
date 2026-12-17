import * as React from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bot,
  CheckCircle2,
  HeartPulse,
  Info,
  PiggyBank,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import { FLAGSHIP_CONFIGS, FLAGSHIP_META, FLAGSHIP_PRODUCTS } from '@/data/flagshipProducts'
import { cn } from '@/lib/utils'
import { formatINR, useAnimatedNumber } from '@/lib/motion'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/form'
import { Modal, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/overlay'
import { ContentPanel, FormField, StatusBadge } from '@/components/page'
import { RotatingPlanOrb } from '@/components/Visual3D'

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
      <p className={cn('text-[11px] font-semibold uppercase tracking-wide', highlight ? 'text-cyan-200' : 'text-slate-500')}>
        {label}
      </p>
      <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight">{display}</p>
      <p className={cn('mt-1 text-xs leading-snug', highlight ? 'text-navy-200' : 'text-slate-500')}>{sub}</p>
    </div>
  )
}

/* ---------- 1. LIC's Jeevan Arogya Simulator ---------- */

function JeevanArogyaSimulator() {
  const [idb, setIdb] = React.useState(2000)
  const [policyYear, setPolicyYear] = React.useState(4)
  const [ncbCycles, setNcbCycles] = React.useState(1)
  const [stayDays, setStayDays] = React.useState(7)
  const [icuDays, setIcuDays] = React.useState(2)
  const [surgeryCat, setSurgeryCat] = React.useState<1 | 2 | 3 | 4>(1)

  const cappedIcu = Math.min(icuDays, stayDays)
  const autoStepAdd = Math.min(0.5 * idb, 0.05 * idb * (policyYear - 1))
  const ncbAdd = 0.05 * idb * ncbCycles
  const adb = idb + autoStepAdd + ncbAdd

  // Policy rule: < 7 continuous days excludes first 24 hrs (Day 1)
  const payableDays = stayDays < 7 ? Math.max(0, stayDays - 1) : stayDays
  const payableIcu = Math.min(cappedIcu, payableDays)
  const payableWard = Math.max(0, payableDays - payableIcu)
  const hcbPayout = payableWard * adb + payableIcu * 2 * adb

  const msbSA = 100 * adb
  const catPct = { 1: 1.0, 2: 0.6, 3: 0.4, 4: 0.2 }[surgeryCat]
  const msbPayout = msbSA * catPct
  const ambulance = surgeryCat <= 2 ? 1000 : 0
  const quickCash = surgeryCat <= 2 ? msbPayout * 0.5 : 0
  const dayCarePayout = 5 * adb

  const progression = [1, 4, 7, 10, 13].map((yr) => {
    const step = Math.min(0.5 * idb, 0.05 * idb * (yr - 1))
    const cycles = Math.floor((yr - 1) / 3)
    const total = idb + step + cycles * 0.05 * idb
    return { yr, total }
  })
  const maxProg = Math.max(...progression.map((p) => p.total))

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
              max={15}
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
          {stayDays >= 7
            ? 'Stay is ≥ 7 continuous days — Day 1 Hospital Cash is included automatically!'
            : 'Per Part C Cl. 1.I, stays under 7 days exclude the first 24 hours (Day 1). Try 7+ days to unlock Day 1.'}
        </p>
      </div>

      {/* Live Output */}
      <div className="flex flex-col gap-4 lg:col-span-7">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AnimatedStatTile
            highlight
            label={`Major Surgical Payout (Cat ${surgeryCat})`}
            value={msbPayout + ambulance}
            sub={`100× ADB (${formatINR(msbSA)}) × ${catPct * 100}%${ambulance ? ' + ₹1,000 Ambulance' : ''}`}
          />
          <AnimatedStatTile
            label="Applicable Daily Benefit (ADB)"
            value={adb}
            sub={`Base ${formatINR(idb)} + ${formatINR(autoStepAdd)} Step-Up + ${formatINR(ncbAdd)} NCB`}
          />
          <AnimatedStatTile
            label={`Hospital Cash (${payableDays} payable days)`}
            value={hcbPayout}
            sub={`${payableWard} ward days (1×) + ${payableIcu} ICU days (2×)`}
          />
          <AnimatedStatTile
            label={surgeryCat <= 2 ? '50% Quick Cash Advance + Waiver' : 'Day Care Procedure Payout'}
            value={surgeryCat <= 2 ? quickCash : dayCarePayout}
            sub={
              surgeryCat <= 2
                ? 'Paid during hospitalization + 1-Yr Total Premium Waiver!'
                : `5× ADB fixed lump sum for 140 listed day care surgeries`
            }
          />
        </div>

        {/* Animated ADB Growth Trajectory */}
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Auto Step-Up (+5%/yr) + Uncapped No Claim Benefit Growth
            </p>
            <span className="text-xs font-semibold text-emerald-700">Day Care = {formatINR(dayCarePayout)}</span>
          </div>
          <div className="grid h-28 grid-cols-5 items-end gap-3 pt-2">
            {progression.map((p) => (
              <div key={p.yr} className="flex h-full flex-col items-center justify-end gap-1.5">
                <span className="text-[11px] font-semibold tabular-nums text-navy-800">{formatINR(p.total)}</span>
                <div
                  className="animate-grow-bar w-full rounded-t-md bg-gradient-to-t from-emerald-600 to-teal-400 transition-all duration-300"
                  style={{ height: `${Math.max(24, (p.total / maxProg) * 100)}%` }}
                />
                <span className="text-[11px] text-slate-500">Yr {p.yr}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- 2. LIC's Bima Jyoti Simulator ---------- */

const BIMA_GSV_20: { yr: number; pct: number }[] = [
  { yr: 2, pct: 30 },
  { yr: 4, pct: 50 },
  { yr: 8, pct: 52.5 },
  { yr: 10, pct: 57.5 },
  { yr: 14, pct: 67.5 },
  { yr: 16, pct: 72.5 },
  { yr: 19, pct: 90 },
  { yr: 20, pct: 90 },
]

function BimaJyotiSimulator() {
  const [bsa, setBsa] = React.useState(1_000_000)
  const [term, setTerm] = React.useState(15)
  const [settlementYrs, setSettlementYrs] = React.useState<0 | 5 | 10 | 15>(0)

  const annualGA = (bsa / 1000) * 50
  const totalGA = annualGA * term
  const maturityTotal = bsa + totalGA
  // Illustrative annualised premium (~BSA / (term - 4) approx for PPT = Term - 5)
  const ppt = term - 5
  const estAnnualPremium = Math.round((bsa * 0.92) / ppt)
  const deathSA = Math.max(bsa * 1.25, estAnnualPremium * 7)
  const maxDeathPayout = deathSA + totalGA

  // Settlement instalment @ 4.71% p.a. effective (Page 11)
  const r = 0.0471
  const yearlyInstalment =
    settlementYrs > 0 ? (maturityTotal * r) / (1 - Math.pow(1 + r, -settlementYrs)) / (1 + r) : 0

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
            <span className="font-bold text-navy-900">{term} Years (PPT ~ {ppt} yrs)</span>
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

        <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-amber-900">
          <Info className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
          Policy Loan up to <strong>90% of Surrender Value</strong> (in-force) or <strong>80%</strong> (paid-up) is unlocked after 2 full years of premiums.
        </p>
      </div>

      <div className="flex flex-col gap-4 lg:col-span-7">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AnimatedStatTile
            highlight
            label="Guaranteed Maturity Benefit"
            value={maturityTotal}
            sub={`Basic SA ${formatINR(bsa, true)} + ${formatINR(totalGA, true)} Guaranteed Additions`}
          />
          <AnimatedStatTile
            label="Annual Guaranteed Addition"
            value={annualGA}
            sub={`₹50 × ${bsa / 1000} thousand added every year for ${term} yrs`}
          />
          <AnimatedStatTile
            label="Minimum Death Cover (Day 1)"
            value={deathSA}
            sub={`Higher of 125% BSA or 7× AP (+ accrued GA up to ${formatINR(maxDeathPayout, true)})`}
          />
          <AnimatedStatTile
            label={settlementYrs > 0 ? `Yearly Settlement (${settlementYrs} yrs)` : 'Accrued Additions Share'}
            value={settlementYrs > 0 ? yearlyInstalment : totalGA}
            sub={
              settlementYrs > 0
                ? `Paid in advance at 4.71% p.a. (min ₹50,000/yr floor)`
                : `+${Math.round((totalGA / bsa) * 100)}% guaranteed boost on top of Basic SA`
            }
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Official Annexure-4 GSV Curve (% of Total Premiums Paid · Term 20)
            </p>
            <span className="text-xs font-semibold text-amber-700">Reaches 90% GSV</span>
          </div>
          <div className="grid h-28 grid-cols-8 items-end gap-2 pt-2">
            {BIMA_GSV_20.map((g) => (
              <div key={g.yr} className="flex h-full flex-col items-center justify-end gap-1">
                <span className="text-[10px] font-semibold tabular-nums text-navy-800">{g.pct}%</span>
                <div
                  className="animate-grow-bar w-full rounded-t-md bg-gradient-to-t from-amber-600 to-amber-300"
                  style={{ height: `${g.pct}%` }}
                />
                <span className="text-[10px] text-slate-500">Y{g.yr}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- 3. Aviva Life Shield Premium Simulator ---------- */

function AvivaShieldSimulator() {
  const [baseSA, setBaseSA] = React.useState(10_000_000)
  const [planOption, setPlanOption] = React.useState<'lump' | 'income' | '5050'>('5050')
  const [saType, setSaType] = React.useState<'flat' | 'increasing' | 'decreasing'>('increasing')
  const [payType, setPayType] = React.useState<'regular' | 'limited' | 'single'>('limited')
  const [claimYear, setClaimYear] = React.useState(12)
  const [term] = React.useState(30)
  const [adbAddOn, setAdbAddOn] = React.useState(true)

  const effectiveSA = React.useMemo(() => {
    if (saType === 'flat') return baseSA
    if (saType === 'increasing') {
      const steps = Math.min(5, Math.floor((claimYear - 1) / 5))
      return baseSA * (1 + steps * 0.1)
    }
    return Math.max(0, baseSA - (baseSA * (claimYear - 1)) / term)
  }, [baseSA, saType, claimYear, term])

  const immediateLump =
    planOption === 'lump' ? effectiveSA : planOption === '5050' ? effectiveSA * 0.5 : 0
  const monthlyIncome =
    planOption === 'income'
      ? effectiveSA * 0.01
      : planOption === '5050'
        ? effectiveSA * 0.5 * 0.01
        : 0
  const totalPayout = immediateLump + monthlyIncome * 120
  const tiAdvance = planOption === 'lump' ? Math.min(effectiveSA * 0.5, 10_000_000) : 0
  const adbCover = adbAddOn ? Math.min(baseSA, 5_000_000) : 0
  const earlyExitF = payType === 'single' ? 80 : payType === 'limited' ? 60 : 0

  const gridYears = [1, 6, 11, 16, 21, 26]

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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AnimatedStatTile
            highlight
            compact
            label={`Total Death Benefit (Year ${claimYear})`}
            value={totalPayout}
            sub={`Effective SA ${formatINR(effectiveSA, true)}${adbCover ? ` + ${formatINR(adbCover, true)} Accidental Add-On` : ''}`}
          />
          <AnimatedStatTile
            compact={immediateLump >= 1_000_000}
            label="Immediate Lump Sum Payout"
            value={immediateLump}
            sub={
              planOption === 'lump'
                ? `Includes ${formatINR(tiAdvance, true)} Terminal Illness advance + waiver`
                : planOption === '5050'
                  ? '50% paid immediately upon claim admission'
                  : 'Protect Income pays 100% as 10-yr monthly income'
            }
          />
          <AnimatedStatTile
            label="Monthly Family Income (10 Yrs)"
            value={monthlyIncome}
            sub={monthlyIncome > 0 ? 'Paid for 120 months (every monthly anniversary)' : 'Select Income or 50:50 to enable monthly stream'}
          />
          <AnimatedStatTile
            label="Early Exit Value Factor (F)"
            value={earlyExitF}
            formatter={(v) => (v > 0 ? `${Math.round(v)}% of Pro-Rata TPP` : 'Regular Pay (0%)')}
            sub={
              earlyExitF > 0
                ? `${payType === 'single' ? 'Single' : 'Limited'} Pay unlocks Early Exit Value after full PPT`
                : 'Switch to Limited (60%) or Single Pay (80%) for Early Exit'
            }
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Sum Assured Trajectory Across Policy Term ({saType} SA)
            </p>
            <span className="text-xs font-semibold text-indigo-700">Yr {claimYear}: {formatINR(effectiveSA, true)}</span>
          </div>
          <div className="grid h-28 grid-cols-6 items-end gap-2.5 pt-2">
            {gridYears.map((yr) => {
              const val =
                saType === 'flat'
                  ? baseSA
                  : saType === 'increasing'
                    ? baseSA * (1 + Math.min(5, Math.floor((yr - 1) / 5)) * 0.1)
                    : Math.max(0, baseSA - (baseSA * (yr - 1)) / term)
              const pctOfMax = (val / (baseSA * 1.5)) * 100
              return (
                <div key={yr} className="flex h-full flex-col items-center justify-end gap-1">
                  <span className="text-[10px] font-semibold tabular-nums text-navy-800">{formatINR(val, true)}</span>
                  <div
                    className="animate-grow-bar w-full rounded-t-md bg-gradient-to-t from-indigo-600 to-sky-400 transition-all duration-300"
                    style={{ height: `${Math.max(12, pctOfMax)}%` }}
                  />
                  <span className="text-[10px] text-slate-500">Yr {yr}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- 4. POS-Aviva Dhan Suraksha Simulator ---------- */

const DS_GSV_MAP: Record<number, number> = {
  3: 30,
  4: 50,
  5: 55,
  6: 57.5,
  7: 60,
  8: 65,
  9: 70,
  10: 90,
  11: 100,
}

function getGtbPct(age: number): number {
  if (age <= 25) return 30
  if (age <= 30) return 25
  if (age <= 35) return 20
  if (age <= 40) return 15
  if (age <= 45) return 10
  return 6
}

function PosDhanSurakshaSimulator() {
  const [ap, setAp] = React.useState(50_000)
  const [entryAge, setEntryAge] = React.useState(28)
  const [surrenderYr, setSurrenderYr] = React.useState(10)

  const annualInstalment = ap * 1.5
  const finalLumpSum = ap * 7
  const gtbPct = getGtbPct(entryAge)
  const gtbAmount = (ap * gtbPct) / 100
  const totalGuaranteedPayout = annualInstalment * 5 + finalLumpSum + gtbAmount
  const deathFloor = Math.max(ap * 10, totalGuaranteedPayout)
  const gsvPct = DS_GSV_MAP[surrenderYr] ?? 30
  const gsvValue = (ap * Math.min(surrenderYr, 10) * gsvPct) / 100

  const payoutBars = [
    { label: 'Payout Yr 1', amt: annualInstalment },
    { label: 'Payout Yr 2', amt: annualInstalment },
    { label: 'Payout Yr 3', amt: annualInstalment },
    { label: 'Payout Yr 4', amt: annualInstalment },
    { label: 'Yr 5 Finale', amt: annualInstalment + finalLumpSum + gtbAmount },
  ]
  const maxBar = payoutBars[4].amt

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-5 lg:col-span-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-navy-900">Simulate 5-Yr Assured Income</h3>
          <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-semibold text-violet-800">
            Simple POS Plan
          </span>
        </div>

        <div>
          <div className="mb-1.5 flex justify-between text-xs font-medium">
            <span className="text-slate-600">Annual Limited Premium</span>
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
            <span className="font-bold text-violet-800">{entryAge} yrs → {gtbPct}% GTB</span>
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
            <span className="text-slate-600">Check GSV Surrender Year</span>
            <span className="font-bold text-navy-900">Year {surrenderYr} ({gsvPct}% GSV)</span>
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
          Even if lapsed before Year 3 and not revived in 2 years, Aviva returns <strong>30%</strong> (1 paid) or <strong>60%</strong> (2 paid) of Regular Premiums received.
        </p>
      </div>

      <div className="flex flex-col gap-4 lg:col-span-7">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AnimatedStatTile
            highlight
            label="Total 5-Year Guaranteed Payout"
            value={totalGuaranteedPayout}
            sub={`5× ${formatINR(annualInstalment)} + ${formatINR(finalLumpSum)} lump sum + ${formatINR(gtbAmount)} GTB`}
          />
          <AnimatedStatTile
            label="Annual Regular Instalment (×5)"
            value={annualInstalment}
            sub="1.5× Annual Premium paid each year during 5-yr Payout Period"
          />
          <AnimatedStatTile
            label={`Guaranteed Terminal Benefit (${gtbPct}%)`}
            value={gtbAmount}
            sub={`Plus ${formatINR(finalLumpSum)} (7× AP) lump sum at Payout Year 5`}
          />
          <AnimatedStatTile
            label={`Year ${surrenderYr} Surrender GSV (${gsvPct}%)`}
            value={gsvValue}
            sub={`Death Benefit Floor ≥ 10× AP (${formatINR(deathFloor)})`}
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              5-Year Payout Schedule (1.5× AP Yearly + 7× AP &amp; GTB Finale)
            </p>
            <span className="text-xs font-semibold text-violet-700">14.5× AP + {gtbPct}% Bonus</span>
          </div>
          <div className="grid h-28 grid-cols-5 items-end gap-3 pt-2">
            {payoutBars.map((b, i) => (
              <div key={b.label} className="flex h-full flex-col items-center justify-end gap-1">
                <span className="text-[10px] font-semibold tabular-nums text-navy-800">{formatINR(b.amt, true)}</span>
                <div
                  className={cn(
                    'animate-grow-bar w-full rounded-t-md transition-all duration-300',
                    i === 4 ? 'bg-gradient-to-t from-violet-700 to-fuchsia-400' : 'bg-gradient-to-t from-violet-500 to-purple-300',
                  )}
                  style={{ height: `${Math.max(18, (b.amt / maxBar) * 100)}%` }}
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

export default function PlanDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { products, openProduct, notify } = useStore()
  const [quoteOpen, setQuoteOpen] = React.useState(false)
  const [submitted, setSubmitted] = React.useState(false)
  const [lead, setLead] = React.useState({ name: '', email: '', phone: '' })

  const product = products.find((p) => p.id === id) ?? FLAGSHIP_PRODUCTS.find((p) => p.id === id)
  const meta = id ? FLAGSHIP_META[id] : undefined
  const config = id ? FLAGSHIP_CONFIGS[id] : undefined

  if (!product || !meta || !config) {
    return <Navigate to="/explore" replace />
  }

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

        <div className="flex flex-wrap items-center gap-1.5" aria-label="Switch flagship product">
          {FLAGSHIP_PRODUCTS.map((fp) => (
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
          'animate-aurora relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br px-6 py-8 text-white shadow-[0_24px_60px_-20px_rgba(12,23,41,0.65)] sm:px-9',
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
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{product.name}</h1>
              <p className="text-sm font-medium text-white/90">{meta.tagline}</p>
              <p className="text-xs text-white/75">{product.insurer} · Source: {meta.sourcePdf} ({meta.pdfPages} pages)</p>
            </div>
          </div>

          <div className="flex flex-col gap-3 lg:items-end">
            <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 text-right backdrop-blur-md">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-sky-200">{meta.keyMetricLabel}</p>
              <p className="text-lg font-bold text-white">{meta.keyMetricValue}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                onClick={() => navigate('/illustrations')}
                className="btn-shine h-10 rounded-xl bg-white px-4 font-semibold text-navy-950 shadow-md hover:bg-slate-100"
              >
                <Bot className="size-4" /> Get Instant Quote
              </Button>
              <Button
                variant="outline"
                onClick={() => openStudio('/workflow/configuration/basic')}
                className="h-10 rounded-xl border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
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
        {product.id === 'lic-jeevan-arogya' && <JeevanArogyaSimulator />}
        {product.id === 'lic-bima-jyoti' && <BimaJyotiSimulator />}
        {product.id === 'aviva-life-shield-premium' && <AvivaShieldSimulator />}
        {product.id === 'pos-aviva-dhan-suraksha' && <PosDhanSurakshaSimulator />}
      </ContentPanel>

      {/* Simple 3-Step Summary Strip */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3" aria-label="How this plan works">
        {meta.howItWorks.map((s) => (
          <div key={s.step} className="glass-panel rounded-2xl border border-slate-200/80 p-4">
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
        <TabsList className="rounded-xl border border-slate-200 bg-white px-3">
          <TabsTrigger value="benefits">
            Benefits &amp; Riders ({config.benefits.length + config.riders.length})
          </TabsTrigger>
          <TabsTrigger value="rules">
            Rules, Terms &amp; Formulas ({config.terms.length + config.calcRules.length})
          </TabsTrigger>
          <TabsTrigger value="tables">
            Official Policy Tables ({config.rateTables.length})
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
