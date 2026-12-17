import * as React from 'react'
import { CheckCircle2, Lock, ShieldCheck, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { ConsentRecord, ConsentType, CustomerProfile } from '../types/underwriting'
import { formatTimestamp, statusColorClasses } from '../utils/format'

interface Props {
  customer: CustomerProfile
  consents: ConsentRecord[]
  busy: boolean
  onGrantConsent: (consentType: ConsentType, scope: string, purpose: string) => void
  onRevokeConsent: (consentId: string) => void
}

const CONSENT_CATALOG: Array<{ type: ConsentType; title: string; scope: string; purpose: string }> = [
  {
    type: 'UNDERWRITING_PROCESSING',
    title: 'Underwriting Data Processing',
    scope: 'Life Insurance Underwriting & Risk Evaluation',
    purpose: 'Evaluate proposal eligibility and compile an advisory report for human underwriter review',
  },
  {
    type: 'ABHA_MEDICAL',
    title: 'ABHA / ABDM Medical Records Access',
    scope: 'ABHA/ABDM Preventive & Clinical Health Records (Last 5 Years)',
    purpose: 'Consent-gated retrieval of clinical summaries from linked HIPs',
  },
  {
    type: 'ITR_ACCESS',
    title: 'Income Tax Department (ITR) Access',
    scope: 'Income Tax Department ITR-1/2/3 Returns (3 Assessment Years)',
    purpose: 'Verify multi-year income, HLV capacity, and premium-to-income affordability',
  },
]

export function ConsentManagementPanel({ customer, consents, busy, onGrantConsent, onRevokeConsent }: Props) {
  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-navy-900 text-white">
              <ShieldCheck className="size-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-navy-950">Basic Details &amp; Consent Governance</h2>
              <p className="text-xs text-slate-500">
                Explicit, auditable customer consent is mandatory before any ABHA or Income Tax retrieval
              </p>
            </div>
          </div>
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
            Identity: {customer.status}
          </span>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            ['Applicant Name', customer.full_name],
            ['Age / Gender', `${customer.age} yrs · ${customer.gender}`],
            ['Masked Aadhaar', customer.masked_aadhaar],
            ['Masked PAN', customer.masked_pan],
            ['ABHA Address', customer.abha_address],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{k}</dt>
              <dd className="mt-0.5 text-xs font-semibold text-navy-950">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-navy-950">Verifiable Consent Ledger</h3>
            <p className="text-xs text-slate-500">
              Revoking a consent immediately blocks downstream agents and records an immutable audit event.
            </p>
          </div>
          <Lock className="size-4 text-slate-400" />
        </div>

        <div className="space-y-3">
          {CONSENT_CATALOG.map((item) => {
            const latest = consents.find((c) => c.consent_type === item.type)
            const active = latest?.is_active ?? false
            const colors = statusColorClasses(latest?.status ?? 'PENDING')

            return (
              <div
                key={item.type}
                className={cn(
                  'rounded-lg border p-3.5',
                  active ? 'border-emerald-200 bg-emerald-50/40' : 'border-amber-200 bg-amber-50/40',
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {active ? (
                        <CheckCircle2 className="size-4 text-emerald-600" />
                      ) : (
                        <XCircle className="size-4 text-amber-600" />
                      )}
                      <h4 className="text-sm font-semibold text-navy-950">{item.title}</h4>
                      <span className={cn('rounded border px-1.5 py-0.5 text-[10px] font-semibold', colors.badge)}>
                        {latest ? latest.status : 'MISSING'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      <strong>Scope:</strong> {latest?.scope ?? item.scope}
                    </p>
                    <p className="text-xs text-slate-500">
                      <strong>Purpose:</strong> {latest?.purpose ?? item.purpose}
                    </p>
                    {latest && (
                      <p className="mt-1.5 font-mono text-[10px] text-slate-500">
                        Artifact: {latest.artifact_hash.slice(0, 18)}… · Granted: {formatTimestamp(latest.granted_at)}
                        {latest.expires_at ? ` · Expires: ${latest.expires_at.slice(0, 10)}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {active && latest ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        className="border-red-200 text-xs text-red-700 hover:bg-red-50"
                        onClick={() => onRevokeConsent(latest.id)}
                      >
                        Revoke Consent
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        disabled={busy}
                        className="bg-navy-900 text-xs text-white hover:bg-navy-800"
                        onClick={() => onGrantConsent(item.type, item.scope, item.purpose)}
                      >
                        Grant Consent
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
