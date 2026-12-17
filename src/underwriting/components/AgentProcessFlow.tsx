import * as React from 'react'
import { AlertCircle, Check, Circle, LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { StepStatus } from '../types/underwriting'

export interface ProcessStageItem {
  key: string
  label: string
  status: StepStatus
}

interface Props {
  title?: string
  stages: ProcessStageItem[]
}

export function AgentProcessFlow({ title = 'ITR Automated Process Flow', stages }: Props) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {title}
        </h3>
        <span className="text-[11px] font-medium text-slate-500">
          {stages.filter((s) => s.status === 'COMPLETED').length} of {stages.length} stages complete
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
        {stages.map((stage, idx) => {
          const isDone = stage.status === 'COMPLETED'
          const isActive = stage.status === 'IN_PROGRESS'
          const isFailed = stage.status === 'FAILED'
          return (
            <div
              key={stage.key}
              className={cn(
                'relative flex flex-col justify-between rounded-lg border p-2 transition-colors',
                isDone
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : isActive
                    ? 'border-blue-300 bg-blue-50/80 ring-1 ring-blue-200'
                    : isFailed
                      ? 'border-red-200 bg-red-50/70'
                      : 'border-slate-200 bg-slate-50/60',
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  Step {idx + 1}
                </span>
                <span
                  className={cn(
                    'flex size-5 items-center justify-center rounded-full',
                    isDone
                      ? 'bg-emerald-600 text-white'
                      : isActive
                        ? 'bg-blue-600 text-white'
                        : isFailed
                          ? 'bg-red-600 text-white'
                          : 'bg-slate-200 text-slate-500',
                  )}
                >
                  {isDone ? (
                    <Check className="size-3 stroke-[2.5]" />
                  ) : isActive ? (
                    <LoaderCircle className="size-3 animate-spin" />
                  ) : isFailed ? (
                    <AlertCircle className="size-3" />
                  ) : (
                    <Circle className="size-2 fill-current" />
                  )}
                </span>
              </div>
              <p
                className={cn(
                  'mt-2 text-[10.5px] font-semibold leading-tight',
                  isDone ? 'text-emerald-950' : isActive ? 'text-blue-950' : isFailed ? 'text-red-900' : 'text-slate-600',
                )}
              >
                {stage.label}
              </p>
            </div>
          )
        })}
      </div>
    </div>
  )
}
