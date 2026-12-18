import * as React from 'react'
import { ChevronLeft, ChevronRight, Inbox } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/page'

export interface Column<T> {
  key: string
  header: React.ReactNode
  cell: (row: T) => React.ReactNode
  align?: 'left' | 'right' | 'center'
  className?: string
}

interface DataTableProps<T> {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  pageSize?: number
  loading?: boolean
  noun?: string
  empty?: React.ReactNode
  onRowClick?: (row: T) => void
  selectedKey?: string
}

/** Action columns stay pinned to the right edge when a table scrolls horizontally. */
const STICKY = 'md:sticky md:right-0 md:shadow-[-1px_0_0_var(--color-slate-200)]'

const ALIGN = { left: 'text-left', right: 'text-right', center: 'text-center' }

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  pageSize = 10,
  loading,
  noun = 'records',
  empty,
  onRowClick,
  selectedKey,
}: DataTableProps<T>) {
  const [page, setPage] = React.useState(0)
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const current = Math.min(page, pages - 1)
  const start = current * pageSize
  const visible = rows.slice(start, start + pageSize)

  React.useEffect(() => setPage(0), [rows.length])

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-max border-collapse text-sm">
          <thead>
            <tr className="border-b bg-slate-50">
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn(
                    'h-10 whitespace-nowrap px-4 text-xs font-semibold uppercase tracking-wide text-slate-600',
                    ALIGN[c.align ?? 'left'],
                    c.key.includes('actions') && STICKY,
                    c.key.includes('actions') && 'bg-slate-50',
                  )}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="border-b last:border-0">
                    {columns.map((c) => (
                      <td key={c.key} className="h-12 px-4">
                        <div className="h-3 w-full max-w-32 animate-pulse rounded bg-slate-200" />
                      </td>
                    ))}
                  </tr>
                ))
              : visible.map((row) => {
                  const key = rowKey(row)
                  return (
                    <tr
                      key={key}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      className={cn(
                        'border-b border-slate-200/80 bg-white transition-colors last:border-0',
                        onRowClick && 'cursor-pointer hover:bg-navy-50/70',
                        selectedKey === key && 'bg-navy-50',
                      )}
                    >
                      {columns.map((c) => (
                        <td
                          key={c.key}
                          className={cn('h-12 px-4 py-2 align-middle text-slate-700', ALIGN[c.align ?? 'left'], c.key.includes('actions') && STICKY, c.key.includes('actions') && 'bg-inherit', c.className)}
                        >
                          {c.cell(row)}
                        </td>
                      ))}
                    </tr>
                  )
                })}
          </tbody>
        </table>
      </div>
      {!loading && rows.length === 0 && (
        <div className="border-t">
          {empty ?? (
            <EmptyState icon={<Inbox />} title={`No ${noun} found`} description="Adjust the search or filters and try again." />
          )}
        </div>
      )}
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/50 px-4 py-2.5 text-xs text-slate-600">
          <span>
            {loading ? 'Loading…' : `Showing ${start + 1}–${Math.min(start + pageSize, rows.length)} of ${rows.length} ${noun}`}
          </span>
          {pages > 1 && (
            <div className="flex items-center gap-2">
              <span>
                Page {current + 1} of {pages}
              </span>
              <Button variant="outline" size="icon" aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)}>
                <ChevronLeft />
              </Button>
              <Button variant="outline" size="icon" aria-label="Next page" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
                <ChevronRight />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
