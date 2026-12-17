import * as React from 'react'
import { Calculator, ChevronDown, ChevronUp, Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { FinancialIndicatorsPayload } from '../types/underwriting'

interface Props {
  indicators: FinancialIndicatorsPayload | null
}

const STATUS_BADGE: Record<string, string> = {
  OPTIMAL: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  MODERATE: 'bg-blue-50 text-blue-700 border-blue-200',
  ELEVATED: 'bg-amber-50 text-amber-800 border-amber-200',
  ALERT: 'bg-red-50 text-red-700 border-red-200',
}

export function UnderwritingIndicators({ indicators }: Props) {
  const [expandedKey, setExpandedKey] = React.useState<string | null>(null)

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Calculator className="size-4 text-blue-600" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Underwriting Indicators
          </h3>
        </div>
        {indicators && (
          <span className="font-mono text-[10px] font-semibold text-slate-500">
            {indicators.rule_version}
          </span>
        )}
      </div>

      {!indicators || indicators.metrics.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
          Deterministic indicators (Verified Income, 3-Year CAGR, Indicative HLV, HLV Utilisation, PIR) appear once <strong>FinancialAnalysisAgent</strong> finishes.
        </p>
      ) : (
        <div className="space-y-2">
          {indicators.metrics.map((m) => {
            const isOpen = expandedKey === m.key
            return (
              <div key={m.key} className="rounded-lg border border-slate-200 bg-slate-50/40">
                <button
                  type="button"
                  onClick={() => setExpandedKey(isOpen ? null : m.key)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-slate-700">{m.label}</p>
                    <p className="font-mono text-sm font-bold text-navy-950">{m.formatted_value}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className={cn('rounded border px-1.5 py-0.5 text-[10px] font-semibold', STATUS_BADGE[m.status] ?? STATUS_BADGE.MODERATE)}>
                      {m.status}
                    </span>
                    {isOpen ? <ChevronUp className="size-3.5 text-slate-400" /> : <ChevronDown className="size-3.5 text-slate-400" />}
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-slate-200 bg-white px-3 py-2.5 text-[11px] text-slate-600 space-y-1.5">
                    <div>
                      <span className="font-semibold text-slate-800">Formula: </span>
                      <span className="font-mono text-[10px] text-navy-800">{m.formula}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-800">Inputs: </span>
                      <code className="break-all rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px]">
                        {JSON.stringify(m.inputs)}
                      </code>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                      <span>Calculated: {m.calculation_date}</span>
                      <span>Rule Version: {m.rule_version}</span>
                    </div>
                  </div>
                )}
              </div>
            )
          })}

          {indicators.flags.length > 0 && (
            <div className="mt-2 space-y-1.5">
              {indicators.flags.map((f) => (
                <div key={f.code} className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900">
                  <span className="font-semibold">{f.code}:</span> {f.message}
                </div>
              ))}
            </div>
          )}

          <p className="mt-2 flex items-start gap-1.5 rounded-md bg-slate-100 px-2.5 py-2 text-[11px] text-slate-600">
            <Info className="mt-0.5 size-3.5 shrink-0 text-slate-500" />
            <span>
              Indicative underwriting metrics computed via deterministic Python rules ({indicators.rule_version}). Not a final underwriting decision.
            </span>
          </p>
        </div>
      )}
    </section>
  )
}
