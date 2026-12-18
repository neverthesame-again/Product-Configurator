import { PremiumScriptPanel } from '@/pages/PremiumScriptPanel'
import * as React from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ChevronRight, Pencil, Plus, Save, Search, Trash2 } from 'lucide-react'
import { BASIC_FIELDS, EVENTS, type RateTable, type Row } from '@/data/mock'
import { cn, formatDate, uid } from '@/lib/utils'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/form'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/overlay'
import { ActionBar, ConfirmDialog, ContentPanel, EmptyState, FormField, SourceRef, StatusBadge } from '@/components/page'
import { EditableTable, type FieldDef } from '@/components/editable-table'
import { CONFIG_SECTIONS, WorkflowLayout } from '@/components/workflow'

const EVENT_NAMES = EVENTS.map((e) => e.name)
const eventField: FieldDef = { key: 'event', label: 'Associated Event', type: 'select', options: EVENT_NAMES, required: true }

const BENEFIT_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Benefit Name', required: true, display: 'strong' },
  { key: 'description', label: 'Description', type: 'textarea', display: 'wrap' },
  { key: 'eligibility', label: 'Eligibility', display: 'wrap' },
  { key: 'conditions', label: 'Conditions', type: 'textarea', display: 'wrap' },
  { key: 'events', label: 'Associated Events', display: 'wrap' },
]
const RIDER_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Rider Name', required: true, display: 'strong' },
  { key: 'description', label: 'Description', type: 'textarea', display: 'wrap' },
  { key: 'eligibility', label: 'Eligibility', display: 'wrap' },
  { key: 'premiumType', label: 'Premium Type', type: 'select', options: ['Level', 'Age-banded', 'Reviewable every 5 years', 'Single'] },
  { key: 'events', label: 'Associated Events', display: 'wrap' },
]
const ATTRIBUTE_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Attribute Name', required: true, display: 'mono' },
  { key: 'dataType', label: 'Data Type', type: 'select', options: ['String', 'Integer', 'Decimal', 'Date', 'Boolean', 'Enum'], required: true },
  { key: 'mandatory', label: 'Mandatory / Optional', type: 'select', options: ['Mandatory', 'Optional'], required: true, display: 'badge' },
  { key: 'defaultValue', label: 'Default Value' },
  { key: 'description', label: 'Description', type: 'textarea', display: 'wrap' },
  eventField,
]
const RULE_FIELDS: FieldDef[] = [
  { key: 'id', label: 'Rule ID', required: true, readOnlyOnEdit: true, display: 'strong' },
  { key: 'name', label: 'Rule Name', required: true },
  { key: 'description', label: 'Description', type: 'textarea', display: 'wrap' },
  { key: 'condition', label: 'Condition', type: 'textarea', required: true, display: 'mono' },
  { key: 'errorMessage', label: 'Error Message', type: 'textarea', display: 'wrap' },
  eventField,
]
const CALC_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Rule Name', required: true, display: 'strong' },
  { key: 'formula', label: 'Formula', type: 'textarea', required: true, display: 'mono' },
  { key: 'inputs', label: 'Input Attributes', type: 'textarea', display: 'wrap' },
  { key: 'output', label: 'Output Attribute', display: 'mono' },
  eventField,
]
const TERM_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Term Name', required: true, display: 'strong' },
  { key: 'description', label: 'Description', type: 'textarea', display: 'wrap' },
  eventField,
]

/* ---------- A. Basic Product Information ---------- */

function BasicInfoSection() {
  const { config, updateConfig, notify } = useStore()
  const [editing, setEditing] = React.useState(false)
  const [draft, setDraft] = React.useState(config.basic)
  React.useEffect(() => {
    setDraft(config.basic)
    setEditing(false)
  }, [config.basic])
  const invalid = !draft.name.trim() || !draft.insurer.trim() || !draft.uin.trim()

  return (
    <ContentPanel
      title="A. Basic Product Information"
      description="Core product identity extracted from the product filing. Edit a value if the extraction is incorrect."
      actions={
        editing ? (
          <>
            <Button variant="outline" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={invalid}
              onClick={() => {
                updateConfig('basic', draft)
                setEditing(false)
                notify('success', 'Basic product information saved.')
              }}
            >
              <Save /> Save Changes
            </Button>
          </>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setDraft(config.basic)
              setEditing(true)
            }}
          >
            <Pencil /> Edit
          </Button>
        )
      }
    >
      <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
        {BASIC_FIELDS.map((f) => {
          const id = `basic-${f.key}`
          const value = editing ? draft[f.key] : config.basic[f.key]
          const set = (v: string) => setDraft({ ...draft, [f.key]: v })
          return (
            <FormField key={f.key} label={f.label} htmlFor={id} hint={<SourceRef doc={f.doc} page={f.page} />}>
              {!editing ? (
                <div id={id} className="flex h-9 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900">
                  <span className="truncate">{f.kind === 'date' ? formatDate(value) : value || '—'}</span>
                </div>
              ) : f.kind === 'select' ? (
                <Select id={id} value={value} onValueChange={set} options={f.options ?? []} />
              ) : (
                <Input id={id} type={f.kind === 'date' ? 'date' : 'text'} value={value} onChange={(e) => set(e.target.value)} />
              )}
            </FormField>
          )
        })}
      </div>
    </ContentPanel>
  )
}

/* ---------- Event filter shared by sections D–G ---------- */

function useEventFilter() {
  const [params, setParams] = useSearchParams()
  const event = params.get('event') ?? 'all'
  const control = (
    <Select
      value={event}
      onValueChange={(v) => setParams(v === 'all' ? {} : { event: v }, { replace: true })}
      options={[{ value: 'all', label: 'All events' }, ...EVENT_NAMES]}
      className="h-8 w-44"
      aria-label="Filter by policy event"
    />
  )
  const filter = (r: Row) => event === 'all' || r.event === event
  const defaults: Row = event === 'all' ? {} : { event }
  return { control, filter, defaults }
}

/* ---------- C. Policy Events ---------- */

function EventsSection() {
  const { config, updateConfig } = useStore()
  const [params, setParams] = useSearchParams()
  const selected = EVENTS.find((e) => e.id === params.get('id'))
  const countFor = (rows: Row[], name: string) => rows.filter((r) => r.event === name).length

  if (selected) {
    const filter = (r: Row) => r.event === selected.name
    const defaults = { event: selected.name }
    return (
      <>
        <ContentPanel
          title={selected.name}
          description={selected.description}
          actions={
            <>
              <StatusBadge status={selected.stage} tone="info" />
              <Button variant="outline" size="sm" onClick={() => setParams({}, { replace: true })}>
                <ArrowLeft /> All Events
              </Button>
            </>
          }
        >
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              ['Attributes', countFor(config.attributes, selected.name)],
              ['Validation rules', countFor(config.validationRules, selected.name)],
              ['Calculation rules', countFor(config.calcRules, selected.name)],
              ['Terms & conditions', countFor(config.terms, selected.name)],
            ].map(([label, n]) => (
              <div key={label}>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
                <dd className="mt-0.5 text-xl font-semibold tabular-nums text-navy-900">{n}</dd>
              </div>
            ))}
          </dl>
        </ContentPanel>
        <Tabs defaultValue="attributes" className="flex flex-col gap-5">
          <TabsList className="rounded-xl border border-slate-200/90 bg-white px-3 shadow-xs">
            <TabsTrigger value="attributes">Attributes</TabsTrigger>
            <TabsTrigger value="rules">Validation Rules</TabsTrigger>
            <TabsTrigger value="calc">Calculation Rules</TabsTrigger>
            <TabsTrigger value="terms">Terms &amp; Conditions</TabsTrigger>
          </TabsList>
          <TabsContent value="attributes">
            <EditableTable title="Event Attributes" noun="Attribute" fields={ATTRIBUTE_FIELDS.slice(0, 5)} rows={config.attributes} onChange={(r) => updateConfig('attributes', r)} filter={filter} defaults={defaults} idPrefix="at" />
          </TabsContent>
          <TabsContent value="rules">
            <EditableTable title="Validation Rules" noun="Rule" fields={RULE_FIELDS.slice(0, 5)} rows={config.validationRules} onChange={(r) => updateConfig('validationRules', r)} filter={filter} defaults={{ ...defaults, id: nextRuleId(config.validationRules) }} canDelete={false} />
          </TabsContent>
          <TabsContent value="calc">
            <EditableTable title="Calculation Rules" noun="Calculation" fields={CALC_FIELDS.slice(0, 4)} rows={config.calcRules} onChange={(r) => updateConfig('calcRules', r)} filter={filter} defaults={defaults} idPrefix="CR" />
          </TabsContent>
          <TabsContent value="terms">
            <EditableTable title="Product Terms & Conditions" noun="Term" fields={TERM_FIELDS.slice(0, 2)} rows={config.terms} onChange={(r) => updateConfig('terms', r)} filter={filter} defaults={defaults} idPrefix="t" />
          </TabsContent>
        </Tabs>
      </>
    )
  }

  return (
    <ContentPanel title="C. Policy Events" description="Lifecycle events identified across the uploaded documents. Select an event to open its detailed configuration." flush>
      <ul className="grid grid-cols-1 gap-px bg-slate-200 md:grid-cols-2 xl:grid-cols-3">
        {EVENTS.map((e) => (
          <li key={e.id} className="bg-white">
            <button
              onClick={() => setParams({ id: e.id }, { replace: false })}
              className="group flex h-full w-full flex-col gap-2 p-4 text-left hover:bg-navy-50/60"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-sm font-semibold text-navy-900">{e.name}</span>
                <ChevronRight className="size-4 text-slate-400 group-hover:text-navy-700" />
              </div>
              <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{e.stage}</span>
              <span className="text-[13px] text-slate-600">{e.description}</span>
              <span className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-slate-600">
                <span>{countFor(config.attributes, e.name)} attributes</span>
                <span>{countFor(config.validationRules, e.name)} rules</span>
                <span>{countFor(config.calcRules, e.name)} calculations</span>
                <span>{countFor(config.terms, e.name)} terms</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </ContentPanel>
  )
}

function nextRuleId(rows: Row[]) {
  const max = rows.reduce((m, r) => Math.max(m, Number(r.id.replace(/\D/g, '')) || 0), 0)
  return `VR-${String(max + 1).padStart(3, '0')}`
}

/* ---------- H. Rate Tables ---------- */

function RateTablePanel({ table, onSave }: { table: RateTable; onSave: (t: RateTable) => void }) {
  const { notify } = useStore()
  const [editing, setEditing] = React.useState(false)
  const [draft, setDraft] = React.useState<Row[]>(table.rows)
  const [query, setQuery] = React.useState('')
  const [filterValue, setFilterValue] = React.useState('all')
  const [discard, setDiscard] = React.useState(false)

  const source = editing ? draft : table.rows
  const filterCol = table.columns.find((c) => c.key === table.filterKey)
  const filterOptions = Array.from(new Set(table.rows.map((r) => r[table.filterKey]).filter(Boolean)))
  const visible = source.filter((r) => {
    if (filterValue !== 'all' && r[table.filterKey] !== filterValue) return false
    const q = query.trim().toLowerCase()
    return !q || table.columns.some((c) => (r[c.key] ?? '').toLowerCase().includes(q))
  })
  const dirty = editing && JSON.stringify(draft) !== JSON.stringify(table.rows)
  const invalid = draft.some((r) => table.columns.some((c) => c.numeric && (r[c.key].trim() === '' || Number.isNaN(Number(r[c.key])))))

  const setCell = (id: string, key: string, value: string) => setDraft((rows) => rows.map((r) => (r.id === id ? { ...r, [key]: value } : r)))

  return (
    <ContentPanel
      title={table.name}
      description={table.description}
      flush
      actions={
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search rates" aria-label={`Search ${table.name}`} className="h-8 w-40 pl-8" />
          </div>
          <Select
            value={filterValue}
            onValueChange={setFilterValue}
            options={[{ value: 'all', label: `All: ${filterCol?.label ?? 'values'}` }, ...filterOptions]}
            className="h-8 w-48"
            aria-label={`Filter by ${filterCol?.label}`}
          />
          {editing ? (
            <>
              <Button variant="outline" size="sm" onClick={() => (dirty ? setDiscard(true) : setEditing(false))}>
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={!dirty || invalid}
                onClick={() => {
                  onSave({ ...table, rows: draft })
                  setEditing(false)
                  notify('success', `${table.name} saved.`)
                }}
              >
                <Save /> Save Table
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setDraft(table.rows)
                setEditing(true)
              }}
            >
              <Pencil /> Edit Table
            </Button>
          )}
        </>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-slate-600">
          <span className="flex flex-wrap items-center gap-2">
            Showing {visible.length} of {source.length} rows
            <SourceRef doc="Product Filing Document" page={table.sourcePage} />
          </span>
          {editing && (
            <span className="flex items-center gap-3">
              {invalid && <span className="text-red-700">Numeric cells must contain a number.</span>}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDraft((rows) => [...rows, { id: uid(table.id), ...Object.fromEntries(table.columns.map((c) => [c.key, c.numeric ? '0' : ''])) }])}
              >
                <Plus /> Add Row
              </Button>
            </span>
          )}
        </div>
      }
    >
      <div className="max-h-[440px] overflow-auto">
        <table className="w-full min-w-max border-collapse text-sm">
          <thead className="sticky top-0 z-10">
            <tr className="border-b bg-slate-50">
              {table.columns.map((c) => (
                <th key={c.key} scope="col" className={cn('h-10 px-4 text-xs font-semibold uppercase tracking-wide text-slate-600', c.numeric ? 'text-right' : 'text-left')}>
                  {c.label}
                </th>
              ))}
              {editing && <th scope="col" className="h-10 w-16 px-4 text-right text-xs font-semibold uppercase tracking-wide text-slate-600">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                {table.columns.map((c) => (
                  <td key={c.key} className={cn('h-11 px-4', c.numeric && 'text-right tabular-nums')}>
                    {editing ? (
                      <Input
                        value={r[c.key]}
                        onChange={(e) => setCell(r.id, c.key, e.target.value)}
                        inputMode={c.numeric ? 'decimal' : undefined}
                        aria-label={`${c.label}, ${r[table.columns[0].key] || 'new row'}`}
                        aria-invalid={c.numeric && Number.isNaN(Number(r[c.key]))}
                        className={cn('h-8', c.numeric && 'ml-auto w-28 text-right tabular-nums', c.numeric && Number.isNaN(Number(r[c.key])) && 'border-red-400')}
                      />
                    ) : (
                      r[c.key] || '—'
                    )}
                  </td>
                ))}
                {editing && (
                  <td className="px-4 text-right">
                    <Button variant="ghost" size="icon" aria-label="Delete row" onClick={() => setDraft((rows) => rows.filter((x) => x.id !== r.id))}>
                      <Trash2 />
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && <EmptyState icon={<Search />} title="No rates match" description="Clear the search or filter to see all rows." />}
      </div>
      <ConfirmDialog
        open={discard}
        onOpenChange={setDiscard}
        title="Discard unsaved changes?"
        description={`Your edits to ${table.name} have not been saved.`}
        confirmLabel="Discard Changes"
        tone="destructive"
        onConfirm={() => setEditing(false)}
      />
    </ContentPanel>
  )
}

function RateTablesSection() {
  const { active, config, updateConfig } = useStore()
  return (
    <Tabs key={active?.id ?? 'default'} defaultValue={config.rateTables[0]?.id} className="flex flex-col gap-5">
      <ContentPanel title="H. Rate Tables" description="Premium rate annexures extracted from the product filing. Choose a table, then search, filter or edit its rates." flush>
        <TabsList className="border-0 px-3">
          {config.rateTables.map((t) => (
            <TabsTrigger key={t.id} value={t.id}>
              {t.name}
            </TabsTrigger>
          ))}
        </TabsList>
      </ContentPanel>
      {config.rateTables.map((t) => (
        <TabsContent key={t.id} value={t.id}>
          <RateTablePanel table={t} onSave={(next) => updateConfig('rateTables', config.rateTables.map((x) => (x.id === next.id ? next : x)))} />
        </TabsContent>
      ))}
    </Tabs>
  )
}

/* ---------- Page ---------- */

export default function Configuration() {
  const { section } = useParams()
  const navigate = useNavigate()
  const { config, updateConfig } = useStore()
  const ev = useEventFilter()
  const index = CONFIG_SECTIONS.findIndex((s) => s.id === section)
  if (index === -1) return <Navigate to="/workflow/configuration/basic" replace />
  const prev = CONFIG_SECTIONS[index - 1]
  const next = CONFIG_SECTIONS[index + 1]

  return (
    <WorkflowLayout step={2}>
      {section === 'basic' && <BasicInfoSection />}
      {section === 'benefits' && (
        <>
          <EditableTable title="B. Benefits" description="Base benefits payable under the product." noun="Benefit" fields={BENEFIT_FIELDS} rows={config.benefits} onChange={(r) => updateConfig('benefits', r)} idPrefix="b" />
          <EditableTable title="Riders" description="Optional riders that can be attached to the base policy." noun="Rider" fields={RIDER_FIELDS} rows={config.riders} onChange={(r) => updateConfig('riders', r)} idPrefix="r" />
        </>
      )}
      {section === 'events' && <EventsSection />}
      {section === 'attributes' && (
        <EditableTable title="D. Event Attributes" description="Data captured at each policy event. Filter by event to focus on one stage of the lifecycle." noun="Attribute" fields={ATTRIBUTE_FIELDS} rows={config.attributes} onChange={(r) => updateConfig('attributes', r)} filter={ev.filter} defaults={ev.defaults} toolbar={ev.control} idPrefix="at" />
      )}
      {section === 'validation-rules' && (
        <EditableTable title="E. Validation Rules" description="Event-specific business rules derived from the policy wording." noun="Rule" fields={RULE_FIELDS} rows={config.validationRules} onChange={(r) => updateConfig('validationRules', r)} filter={ev.filter} defaults={{ ...ev.defaults, id: nextRuleId(config.validationRules) }} toolbar={ev.control} canDelete={false} />
      )}
      {section === 'calculation-rules' && <PremiumScriptPanel />}
      {section === 'calculation-rules' && (
        <EditableTable title="F. Calculation Rules" description="Formulas extracted for premium, benefit and value computations." noun="Calculation" fields={CALC_FIELDS} rows={config.calcRules} onChange={(r) => updateConfig('calcRules', r)} filter={ev.filter} defaults={ev.defaults} toolbar={ev.control} idPrefix="CR" />
      )}
      {section === 'terms' && (
        <EditableTable title="G. Product Terms & Conditions" description="Product terms linked to the policy events they govern." noun="Term" fields={TERM_FIELDS} rows={config.terms} onChange={(r) => updateConfig('terms', r)} filter={ev.filter} defaults={ev.defaults} toolbar={ev.control} idPrefix="t" />
      )}
      {section === 'rate-tables' && <RateTablesSection />}

      <ActionBar
        left={
          <span>
            Section {index + 1} of {CONFIG_SECTIONS.length} · {CONFIG_SECTIONS[index].label}
          </span>
        }
      >
        {prev ? (
          <Button variant="outline" asChild>
            <Link to={`/workflow/configuration/${prev.id}`}>
              <ArrowLeft /> {prev.label}
            </Link>
          </Button>
        ) : null}
        {next ? (
          <Button onClick={() => navigate(`/workflow/configuration/${next.id}`)}>
            Next: {next.label} <ArrowRight />
          </Button>
        ) : (
          <Button onClick={() => navigate('/workflow/documents')}>
            Continue to Document Summary <ArrowRight />
          </Button>
        )}
      </ActionBar>
    </WorkflowLayout>
  )
}
