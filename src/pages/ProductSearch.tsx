import * as React from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Calculator, ClipboardCheck, Ellipsis, FileText, Layers, PencilLine, Plus, Search, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-react'
import type { Product } from '@/data/mock'
import { formatDate } from '@/lib/utils'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/form'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/overlay'
import { ContentPanel, EmptyState, FilterPanel, FormField, PageHeader, StatusBadge, SummaryCard } from '@/components/page'
import { DataTable, type Column } from '@/components/data-table'

const EMPTY = { q: '', type: 'all', lob: 'all', status: 'all' }

export default function ProductSearch() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { products, startNewProduct, openProduct } = useStore()
  const urlQuery = params.get('q') ?? ''
  const [draft, setDraft] = React.useState({ ...EMPTY, q: urlQuery })
  const [applied, setApplied] = React.useState({ ...EMPTY, q: urlQuery })
  const [loading, setLoading] = React.useState(true)

  // Global header search lands here with ?q=
  React.useEffect(() => {
    setDraft((d) => ({ ...d, q: urlQuery }))
    setApplied((a) => ({ ...a, q: urlQuery }))
  }, [urlQuery])

  React.useEffect(() => {
    setLoading(true)
    const t = window.setTimeout(() => setLoading(false), 450)
    return () => window.clearTimeout(t)
  }, [applied])

  const apply = () => {
    setApplied(draft)
    setParams(draft.q.trim() ? { q: draft.q.trim() } : {}, { replace: true })
  }
  const reset = () => {
    setDraft(EMPTY)
    setApplied(EMPTY)
    setParams({}, { replace: true })
  }

  const rows = products.filter((p) => {
    const q = applied.q.trim().toLowerCase()
    if (q && ![p.name, p.insurer, p.uin].some((v) => v.toLowerCase().includes(q))) return false
    if (applied.type !== 'all' && p.type !== applied.type) return false
    if (applied.lob !== 'all' && p.lob !== applied.lob) return false
    if (applied.status !== 'all' && p.status !== applied.status) return false
    return true
  })

  const open = (p: Product, path = '/workflow/configuration/basic') => {
    openProduct(p)
    navigate(path)
  }
  const createNew = () => {
    startNewProduct()
    navigate('/workflow/upload')
  }
  const count = (s: Product['status']) => products.filter((p) => p.status === s).length

  const columns: Column<Product>[] = [
    {
      key: 'name',
      header: 'Product Name',
      cell: (p) => (
        <div className="flex items-center gap-2">
          <button className="max-w-60 truncate text-left font-medium text-navy-800 hover:underline" onClick={() => open(p)} title={p.name}>
            {p.name}
          </button>
          {p.featured && (
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-200 bg-cyan-50 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-800">
              <Sparkles className="size-2.5" /> Flagship
            </span>
          )}
        </div>
      ),
    },
    { key: 'insurer', header: 'Insurer', cell: (p) => <span className="block max-w-56 truncate" title={p.insurer}>{p.insurer}</span> },
    { key: 'uin', header: 'UIN', cell: (p) => <span className="font-mono text-xs">{p.uin}</span> },
    { key: 'type', header: 'Product Type', cell: (p) => p.type },
    { key: 'lob', header: 'Line of Business', cell: (p) => p.lob },
    { key: 'updated', header: 'Last Updated', cell: (p) => <span className="whitespace-nowrap tabular-nums">{formatDate(p.updated)}</span> },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (p) => (
        <div className="flex justify-end gap-1">
          {p.featured && (
            <Button variant="secondary" size="sm" onClick={() => navigate(`/plans/${p.id}`)}>
              <Calculator className="size-3.5" /> Simulate
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => open(p)}>
            Configure
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={`More actions for ${p.name}`}>
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {p.featured && (
                <DropdownMenuItem onSelect={() => navigate(`/plans/${p.id}`)}>
                  <Calculator /> Interactive simulator
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => open(p)}>
                <SlidersHorizontal /> Open configuration
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => open(p, '/workflow/documents')}>
                <FileText /> Document summary
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => open(p, '/workflow/validation')}>
                <ClipboardCheck /> Validation &amp; approval
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Home', to: '/dashboard' }, { label: 'Product Search' }]}
        title="Insurance Products"
        description="Search the product catalogue, open a product configuration, or create a new product from its filing documents."
        actions={
          <Button onClick={createNew}>
            <Plus /> Create New Product
          </Button>
        }
      />

      <section className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-label="Summary metrics">
        <SummaryCard label="Total Products" value={products.length} hint="Includes 4 LIC & Aviva PDF plans" icon={<Layers />} />
        <SummaryCard label="Active" value={count('Active')} hint="Live in policy administration" icon={<ShieldCheck />} tone="success" />
        <SummaryCard label="In Review" value={count('In Review')} hint="Awaiting approval" icon={<ClipboardCheck />} tone="info" />
        <SummaryCard label="Draft" value={count('Draft')} hint="Configuration in progress" icon={<PencilLine />} tone="warning" />
      </section>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          apply()
        }}
      >
        <FilterPanel
          actions={
            <>
              <Button variant="outline" onClick={reset}>
                Reset
              </Button>
              <Button type="submit">Apply Filters</Button>
            </>
          }
        >
          <FormField label="Search" htmlFor="product-search">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="product-search"
                className="pl-8"
                placeholder="Product name, insurer or UIN"
                value={draft.q}
                onChange={(e) => setDraft({ ...draft, q: e.target.value })}
              />
            </div>
          </FormField>
          <FormField label="Product Type" htmlFor="filter-type">
            <Select id="filter-type" value={draft.type} onValueChange={(v) => setDraft({ ...draft, type: v })} options={[{ value: 'all', label: 'All product types' }, 'Health', 'Protection', 'Savings', 'Retirement']} />
          </FormField>
          <FormField label="Line of Business" htmlFor="filter-lob">
            <Select id="filter-lob" value={draft.lob} onValueChange={(v) => setDraft({ ...draft, lob: v })} options={[{ value: 'all', label: 'All lines of business' }, 'Individual', 'Group']} />
          </FormField>
          <FormField label="Product Status" htmlFor="filter-status">
            <Select id="filter-status" value={draft.status} onValueChange={(v) => setDraft({ ...draft, status: v })} options={[{ value: 'all', label: 'All statuses' }, 'Active', 'Approved', 'In Review', 'Draft', 'Rejected', 'Withdrawn']} />
          </FormField>
        </FilterPanel>
      </form>

      <ContentPanel title="Products" description="Select a product to open its configuration workspace." flush>
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(p) => p.id}
          loading={loading}
          noun="products"
          empty={
            <EmptyState
              icon={<Search />}
              title="No products match your search"
              description="Try a different product name, insurer or UIN, or clear the filters."
              action={
                <Button variant="outline" onClick={reset}>
                  Clear Filters
                </Button>
              }
            />
          }
        />
      </ContentPanel>
    </>
  )
}
