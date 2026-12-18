import { CircleHelp, Star } from 'lucide-react'
import { ProgressIndicator } from '@/components/page'
import { cn } from '@/lib/utils'
import type { ProductOption } from '@/types/illustration'
import { formatINR } from '../format'

interface Props {
  product: ProductOption
  selected: boolean
  confidence: number | null
  reason: string | null
  onSelect: (code: string) => void
  onWhy: () => void
}

/** One product box. Eligibility, scores and limits all come from the API (product config). */
export function ProductCard({ product: p, selected, confidence, reason, onSelect, onWhy }: Props) {
  const disabled = !p.eligible
  const sa = p.sum_assured
  const saText = sa.max === null ? `${formatINR(sa.min)} and above` : `${formatINR(sa.min)} – ${formatINR(sa.max)}`

  return (
    <div
      className={cn('group relative', disabled && 'outline-none')}
      tabIndex={disabled ? 0 : undefined}
      aria-label={disabled ? `${p.name}: ${p.ineligible_reason}` : undefined}
    >
      {p.recommended && (
        <span className="absolute -top-2.5 right-3 z-10 inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-semibold text-white shadow-sm">
          <Star className="size-3 fill-current" aria-hidden /> AI Recommended
        </span>
      )}

      <div
        className={cn(
          'flex h-full flex-col overflow-hidden rounded-xl border bg-white transition-all duration-150',
          selected ? 'border-navy-900 shadow-[0_0_0_2px_var(--color-navy-900)]' : 'border-slate-200/90 shadow-xs hover:border-slate-300',
          disabled && 'border-dashed bg-slate-50',
        )}
      >
        <button
          type="button"
          role="radio"
          aria-checked={selected}
          disabled={disabled}
          onClick={() => onSelect(p.code)}
          className={cn('flex flex-1 flex-col gap-2.5 rounded-xl p-4 text-left', disabled && 'cursor-not-allowed opacity-55 grayscale')}
        >
          <span className="flex items-start justify-between gap-2">
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-snug text-navy-900">{p.name}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{p.insurer} · UIN {p.uin}</span>
            </span>
            <span
              className={cn(
                'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                p.category === 'TERM'
                  ? 'bg-sky-50 text-sky-800'
                  : p.category === 'HEALTH'
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'bg-violet-50 text-violet-800',
              )}
            >
              {p.category === 'TERM' ? 'Term' : p.category === 'HEALTH' ? 'Health' : 'Savings'}
            </span>
          </span>

          <span className="block text-xs text-slate-600">{p.type}</span>
          <span className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <span className="text-slate-500">Entry age</span>
            <span className="text-slate-800">{p.entry_age.min}–{p.entry_age.max} years</span>
            <span className="text-slate-500">Sum assured</span>
            <span className="text-slate-800">{saText}</span>
          </span>
          <ul className="list-disc space-y-0.5 pl-4 text-xs text-slate-600">
            {p.highlights.slice(0, 2).map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>

          {disabled && <span className="text-xs font-medium text-red-700">{p.ineligible_reason}</span>}
        </button>

        {p.recommended && (
          <div className="space-y-1.5 border-t bg-amber-50/60 px-4 py-2.5">
            {reason && <p className="text-xs text-slate-700">{reason}</p>}
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-600">Confidence</span>
              <ProgressIndicator value={confidence ?? 0} label="Recommendation confidence" tone="warning" className="flex-1" />
              <span className="text-xs font-semibold tabular-nums text-slate-800">{confidence ?? 0}%</span>
            </div>
            <button type="button" onClick={onWhy} className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline">
              <CircleHelp className="size-3.5" aria-hidden /> Why this?
            </button>
          </div>
        )}
      </div>

      {disabled && (
        <div
          role="tooltip"
          className="pointer-events-none absolute left-1/2 top-2 z-20 w-max max-w-[16rem] -translate-x-1/2 rounded-md bg-navy-900 px-2.5 py-1.5 text-xs text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
        >
          {p.ineligible_reason}
        </div>
      )}
    </div>
  )
}
