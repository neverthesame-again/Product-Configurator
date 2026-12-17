import { ArrowRight, CircleHelp, FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/page'
import { cn } from '@/lib/utils'
import type { Quote } from '@/types/illustration'
import { formatINR, formatINR2, modeLabel, pptLabel } from '../format'
import { DecisionBadge } from './DecisionBadge'

interface Props {
  quote: Quote
  busy: boolean
  onProceed: () => void
  onWhy: () => void
  onApplySuggested: (sa: number) => void
  onEdit: () => void
}

function Row({ label, value, tone, strong, hint }: { label: React.ReactNode; value: React.ReactNode; tone?: 'minus' | 'plus'; strong?: boolean; hint?: string }) {
  return (
    <tr className={cn('border-b border-slate-100 last:border-b-0', strong && 'bg-slate-50 font-semibold')}>
      <td className="px-3 py-2 text-slate-700">
        {label}
        {hint && <span className="block text-xs font-normal text-slate-500">{hint}</span>}
      </td>
      <td className={cn('px-3 py-2 text-right tabular-nums', tone === 'minus' && 'text-emerald-700', tone === 'plus' && 'text-amber-700')}>{value}</td>
    </tr>
  )
}

export function QuotationCard({ quote, busy, onProceed, onWhy, onApplySuggested, onEdit }: Props) {
  const p = quote.premium
  const i = quote.inputs

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Quote {quote.quote_id}</p>
          <h3 className="text-base font-semibold text-navy-900">{quote.product.name}</h3>
          <p className="text-xs text-slate-500">{quote.product.insurer} · UIN {quote.product.uin}</p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <DecisionBadge decision={quote.decision} />
          <button type="button" onClick={onWhy} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline">
            <CircleHelp className="size-3.5" aria-hidden /> Why this?
          </button>
        </div>
      </div>

      {quote.decision === 'COUNTER_OFFER' && quote.suggested_sum_assured && (
        <Notice
          tone="warning"
          title={`Counter-offer: reduce the sum assured to ${formatINR(quote.suggested_sum_assured)}`}
          action={
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onApplySuggested(quote.suggested_sum_assured!)}>
              Apply {formatINR(quote.suggested_sum_assured)} and re-quote
            </Button>
          }
        >
          Your requested {formatINR(i.sum_assured)} is above what the financial checks support.
        </Notice>
      )}
      {quote.decision === 'DECLINE' && (
        <Notice tone="error" title="This case cannot proceed">
          The underwriting decision is Decline, so no premium is quoted. Review the reasons below or edit the details.
        </Notice>
      )}
      {(quote.decision === 'MANUAL_REVIEW') && (
        <Notice tone="warning" title="Manual underwriting review required">A human underwriter will review this case once the documents are in.</Notice>
      )}

      <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-4">
        {[
          ['Sum assured', formatINR(i.sum_assured)],
          ['Policy term', `${i.policy_term} years`],
          ['Premium payment', pptLabel(i.ppt)],
          ['Mode', modeLabel(i.mode)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-slate-500">{k}</dt>
            <dd className="text-sm font-semibold text-slate-900">{v}</dd>
          </div>
        ))}
      </dl>

      {p ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <caption className="sr-only">Premium breakdown</caption>
              <tbody>
                <Row label="Base premium" hint={`₹${p.rate_per_1000_sa} per ₹1,000 SA · age band ${p.age_band}`} value={formatINR2(p.base_premium)} />
                {p.rebate_pct > 0 && <Row label={`High sum-assured rebate (${p.rebate_pct}%)`} value={`− ${formatINR2(p.rebate_amount)}`} tone="minus" />}
                {p.ppt_adjustment !== 0 && <Row label="Premium payment term adjustment" value={`${p.ppt_adjustment > 0 ? '+' : '−'} ${formatINR2(Math.abs(p.ppt_adjustment))}`} tone={p.ppt_adjustment > 0 ? 'plus' : 'minus'} />}
                {p.medical_loading_pct > 0 && <Row label={`Medical loading (${p.medical_loading_pct}%)`} value={`+ ${formatINR2(p.medical_loading_amount)}`} tone="plus" />}
                <Row label={p.single_premium ? 'Single premium' : 'Annual premium (before modal loading and GST)'} value={formatINR2(p.net_annual_premium)} strong />
                {p.modal_loading_pct > 0 && <Row label={`Modal loading (${p.modal_loading_pct}%, ${modeLabel(p.mode).toLowerCase()})`} value={`+ ${formatINR2(p.modal_loading_amount)} a year`} tone="plus" />}
                <Row label={`${modeLabel(p.mode)} instalment before GST`} value={formatINR2(p.instalment_pre_gst)} />
                <Row label={`GST (${p.gst_pct.toFixed(0)}%)`} value={`+ ${formatINR2(p.gst_amount)}`} tone="plus" />
                <Row label={`Premium per ${modeLabel(p.mode).toLowerCase()} instalment`} value={formatINR2(p.total_instalment)} strong />
              </tbody>
            </table>
          </div>

          <div className="grid content-start gap-2 sm:grid-cols-2 lg:w-52 lg:grid-cols-1">
            {Object.entries(p.modes).map(([mode, m]) => (
              <div key={mode} className={cn('rounded-lg border p-3', mode === p.mode ? 'border-navy-700 bg-navy-50' : 'border-slate-200 bg-white')}>
                <p className="text-xs text-slate-500">{modeLabel(mode)}</p>
                <p className="text-lg font-semibold tabular-nums text-navy-900">{formatINR(m.total_instalment)}</p>
                <p className="text-xs text-slate-500">incl. GST{m.instalments_per_year > 1 ? ` · ${m.instalments_per_year} a year` : ''}</p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">No premium is quoted for a declined case.</p>
      )}
      {p && <p className="text-xs text-slate-500">{p.rate_label}.</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <section aria-label="Decision reasons">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Reasons</h4>
          <ul className="space-y-1.5 text-[13px] text-slate-700">
            {quote.reasons.map((r, idx) => (
              <li key={idx} className="flex gap-2">
                <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', r.decision === 'STP_ACCEPT' ? 'bg-emerald-500' : r.decision === 'DECLINE' ? 'bg-red-500' : 'bg-amber-500')} aria-hidden />
                <span>{r.message}</span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-label="Required documents">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Required documents</h4>
          {quote.documents.length === 0 ? (
            <p className="text-[13px] text-slate-500">None. The case is declined.</p>
          ) : (
            <ul className="space-y-1.5 text-[13px] text-slate-700">
              {quote.documents.map((d) => (
                <li key={d} className="flex gap-2"><FileText className="mt-0.5 size-3.5 shrink-0 text-slate-400" aria-hidden />{d}</li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {quote.narrative && (
        <p className="rounded-md border border-blue-100 bg-blue-50 px-3 py-2 text-[13px] text-blue-950">
          <span className="font-semibold">AI narrative (explanation only): </span>{quote.narrative}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="max-w-md text-xs text-slate-500">{quote.disclaimer}</p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onEdit}>Edit details</Button>
          <Button onClick={onProceed} disabled={!quote.can_proceed || busy} title={quote.can_proceed ? undefined : 'A declined case cannot proceed'}>
            Proceed <ArrowRight />
          </Button>
        </div>
      </div>
    </div>
  )
}
