import * as React from 'react'
import { CheckCircle2, ClipboardList, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { QuestionnaireData } from '../types/underwriting'

interface Props {
  questionnaire: QuestionnaireData | null
  busy: boolean
  onSubmit: (answers: Record<string, unknown>) => void
}

const DEMO_DEFAULT_ANSWERS: Record<string, unknown> = {
  occupation_class: 'Salaried - Corporate / IT / Finance',
  tobacco_use: 'No',
  alcohol_consumption: 'Social / Occasional (< 4 units/week)',
  hazardous_avocations: 'No',
  existing_life_cover_inr: 2500000,
  family_history_cardiac_cancer: 'No',
  hospitalization_past_5y: 'No',
  additional_disclosures: 'Annual preventive health checkup completed in Oct 2026; all results normal.',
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
        Questionnaire template will initialize after Income Tax Records complete.
      </div>
    )
  }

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
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-blue-600 text-white">
              <ClipboardList className="size-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-navy-950">Detailed Underwriting Questionnaire</h2>
              <p className="text-xs text-slate-500">
                Approved Template <span className="font-mono">{questionnaire.template_version}</span> · Mandatory disclosures verified by QuestionnaireAgent
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {questionnaire.is_complete && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="size-3.5" /> Submitted
              </span>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setLocalError(null)
                setAnswers(DEMO_DEFAULT_ANSWERS)
              }}
            >
              <Sparkles className="size-3.5 text-blue-600" /> Auto-fill Sample Responses
            </Button>
          </div>
        </div>

        {localError && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {localError}
          </div>
        )}

        <div className="mt-4 space-y-4">
          {questionnaire.questions.map((q) => (
            <div key={q.id} className="rounded-lg border border-slate-200 bg-slate-50/40 p-3.5">
              <label htmlFor={`q-${q.id}`} className="block text-xs font-semibold text-navy-950">
                {q.label} {q.required && <span className="text-red-600">*</span>}
              </label>
              {q.help_text && <p className="mt-0.5 text-[11px] text-slate-500">{q.help_text}</p>}

              {q.type === 'select' && (
                <select
                  id={`q-${q.id}`}
                  value={String(answers[q.id] ?? '')}
                  onChange={(e) => handleChange(q.id, e.target.value)}
                  className="mt-2 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
                >
                  <option value="">Select an option…</option>
                  {(q.options ?? []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              )}

              {q.type === 'radio' && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {(q.options ?? []).map((opt) => {
                    const checked = answers[q.id] === opt
                    return (
                      <label
                        key={opt}
                        className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                          checked
                            ? 'border-blue-500 bg-blue-50 text-blue-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          value={opt}
                          checked={checked}
                          onChange={() => handleChange(q.id, opt)}
                          className="accent-blue-600"
                        />
                        {opt}
                      </label>
                    )
                  })}
                </div>
              )}

              {q.type === 'number' && (
                <input
                  id={`q-${q.id}`}
                  type="number"
                  min={q.min ?? 0}
                  placeholder={q.placeholder}
                  value={answers[q.id] !== undefined && answers[q.id] !== null ? String(answers[q.id]) : ''}
                  onChange={(e) => handleChange(q.id, e.target.value === '' ? '' : Number(e.target.value))}
                  className="mt-2 h-9 w-full max-w-xs rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-800"
                />
              )}

              {q.type === 'textarea' && (
                <textarea
                  id={`q-${q.id}`}
                  rows={3}
                  placeholder={q.placeholder}
                  value={String(answers[q.id] ?? '')}
                  onChange={(e) => handleChange(q.id, e.target.value)}
                  className="mt-2 w-full rounded-md border border-slate-300 bg-white p-2.5 text-xs text-slate-800"
                />
              )}
            </div>
          ))}
        </div>

        {/* Optional AI-Suggested Follow-up Prompts */}
        {questionnaire.ai_followups.length > 0 && (
          <div className="mt-5 rounded-lg border border-blue-200 bg-blue-50/50 p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-blue-950">
              <Sparkles className="size-3.5 text-blue-600" />
              AI-Suggested Clarifying Follow-Ups (Optional — Never Mandatory)
            </h3>
            <div className="mt-3 space-y-3">
              {questionnaire.ai_followups.map((f) => (
                <div key={f.id}>
                  <label htmlFor={`f-${f.id}`} className="block text-xs font-medium text-slate-800">
                    {f.label}
                  </label>
                  <p className="text-[11px] text-slate-500">{f.rationale}</p>
                  <input
                    id={`f-${f.id}`}
                    type="text"
                    value={String(answers[f.id] ?? '')}
                    onChange={(e) => handleChange(f.id, e.target.value)}
                    placeholder="Optional clarification…"
                    className="mt-1.5 h-8 w-full rounded-md border border-blue-200 bg-white px-2.5 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <Button type="submit" disabled={busy} className="bg-navy-900 text-white hover:bg-navy-800">
            {busy ? 'Submitting…' : 'Submit Questionnaire & Run Risk Assessment'}
          </Button>
        </div>
      </section>
    </form>
  )
}
