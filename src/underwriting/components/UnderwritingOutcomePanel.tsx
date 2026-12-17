import * as React from 'react'
import { Award, CheckCircle2, FileCheck2, Info, ShieldAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { HumanReviewRecord, RecommendationData, UserRole } from '../types/underwriting'
import { HumanReviewPanel } from './HumanReviewPanel'

interface Props {
  recommendation: RecommendationData | null
  humanReviews: HumanReviewRecord[]
  activeRole: UserRole
  busy: boolean
  onSwitchToUnderwriter: () => void
  onSubmitHumanReview: (payload: {
    decision: 'APPROVE_FOR_ISSUE' | 'REQUEST_ADDITIONAL_INFO' | 'COUNTER_OFFER' | 'DECLINE'
    rationale: string
    conditions: string[]
    counter_offer_sum_assured?: number | null
  }) => void
}

const CATEGORY_META: Record<string, { label: string; style: string }> = {
  ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION: {
    label: 'Eligible for Further Underwriting Consideration',
    style: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  },
  ADDITIONAL_INFORMATION_REQUIRED: {
    label: 'Additional Information Required',
    style: 'border-amber-200 bg-amber-50 text-amber-900',
  },
  REFER_TO_HUMAN_UNDERWRITER: {
    label: 'Refer to Human Underwriter',
    style: 'border-blue-200 bg-blue-50 text-blue-900',
  },
  OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA: {
    label: 'Outside Configured Underwriting Criteria',
    style: 'border-red-200 bg-red-50 text-red-900',
  },
}

export function UnderwritingOutcomePanel({
  recommendation,
  humanReviews,
  activeRole,
  busy,
  onSwitchToUnderwriter,
  onSubmitHumanReview,
}: Props) {
  if (!recommendation) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
        Complete previous underwriting stages to generate the consolidated recommendation from <strong>UnderwritingRecommendationAgent</strong>.
      </div>
    )
  }

  const meta = CATEGORY_META[recommendation.category] ?? {
    label: recommendation.category.replace(/_/g, ' '),
    style: 'border-slate-200 bg-slate-50 text-slate-900',
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-10 items-center justify-center rounded-lg bg-navy-900 text-white">
              <Award className="size-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-navy-950">Underwriting Outcome &amp; Advisory Report</h2>
              <p className="text-xs text-slate-500">
                Consolidated by UnderwritingRecommendationAgent · Confidence {Math.round(recommendation.confidence_score * 100)}%
              </p>
            </div>
          </div>

          <span className={cn('rounded-md border px-3 py-1 text-xs font-bold', meta.style)}>{meta.label}</span>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-slate-700">{recommendation.report_summary}</p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-navy-950">
              <FileCheck2 className="size-3.5 text-emerald-600" /> Supporting Evidence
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
              <CheckCircle2 className="size-3.5 text-blue-600" /> Recommended Next Actions
            </h3>
            <ul className="list-disc space-y-1.5 pl-4 text-xs text-slate-700">
              {recommendation.recommended_actions.map((act, idx) => (
                <li key={idx}>{act}</li>
              ))}
            </ul>
          </div>
        </div>

        {recommendation.unresolved_issues.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <h4 className="mb-1 flex items-center gap-1.5 font-semibold">
              <ShieldAlert className="size-3.5 text-amber-600" /> Unresolved Issues Requiring Review
            </h4>
            <ul className="list-disc space-y-1 pl-4">
              {recommendation.unresolved_issues.map((u, idx) => (
                <li key={idx}>{u}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-3 rounded-lg bg-slate-100 p-3 text-[11px] text-slate-600">
          <div className="flex items-start gap-1.5">
            <Info className="mt-0.5 size-3.5 shrink-0 text-slate-500" />
            <ul className="space-y-0.5">
              {recommendation.uncertainty_notes.map((n, idx) => (
                <li key={idx}>{n}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <HumanReviewPanel
        activeRole={activeRole}
        reviews={humanReviews}
        busy={busy}
        onSwitchToUnderwriter={onSwitchToUnderwriter}
        onSubmitReview={onSubmitHumanReview}
      />
    </div>
  )
}
