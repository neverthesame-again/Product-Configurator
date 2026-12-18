import * as React from 'react'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CheckCircle2, Circle, FileSpreadsheet, TrendingUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import { CHART_COLORS } from '@/lib/designTokens'
import type { ExtractedFinancialYear } from '../types/underwriting'
import { formatINR } from '../utils/format'

interface Props {
  years: ExtractedFinancialYear[]
  completedSteps: number
  totalSteps: number
  overallPercentage: number
  itrProgressPercentage: number
}

const EXTRACTION_FIELDS = [
  { key: 'gross', label: 'Gross total income' },
  { key: 'taxable', label: 'Taxable income' },
  { key: 'sources', label: 'Income sources' },
  { key: 'deductions', label: 'Deductions' },
  { key: 'disclosures', label: 'Financial disclosures' },
  { key: 'trends', label: 'Income trends' },
]

export function FinancialSummaryTable({
  years,
  completedSteps,
  totalSteps,
  overallPercentage,
  itrProgressPercentage,
}: Props) {
  const hasExtracted = years.length > 0
  // Sort newest AY first for table columns (AY 2025-26, AY 2024-25, AY 2023-24)
  const orderedDesc = React.useMemo(
    () => [...years].sort((a, b) => b.assessment_year.localeCompare(a.assessment_year)),
    [years],
  )
  const chartData = React.useMemo(
    () =>
      [...orderedDesc].reverse().map((y) => ({
        ay: y.assessment_year.replace('AY ', ''),
        Gross: y.gross_total_income,
        Taxable: y.taxable_income,
      })),
    [orderedDesc],
  )

  return (
    <div className="space-y-4">
      {/* Card 1: Download & Analysis Progress */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Download &amp; Analysis Progress
          </h3>
          <span className="font-mono text-sm font-bold text-navy-900">{overallPercentage}%</span>
        </div>
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-navy-900 to-sky-600 transition-all duration-500"
            style={{ width: `${overallPercentage}%` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
          <span>{completedSteps} of {totalSteps} journey steps completed</span>
          <span>ITR pipeline: {itrProgressPercentage}%</span>
        </div>
      </section>

      {/* Card 2: Information to be Extracted */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Information to be Extracted
          </h3>
          <span className={cn('text-[11px] font-semibold', hasExtracted ? 'text-emerald-700' : 'text-slate-400')}>
            {hasExtracted ? '6 / 6 Extracted' : 'Pending ITR Parse'}
          </span>
        </div>
        <ul className="grid grid-cols-2 gap-2">
          {EXTRACTION_FIELDS.map((item) => (
            <li
              key={item.key}
              className={cn(
                'flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs',
                hasExtracted
                  ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
                  : 'border-slate-200 bg-slate-50 text-slate-600',
              )}
            >
              {hasExtracted ? (
                <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
              ) : (
                <Circle className="size-3 shrink-0 text-slate-300" />
              )}
              <span className="truncate font-medium">{item.label}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Card 3: Extracted Financial Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <FileSpreadsheet className="size-4 text-navy-700" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Extracted Financial Summary
            </h3>
          </div>
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
            e-Verified ITR
          </span>
        </div>

        {orderedDesc.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
            Click <strong>Start Underwriting</strong> to retrieve ITR returns and extract 3 assessment years (AY 2025–26, AY 2024–25, AY 2023–24).
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                    <th className="pb-2 pr-2 font-semibold">Metric</th>
                    {orderedDesc.map((y) => (
                      <th key={y.assessment_year} className="pb-2 text-right font-semibold text-navy-900">
                        {y.assessment_year}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-2 pr-2 font-medium text-slate-700">Gross Total Income</td>
                    {orderedDesc.map((y) => (
                      <td key={y.assessment_year} className="py-2 text-right font-mono font-semibold text-navy-900">
                        {formatINR(y.gross_total_income)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 pr-2 font-medium text-slate-700">Taxable Income</td>
                    {orderedDesc.map((y) => (
                      <td key={y.assessment_year} className="py-2 text-right font-mono text-slate-700">
                        {formatINR(y.taxable_income)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 pr-2 font-medium text-slate-700">Total Deductions</td>
                    {orderedDesc.map((y) => (
                      <td key={y.assessment_year} className="py-2 text-right font-mono text-slate-600">
                        {formatINR(y.total_deductions)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 pr-2 font-medium text-slate-700">Filing Status</td>
                    {orderedDesc.map((y) => (
                      <td key={y.assessment_year} className="py-2 text-right">
                        <span className="inline-flex rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          {y.filing_status}
                        </span>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            {chartData.length > 0 && (
              <div className="mt-3 border-t border-slate-100 pt-3">
                <div className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  <TrendingUp className="size-3 text-sky-600" />
                  3-Year Income Trajectory
                </div>
                <div className="h-28 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
                      <XAxis dataKey="ay" tick={{ fontSize: 11, fill: CHART_COLORS.axisText }} />
                      <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.axisText }} tickFormatter={(v) => `${Math.round(Number(v) / 100000)}L`} />
                      <Tooltip formatter={(v) => formatINR(Number(v))} />
                      <Bar dataKey="Gross" fill={CHART_COLORS.seriesPrimary} radius={[3, 3, 0, 0]} />
                      <Bar dataKey="Taxable" fill={CHART_COLORS.seriesSecondary} radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}
