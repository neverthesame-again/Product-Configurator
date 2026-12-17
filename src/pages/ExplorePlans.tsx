import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  GitCompareArrows,
  MessageSquare,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import { FLAGSHIP_META, FLAGSHIP_PRODUCTS, type FlagshipMeta } from '@/data/flagshipProducts'
import type { Product } from '@/data/mock'
import { cn } from '@/lib/utils'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { HeroShield3D, RotatingPlanOrb, Tilt3DCard } from '@/components/Visual3D'

type GoalFilter = 'all' | 'Health' | 'Savings' | 'Protection'

const FILTERS: { id: GoalFilter; label: string }[] = [
  { id: 'all', label: 'All Plans' },
  { id: 'Health', label: 'Health' },
  { id: 'Savings', label: 'Savings' },
  { id: 'Protection', label: 'Term Life' },
]

/** Short, plain-English 1-line summary + 2 crisp perks per flagship plan so cards stay airy & scannable. */
const CARD_COPY: Record<string, { summary: string; perks: [string, string] }> = {
  'lic-jeevan-arogya': {
    summary: 'Fixed daily hospital & ICU cash plus 140 major surgeries paid regardless of actual bills.',
    perks: ['Auto +5% yearly step-up', '50% Quick Cash advance'],
  },
  'lic-bima-jyoti': {
    summary: 'Guaranteed wealth builder that adds ₹50 per ₹1,000 Sum Assured every single year.',
    perks: ['Loan up to 90% SV', '5 optional riders'],
  },
  'aviva-life-shield-premium': {
    summary: 'Flexible pure term cover with Lump-Sum, 10-Yr Income, or 50:50 family payouts.',
    perks: ['50% Terminal Illness advance', 'Early Exit option'],
  },
  'pos-aviva-dhan-suraksha': {
    summary: 'Simple paper-light POS plan paying 5 guaranteed annual payouts plus a 7× lump sum.',
    perks: ['6%–30% Terminal Bonus', '100% GSV by Year 11'],
  },
}

const ACCENT: Record<
  FlagshipMeta['accent'],
  { bar: string; pill: string; stat: string; border: string; activeCompare: string }
> = {
  emerald: {
    bar: 'from-emerald-500 to-teal-500',
    pill: 'bg-emerald-50 text-emerald-700',
    stat: 'bg-emerald-50/70 border-emerald-200/70 text-emerald-950',
    border: 'hover:border-emerald-300',
    activeCompare: 'border-emerald-600 bg-emerald-600 text-white',
  },
  amber: {
    bar: 'from-amber-500 to-orange-500',
    pill: 'bg-amber-50 text-amber-800',
    stat: 'bg-amber-50/70 border-amber-200/70 text-amber-950',
    border: 'hover:border-amber-300',
    activeCompare: 'border-amber-600 bg-amber-600 text-white',
  },
  indigo: {
    bar: 'from-blue-600 to-indigo-600',
    pill: 'bg-indigo-50 text-indigo-700',
    stat: 'bg-indigo-50/70 border-indigo-200/70 text-indigo-950',
    border: 'hover:border-indigo-300',
    activeCompare: 'border-indigo-600 bg-indigo-600 text-white',
  },
  violet: {
    bar: 'from-violet-600 to-purple-600',
    pill: 'bg-violet-50 text-violet-700',
    stat: 'bg-violet-50/70 border-violet-200/70 text-violet-950',
    border: 'hover:border-violet-300',
    activeCompare: 'border-violet-600 bg-violet-600 text-white',
  },
}

export default function ExplorePlans() {
  const navigate = useNavigate()
  const { openProduct, products } = useStore()
  const [goal, setGoal] = React.useState<GoalFilter>('all')
  const [compareIds, setCompareIds] = React.useState<string[]>([])
  const compareRef = React.useRef<HTMLDivElement>(null)

  const liveFlagships = React.useMemo(
    () => FLAGSHIP_PRODUCTS.map((fp) => products.find((p) => p.id === fp.id) ?? fp),
    [products],
  )

  const visiblePlans = liveFlagships.filter((p) => goal === 'all' || p.type === goal)

  const toggleCompare = (id: string) =>
    setCompareIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  const compareAll = () => {
    setCompareIds(FLAGSHIP_PRODUCTS.map((p) => p.id))
    window.setTimeout(() => compareRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }

  const openStudio = (p: Product) => {
    openProduct(p)
    navigate('/workflow/configuration/basic')
  }

  const comparedProducts = liveFlagships.filter((p) => compareIds.includes(p.id))

  return (
    <div className="flex flex-col gap-7 pb-10">
      {/* ---------- Calm, Luxury 3D Hero ---------- */}
      <section className="animate-aurora relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#081226] via-[#132954] to-[#0e364c] px-7 py-8 text-white shadow-[0_24px_60px_-24px_rgba(12,23,41,0.65)] sm:px-11 sm:py-10">
        <div
          aria-hidden
          className="animate-float-slow pointer-events-none absolute -right-12 -top-12 size-64 rounded-full bg-sky-400/15 blur-3xl"
        />
        <div
          aria-hidden
          className="animate-float-delayed pointer-events-none absolute -bottom-24 left-1/4 size-72 rounded-full bg-indigo-500/20 blur-3xl"
        />

        <div className="relative z-10 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <p className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-sky-200">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              IRDAI-Compliant LIC &amp; Aviva Plans
            </p>

            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-[42px] sm:leading-[1.12]">
              Insurance that feels{' '}
              <span className="bg-gradient-to-r from-sky-300 via-emerald-200 to-amber-200 bg-clip-text text-transparent">
                simple &amp; clear.
              </span>
            </h1>

            <p className="max-w-lg text-[15px] leading-relaxed text-slate-200/90">
              Explore four trusted protection, health, and savings plans—simulate exact payouts interactively or get an AI-guided recommendation in under a minute.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                onClick={() => navigate('/advisor')}
                className="btn-shine h-11 rounded-xl bg-white px-5 font-semibold text-navy-950 shadow-lg hover:bg-sky-50"
              >
                <MessageSquare className="size-4" /> Help Me Choose
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate('/illustrations')}
                className="h-11 rounded-xl border-white/25 bg-white/10 px-5 text-white backdrop-blur-md hover:bg-white/20 hover:text-white"
              >
                <Sparkles className="size-4" /> Get Instant Quote
              </Button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <HeroShield3D />
          </div>
        </div>
      </section>

      {/* ---------- Clean Filter Bar ---------- */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter plans by category">
          {FILTERS.map((f) => {
            const active = goal === f.id
            return (
              <button
                key={f.id}
                role="tab"
                aria-selected={active}
                onClick={() => setGoal(f.id)}
                className={cn(
                  'rounded-full px-4 py-2 text-[13px] font-medium transition-all duration-200',
                  active
                    ? 'bg-navy-900 text-white shadow-sm'
                    : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-navy-900',
                )}
              >
                {f.label}
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={compareAll}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-navy-800 ring-1 ring-slate-200 transition hover:bg-navy-50"
        >
          <GitCompareArrows className="size-3.5" />
          {compareIds.length > 0 ? `Comparing ${compareIds.length} plans` : 'Compare All 4'}
        </button>
      </div>

      {/* ---------- 4 Spacious, Clean 3D Plan Cards ---------- */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2" aria-label="Featured Insurance Plans">
        {visiblePlans.map((product, idx) => {
          const meta = FLAGSHIP_META[product.id]
          const style = ACCENT[meta.accent]
          const copy = CARD_COPY[product.id]
          const isCompared = compareIds.includes(product.id)

          return (
            <Tilt3DCard
              key={product.id}
              maxTilt={5}
              className={cn(
                'animate-slide-up rounded-2xl',
                idx === 0 && 'stagger-1',
                idx === 1 && 'stagger-2',
                idx === 2 && 'stagger-3',
                idx === 3 && 'stagger-4',
              )}
            >
              <article
                className={cn(
                  'glass-panel flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/90 transition-colors duration-200',
                  style.border,
                )}
              >
                <div className={cn('h-1 w-full bg-gradient-to-r', style.bar)} />

                <div className="flex flex-1 flex-col gap-5 p-6">
                  {/* Top Row: Rotating 3D Orb + Title + Category */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <RotatingPlanOrb accent={meta.accent} size="md" />
                      <div className="min-w-0">
                        <span className={cn('inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold', style.pill)}>
                          {meta.badge}
                        </span>
                        <h2 className="mt-1 truncate text-lg font-bold tracking-tight text-navy-900">
                          {product.name}
                        </h2>
                        <p className="truncate text-xs text-slate-500">{product.insurer}</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleCompare(product.id)}
                      aria-pressed={isCompared}
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                        isCompared
                          ? style.activeCompare
                          : 'border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-50',
                      )}
                    >
                      {isCompared ? <Check className="size-3.5" /> : <GitCompareArrows className="size-3.5" />}
                      {isCompared ? 'Added' : 'Compare'}
                    </button>
                  </div>

                  {/* Single Clean Plain-English Sentence */}
                  <p className="text-[14px] leading-relaxed text-slate-600">{copy.summary}</p>

                  {/* Single Signature Stat Bar + 2 Short Perks */}
                  <div className={cn('flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3', style.stat)}>
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-wide opacity-70">{meta.keyMetricLabel}</p>
                      <p className="text-lg font-bold tracking-tight">{meta.keyMetricValue}</p>
                    </div>
                    <div className="flex flex-col items-start gap-1 sm:items-end">
                      {copy.perks.map((perk) => (
                        <span key={perk} className="inline-flex items-center gap-1.5 text-xs font-medium opacity-90">
                          <Check className="size-3.5 shrink-0" /> {perk}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Clean Action Footer */}
                  <div className="mt-auto flex items-center justify-between gap-3 pt-1">
                    <Button
                      onClick={() => navigate(`/plans/${product.id}`)}
                      className="btn-shine h-10 flex-1 rounded-xl bg-navy-900 font-semibold hover:bg-navy-800 sm:flex-none sm:px-5"
                    >
                      Explore &amp; Simulate <ArrowRight className="size-4" />
                    </Button>
                    <button
                      type="button"
                      onClick={() => openStudio(product)}
                      title="Open in Product Config Studio"
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-navy-900"
                    >
                      <SlidersHorizontal className="size-3.5" />
                      Studio
                    </button>
                  </div>
                </div>
              </article>
            </Tilt3DCard>
          )
        })}
      </section>

      {/* ---------- Side-by-Side Comparison (Only expands when user selects plans) ---------- */}
      {comparedProducts.length > 0 && (
        <section ref={compareRef} className="animate-slide-up scroll-mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-navy-900 px-6 py-4 text-white">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <GitCompareArrows className="size-4 text-sky-300" />
              Plan Comparison ({comparedProducts.length})
            </h2>
            <div className="flex items-center gap-2">
              {comparedProducts.length < FLAGSHIP_PRODUCTS.length && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={compareAll}
                  className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                >
                  Show All 4
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setCompareIds([])}
                className="text-slate-200 hover:bg-white/10 hover:text-white"
              >
                <X className="size-4" /> Close
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-[13px]">
              <thead>
                <tr className="border-b bg-slate-50">
                  <th className="w-40 px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Detail
                  </th>
                  {comparedProducts.map((p) => (
                    <th key={p.id} className="px-5 py-3 text-left font-semibold text-navy-900">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[
                  { label: 'Best Feature', get: (p: Product) => FLAGSHIP_META[p.id].comparison.payoutStyle },
                  { label: 'Riders', get: (p: Product) => FLAGSHIP_META[p.id].comparison.riders },
                  { label: 'Liquidity', get: (p: Product) => FLAGSHIP_META[p.id].comparison.surrenderLoan },
                  { label: 'Free-Look', get: (p: Product) => FLAGSHIP_META[p.id].comparison.freeLook },
                  { label: 'Waiting Period', get: (p: Product) => FLAGSHIP_META[p.id].comparison.waitingPeriod },
                ].map((row) => (
                  <tr key={row.label} className="hover:bg-slate-50/60">
                    <td className="bg-slate-50/40 px-5 py-3 font-medium text-slate-600">{row.label}</td>
                    {comparedProducts.map((p) => (
                      <td key={p.id} className="px-5 py-3 text-slate-700">
                        {row.get(p)}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td className="bg-slate-50/40 px-5 py-3 font-medium text-slate-600">Action</td>
                  {comparedProducts.map((p) => (
                    <td key={p.id} className="px-5 py-3">
                      <Button size="sm" onClick={() => navigate(`/plans/${p.id}`)}>
                        Simulate Plan
                      </Button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
