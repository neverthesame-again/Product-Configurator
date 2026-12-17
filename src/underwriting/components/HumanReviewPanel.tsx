import * as React from 'react'
import { CheckCircle2, Lock, UserCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { HumanReviewRecord, UserRole } from '../types/underwriting'
import { formatINR, formatTimestamp } from '../utils/format'

interface Props {
  activeRole: UserRole
  reviews: HumanReviewRecord[]
  busy: boolean
  onSwitchToUnderwriter: () => void
  onSubmitReview: (payload: {
    decision: 'APPROVE_FOR_ISSUE' | 'REQUEST_ADDITIONAL_INFO' | 'COUNTER_OFFER' | 'DECLINE'
    rationale: string
    conditions: string[]
    counter_offer_sum_assured?: number | null
  }) => void
}

export function HumanReviewPanel({ activeRole, reviews, busy, onSwitchToUnderwriter, onSubmitReview }: Props) {
  const [decision, setDecision] = React.useState<'APPROVE_FOR_ISSUE' | 'REQUEST_ADDITIONAL_INFO' | 'COUNTER_OFFER' | 'DECLINE'>('APPROVE_FOR_ISSUE')
  const [rationale, setRationale] = React.useState(
    'Verified 3-year synthetic ITR financials (HLV utilisation well within cap), clean ABHA preventive labs, and complete applicant disclosures. Approved for policy issuance.',
  )
  const [counterOfferSA, setCounterOfferSA] = React.useState<string>('')
  const canReview = activeRole === 'underwriter' || activeRole === 'admin'

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (rationale.trim().length < 5) return
    onSubmitReview({
      decision,
      rationale: rationale.trim(),
      conditions: decision === 'COUNTER_OFFER' ? ['Revised Sum Assured per financial review'] : [],
      counter_offer_sum_assured: decision === 'COUNTER_OFFER' && counterOfferSA ? Number(counterOfferSA) : null,
    })
  }

  return (
    <section className="rounded-xl border border-navy-200 bg-navy-50/40 p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-100 pb-3">
        <div className="flex items-center gap-2">
          <UserCheck className="size-5 text-navy-800" />
          <div>
            <h3 className="text-sm font-semibold text-navy-950">Mandatory Human Underwriter Sign-Off</h3>
            <p className="text-xs text-slate-600">
              AI recommendations are strictly advisory. Only an authorized human underwriter can record a final disposition.
            </p>
          </div>
        </div>
        <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-navy-800 ring-1 ring-navy-200">
          Current Role: {activeRole}
        </span>
      </div>

      {reviews.length > 0 && (
        <div className="mt-4 space-y-2">
          {reviews.map((r) => (
            <div key={r.id} className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-bold text-emerald-900">
                  <CheckCircle2 className="size-4 text-emerald-600" />
                  Final Decision Recorded: {r.decision.replace(/_/g, ' ')}
                </span>
                <span className="font-mono text-[11px] text-emerald-800">
                  {r.reviewer_name} ({r.reviewer_role}) · {formatTimestamp(r.decided_at)}
                </span>
              </div>
              <p className="mt-1.5 text-slate-700">{r.rationale}</p>
              {r.counter_offer_sum_assured && (
                <p className="mt-1 font-semibold text-navy-900">
                  Counter-Offer Sum Assured: {formatINR(r.counter_offer_sum_assured)}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {!canReview ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <Lock className="size-4 shrink-0 text-amber-600" />
            <span>
              You are signed in as <strong>Customer</strong>. Switch to the <strong>Human Underwriter</strong> demo role to exercise final sign-off authority.
            </span>
          </div>
          <Button size="sm" onClick={onSwitchToUnderwriter} className="bg-navy-900 text-white hover:bg-navy-800">
            Switch to Underwriter Role
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="hr-decision" className="block text-xs font-semibold text-navy-950">
                Underwriter Disposition
              </label>
              <select
                id="hr-decision"
                value={decision}
                onChange={(e) => setDecision(e.target.value as typeof decision)}
                className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium"
              >
                <option value="APPROVE_FOR_ISSUE">Approve for Policy Issuance</option>
                <option value="REQUEST_ADDITIONAL_INFO">Request Additional Information</option>
                <option value="COUNTER_OFFER">Issue Counter-Offer</option>
                <option value="DECLINE">Decline Proposal</option>
              </select>
            </div>

            {decision === 'COUNTER_OFFER' && (
              <div>
                <label htmlFor="hr-sa" className="block text-xs font-semibold text-navy-950">
                  Counter-Offer Sum Assured (₹)
                </label>
                <input
                  id="hr-sa"
                  type="number"
                  min={100000}
                  value={counterOfferSA}
                  onChange={(e) => setCounterOfferSA(e.target.value)}
                  placeholder="e.g. 15000000"
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs"
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="hr-rationale" className="block text-xs font-semibold text-navy-950">
              Underwriter Rationale (Audited)
            </label>
            <textarea
              id="hr-rationale"
              rows={3}
              required
              minLength={5}
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white p-2.5 text-xs"
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={busy} className="bg-emerald-700 text-white hover:bg-emerald-800">
              {busy ? 'Recording Decision…' : 'Record Authorized Human Decision'}
            </Button>
          </div>
        </form>
      )}
    </section>
  )
}
