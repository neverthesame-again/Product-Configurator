import * as React from 'react'
import { CheckCircle2, FileCheck2, Mail, Scale, ShieldAlert, ShieldCheck, Sparkles, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { RecommendationData } from '../types/underwriting'
import { formatINR } from '../utils/format'

interface Props {
  recommendation: RecommendationData | null
  productName: string
  requestedSumAssured: number
  annualPremium: number
}

export function UnderwritingOutcomePanel({
  recommendation,
  productName,
  requestedSumAssured,
  annualPremium,
}: Props) {
  const [counterOfferAccepted, setCounterOfferAccepted] = React.useState(false)
  const [proposalConsent, setProposalConsent] = React.useState(false)
  const [proposalSent, setProposalSent] = React.useState(false)

  if (!recommendation) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
        Click <strong>Start Underwriting</strong> to run ABHA Medical, ITR verification, auto-filled questionnaire, and receive your instant automated underwriting decision.
      </div>
    )
  }

  const isDeclined =
    recommendation.decision_status === 'DECLINED' ||
    recommendation.ml_decision === 'AUTO_DEC' ||
    recommendation.category === 'OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA'
  const counterOffer = !isDeclined && recommendation.counter_offer?.required ? recommendation.counter_offer : null
  const approvedSa = isDeclined
    ? 0
    : (recommendation.approved_sum_assured ?? (counterOffer ? counterOffer.offered_sum_assured : requestedSumAssured))
  const approvedPrem = isDeclined
    ? 0
    : (recommendation.approved_annual_premium ?? (counterOffer ? counterOffer.revised_annual_premium : annualPremium))

  return (
    <div className="space-y-4">
      {/* Direct Automated Underwriting Decision Hero (zero manual intervention) */}
      <section
        className={cn(
          'overflow-hidden rounded-xl border bg-white shadow-xs',
          isDeclined ? 'border-rose-200' : 'border-emerald-200',
        )}
      >
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-white',
            isDeclined
              ? 'bg-gradient-to-r from-rose-900 via-rose-800 to-red-700'
              : counterOffer
                ? 'bg-gradient-to-r from-emerald-900 via-teal-800 to-amber-700'
                : 'bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-700',
          )}
        >
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
              {isDeclined ? (
                <ShieldAlert className="size-6 text-rose-100" />
              ) : (
                <ShieldCheck className="size-6 text-emerald-100" />
              )}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold tracking-tight">
                  {isDeclined
                    ? 'Underwriting Declined'
                    : counterOffer
                      ? 'Approved with Counter Offer'
                      : 'Underwriting Approved'}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  <Sparkles className="size-3" /> Automated · No Human Intervention
                </span>
              </div>
              <p className={cn('mt-0.5 text-xs', isDeclined ? 'text-rose-100' : 'text-emerald-100')}>
                {productName} · Instant Straight-Through Decision · Confidence {Math.round(recommendation.confidence_score * 100)}%
              </p>
            </div>
          </div>

          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold shadow-xs',
              isDeclined ? 'text-rose-800' : 'text-emerald-800',
            )}
          >
            {isDeclined ? (
              <XCircle className="size-4 text-rose-600" />
            ) : (
              <CheckCircle2 className="size-4 text-emerald-600" />
            )}
            {isDeclined ? 'DECLINED' : counterOffer ? 'APPROVED (COUNTER OFFER)' : 'APPROVED'}
          </span>
        </div>

        <div className="space-y-4 p-5">
          {/* Coverage & Premium Summary */}
          <dl
            className={cn(
              'grid grid-cols-1 gap-3 rounded-xl border p-4 sm:grid-cols-3',
              isDeclined ? 'border-rose-100 bg-rose-50/50' : 'border-emerald-100 bg-emerald-50/50',
            )}
          >
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Decision Status</dt>
              <dd className={cn('mt-0.5 text-sm font-bold', isDeclined ? 'text-rose-800' : 'text-emerald-800')}>
                {isDeclined
                  ? 'Declined — Outside Risk Criteria'
                  : counterOffer
                    ? 'Approved (Counter Offer)'
                    : 'Approved — Standard Terms'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                {isDeclined ? 'Requested Sum Assured' : 'Approved Sum Assured'}
              </dt>
              <dd className="mt-0.5 text-base font-bold tabular-nums text-navy-950">
                {isDeclined ? formatINR(requestedSumAssured) : formatINR(approvedSa)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                {isDeclined ? 'Approved Coverage' : 'Approved Annual Premium'}
              </dt>
              <dd className="mt-0.5 text-base font-bold tabular-nums text-navy-950">
                {isDeclined ? 'Not Issued' : `${formatINR(approvedPrem)} / yr`}
              </dd>
            </div>
          </dl>

          <p className="text-xs leading-relaxed text-slate-700">{recommendation.report_summary}</p>

          {/* Counter Offer Block (shown clearly when required; declined notice when outside criteria; otherwise confirms no counter offer needed) */}
          {isDeclined ? (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-xs text-rose-900">
              <XCircle className="size-4 shrink-0 text-rose-600" />
              <span>
                <strong>Automated Decline:</strong> This proposal exceeds configured underwriting thresholds (HLV / financial or clinical risk appetite). Reduce requested Sum Assured or update disclosures to re-evaluate automatically.
              </span>
            </div>
          ) : counterOffer ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-amber-950">
                  <Scale className="size-4 text-amber-700" />
                  Counter Offer Details
                </h3>
                {counterOffer.loading_pct > 0 && (
                  <span className="rounded-full bg-amber-200/70 px-2.5 py-0.5 text-[11px] font-semibold text-amber-950">
                    +{counterOffer.loading_pct}% Risk Loading
                  </span>
                )}
              </div>

              <p className="mt-1.5 text-xs text-amber-900">{counterOffer.reason}</p>

              <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg border border-amber-200/80 bg-white p-3 text-xs sm:grid-cols-4">
                <div>
                  <span className="block text-[11px] text-slate-500">Requested Cover</span>
                  <span className="font-semibold text-slate-700 line-through">{formatINR(counterOffer.requested_sum_assured)}</span>
                </div>
                <div>
                  <span className="block text-[11px] text-amber-800 font-medium">Counter-Offer Cover</span>
                  <span className="font-bold text-navy-950">{formatINR(counterOffer.offered_sum_assured)}</span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">Original Premium</span>
                  <span className="font-semibold text-slate-700">{formatINR(counterOffer.original_annual_premium)}/yr</span>
                </div>
                <div>
                  <span className="block text-[11px] text-amber-800 font-medium">Revised Premium</span>
                  <span className="font-bold text-navy-950">{formatINR(counterOffer.revised_annual_premium)}/yr</span>
                </div>
              </div>

              {counterOffer.conditions.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-amber-950">
                  {counterOffer.conditions.map((c, idx) => (
                    <li key={idx}>{c}</li>
                  ))}
                </ul>
              )}

              <div className="mt-3 flex items-center justify-end">
                {counterOfferAccepted ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="size-3.5" /> Counter Offer Accepted — Ready for Policy Issuance
                  </span>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => setCounterOfferAccepted(true)}
                    className="bg-amber-700 text-white hover:bg-amber-800"
                  >
                    Accept Counter Offer &amp; Confirm Approval
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
              <span>
                <strong>Counter Offer:</strong> Not required — approved for the full requested Sum Assured on standard terms.
              </span>
            </div>
          )}

          {/* Supporting Evidence & Next Steps */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-navy-950">
                <FileCheck2 className="size-3.5 text-emerald-600" /> Verified Evidence (ITR &amp; ABHA)
              </h3>
              <ul className="space-y-2 text-xs text-slate-700">
                {recommendation.supporting_evidence.map((ev, idx) => (
                  <li key={idx}>
                    <span className="font-semibold text-navy-900">{ev.source}:</span> {ev.detail}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-navy-950">
                <CheckCircle2 className="size-3.5 text-blue-600" /> Issuance Summary
              </h3>
              <ul className="list-disc space-y-1.5 pl-4 text-xs text-slate-700">
                {recommendation.recommended_actions.map((act, idx) => (
                  <li key={idx}>{act}</li>
                ))}
              </ul>
            </div>
          </div>
          {/* Send Me the Proposal Consent Option (only for Approved / Counter-Offer decisions) */}
          {!isDeclined && (
            <div className="rounded-xl border border-navy-200 bg-navy-50/40 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={proposalConsent}
                    onChange={(e) => {
                      setProposalConsent(e.target.checked)
                      if (!e.target.checked) setProposalSent(false)
                    }}
                    className="mt-0.5 size-4 shrink-0 rounded border-slate-300 accent-navy-800"
                  />
                  <span className="leading-relaxed">
                    <strong className="text-navy-950">Send me the proposal:</strong> I give my consent to send the approved policy proposal and benefit schedule to my registered email and mobile number.
                  </span>
                </label>

                {proposalSent ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="size-3.5" /> Proposal Sent
                  </span>
                ) : (
                  <Button
                    size="sm"
                    disabled={!proposalConsent}
                    onClick={() => setProposalSent(true)}
                    className="shrink-0 bg-navy-900 text-white hover:bg-navy-800"
                  >
                    <Mail className="size-3.5" /> Send Me the Proposal
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
