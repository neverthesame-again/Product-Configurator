import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { STEPS, type StepKey } from '../state'

export type StepState = 'done' | 'current' | 'todo'

interface Props {
  states: Record<StepKey, StepState>
  reachable: Record<StepKey, boolean>
  onJump: (key: StepKey) => void
}

/** Identity → Product → Health → Financials → Quotation → Proceed */
export function Stepper({ states, reachable, onJump }: Props) {
  return (
    <nav aria-label="Illustration progress" className="overflow-x-auto rounded-xl border border-slate-200/90 bg-white px-4 py-3 shadow-xs">
      <ol className="flex min-w-max items-center">
        {STEPS.map((s, i) => {
          const st = states[s.key]
          return (
            <li key={s.key} className={cn('flex items-center', i < STEPS.length - 1 && 'flex-1')}>
              <button
                type="button"
                disabled={!reachable[s.key]}
                onClick={() => onJump(s.key)}
                aria-current={st === 'current' ? 'step' : undefined}
                className="group flex items-center gap-2 disabled:cursor-default"
              >
                <span
                  className={cn(
                    'flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                    st === 'done' && 'border-emerald-600 bg-emerald-600 text-white',
                    st === 'current' && 'border-navy-900 bg-navy-900 text-white',
                    st === 'todo' && 'border-slate-300 bg-white text-slate-500',
                  )}
                >
                  {st === 'done' ? <Check className="size-4" aria-label="Completed" /> : i + 1}
                </span>
                <span className={cn('text-xs font-medium', st === 'todo' ? 'text-slate-500' : 'text-navy-900', reachable[s.key] && 'group-hover:underline')}>
                  {s.label}
                </span>
              </button>
              {i < STEPS.length - 1 && <span className={cn('mx-3 h-px flex-1', st === 'done' ? 'bg-emerald-500' : 'bg-slate-200')} aria-hidden />}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
