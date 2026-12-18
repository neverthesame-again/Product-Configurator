import * as React from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { CHART_COLORS } from '@/lib/designTokens'
import { AssociatedPoliciesCards } from '@/components/AssociatedPoliciesCards'
import type {
  AssociatedPolicy,
  BancsCustomerInfo,
  PolicyMultiplicitySummary,
  RiskAssessmentData,
} from '../types/underwriting'
import { statusColorClasses } from '../utils/format'

interface Props {
  risk: RiskAssessmentData | null
  associatedPolicies?: AssociatedPolicy[]
  bancsCustomer?: BancsCustomerInfo | null
  policyMultiplicity?: PolicyMultiplicitySummary | null
}

const TIER_STYLES: Record<string, string> = {
  LOW: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  MODERATE: 'bg-sky-50 text-sky-800 border-sky-200',
  HIGH: 'bg-amber-50 text-amber-900 border-amber-200',
  CRITICAL: 'bg-red-50 text-red-800 border-red-200',
}

export function RiskAssessmentDashboard({
  risk,
  associatedPolicies = [],
  bancsCustomer = null,
  policyMultiplicity = null,
}: Props) {
  if (!risk) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
          Complete Income Tax Records and the Detailed Questionnaire to trigger the autonomous <strong>RiskAssessmentAgent</strong>.
        </div>
        {associatedPolicies.length > 0 && (
          <AssociatedPoliciesCards
            policies={associatedPolicies}
            bancsCustomer={bancsCustomer}
            multiplicity={policyMultiplicity}
            variant="risk"
          />
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-10 items-center justify-center rounded-lg bg-navy-900 text-white">
              <ShieldCheck className="size-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-navy-900">Agentic Risk Assessment Dashboard</h2>
              <p className="text-xs text-slate-500">
                Deterministic Rule Engine <span className="font-mono">{risk.rule_version}</span> · Narrative strictly separated from rules
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className={cn('rounded-full border px-2.5 py-1 text-xs font-semibold', TIER_STYLES[risk.overall_risk_tier])}>
              Risk Tier: {risk.overall_risk_tier}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-navy-900">
              Score {risk.risk_score}/100
            </span>
          </div>
        </div>

        {/* Evidence-backed narrative */}
        <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
          {risk.explanation_narrative}
        </p>

        {/* Dimension Strength Chart */}
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Risk Dimension Strength (Higher = Lower Risk)
          </h3>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={risk.indicators} layout="vertical" margin={{ top: 4, right: 20, left: 20, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.gridStroke} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: CHART_COLORS.axisText }} />
                <YAxis type="category" dataKey="dimension" width={135} tick={{ fontSize: 11, fill: CHART_COLORS.axisText }} />
                <Tooltip />
                <Bar dataKey="score" radius={[0, 4, 4, 0]}>
                  {risk.indicators.map((entry) => (
                    <Cell
                      key={entry.dimension}
                      fill={
                        entry.score >= 80
                          ? CHART_COLORS.scoreHigh
                          : entry.score >= 60
                            ? CHART_COLORS.scoreMedium
                            : CHART_COLORS.scoreLow
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Deterministic Rule Evaluations Table */}
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Deterministic Rule Evaluations
          </h3>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-semibold">Rule</th>
                  <th className="px-3 py-2 font-semibold">Dimension</th>
                  <th className="px-3 py-2 font-semibold">Observed</th>
                  <th className="px-3 py-2 font-semibold">Threshold</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {risk.rule_evaluations.map((r) => {
                  const colors = statusColorClasses(r.status)
                  return (
                    <tr key={r.rule_id}>
                      <td className="px-3 py-2 font-medium text-navy-900">
                        {r.name} <span className="font-mono text-[11px] text-slate-400">({r.rule_id})</span>
                      </td>
                      <td className="px-3 py-2 text-slate-600">{r.dimension}</td>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-800">{r.observed}</td>
                      <td className="px-3 py-2 font-mono text-slate-500">{r.threshold}</td>
                      <td className="px-3 py-2">
                        <span className={cn('rounded-full border px-2 py-0.5 text-[11px] font-semibold', colors.badge)}>
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Inconsistencies & Missing Evidence */}
        {(risk.inconsistencies.length > 0 || risk.missing_evidence.length > 0) && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                <AlertTriangle className="size-3.5 text-amber-600" />
                Cross-Source Inconsistencies ({risk.inconsistencies.length})
              </h4>
              {risk.inconsistencies.length === 0 ? (
                <p className="mt-1.5 text-xs text-slate-600">None detected.</p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs text-amber-950">
                  {risk.inconsistencies.map((inc, idx) => (
                    <li key={idx}>
                      <strong>{inc.type}:</strong> {inc.description}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-red-200 bg-red-50/60 p-3.5">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-red-900">
                <ShieldAlert className="size-3.5 text-red-600" />
                Missing Evidence ({risk.missing_evidence.length})
              </h4>
              {risk.missing_evidence.length === 0 ? (
                <p className="mt-1.5 flex items-center gap-1 text-xs text-emerald-700">
                  <CheckCircle2 className="size-3.5" /> All required evidence present.
                </p>
              ) : (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-red-900">
                  {risk.missing_evidence.map((m, idx) => (
                    <li key={idx}>{m}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
          {risk.evidence_references.map((ref) => (
            <span key={ref} className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
              {ref}
            </span>
          ))}
        </div>
      </section>

      <AssociatedPoliciesCards
        policies={associatedPolicies}
        bancsCustomer={bancsCustomer}
        multiplicity={policyMultiplicity}
        variant="risk"
      />
    </div>
  )
}
