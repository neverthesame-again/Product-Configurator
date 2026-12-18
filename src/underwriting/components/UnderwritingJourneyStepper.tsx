import * as React from 'react'
import { AlertCircle, AlertTriangle, Check, Circle, LoaderCircle, Lock } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { JourneyStep, StepKey, StepStatus } from '../types/underwriting'
import { statusColorClasses } from '../utils/format'

interface Props {
  steps: JourneyStep[]
  activeStep: StepKey
  consentsValid: boolean
  onSelectStep: (stepKey: StepKey) => void
}

function StepIcon({ status }: { status: StepStatus }) {
  switch (status) {
    case 'COMPLETED':
      return <Check className="size-3.5 stroke-[2.5]" />
    case 'IN_PROGRESS':
      return <LoaderCircle className="size-3.5 animate-spin" />
    case 'FAILED':
      return <AlertCircle className="size-3.5" />
    case 'REQUIRES_USER_ACTION':
      return <AlertTriangle className="size-3.5" />
    default:
      return <Circle className="size-2.5 fill-current" />
  }
}

export function UnderwritingJourneyStepper({ steps, activeStep, consentsValid, onSelectStep }: Props) {
  const stepMap = React.useMemo(() => new Map(steps.map((s) => [s.step_key, s])), [steps])

  function isPermitted(step: JourneyStep): boolean {
    if (step.step_key === 'basic_details_consents') return true
    if (!consentsValid) return false
    if (step.status !== 'NOT_STARTED') return true
    // Allow moving into the step immediately following a completed step
    const prev = steps.find((s) => s.step_order === step.step_order - 1)
    return prev?.status === 'COMPLETED'
  }

  return (
    <aside
      aria-label="Underwriting Journey"
      className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs"
    >
      <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-navy-900">Underwriting Journey</h2>
          <p className="text-xs text-slate-500">6-stage autonomous workflow</p>
        </div>
        <span className="rounded-full bg-navy-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-navy-900">
          {steps.filter((s) => s.status === 'COMPLETED').length}/{steps.length}
        </span>
      </div>

      <ol className="relative space-y-1.5">
        {steps.map((step, idx) => {
          const colors = statusColorClasses(step.status)
          const selected = activeStep === step.step_key
          const permitted = isPermitted(step)
          const isLast = idx === steps.length - 1

          return (
            <li key={step.step_key} className="relative">
              {!isLast && (
                <span
                  aria-hidden
                  className={cn(
                    'absolute left-[19px] top-9 h-[calc(100%-12px)] w-0.5',
                    step.status === 'COMPLETED' ? 'bg-emerald-300' : 'bg-slate-200',
                  )}
                />
              )}
              <button
                type="button"
                disabled={!permitted}
                aria-current={selected ? 'step' : undefined}
                onClick={() => permitted && onSelectStep(step.step_key)}
                className={cn(
                  'group flex w-full items-start gap-3 rounded-lg border px-2.5 py-2.5 text-left transition-colors',
                  selected
                    ? 'border-navy-300 bg-navy-50/80 shadow-xs'
                    : permitted
                      ? 'border-transparent hover:border-slate-200 hover:bg-slate-50'
                      : 'cursor-not-allowed border-transparent opacity-60',
                )}
              >
                <span
                  className={cn(
                    'relative z-10 mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                    permitted ? colors.dot : 'bg-slate-200 text-slate-400',
                  )}
                >
                  {permitted ? <StepIcon status={step.status} /> : <Lock className="size-3" />}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className={cn('truncate text-xs font-semibold', selected ? 'text-navy-900' : 'text-slate-800')}>
                      {step.step_order}. {step.title}
                    </span>
                  </div>

                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold', colors.badge)}>
                      {colors.label}
                    </span>
                    {step.status === 'IN_PROGRESS' && (
                      <span className="font-mono text-xs font-semibold text-sky-700">{step.progress_percentage}%</span>
                    )}
                  </div>

                  {step.error_message && (
                    <p className="mt-1 line-clamp-2 text-[11px] text-red-600">{step.error_message}</p>
                  )}
                </div>
              </button>
            </li>
          )
        })}
      </ol>

      {!consentsValid && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
          Mandatory consent validation is required before accessing medical or financial steps.
        </div>
      )}

      {/* Legend */}
      <div className="mt-4 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-emerald-600" />Completed</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-sky-600" />In Progress</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-slate-300" />Pending</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-amber-500" />User Action</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-red-600" />Failed</span>
        <span className="flex items-center gap-1.5">
          <span className="font-mono text-slate-400">
            {stepMap.get('income_tax_records')?.progress_percentage ?? 0}%
          </span>
          ITR Active
        </span>
      </div>
    </aside>
  )
}
