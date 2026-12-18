import * as React from 'react'
import { Bot, CircleCheck, Circle, LoaderCircle, PanelRightClose, PanelRightOpen, Send, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { AgentEvent, PlanStep } from '@/types/illustration'
import { AgentEventRow } from './AgentEventRow'

type StepStatus = 'pending' | 'running' | 'done' | 'warning'

interface RunGroup {
  run: string
  title: string
  steps: PlanStep[]
  statuses: Record<string, StepStatus>
  events: AgentEvent[]
  finished: boolean
}

const FLOW_TITLE: Record<string, string> = { identity: 'Identity and product', quote: 'Quotation' }

/** Group events by run and derive each plan step's status (pending, running, done or warning). */
function groupRuns(events: AgentEvent[]): RunGroup[] {
  const map = new Map<string, RunGroup>()
  for (const e of events) {
    let g = map.get(e.run)
    if (!g) {
      g = { run: e.run, title: e.run === 'activity' ? 'Activity' : e.run, steps: [], statuses: {}, events: [], finished: false }
      map.set(e.run, g)
    }
    if (e.type === 'PLAN' && e.data) {
      const d = e.data as { flow?: string; steps?: PlanStep[] }
      g.steps = d.steps ?? []
      g.title = FLOW_TITLE[d.flow ?? ''] ?? g.title
      g.steps.forEach((s) => (g!.statuses[s.id] = 'pending'))
      continue // the PLAN is rendered as the card, not as a row
    }
    if (e.step && e.step_status) g.statuses[e.step] = e.step_status
    if (e.type === 'DONE') g.finished = true
    g.events.push(e)
  }
  return [...map.values()]
}

function StepIcon({ status }: { status: StepStatus }) {
  if (status === 'running') return <LoaderCircle className="size-4 animate-spin text-blue-600" aria-label="Running" />
  if (status === 'done') return <CircleCheck className="size-4 text-emerald-600" aria-label="Done" />
  if (status === 'warning') return <TriangleAlert className="size-4 text-amber-600" aria-label="Needs attention" />
  return <Circle className="size-4 text-slate-300" aria-label="Pending" />
}

function PlanCard({ group }: { group: RunGroup }) {
  if (group.steps.length === 0) return null
  return (
    <ol className="space-y-1.5 border-b bg-navy-50/50 px-3 py-2.5" aria-label="Plan">
      {group.steps.map((s, i) => (
        <li key={s.id} className="flex items-center gap-2 text-[13px]">
          <StepIcon status={group.statuses[s.id] ?? 'pending'} />
          <span className={cn(group.statuses[s.id] === 'pending' ? 'text-slate-500' : 'font-medium text-slate-900')}>
            {i + 1}. {s.label}
          </span>
        </li>
      ))}
    </ol>
  )
}

interface Props {
  events: AgentEvent[]
  connected: boolean
  open: boolean
  onToggle: () => void
  onAsk: (question: string) => Promise<string>
  canAsk: boolean
}

export function AgentActivityPanel({ events, connected, open, onToggle, onAsk, canAsk }: Props) {
  const groups = React.useMemo(() => groupRuns(events), [events])
  const scroller = React.useRef<HTMLDivElement>(null)
  const [question, setQuestion] = React.useState('')
  const [asking, setAsking] = React.useState(false)
  const [qa, setQa] = React.useState<{ q: string; a: string }[]>([])

  React.useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [events.length, qa.length, open])

  if (!open) {
    return (
      <button
        type="button"
        onClick={onToggle}
        className="sticky top-5 hidden shrink-0 flex-col items-center gap-2 self-start rounded-xl border border-slate-200/90 bg-white px-2.5 py-3 text-xs font-medium text-slate-600 shadow-xs transition-colors hover:bg-slate-50 hover:text-navy-900 xl:flex"
        aria-label="Open agent activity panel"
      >
        <PanelRightOpen className="size-4" />
        <span className="[writing-mode:vertical-rl]">Agent Activity</span>
        <span className={cn('size-2 rounded-full', connected ? 'bg-emerald-500' : 'bg-slate-300')} aria-hidden />
      </button>
    )
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const q = question.trim()
    if (!q || asking) return
    setAsking(true)
    setQuestion('')
    try {
      setQa((x) => [...x, { q, a: '…' }])
      const a = await onAsk(q)
      setQa((x) => x.map((i, idx) => (idx === x.length - 1 ? { q, a } : i)))
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'The agent could not answer.'
      setQa((x) => x.map((i, idx) => (idx === x.length - 1 ? { q, a: msg } : i)))
    } finally {
      setAsking(false)
    }
  }

  return (
    <aside
      aria-label="Agent activity"
      className="flex max-h-[calc(100vh-7.5rem)] w-full shrink-0 flex-col self-start overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs xl:sticky xl:top-5 xl:w-[340px]"
    >
      <header className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
        <div className="flex items-center gap-2">
          <Bot className="size-4 text-navy-700" aria-hidden />
          <h2 className="text-sm font-semibold text-navy-900">Agent Activity</h2>
          <span
            className={cn('inline-flex items-center gap-1 text-[11px]', connected ? 'text-emerald-700' : 'text-slate-400')}
            title={connected ? 'Live stream connected' : 'Reconnecting…'}
          >
            <span className={cn('size-1.5 rounded-full', connected ? 'bg-emerald-500' : 'bg-slate-300')} aria-hidden />
            {connected ? 'Live' : 'Offline'}
          </span>
        </div>
        <Button variant="ghost" size="icon" onClick={onToggle} aria-label="Collapse agent activity panel">
          <PanelRightClose />
        </Button>
      </header>

      <div ref={scroller} className="min-h-40 flex-1 overflow-y-auto" aria-live="polite">
        {groups.length === 0 && qa.length === 0 ? (
          <p className="px-4 py-8 text-center text-[13px] text-slate-500">
            Agents will show their plan, tool calls and decisions here as soon as you fetch an Aadhaar profile.
          </p>
        ) : (
          groups.map((g) => (
            <section key={g.run} aria-label={g.title} className="border-b last:border-b-0">
              <h3 className="bg-slate-50 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{g.title}</h3>
              <PlanCard group={g} />
              <ul>{g.events.map((e) => <AgentEventRow key={e.id} event={e} />)}</ul>
            </section>
          ))
        )}
        {qa.length > 0 && (
          <section aria-label="Questions" className="space-y-2 px-3 py-3">
            {qa.map((m, i) => (
              <div key={i} className="space-y-1 text-[13px]">
                <p className="ml-auto w-fit max-w-[90%] rounded-lg bg-navy-900 px-2.5 py-1.5 text-white">{m.q}</p>
                <p className="w-fit max-w-[95%] rounded-lg bg-slate-100 px-2.5 py-1.5 text-slate-800">{m.a}</p>
              </div>
            ))}
          </section>
        )}
      </div>

      <form onSubmit={submit} className="flex gap-2 border-t p-2.5">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={!canAsk}
          placeholder={canAsk ? 'Ask the underwriter agent…' : 'Start a case to ask questions'}
          aria-label="Ask the underwriter agent"
          className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 text-xs disabled:bg-slate-50"
        />
        <Button type="submit" size="icon" className="size-9" disabled={!canAsk || asking || !question.trim()} aria-label="Send question">
          <Send />
        </Button>
      </form>
    </aside>
  )
}
