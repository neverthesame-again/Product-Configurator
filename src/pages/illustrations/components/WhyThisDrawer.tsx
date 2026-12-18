import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { ProgressIndicator } from '@/components/page'
import type { ProductOption, Quote } from '@/types/illustration'
import { formatINR } from '../format'
import { DecisionBadge } from './DecisionBadge'

/** Right-hand sheet that explains a recommendation or a decision: rules that fired, thresholds, actual values. */
export function WhyThisDrawer({ open, onOpenChange, title, subtitle, children }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  subtitle?: string
  children: React.ReactNode
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-navy-950/50 backdrop-blur-[2px]" />
        <DialogPrimitive.Content className="animate-fade-in fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-xl">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-base font-semibold text-navy-900">{title}</DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-1 text-xs text-slate-600">
                {subtitle ?? 'The rules that fired, with thresholds and the actual values.'}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-navy-900" aria-label="Close">
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>
          <div className="space-y-5 overflow-y-auto px-5 py-4 text-sm">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{children}</h3>
}

function Assumptions({ notes }: { notes: (string | undefined)[] }) {
  const list = notes.filter(Boolean) as string[]
  if (list.length === 0) return null
  return (
    <section>
      <Heading>Assumptions</Heading>
      <ul className="list-disc space-y-1 pl-5 text-[13px] text-slate-700">
        {list.map((n) => <li key={n}>{n}</li>)}
      </ul>
    </section>
  )
}

export function RecommendationWhy({ product, allProducts, confidence, reason }: {
  product: ProductOption
  allProducts: ProductOption[]
  confidence: number | null
  reason: string | null
}) {
  const others = allProducts.filter((p) => p.code !== product.code)
  return (
    <>
      <section>
        <Heading>Recommendation</Heading>
        <p className="font-medium text-slate-900">{product.name}</p>
        {reason && <p className="mt-1 text-[13px] text-slate-700">{reason}</p>}
        <div className="mt-2 flex items-center gap-2">
          <span className="text-xs text-slate-600">Confidence</span>
          <ProgressIndicator value={confidence ?? 0} tone="warning" className="flex-1" label="Confidence" />
          <span className="text-xs font-semibold tabular-nums">{confidence ?? 0}%</span>
        </div>
      </section>

      <section>
        <Heading>Score contributions ({product.score ?? 0} points)</Heading>
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b text-left text-xs text-slate-500">
              <th className="py-1.5 font-medium">Rule</th>
              <th className="py-1.5 text-right font-medium">Points</th>
              <th className="py-1.5 pl-3 font-medium">Why</th>
            </tr>
          </thead>
          <tbody>
            {product.score_breakdown.map((b) => (
              <tr key={b.rule} className="border-b border-slate-100 align-top">
                <td className="py-1.5 pr-2 font-medium text-slate-800">{b.rule}</td>
                <td className="py-1.5 text-right tabular-nums">{b.points} / {b.max_points}</td>
                <td className="py-1.5 pl-3 text-slate-600">{b.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <Heading>Other products</Heading>
        <ul className="space-y-1 text-[13px] text-slate-700">
          {others.map((p) => (
            <li key={p.code}>
              <span className="font-medium">{p.name}</span>:{' '}
              {p.eligible ? `score ${p.score}` : <span className="text-red-700">{p.ineligible_reason}</span>}
            </li>
          ))}
        </ul>
      </section>

      <Assumptions notes={[product._note, 'Eligibility is a hard filter taken from the product configuration, not from the UI.']} />
    </>
  )
}

export function DecisionWhy({ quote }: { quote: Quote }) {
  const { medical, financial } = quote.underwriting
  return (
    <>
      <section>
        <Heading>Final decision</Heading>
        <div className="flex items-center gap-2">
          <DecisionBadge decision={quote.decision} />
          <span className="text-[13px] text-slate-600">The most severe of product eligibility, medical and financial outcomes wins.</span>
        </div>
      </section>

      <section>
        <Heading>Rules that fired</Heading>
        <ul className="space-y-2">
          {quote.reasons.map((r, i) => (
            <li key={i} className="flex items-start gap-2 text-[13px]">
              <DecisionBadge decision={r.decision} size="sm" />
              <span><span className="font-medium text-slate-800">{r.source}:</span> <span className="text-slate-700">{r.message}</span></span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <Heading>Financial checks: threshold vs actual</Heading>
        <div className="space-y-2.5">
          {financial.checks.map((c) => (
            <div key={c.check} className="rounded-lg border border-slate-200 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-900">{c.check}</span>
                <DecisionBadge decision={c.decision} size="sm" />
              </div>
              <dl className="mt-1.5 grid grid-cols-[5rem_1fr] gap-x-2 gap-y-0.5 text-slate-600">
                <dt>Actual</dt><dd className="font-medium tabular-nums text-slate-900">{String(c.actual)}</dd>
                <dt>Threshold</dt><dd>{c.threshold}</dd>
                {c.detail && (<><dt>Working</dt><dd>{c.detail}</dd></>)}
              </dl>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Max HLV {formatINR(financial.hlv.max_hlv)} = annual income × {financial.hlv.multiplier} (age band multiplier).
        </p>
      </section>

      <section>
        <Heading>Medical: EMR {medical.emr_total}</Heading>
        {medical.items.length === 0 ? (
          <p className="text-[13px] text-slate-600">No pre-existing conditions declared.</p>
        ) : (
          <ul className="space-y-1 text-[13px] text-slate-700">
            {medical.items.map((m) => (
              <li key={m.code} className="flex justify-between gap-3">
                <span>{m.name} <span className="text-slate-400">· {m.system}</span></span>
                <span className="tabular-nums">{m.decision_hint ? <b className="text-red-700">{m.decision_hint}</b> : `+${m.emr_points}`}</span>
              </li>
            ))}
          </ul>
        )}
        {medical.loading_pct > 0 && <p className="mt-1.5 text-[13px] text-slate-700">Premium loading applied: {medical.loading_pct}%.</p>}
      </section>

      <Assumptions notes={[...quote.assumptions]} />
    </>
  )
}
