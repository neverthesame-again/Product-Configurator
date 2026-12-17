import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Calculator, ClipboardCheck, FileStack, Layers, Plus, SlidersHorizontal, Sparkles } from 'lucide-react'
import { FLAGSHIP_META, FLAGSHIP_PRODUCTS } from '@/data/flagshipProducts'
import { REPOSITORY, type Product } from '@/data/mock'
import { formatDate } from '@/lib/utils'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { ContentPanel, PageHeader, ProgressIndicator, StatusBadge, SummaryCard } from '@/components/page'
import { DataTable, type Column } from '@/components/data-table'
import { RotatingPlanOrb, Tilt3DCard } from '@/components/Visual3D'

const ACTIVITY = [
  { text: "LIC's Jeevan Arogya (512N266V03) policy integrated", meta: '31 pages · 140 Major Surgeries · 140 Day Care Procedures · Auto Step-Up + NCB', time: 'Just now' },
  { text: "LIC's Bima Jyoti (512N339V01) Annexure-4 GSV tables extracted", meta: '17 pages · ₹50/₹1,000 GA · 5 riders · 90% Policy Loan rules', time: '5 min ago' },
  { text: 'Aviva Life Shield Premium (122N136V01) payout & SA grid parsed', meta: '27 pages · 3 Payout Modes · Increasing/Decreasing SA · Early Exit F=60%/80%', time: '12 min ago' },
  { text: 'POS-Aviva Dhan Suraksha flagged for final UIN verification', meta: '17 pages · 5-Yr Payout Schedule & Year 3–11 GSV Table extracted', time: '20 min ago' },
]

export default function Dashboard() {
  const navigate = useNavigate()
  const { products, startNewProduct, openProduct } = useStore()
  const by = (fn: (p: Product) => boolean) => products.filter(fn).length
  const types = ['Health', 'Protection', 'Savings', 'Retirement'] as const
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
        <SummaryCard label="Total Products" value={products.length} hint="Includes 4 LIC & Aviva flagship plans" icon={<Layers />} />
        <SummaryCard label="In Configuration" value={by((p) => p.status === 'Draft' || p.status === 'Rejected')} hint="Draft or returned" icon={<SlidersHorizontal />} tone="warning" />
        <SummaryCard label="Pending Approval" value={queue.length} hint="Awaiting reviewer" icon={<ClipboardCheck />} tone="info" />
        <SummaryCard label="Documents Processed" value={REPOSITORY.filter((d) => d.status === 'Processed').length} hint={`of ${REPOSITORY.length} uploaded`} icon={<FileStack />} tone="success" />
      </section>

      <ContentPanel
        title="Integrated Flagship Plans (LIC & Aviva)"
        description="Official policy documents parsed into interactive customer simulators and full Studio configurations."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link to="/explore">
              Open Customer Showcase <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        }
      >
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {FLAGSHIP_PRODUCTS.map((fp) => {
            const meta = FLAGSHIP_META[fp.id]
            return (
              <Tilt3DCard key={fp.id} maxTilt={6} className="rounded-xl">
                <div className="glass-panel flex h-full flex-col justify-between rounded-xl border border-slate-200/90 p-4">
                  <div className="flex items-start gap-3">
                    <RotatingPlanOrb accent={meta.accent} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1 truncate text-[11px] font-semibold text-navy-700">
                          <Sparkles className="size-3 shrink-0 text-blue-600" /> {meta.badge}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-slate-500">{fp.uin}</span>
                      </div>
                      <p className="mt-1 text-sm font-bold text-navy-900">{fp.name}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{meta.keyMetricLabel}: <strong>{meta.keyMetricValue}</strong></p>
                    </div>
                  </div>
                  <div className="mt-3.5 flex gap-1.5">
                    <Button size="sm" className="btn-shine flex-1 rounded-lg" onClick={() => navigate(`/plans/${fp.id}`)}>
                      <Calculator className="size-3.5" /> Simulate
                    </Button>
                    <Button size="sm" variant="outline" className="rounded-lg bg-white" onClick={() => { openProduct(fp); navigate('/workflow/configuration/basic') }}>
                      Studio
                    </Button>
                  </div>
                </div>
              </Tilt3DCard>
            )
          })}
        </div>
      </ContentPanel>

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
