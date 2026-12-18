import * as React from 'react'
import { Search, X } from 'lucide-react'
import { Input } from '@/components/ui/form'
import { cn } from '@/lib/utils'
import type { DiseaseGroup } from '@/types/illustration'

interface Props {
  groups: DiseaseGroup[] | null // null while loading
  selected: string[]
  onToggle: (code: string) => void
}

/** Searchable multi-select grouped by organ system. Shown only after the user answers "Yes". */
export function DiseaseMultiSelect({ groups, selected, onToggle }: Props) {
  const [query, setQuery] = React.useState('')
  const q = query.trim().toLowerCase()

  const nameOf = React.useMemo(() => {
    const m = new Map<string, string>()
    groups?.forEach((g) => g.items.forEach((i) => m.set(i.code, i.name)))
    return m
  }, [groups])

  const visible = (groups ?? [])
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => !q || i.name.toLowerCase().includes(q) || g.system.toLowerCase().includes(q)),
    }))
    .filter((g) => g.items.length > 0)

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search conditions or organ system"
          aria-label="Search pre-existing conditions"
          className="pl-8"
        />
      </div>

      <div className="flex min-h-8 flex-wrap items-center gap-1.5" aria-live="polite">
        {selected.map((code) => (
          <span key={code} className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-900">
            {nameOf.get(code) ?? code}
            <button type="button" onClick={() => onToggle(code)} aria-label={`Remove ${nameOf.get(code) ?? code}`} className="rounded-full p-0.5 hover:bg-sky-100">
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        {selected.length === 0 && <span className="text-xs text-slate-500">Nothing selected yet.</span>}
      </div>

      <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white">
        {groups === null && <p className="px-3 py-4 text-sm text-slate-500">Loading conditions…</p>}
        {groups !== null && visible.length === 0 && <p className="px-3 py-4 text-sm text-slate-500">No condition matches “{query}”.</p>}

        {visible.map((g) => (
          <fieldset key={g.system} className="border-b last:border-b-0">
            <legend className="sticky top-0 w-full bg-slate-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              {g.system}
            </legend>
            {g.items.map((i) => {
              const checked = selected.includes(i.code)
              return (
                <label key={i.code} className={cn('flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50', checked && 'bg-sky-50/70')}>
                  <input type="checkbox" checked={checked} onChange={() => onToggle(i.code)} className="size-4 accent-navy-900" />
                  {i.name}
                </label>
              )
            })}
          </fieldset>
        ))}
      </div>
    </div>
  )
}
