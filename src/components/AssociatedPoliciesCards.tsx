import * as React from 'react'
import { AlertTriangle, Calendar, CheckCircle2, ChevronLeft, ChevronRight, FileText, Layers, ShieldAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { AssociatedPolicy, BancsCustomerInfo, PolicyMultiplicitySummary } from '@/types/illustration'

interface Props {
  policies: AssociatedPolicy[]
  bancsCustomer?: BancsCustomerInfo | null
  multiplicity?: PolicyMultiplicitySummary | null
  /** 'identity' = shown right after Aadhaar KYC; 'risk' = shown on Risk Assessment screen */
  variant?: 'identity' | 'risk'
  className?: string
}

function formatDate(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function deriveMultiplicity(policies: AssociatedPolicy[], provided?: PolicyMultiplicitySummary | null): PolicyMultiplicitySummary {
  if (provided) return provided
  const total = policies.length
  const active = policies.filter((p) => p.is_active).length
  const inactive = total - active
  const lifeAssuredActive = policies.filter(
    (p) => p.is_active && (p.roles ?? []).some((r) => r.toLowerCase().includes('life assured')),
  ).length
  if (active >= 4) {
    return {
      total_policies: total,
      active_policies: active,
      inactive_policies: inactive,
      life_assured_active_count: lifeAssuredActive,
      risk_level: 'HIGH',
      risk_impact_points: 32,
      rule_status: 'FAIL',
      summary: `${active} active BaNCS policies detected — high over-insurance & policy-stacking risk (+32 pts).`,
    }
  }
  if (active === 3) {
    return {
      total_policies: total,
      active_policies: active,
      inactive_policies: inactive,
      life_assured_active_count: lifeAssuredActive,
      risk_level: 'ELEVATED',
      risk_impact_points: 22,
      rule_status: 'WARN',
      summary: `${active} active BaNCS policies detected — elevated policy multiplicity risk (+22 pts).`,
    }
  }
  if (active === 2) {
    return {
      total_policies: total,
      active_policies: active,
      inactive_policies: inactive,
      life_assured_active_count: lifeAssuredActive,
      risk_level: 'MODERATE',
      risk_impact_points: 12,
      rule_status: 'WARN',
      summary: `${active} active BaNCS policies detected — moderate policy multiplicity risk (+12 pts).`,
    }
  }
  if (active === 1) {
    return {
      total_policies: total,
      active_policies: active,
      inactive_policies: inactive,
      life_assured_active_count: lifeAssuredActive,
      risk_level: 'LOW',
      risk_impact_points: 4,
      rule_status: 'PASS',
      summary: '1 active BaNCS policy held — within standard single-policy exposure (+4 pts).',
    }
  }
  return {
    total_policies: total,
    active_policies: 0,
    inactive_policies: inactive,
    life_assured_active_count: 0,
    risk_level: 'NONE',
    risk_impact_points: 0,
    rule_status: 'PASS',
    summary: 'No active existing policies found in TCS BaNCS (0 risk points).',
  }
}

export function AssociatedPoliciesCards({
  policies,
  bancsCustomer,
  multiplicity,
  variant = 'identity',
  className,
}: Props) {
  const trackRef = React.useRef<HTMLDivElement | null>(null)
  const [canPrev, setCanPrev] = React.useState(false)
  const [canNext, setCanNext] = React.useState(false)

  const summary = deriveMultiplicity(policies, multiplicity)
  const isMultiple = summary.active_policies >= 2 || summary.risk_impact_points >= 12
  const isHigh = summary.active_policies >= 4 || summary.risk_impact_points >= 30
  const isLive = (bancsCustomer?.source ?? policies[0]?.source) === 'BANCS_LIVE'
  const custRef = bancsCustomer?.party_bancs_cust_no || bancsCustomer?.party_cust_no

  const updateScrollButtons = React.useCallback(() => {
    const el = trackRef.current
    if (!el) return
    setCanPrev(el.scrollLeft > 4)
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }, [])

  React.useEffect(() => {
    updateScrollButtons()
    const el = trackRef.current
    if (!el) return
    const onScroll = () => updateScrollButtons()
    el.addEventListener('scroll', onScroll, { passive: true })
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollButtons) : null
    ro?.observe(el)
    return () => {
      el.removeEventListener('scroll', onScroll)
      ro?.disconnect()
    }
  }, [policies.length, updateScrollButtons])

  function slide(dir: -1 | 1) {
    const el = trackRef.current
    if (!el) return
    const step = Math.max(248, Math.floor(el.clientWidth * 0.75))
    el.scrollBy({ left: dir * step, behavior: 'smooth' })
  }

  return (
    <section
      aria-label="TCS BaNCS associated policies"
      className={cn(
        'animate-fade-in rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs',
        className,
      )}
    >
      {/* Compact Header with Slider Arrows */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'flex size-8 shrink-0 items-center justify-center rounded-lg',
              isHigh
                ? 'bg-red-600 text-white'
                : isMultiple
                  ? 'bg-amber-600 text-white'
                  : 'bg-navy-900 text-white',
            )}
          >
            <Layers className="size-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-sm font-semibold text-navy-900">Associated Policies</h3>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                {summary.total_policies} {summary.total_policies === 1 ? 'Policy' : 'Policies'}
              </span>
              {custRef && (
                <span className="font-mono text-[11px] text-slate-500">· {custRef}</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              'rounded-full border px-2 py-0.5 text-[11px] font-medium',
              isLive
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-sky-200 bg-sky-50 text-sky-800',
            )}
          >
            {isLive ? 'BaNCS Live' : 'BaNCS'}
          </span>
          {summary.risk_impact_points > 0 && (
            <span
              className={cn(
                'rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold',
                isHigh
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : isMultiple
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-slate-50 text-slate-700',
              )}
            >
              +{summary.risk_impact_points} Risk Pts
            </span>
          )}
          {policies.length > 1 && (
            <div className="ml-1 flex items-center gap-1" role="group" aria-label="Scroll associated policies">
              <button
                type="button"
                onClick={() => slide(-1)}
                disabled={!canPrev}
                aria-label="Previous policies"
                className="flex size-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => slide(1)}
                disabled={!canNext}
                aria-label="Next policies"
                className="flex size-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Compact Multiplicity Risk Notice */}
      {variant === 'risk' || isMultiple ? (
        <div
          className={cn(
            'mt-2.5 flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs',
            isHigh
              ? 'border-red-200 bg-red-50/70 text-red-900'
              : isMultiple
                ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                : 'border-emerald-200 bg-emerald-50/60 text-emerald-900',
          )}
        >
          {isHigh ? (
            <ShieldAlert className="size-3.5 shrink-0 text-red-600" />
          ) : isMultiple ? (
            <AlertTriangle className="size-3.5 shrink-0 text-amber-600" />
          ) : (
            <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
          )}
          <span className="truncate">{summary.summary}</span>
        </div>
      ) : null}

      {/* Single-Row Horizontal Policy Slider */}
      {policies.length === 0 ? (
        <div className="mt-2.5 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-4 text-center text-xs text-slate-500">
          No existing associated policies found in TCS BaNCS for this customer.
        </div>
      ) : (
        <div
          ref={trackRef}
          className="mt-3 flex flex-nowrap gap-3 overflow-x-auto scroll-smooth pb-1.5 snap-x snap-mandatory"
          style={{ scrollbarWidth: 'thin' }}
        >
          {policies.map((p, idx) => (
            <article
              key={`${p.legacy_policy_no || p.bancs_policy_no}-${idx}`}
              className="w-[235px] shrink-0 snap-start rounded-xl border border-slate-200 bg-slate-50/50 p-3 transition-colors hover:border-slate-300 hover:bg-white"
            >
              <dl className="space-y-2 text-xs">
                <div>
                  <dt className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-slate-500">
                    <FileText className="size-3" /> Policy No
                  </dt>
                  <dd className="mt-0.5 truncate font-mono text-[13px] font-semibold text-navy-900">
                    {p.legacy_policy_no || p.bancs_policy_no}
                  </dd>
                </div>

                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                    Plan Name
                  </dt>
                  <dd className="mt-0.5 line-clamp-2 text-xs font-medium leading-snug text-slate-800" title={p.product_name}>
                    {p.product_name}
                  </dd>
                </div>

                <div>
                  <dt className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-slate-500">
                    <Calendar className="size-3" /> Commencement Date
                  </dt>
                  <dd className="mt-0.5 text-xs text-slate-700">
                    {formatDate(p.commencement_date)}
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
