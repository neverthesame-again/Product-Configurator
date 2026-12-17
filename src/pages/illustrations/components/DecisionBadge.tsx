import { CircleAlert, CircleCheck, OctagonX, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { DecisionCode } from '@/types/illustration'

const STYLE: Record<DecisionCode, { label: string; cls: string; icon: typeof CircleCheck }> = {
  STP_ACCEPT: { label: 'STP Accept', cls: 'border-emerald-300 bg-emerald-50 text-emerald-800', icon: CircleCheck },
  RATED: { label: 'Accepted – Rated', cls: 'border-teal-300 bg-teal-50 text-teal-800', icon: CircleCheck },
  MANUAL_REVIEW: { label: 'Manual Review', cls: 'border-amber-300 bg-amber-50 text-amber-800', icon: TriangleAlert },
  COUNTER_OFFER: { label: 'Counter-Offer', cls: 'border-amber-300 bg-amber-50 text-amber-800', icon: CircleAlert },
  DECLINE: { label: 'Decline', cls: 'border-red-300 bg-red-50 text-red-800', icon: OctagonX },
}

export const decisionLabel = (d: DecisionCode) => STYLE[d].label

export function DecisionBadge({ decision, size = 'md' }: { decision: DecisionCode; size?: 'sm' | 'md' }) {
  const s = STYLE[decision]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-semibold',
        size === 'md' ? 'px-3 py-1 text-sm [&_svg]:size-4' : 'px-2 py-0.5 text-xs [&_svg]:size-3.5',
        s.cls,
      )}
    >
      <s.icon aria-hidden />
      {s.label}
    </span>
  )
}
