import * as React from 'react'
import { Pencil, Plus, Search, Trash2 } from 'lucide-react'
import type { Row } from '@/data/mock'
import { DOC_CATEGORIES } from '@/data/mock'
import { uid } from '@/lib/utils'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { Input, Select, Textarea, type Option } from '@/components/ui/form'
import { Modal } from '@/components/ui/overlay'
import { ConfirmDialog, ContentPanel, FormField, SourceRef, StatusBadge } from '@/components/page'
import { DataTable, type Column } from '@/components/data-table'

export interface FieldDef {
  key: string
  label: string
  type?: 'text' | 'textarea' | 'select'
  options?: Option[]
  required?: boolean
  display?: 'text' | 'strong' | 'mono' | 'badge' | 'wrap'
  readOnlyOnEdit?: boolean
}

interface EditableTableProps {
  title: string
  description?: string
  noun: string
  fields: FieldDef[]
  rows: Row[]
  onChange: (rows: Row[]) => void
  filter?: (row: Row) => boolean
  defaults?: Row
  toolbar?: React.ReactNode
  canDelete?: boolean
  idPrefix?: string
  pageSize?: number
}

function renderCell(field: FieldDef, value: string) {
  if (!value) return <span className="text-slate-400">—</span>
  switch (field.display) {
    case 'strong':
      return <span className="font-medium text-slate-900">{value}</span>
    case 'mono':
      return <code className="block max-w-sm whitespace-normal break-words rounded bg-slate-50 px-1.5 py-1 font-mono text-xs text-slate-800">{value}</code>
    case 'badge':
      return <StatusBadge status={value} />
    case 'wrap':
      return <span className="block min-w-48 max-w-sm whitespace-normal">{value}</span>
    default:
      return <span className="whitespace-nowrap">{value}</span>
  }
}

/** Table of extracted records with search, add, edit and delete, and a source reference per row. */
export function EditableTable({
  title,
  description,
  noun,
  fields,
  rows,
  onChange,
  filter,
  defaults,
  toolbar,
  canDelete = true,
  idPrefix = 'row',
  pageSize = 8,
}: EditableTableProps) {
  const { notify } = useStore()
  const [query, setQuery] = React.useState('')
  const [editing, setEditing] = React.useState<Row | null>(null)
  const [isAdd, setIsAdd] = React.useState(false)
  const [deleting, setDeleting] = React.useState<Row | null>(null)
  const [touched, setTouched] = React.useState(false)

  const visible = rows.filter((r) => {
    if (filter && !filter(r)) return false
    if (!query.trim()) return true
    const q = query.toLowerCase()
    return fields.some((f) => (r[f.key] ?? '').toLowerCase().includes(q)) || r.id.toLowerCase().includes(q)
  })

  const openAdd = () => {
    setIsAdd(true)
    setTouched(false)
    setEditing({ id: uid(idPrefix), sourceDoc: '', sourcePage: '', ...Object.fromEntries(fields.map((f) => [f.key, ''])), ...defaults })
  }

  const missing = editing ? fields.filter((f) => f.required && !editing[f.key]?.trim()) : []

  const save = () => {
    if (!editing) return
    setTouched(true)
    if (missing.length) return
    onChange(isAdd ? [...rows, editing] : rows.map((r) => (r.id === editing.id ? editing : r)))
    notify('success', `${noun} ${isAdd ? 'added' : 'updated'}.`)
    setEditing(null)
  }

  const columns: Column<Row>[] = [
    ...fields.map<Column<Row>>((f) => ({ key: f.key, header: f.label, cell: (r) => renderCell(f, r[f.key]) })),
    { key: '__source', header: 'Source', cell: (r) => <SourceRef doc={r.sourceDoc} page={r.sourcePage} /> },
    {
      key: '__actions',
      header: 'Actions',
      align: 'right',
      cell: (r) => (
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Edit ${noun.toLowerCase()}`}
            title="Edit"
            onClick={() => {
              setIsAdd(false)
              setTouched(false)
              setEditing({ ...r })
            }}
          >
            <Pencil />
          </Button>
          {canDelete && (
            <Button variant="ghost" size="icon" aria-label={`Delete ${noun.toLowerCase()}`} title="Delete" onClick={() => setDeleting(r)}>
              <Trash2 />
            </Button>
          )}
        </div>
      ),
    },
  ]

  return (
    <ContentPanel
      title={title}
      description={description}
      flush
      actions={
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${noun.toLowerCase()}s`}
              aria-label={`Search ${title}`}
              className="h-8 w-44 pl-8"
            />
          </div>
          {toolbar}
          <Button size="sm" onClick={openAdd}>
            <Plus /> Add {noun}
          </Button>
        </>
      }
    >
      <DataTable columns={columns} rows={visible} rowKey={(r) => r.id} noun={`${noun.toLowerCase()}s`} pageSize={pageSize} />

      <Modal
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title={`${isAdd ? 'Add' : 'Edit'} ${noun}`}
        description={isAdd ? 'Manually added records are marked as manual entries until a source is linked.' : 'Changes are saved to the product configuration draft.'}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={save}>{isAdd ? `Add ${noun}` : 'Save Changes'}</Button>
          </>
        }
      >
        {editing && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {fields.map((f) => {
              const id = `f-${f.key}`
              const invalid = touched && f.required && !editing[f.key]?.trim()
              const set = (v: string) => setEditing({ ...editing, [f.key]: v })
              return (
                <FormField
                  key={f.key}
                  label={f.label}
                  htmlFor={id}
                  required={f.required}
                  className={f.type === 'textarea' ? 'sm:col-span-2' : undefined}
                  hint={invalid ? <span className="text-red-600">{f.label} is required.</span> : undefined}
                >
                  {f.type === 'select' ? (
                    <Select id={id} value={editing[f.key]} onValueChange={set} options={f.options ?? []} />
                  ) : f.type === 'textarea' ? (
                    <Textarea id={id} value={editing[f.key]} onChange={(e) => set(e.target.value)} className={f.display === 'mono' ? 'font-mono text-xs' : undefined} />
                  ) : (
                    <Input id={id} value={editing[f.key]} onChange={(e) => set(e.target.value)} disabled={!isAdd && f.readOnlyOnEdit} />
                  )}
                </FormField>
              )
            })}
            <FormField label="Source Document" htmlFor="f-sourceDoc">
              <Select
                id="f-sourceDoc"
                value={editing.sourceDoc || 'manual'}
                onValueChange={(v) => setEditing({ ...editing, sourceDoc: v === 'manual' ? '' : v })}
                options={[{ value: 'manual', label: 'Manual entry' }, ...DOC_CATEGORIES]}
              />
            </FormField>
            <FormField label="Page Reference" htmlFor="f-sourcePage">
              <Input
                id="f-sourcePage"
                inputMode="numeric"
                value={editing.sourcePage}
                onChange={(e) => setEditing({ ...editing, sourcePage: e.target.value.replace(/\D/g, '') })}
                disabled={!editing.sourceDoc}
              />
            </FormField>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${noun.toLowerCase()}?`}
        description={`"${deleting?.name ?? deleting?.id}" will be removed from this product configuration. This cannot be undone.`}
        confirmLabel="Delete"
        tone="destructive"
        onConfirm={() => {
          if (!deleting) return
          onChange(rows.filter((r) => r.id !== deleting.id))
          notify('info', `${noun} deleted.`)
        }}
      />
    </ContentPanel>
  )
}
