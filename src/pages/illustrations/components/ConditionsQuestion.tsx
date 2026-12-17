import { cn } from '@/lib/utils'
import type { DiseaseGroup } from '@/types/illustration'
import { DiseaseMultiSelect } from './DiseaseMultiSelect'

interface Props {
  answer: boolean | null
  onAnswer: (value: boolean) => void
  groups: DiseaseGroup[] | null
  selected: string[]
  onToggle: (code: string) => void
}

/** One Yes / No question. Only a "Yes" asks which conditions, so they can be rated. */
export function ConditionsQuestion({ answer, onAnswer, groups, selected, onToggle }: Props) {
  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-800">
          Do you have any pre-existing medical conditions?
        </legend>
        <div role="radiogroup" aria-label="Pre-existing medical conditions" className="flex gap-2">
          {[{ v: true, l: 'Yes' }, { v: false, l: 'No' }].map((o) => (
            <button
              key={o.l}
              type="button"
              role="radio"
              aria-checked={answer === o.v}
              onClick={() => answer !== o.v && onAnswer(o.v)}
              className={cn(
                'h-10 min-w-24 rounded-lg border px-5 text-sm font-medium transition-colors',
                answer === o.v ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
              )}
            >
              {o.l}
            </button>
          ))}
        </div>
      </fieldset>

      {answer === true && (
        <div className="space-y-2 animate-fade-in">
          <p className="text-[13px] text-slate-600">Select every condition that applies. At least one is needed so the Medical Risk Agent can rate it.</p>
          <DiseaseMultiSelect groups={groups} selected={selected} onToggle={onToggle} />
          {selected.length === 0 && <p className="text-xs text-amber-800">Select at least one condition, or change your answer to No.</p>}
        </div>
      )}
    </div>
  )
}
