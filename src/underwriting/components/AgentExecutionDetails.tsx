import * as React from 'react'
import { Bot, RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { AgentExecutionRecord } from '../types/underwriting'
import { formatTimestamp, statusColorClasses } from '../utils/format'

interface Props {
  execution: AgentExecutionRecord | null
  onClose: () => void
  onRetry: (executionId: string) => void
}

export function AgentExecutionDetails({ execution, onClose, onRetry }: Props) {
  if (!execution) return null
  const colors = statusColorClasses(execution.status)

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-navy-950/50 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="Agent Execution Details">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-navy-900 text-white">
              <Bot className="size-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-navy-900">{execution.agent_name}</h3>
              <p className="font-mono text-xs text-slate-500">{execution.execution_id}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close execution inspector" className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-navy-900">
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div>
              <span className="text-[10px] font-semibold uppercase text-slate-400">Status</span>
              <div className="mt-0.5">
                <span className={cn('rounded border px-2 py-0.5 text-[11px] font-semibold', colors.badge)}>
                  {execution.status} ({execution.progress_percentage}%)
                </span>
              </div>
            </div>
            <div>
              <span className="text-[10px] font-semibold uppercase text-slate-400">Attempt</span>
              <p className="mt-0.5 font-mono font-semibold text-navy-950">
                #{execution.attempt_number} (max retries {execution.max_retries})
              </p>
            </div>
            <div>
              <span className="text-[10px] font-semibold uppercase text-slate-400">Started / Completed</span>
              <p className="mt-0.5 font-mono text-[11px] text-slate-700">
                {formatTimestamp(execution.started_at)} → {formatTimestamp(execution.completed_at)}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-semibold uppercase text-slate-400">Correlation ID</span>
              <p className="mt-0.5 truncate font-mono text-[11px] text-slate-700">{execution.correlation_id}</p>
            </div>
          </div>

          {execution.errors.length > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">
              <p className="font-semibold">Errors</p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                {execution.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h4 className="mb-1.5 font-semibold text-navy-950">Evidence References</h4>
            {execution.evidence_references.length === 0 ? (
              <p className="text-slate-400">None recorded.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {execution.evidence_references.map((ref) => (
                  <span key={ref} className="rounded bg-navy-50 px-2 py-0.5 font-mono text-[10px] text-navy-800">
                    {ref}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <h4 className="mb-1.5 font-semibold text-navy-950">Structured Agent Output</h4>
            <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
              {JSON.stringify(execution.output, null, 2)}
            </pre>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          {execution.status === 'FAILED' && (
            <Button size="sm" variant="destructive" onClick={() => onRetry(execution.execution_id)}>
              <RefreshCw className="size-3.5" /> Retry Execution
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  )
}
