import * as React from 'react'
import { FileText, Trash2, Upload } from 'lucide-react'
import { DOC_CATEGORIES, type DocCategory, type WorkflowDoc } from '@/data/mock'
import { cn, formatBytes } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/form'
import { ProgressIndicator, StatusBadge } from '@/components/page'
import { DataTable, type Column } from '@/components/data-table'

interface FileUploadZoneProps {
  onFiles: (files: File[]) => void
  onSample?: () => void
  compact?: boolean
}

export function FileUploadZone({ onFiles, onSample, compact }: FileUploadZoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = React.useState(false)

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        if (e.dataTransfer.files.length) onFiles(Array.from(e.dataTransfer.files))
      }}
      className={cn(
        'flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 text-center transition-colors',
        compact ? 'py-6' : 'py-12',
        dragging ? 'border-blue-500 bg-blue-50' : 'border-slate-300 bg-slate-50/60',
      )}
    >
      <div className="flex size-11 items-center justify-center rounded-full bg-navy-50 text-navy-700">
        <Upload className="size-5" />
      </div>
      <p className="mt-3 text-sm font-semibold text-slate-900">Drag and drop documents here</p>
      <p className="mt-1 text-[13px] text-slate-600">or select one or more files from your computer</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button variant="outline" onClick={() => inputRef.current?.click()}>
          Browse Files
        </Button>
        {onSample && (
          <Button variant="secondary" onClick={onSample}>
            Use Sample Documents
          </Button>
        )}
      </div>
      <p className="mt-4 text-xs text-slate-500">Supported formats: PDF, DOCX, DOC, XLSX, PNG, JPG, TIFF · Maximum 25 MB per file</p>
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        accept=".pdf,.doc,.docx,.xlsx,.png,.jpg,.jpeg,.tif,.tiff"
        onChange={(e) => {
          if (e.target.files?.length) onFiles(Array.from(e.target.files))
          e.target.value = ''
        }}
      />
    </div>
  )
}

interface DocumentListProps {
  docs: WorkflowDoc[]
  onCategory?: (id: string, category: DocCategory) => void
  onRemove?: (doc: WorkflowDoc) => void
}

export function DocumentList({ docs, onCategory, onRemove }: DocumentListProps) {
  const columns: Column<WorkflowDoc>[] = [
    {
      key: 'name',
      header: 'File Name',
      cell: (d) => (
        <div className="flex items-center gap-2.5">
          <FileText className="size-4 shrink-0 text-slate-400" />
          <span className="max-w-56 truncate font-medium text-slate-900" title={d.name}>
            {d.name}
          </span>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Document Category',
      cell: (d) =>
        onCategory && d.status !== 'Failed' ? (
          <Select
            value={d.category}
            onValueChange={(v) => onCategory(d.id, v as DocCategory)}
            options={[...DOC_CATEGORIES]}
            className="h-8 w-52"
            aria-label={`Category for ${d.name}`}
          />
        ) : (
          d.category
        ),
    },
    { key: 'size', header: 'File Size', align: 'right', cell: (d) => <span className="tabular-nums">{formatBytes(d.size)}</span> },
    {
      key: 'status',
      header: 'Upload Status',
      cell: (d) => (
        <div className="w-28">
          <StatusBadge status={d.status} />
          {d.status === 'Uploading' && <ProgressIndicator value={d.progress} className="mt-1.5" label={`Uploading ${d.name}`} />}
          {d.error && <p className="mt-1 whitespace-normal text-xs text-red-700">{d.error}</p>}
        </div>
      ),
    },
    ...(onRemove
      ? [
          {
            key: 'actions',
            header: 'Actions',
            align: 'right' as const,
            cell: (d: WorkflowDoc) => (
              <Button variant="ghost" size="icon" aria-label={`Remove ${d.name}`} title="Remove" disabled={d.status === 'Uploading'} onClick={() => onRemove(d)}>
                <Trash2 />
              </Button>
            ),
          },
        ]
      : []),
  ]
  return <DataTable columns={columns} rows={docs} rowKey={(d) => d.id} noun="documents" pageSize={20} />
}
