import * as React from 'react'
import { Building2, CheckCircle2, ClipboardList, HeartPulse, RefreshCw, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, NativeSelect } from '@/components/ui/form'
import type { QuestionnaireData } from '../types/underwriting'

interface Props {
  questionnaire: QuestionnaireData | null
  busy: boolean
  onSubmit: (answers: Record<string, unknown>) => void
}

export function QuestionnaireForm({ questionnaire, busy, onSubmit }: Props) {
  const [answers, setAnswers] = React.useState<Record<string, unknown>>(questionnaire?.answers ?? {})
  const [localError, setLocalError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (questionnaire?.answers && Object.keys(questionnaire.answers).length > 0) {
      setAnswers(questionnaire.answers)
    }
  }, [questionnaire?.answers])

  if (!questionnaire) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
        Questionnaire will be automatically populated once ABHA Medical and Income Tax (ITR) records are retrieved.
      </div>
    )
  }

  const itrCount = questionnaire.questions.filter((q) => q.source === 'ITR' || q.id.startsWith('itr_')).length
  const medCount = questionnaire.questions.filter((q) => q.source === 'ABHA_MEDICAL' || q.id.startsWith('abha_')).length

  function handleChange(id: string, value: unknown) {
    setLocalError(null)
    setAnswers((prev) => ({ ...prev, [id]: value }))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const missing = questionnaire!.questions.filter((q) => {
      if (!q.required) return false
      const v = answers[q.id]
      return v === undefined || v === null || (typeof v === 'string' && !v.trim())
    })
    if (missing.length > 0) {
      setLocalError(`Please complete ${missing.length} mandatory question(s): ${missing[0].label}`)
      return
    }
    onSubmit(answers)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-navy-900 text-white">
              <ClipboardList className="size-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-navy-900">Auto-Filled Underwriting Questionnaire</h2>
              <p className="text-xs text-slate-500">
                Template <span className="font-mono">{questionnaire.template_version}</span> · Populated directly from verified ITR &amp; ABHA Medical records
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="size-3.5" /> Auto-Filled &amp; Verified
            </span>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-navy-900">
          <Sparkles className="size-4 shrink-0 text-sky-600" />
          <span className="font-medium">
            All {questionnaire.questions.length} questions were auto-filled with zero manual entry required:
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-navy-100 px-2 py-0.5 text-[11px] font-semibold text-navy-900">
            <Building2 className="size-3" /> {itrCount} from ITR
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
            <HeartPulse className="size-3" /> {medCount} from ABHA Medical
          </span>
        </div>

        {localError && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {localError}
          </div>
        )}

        <div className="mt-4 space-y-3.5">
          {questionnaire.questions.map((q) => {
            const isItr = q.source === 'ITR' || q.id.startsWith('itr_')
            return (
              <div key={q.id} className="rounded-lg border border-slate-200 bg-slate-50/40 p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <label htmlFor={`q-${q.id}`} className="block text-xs font-semibold text-navy-900">
                    {q.label}
                  </label>
                  <span
                    className={
                      isItr
                        ? 'inline-flex shrink-0 items-center gap-1 rounded-full border border-navy-200 bg-navy-50 px-2 py-0.5 text-[11px] font-semibold text-navy-800'
                        : 'inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800'
                    }
                  >
                    {isItr ? <Building2 className="size-3" /> : <HeartPulse className="size-3" />}
                    {isItr ? 'Auto-filled from ITR' : 'Auto-filled from ABHA Medical'}
                  </span>
                </div>
                {q.help_text && <p className="mt-0.5 text-xs text-slate-500">{q.help_text}</p>}

                {q.type === 'select' && (
                  <NativeSelect
                    id={`q-${q.id}`}
                    value={String(answers[q.id] ?? '')}
                    onChange={(e) => handleChange(q.id, e.target.value)}
                    className="mt-2 text-xs"
                  >
                    <option value="">Select an option…</option>
                    {(q.options ?? []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </NativeSelect>
                )}

                {q.type === 'radio' && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(q.options ?? []).map((opt) => {
                      const checked = answers[q.id] === opt
                      return (
                        <label
                          key={opt}
                          className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                            checked
                              ? 'border-navy-900 bg-navy-50 text-navy-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`q-${q.id}`}
                            value={opt}
                            checked={checked}
                            onChange={() => handleChange(q.id, opt)}
                            className="accent-navy-900"
                          />
                          {opt}
                        </label>
                      )
                    })}
                  </div>
                )}

                {q.type === 'number' && (
                  <Input
                    id={`q-${q.id}`}
                    type="number"
                    min={q.min ?? 0}
                    placeholder={q.placeholder}
                    value={answers[q.id] !== undefined && answers[q.id] !== null ? String(answers[q.id]) : ''}
                    onChange={(e) => handleChange(q.id, e.target.value === '' ? '' : Number(e.target.value))}
                    className="mt-2 max-w-xs text-xs"
                  />
                )}
              </div>
            )
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-[11px] text-slate-500">
            Completed automatically during underwriting. Adjust any value above only if you want to re-evaluate the automated decision.
          </p>
          <Button type="submit" size="sm" variant="outline" disabled={busy}>
            <RefreshCw className="size-3.5" />
            {busy ? 'Re-evaluating…' : 'Re-run Automated Decision'}
          </Button>
        </div>
      </section>
    </form>
  )
}
