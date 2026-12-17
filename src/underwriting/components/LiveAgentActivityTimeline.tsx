import * as React from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  LoaderCircle,
  RefreshCw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { UnderwritingEvent } from '../types/underwriting'
import { formatTimestamp, statusColorClasses } from '../utils/format'

interface Props {
  events: UnderwritingEvent[]
  onInspectExecution: (executionId: string) => void
  onRetryExecution: (executionId: string) => void
}

export function LiveAgentActivityTimeline({ events, onInspectExecution, onRetryExecution }: Props) {
  const [expanded, setExpanded] = React.useState(false)
  const ordered = React.useMemo(() => [...events].reverse(), [events])

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <button
        type="button"
        onClick={() => setExpanded((o) => !o)}
        aria-expanded={expanded}
        className={cn(
          'flex w-full items-center justify-between text-left',
          expanded && 'mb-3 border-b border-slate-100 pb-2.5',
        )}
      >
        <div className="flex items-center gap-2">
          {expanded ? <ChevronDown className="size-4 text-slate-500" /> : <ChevronRight className="size-4 text-slate-500" />}
          <Bot className="size-4 text-blue-600" />
          <div>
            <h3 className="text-sm font-semibold text-navy-950">Live Activity: Agent Progress</h3>
            <p className="text-[11px] text-slate-500">
              {expanded ? 'Click to collapse agent stream' : 'Collapsed by default · Click to inspect real-time agent events'}
            </p>
          </div>
        </div>
        <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-blue-700">
          {events.length} events
        </span>
      </button>

      {!expanded ? null : ordered.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-500">
          Agent execution events will appear here automatically once underwriting starts.
        </p>
      ) : (
        <ol className="max-h-[380px] space-y-2.5 overflow-y-auto pr-1">
          {ordered.map((ev) => {
            const colors = statusColorClasses(ev.status)
            const isError = ev.status === 'FAILED' || ev.event_type === 'AGENT_ERROR'
            const isRetry = ev.event_type === 'AGENT_RETRY'
            const isAction = ev.status === 'REQUIRES_USER_ACTION'
            return (
              <li
                key={ev.sequence_no}
                className={cn(
                  'rounded-lg border p-3 transition-colors',
                  isError
                    ? 'border-red-200 bg-red-50/50'
                    : isAction
                      ? 'border-amber-200 bg-amber-50/50'
                      : isRetry
                        ? 'border-blue-200 bg-blue-50/40'
                        : 'border-slate-200 bg-white',
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5">
                      {ev.status === 'COMPLETED' ? (
                        <CheckCircle2 className="size-4 text-emerald-600" />
                      ) : isError ? (
                        <AlertCircle className="size-4 text-red-600" />
                      ) : isAction ? (
                        <AlertTriangle className="size-4 text-amber-600" />
                      ) : (
                        <LoaderCircle className="size-4 animate-spin text-blue-600" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-navy-950">{ev.task}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                          {ev.agent_name}
                        </span>
                        <span className={cn('rounded border px-1.5 py-0.5 text-[10px] font-semibold', colors.badge)}>
                          {ev.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{ev.message}</p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="font-mono text-[10px] text-slate-400">{formatTimestamp(ev.timestamp)}</span>
                    <span className="font-mono text-[11px] font-semibold text-navy-800">{ev.progress_percentage}%</span>
                  </div>
                </div>

                {ev.execution_id && (
                  <div className="mt-2 flex items-center justify-end gap-2 border-t border-slate-100 pt-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px] text-slate-600 hover:text-navy-900"
                      onClick={() => onInspectExecution(ev.execution_id!)}
                    >
                      <Eye className="size-3" /> Inspect Execution
                    </Button>
                    {isError && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 border-red-300 px-2 text-[11px] text-red-700 hover:bg-red-100"
                        onClick={() => onRetryExecution(ev.execution_id!)}
                      >
                        <RefreshCw className="size-3" /> Retry Agent
                      </Button>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
