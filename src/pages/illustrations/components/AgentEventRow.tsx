import * as React from 'react'
import { ChevronDown, ChevronRight, CircleCheck, CornerDownRight, Flag, ListChecks, Sparkles, TriangleAlert, Wrench } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { AgentEvent, AgentEventType } from '@/types/illustration'

const ICON: Record<AgentEventType, { icon: typeof Wrench; cls: string }> = {
  PLAN: { icon: ListChecks, cls: 'text-navy-700' },
  THINKING: { icon: Sparkles, cls: 'text-violet-600' },
  TOOL_CALL: { icon: Wrench, cls: 'text-blue-600' },
  TOOL_RESULT: { icon: CornerDownRight, cls: 'text-slate-500' },
  DECISION: { icon: CircleCheck, cls: 'text-emerald-600' },
  WARNING: { icon: TriangleAlert, cls: 'text-amber-600' },
  DONE: { icon: Flag, cls: 'text-slate-500' },
}

const time = (ts: string) => {
  const d = new Date(ts)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-GB', { hour12: false })
}

/** One trace row. Rows that carry tool input / output are expandable to show the JSON. */
export function AgentEventRow({ event }: { event: AgentEvent }) {
  const [open, setOpen] = React.useState(false)
  const { icon: Icon, cls } = ICON[event.type]
  const hasData = event.data !== null && Object.keys(event.data).length > 0
  const body = (
    <>
      <Icon className={cn('mt-0.5 size-3.5 shrink-0', cls)} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500">{event.agent}</span>
          <span className="shrink-0 text-[11px] tabular-nums text-slate-400">{time(event.ts)}</span>
        </span>
        <span className={cn('block break-words text-[13px]', event.type === 'WARNING' ? 'text-amber-900' : 'text-slate-800')}>
          <span className="mr-1.5 rounded bg-slate-100 px-1 py-px text-[10px] font-medium text-slate-600">{event.type}</span>
          {event.message}
        </span>
      </span>
      {hasData && (open ? <ChevronDown className="mt-0.5 size-3.5 shrink-0 text-slate-400" /> : <ChevronRight className="mt-0.5 size-3.5 shrink-0 text-slate-400" />)}
    </>
  )

  return (
    <li className="border-b border-slate-100 last:border-b-0">
      {hasData ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-slate-50"
        >
          {body}
        </button>
      ) : (
        <div className="flex items-start gap-2 px-3 py-2">{body}</div>
      )}
      {open && hasData && (
        <pre className="mx-3 mb-2 max-h-56 overflow-auto rounded bg-slate-900 p-2 text-[11px] leading-snug text-slate-100">
          {JSON.stringify(event.data, null, 2)}
        </pre>
      )}
    </li>
  )
}
