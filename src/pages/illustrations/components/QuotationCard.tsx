import * as React from 'react'
import { ArrowRight, Calculator, FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/page'
import { cn } from '@/lib/utils'
import type { Quote } from '@/types/illustration'
import { formatINR, formatINR2, modeLabel, pptLabel } from '../format'

interface Props {
  quote: Quote
  busy: boolean
  onProceed: () => void
  onWhy?: () => void
  onApplySuggested: (sa: number) => void
  onEdit: () => void
}

function CalcStep({
  step,
  label,
  formula,
  value,
  tone,
  strong,
}: {
  step: string
  label: string
  formula: string
  value: string
  tone?: 'minus' | 'plus'
  strong?: boolean
}) {
  return (
    <tr className={cn('border-b border-slate-100 last:border-b-0', strong && 'bg-navy-50/60 font-semibold')}>
      <td className="w-10 px-3 py-2.5 align-top">
        <span
          className={cn(
            'inline-flex size-5 items-center justify-center rounded-full text-[11px] font-bold',
            strong ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-600',
          )}
        >
          {step}
        </span>
      </td>
      <td className="px-2 py-2.5 text-slate-800">
        <span className="block">{label}</span>
        <code className="mt-0.5 block font-mono text-[11.5px] font-normal text-slate-500">{formula}</code>
      </td>
      <td
        className={cn(
          'whitespace-nowrap px-3 py-2.5 text-right tabular-nums',
          tone === 'minus' && 'text-emerald-700',
          tone === 'plus' && 'text-amber-700',
          strong && 'text-navy-900',
        )}
      >
        {value}
      </td>
    </tr>
  )
}

export function QuotationCard({ quote, busy, onProceed, onApplySuggested, onEdit }: Props) {
  const [proposalConsent, setProposalConsent] = React.useState(false)
  const p = quote.premium
  const i = quote.inputs
  const fin = quote.underwriting.financial
  const med = quote.underwriting.medical
  const saUnits = i.sum_assured / 1000
  const afterRebate = p ? p.base_premium - p.rebate_amount : 0
  const afterPpt = p ? afterRebate + p.ppt_adjustment : 0
  const gstLabel = (pct: number) => (Number.isInteger(pct) ? `${pct}%` : `${pct}%`)
  const hasLowerRenewalGst = p?.renewal_gst_pct != null && p.renewal_gst_pct !== p.gst_pct
  const totalOverPpt = p
    ? p.single_premium
      ? p.total_instalment
      : hasLowerRenewalGst && p.renewal_annual_premium_with_gst
        ? p.annual_premium_with_gst + p.renewal_annual_premium_with_gst * Math.max(0, i.ppt_years - 1)
        : p.annual_premium_with_gst * i.ppt_years
    : 0

  let stepNum = 0
  const nextStep = () => String(++stepNum)

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Reference {quote.quote_id}</p>
          <h3 className="text-base font-semibold text-navy-900">{quote.product.name}</h3>
          <p className="text-xs text-slate-500">{quote.product.insurer} · UIN {quote.product.uin}</p>
        </div>
      </div>

      {quote.decision === 'COUNTER_OFFER' && quote.suggested_sum_assured && (
        <Notice
          tone="warning"
          title={`Counter-offer: reduce the sum assured to ${formatINR(quote.suggested_sum_assured)}`}
          action={
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onApplySuggested(quote.suggested_sum_assured!)}>
              Apply {formatINR(quote.suggested_sum_assured)} and recalculate
            </Button>
          }
        >
          Your requested {formatINR(i.sum_assured)} is above what the financial checks support.
        </Notice>
      )}
      {quote.decision === 'DECLINE' && (
        <Notice tone="error" title="This case cannot proceed">
          The underwriting decision is Decline, so no premium is calculated. Review the reasons below or edit the details.
        </Notice>
      )}
      {quote.decision === 'MANUAL_REVIEW' && (
        <Notice tone="warning" title="Manual underwriting review required">A human underwriter will review this case once the documents are in.</Notice>
      )}

      <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-4">
        {[
          ['Sum assured', formatINR(i.sum_assured)],
          ['Policy term', `${i.policy_term} years`],
          ['Premium payment', `${pptLabel(i.ppt)} (${i.ppt_years} yr${i.ppt_years === 1 ? '' : 's'})`],
          ['Payment mode', modeLabel(i.mode)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-slate-500">{k}</dt>
            <dd className="text-sm font-semibold text-slate-900">{v}</dd>
          </div>
        ))}
      </dl>

      {p ? (
        <div className="space-y-4">
          {/* Step-by-Step Premium Calculation Table + Payable Summary */}
          <div className="grid gap-4 lg:grid-cols-[1fr_220px]">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b bg-slate-50 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <Calculator className="size-4 text-navy-700" aria-hidden />
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-navy-900">
                    Step-by-Step Premium Calculation
                  </h4>
                </div>
                <span className="text-[11px] text-slate-500">
                  Age band {p.age_band} · {i.smoker ? 'Smoker' : 'Non-smoker'}
                </span>
              </div>
              <table className="w-full text-sm">
                <caption className="sr-only">Step-by-step premium calculations</caption>
                <tbody>
                  <CalcStep
                    step={nextStep()}
                    label="Base Annual Premium"
                    formula={`(${formatINR(i.sum_assured)} ÷ 1,000) × ₹${p.rate_per_1000_sa} = ${saUnits.toLocaleString('en-IN')} × ₹${p.rate_per_1000_sa}`}
                    value={formatINR2(p.base_premium)}
                  />
                  {p.rebate_pct > 0 && (
                    <CalcStep
                      step={nextStep()}
                      label={`High Sum-Assured Rebate (${p.rebate_pct}%)`}
                      formula={`− ${p.rebate_pct}% × ${formatINR2(p.base_premium)}`}
                      value={`− ${formatINR2(p.rebate_amount)}`}
                      tone="minus"
                    />
                  )}
                  {p.ppt_adjustment !== 0 && (
                    <CalcStep
                      step={nextStep()}
                      label={p.single_premium ? 'Single Premium Term Factor' : `Payment Term Adjustment (${pptLabel(i.ppt)})`}
                      formula={`${formatINR2(afterRebate)} × ${p.ppt_factor.toFixed(2)} factor → ${formatINR2(afterPpt)}`}
                      value={`${p.ppt_adjustment > 0 ? '+' : '−'} ${formatINR2(Math.abs(p.ppt_adjustment))}`}
                      tone={p.ppt_adjustment > 0 ? 'plus' : 'minus'}
                    />
                  )}
                  {p.medical_loading_pct > 0 && (
                    <CalcStep
                      step={nextStep()}
                      label={`Medical Extra Loading (+${p.medical_loading_pct}%)`}
                      formula={`EMR ${med.emr_total} pts → +${p.medical_loading_pct}% × ${formatINR2(afterPpt)}`}
                      value={`+ ${formatINR2(p.medical_loading_amount)}`}
                      tone="plus"
                    />
                  )}
                  <CalcStep
                    step={nextStep()}
                    label={p.single_premium ? 'Net Single Premium (Pre-GST)' : 'Net Annual Premium (Pre-GST)'}
                    formula="Base − Rebate + PPT Adjustment + Medical Loading"
                    value={formatINR2(p.net_annual_premium)}
                    strong
                  />
                  {p.modal_loading_pct > 0 && (
                    <CalcStep
                      step={nextStep()}
                      label={`Modal Loading (${p.modal_loading_pct}% for ${modeLabel(p.mode)})`}
                      formula={`${formatINR2(p.net_annual_premium)} × ${p.modal_loading_pct}%`}
                      value={`+ ${formatINR2(p.modal_loading_amount)} / yr`}
                      tone="plus"
                    />
                  )}
                  <CalcStep
                    step={nextStep()}
                    label={`${modeLabel(p.mode)} Instalment (Before GST)`}
                    formula={
                      p.instalments_per_year > 1
                        ? `(${formatINR2(p.net_annual_premium)} + ${formatINR2(p.modal_loading_amount)}) ÷ ${p.instalments_per_year} instalments`
                        : `${formatINR2(p.net_annual_premium)} ÷ 1 instalment`
                    }
                    value={formatINR2(p.instalment_pre_gst)}
                  />
                  <CalcStep
                    step={nextStep()}
                    label={`Goods & Services Tax (GST @ ${gstLabel(p.gst_pct)}${hasLowerRenewalGst ? ' Yr 1' : ''})`}
                    formula={
                      hasLowerRenewalGst && p.renewal_gst_pct != null && p.renewal_total_instalment != null
                        ? `${formatINR2(p.instalment_pre_gst)} × ${gstLabel(p.gst_pct)} (Yr 2+ renewal GST @ ${gstLabel(p.renewal_gst_pct)} → ${formatINR2(p.renewal_total_instalment)}/instalment)`
                        : `${formatINR2(p.instalment_pre_gst)} × ${gstLabel(p.gst_pct)}`
                    }
                    value={`+ ${formatINR2(p.gst_amount)}`}
                    tone="plus"
                  />
                  <CalcStep
                    step="="
                    label={`Final Payable per ${modeLabel(p.mode)} Instalment`}
                    formula={`${formatINR2(p.instalment_pre_gst)} + ${formatINR2(p.gst_amount)} GST · Total over ${i.ppt_years} yr${i.ppt_years === 1 ? '' : 's'}: ${formatINR(totalOverPpt)}`}
                    value={formatINR2(p.total_instalment)}
                    strong
                  />
                </tbody>
              </table>
            </div>

            {/* Right Mode Comparison Cards */}
            <div className="grid content-start gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
              {Object.entries(p.modes).map(([mode, m]) => (
                <div
                  key={mode}
                  className={cn(
                    'rounded-xl border p-3.5 transition-colors',
                    mode === p.mode
                      ? 'border-navy-800 bg-gradient-to-br from-navy-900 to-navy-800 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-900',
                  )}
                >
                  <p className={cn('text-xs font-medium', mode === p.mode ? 'text-sky-200' : 'text-slate-500')}>
                    {modeLabel(mode)}{mode === p.mode ? ' · Selected' : ''}
                  </p>
                  <p className="mt-0.5 text-xl font-bold tabular-nums">{formatINR(m.total_instalment)}</p>
                  <p className={cn('text-xs', mode === p.mode ? 'text-slate-300' : 'text-slate-500')}>
                    incl. {gstLabel(p.gst_pct)} GST{hasLowerRenewalGst ? ' (Yr 1)' : ''}{m.instalments_per_year > 1 ? ` · ${m.instalments_per_year}×/yr` : ''}
                  </p>
                </div>
              ))}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
                <p className="font-semibold text-slate-700">Total Outlay ({i.ppt_years} yr{i.ppt_years === 1 ? '' : 's'})</p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-navy-900">{formatINR(totalOverPpt)}</p>
                <p className="text-[11px] text-slate-500">All instalments incl. GST</p>
              </div>
            </div>
          </div>

          {/* Underwriting Math Summary Strip */}
          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs sm:grid-cols-3">
            <div>
              <p className="font-semibold uppercase tracking-wide text-slate-500">Human Life Value (HLV)</p>
              <p className="mt-0.5 font-mono text-[12px] text-navy-900">
                {formatINR(fin.hlv.annual_income)} × {fin.hlv.multiplier} = <strong>{formatINR(fin.hlv.max_hlv)}</strong>
              </p>
              <p className="text-[11px] text-slate-500">Requested SA ÷ HLV = {fin.hlv_ratio}×</p>
            </div>
            <div>
              <p className="font-semibold uppercase tracking-wide text-slate-500">Affordability (PIR)</p>
              <p className="mt-0.5 font-mono text-[12px] text-navy-900">
                <strong>{(fin.pir * 100).toFixed(1)}%</strong> of assessed income
              </p>
              <p className="text-[11px] text-slate-500">Optimal ≤ 10% · Acceptable ≤ 15%</p>
            </div>
            <div>
              <p className="font-semibold uppercase tracking-wide text-slate-500">Medical Risk (EMR)</p>
              <p className="mt-0.5 font-mono text-[12px] text-navy-900">
                <strong>{med.emr_total} pts</strong> → +{med.loading_pct}% loading
              </p>
              <p className="text-[11px] text-slate-500">Standard ≤ 50 pts · Rated 51–100 pts</p>
            </div>
          </div>
        </div>
      ) : (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          No premium is calculated for a declined case.
        </p>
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
        <p className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-950">
          <span className="font-semibold">AI narrative (explanation only): </span>{quote.narrative}
        </p>
      )}

      {quote.can_proceed && (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-navy-200 bg-navy-50/50 p-3.5 text-xs text-slate-700 transition-colors hover:bg-navy-50">
          <input
            type="checkbox"
            checked={proposalConsent}
            onChange={(e) => setProposalConsent(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 rounded border-slate-300 accent-navy-800"
          />
          <span className="leading-relaxed">
            <strong className="block text-navy-900">Proceed to Underwriting</strong>
            I hereby give my explicit consent to access and retrieve my medical history through ABHA (ABDM) and my Income Tax Return (ITR) filings for underwriting assessment. I understand that the final premium and policy eligibility are subject to underwriting approval.
          </span>
        </label>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="max-w-md text-xs text-slate-500">{quote.disclaimer}</p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onEdit}>Edit details</Button>
          <Button
            onClick={onProceed}
            disabled={!quote.can_proceed || !proposalConsent || busy}
            title={
              !quote.can_proceed
                ? 'A declined case cannot proceed'
                : !proposalConsent
                  ? 'Please confirm your consent above to proceed to underwriting'
                  : undefined
            }
          >
            Proceed to Underwriting <ArrowRight />
          </Button>
        </div>
      </div>
    </div>
  )
}
