import { Link, useNavigate } from 'react-router-dom'
import { ClipboardCheck, FileStack, Layers, Plus, SlidersHorizontal } from 'lucide-react'
import { REPOSITORY, type Product } from '@/data/mock'
import { formatDate } from '@/lib/utils'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { ContentPanel, PageHeader, ProgressIndicator, StatusBadge, SummaryCard } from '@/components/page'
import { DataTable, type Column } from '@/components/data-table'

const ACTIVITY = [
  { text: 'Rate tables extracted for Northstar Wealth Builder ULIP', meta: '7 tables · 1 needs review', time: '1 hr ago' },
  { text: 'Cross-document validation finished for Meridian Group Term Shield', meta: '3 conflicts found', time: '3 hr ago' },
  { text: 'Suraksha Smart Income Plan approved by Compliance', meta: 'Approved by Ananya Rao', time: 'Yesterday' },
  { text: 'Proposal form scan failed OCR for Harbourline Critical Care Protect', meta: 'Re-upload required', time: '2 days ago' },
]

export default function Dashboard() {
  const navigate = useNavigate()
  const { products, startNewProduct, openProduct } = useStore()
  const by = (fn: (p: Product) => boolean) => products.filter(fn).length
  const types = ['Protection', 'Retirement', 'Savings'] as const
  const queue = products.filter((p) => p.status === 'In Review')

  const columns: Column<Product>[] = [
    {
      key: 'name',
      header: 'Product Name',
      cell: (p) => (
        <button className="max-w-64 truncate text-left font-medium text-navy-800 hover:underline" onClick={() => { openProduct(p); navigate('/workflow/configuration/basic') }}>
          {p.name}
        </button>
      ),
    },
    { key: 'uin', header: 'UIN', cell: (p) => <span className="font-mono text-xs">{p.uin}</span> },
    { key: 'type', header: 'Product Type', cell: (p) => p.type },
    { key: 'updated', header: 'Last Updated', cell: (p) => <span className="whitespace-nowrap tabular-nums">{formatDate(p.updated)}</span> },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
  ]

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Home' }, { label: 'Dashboard' }]}
        title="Dashboard"
        description="Portfolio overview, configuration pipeline and recent AI extraction activity."
        actions={
          <Button onClick={() => { startNewProduct(); navigate('/workflow/upload') }}>
            <Plus /> Create New Product
          </Button>
        }
      />

      <section className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-label="Summary metrics">
        <SummaryCard label="Total Products" value={products.length} hint="Across 5 insurers" icon={<Layers />} />
        <SummaryCard label="In Configuration" value={by((p) => p.status === 'Draft' || p.status === 'Rejected')} hint="Draft or returned" icon={<SlidersHorizontal />} tone="warning" />
        <SummaryCard label="Pending Approval" value={queue.length} hint="Awaiting reviewer" icon={<ClipboardCheck />} tone="info" />
        <SummaryCard label="Documents Processed" value={REPOSITORY.filter((d) => d.status === 'Processed').length} hint={`of ${REPOSITORY.length} uploaded`} icon={<FileStack />} tone="success" />
      </section>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-3">
        <ContentPanel
          title="Recently Updated Products"
          className="xl:col-span-2"
          flush
          actions={
            <Button variant="outline" size="sm" asChild>
              <Link to="/products">View All Products</Link>
            </Button>
          }
        >
          <DataTable columns={columns} rows={products.slice(0, 6)} rowKey={(p) => p.id} noun="products" pageSize={6} />
        </ContentPanel>

        <div className="flex flex-col gap-5">
          <ContentPanel title="Portfolio by Product Type">
            <ul className="space-y-3.5">
              {types.map((t) => {
                const n = by((p) => p.type === t)
                return (
                  <li key={t}>
                    <div className="mb-1.5 flex justify-between text-[13px]">
                      <span className="font-medium text-slate-700">{t}</span>
                      <span className="tabular-nums text-slate-600">
                        {n} · {Math.round((n / products.length) * 100)}%
                      </span>
                    </div>
                    <ProgressIndicator value={(n / products.length) * 100} label={`${t} share`} />
                  </li>
                )
              })}
            </ul>
          </ContentPanel>

          <ContentPanel
            title="Approval Queue"
            flush
            actions={
              <Button variant="outline" size="sm" asChild>
                <Link to="/approvals">Open Approvals</Link>
              </Button>
            }
          >
            <ul className="divide-y divide-slate-200">
              {queue.length === 0 && <li className="px-5 py-4 text-[13px] text-slate-500">No products are awaiting approval.</li>}
              {queue.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-slate-900">{p.name}</p>
                    <p className="text-xs text-slate-500">Submitted {formatDate(p.updated)}</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => { openProduct(p); navigate('/workflow/validation') }}>
                    Review
                  </Button>
                </li>
              ))}
            </ul>
          </ContentPanel>
        </div>
      </div>

      <ContentPanel title="Recent AI Processing Activity" flush>
        <ul className="divide-y divide-slate-200">
          {ACTIVITY.map((a) => (
            <li key={a.text} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-[13px]">
              <div className="min-w-0">
                <p className="text-slate-900">{a.text}</p>
                <p className="text-xs text-slate-500">{a.meta}</p>
              </div>
              <span className="shrink-0 text-xs text-slate-500">{a.time}</span>
            </li>
          ))}
        </ul>
      </ContentPanel>
    </>
  )
}
