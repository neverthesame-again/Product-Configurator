import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, Plus, Save, Search } from 'lucide-react'
import { DOC_CATEGORIES, REPOSITORY, type Product, type Row } from '@/data/mock'
import { formatDate } from '@/lib/utils'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/form'
import { ContentPanel, EmptyState, FilterPanel, FormField, PageHeader, StatusBadge, SummaryCard } from '@/components/page'
import { DataTable, type Column } from '@/components/data-table'

/* ---------- Document Repository ---------- */

export function DocumentRepository() {
  const navigate = useNavigate()
  const { startNewProduct, customRecords } = useStore()
  const [q, setQ] = React.useState('')
  const [category, setCategory] = React.useState('all')
  const [status, setStatus] = React.useState('all')

  const allDocs: Row[] = React.useMemo(() => {
    const customDocs: Row[] = Object.values(customRecords).flatMap((rec) =>
      rec.docs.map((d) => ({
        id: d.id,
        name: d.name,
        category: d.category,
        product: rec.product.name,
        pages: String(Math.max(8, Math.round(d.size / 95_000))),
        size: `${(d.size / (1024 * 1024)).toFixed(2)} MB`,
        uploaded: rec.product.updated,
        by: 'Vishnu Kosuru',
        status: 'Processed',
      })),
    )
    return [...customDocs, ...REPOSITORY]
  }, [customRecords])

  const rows = allDocs.filter((d) => {
    if (category !== 'all' && d.category !== category) return false
    if (status !== 'all' && d.status !== status) return false
    const s = q.trim().toLowerCase()
    return !s || [d.name, d.product, d.by].some((v) => v.toLowerCase().includes(s))
  })

  const columns: Column<Row>[] = [
    {
      key: 'name',
      header: 'Document Name',
      cell: (d) => (
        <div className="flex items-center gap-2.5">
          <FileText className="size-4 shrink-0 text-slate-400" />
          <span className="max-w-64 truncate font-medium text-slate-900" title={d.name}>{d.name}</span>
        </div>
      ),
    },
    { key: 'category', header: 'Document Type', cell: (d) => d.category },
    { key: 'product', header: 'Product', cell: (d) => <span className="block max-w-56 truncate" title={d.product}>{d.product}</span> },
    { key: 'pages', header: 'Pages', align: 'right', cell: (d) => <span className="tabular-nums">{d.pages}</span> },
    { key: 'size', header: 'Size', align: 'right', cell: (d) => <span className="tabular-nums">{d.size}</span> },
    { key: 'uploaded', header: 'Uploaded', cell: (d) => <span className="whitespace-nowrap tabular-nums">{formatDate(d.uploaded)}</span> },
    { key: 'by', header: 'Uploaded By', cell: (d) => d.by },
    { key: 'status', header: 'Status', cell: (d) => <StatusBadge status={d.status} /> },
  ]

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Home', to: '/dashboard' }, { label: 'Document Repository' }]}
        title="Document Repository"
        description="All documents uploaded for AI extraction, across products."
        actions={
          <Button onClick={() => { startNewProduct(); navigate('/workflow/upload') }}>
            <Plus /> Upload Documents
          </Button>
        }
      />
      <section className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-label="Summary metrics">
        <SummaryCard label="Total Documents" value={allDocs.length} />
        <SummaryCard label="Processed" value={allDocs.filter((d) => d.status === 'Processed').length} tone="success" />
        <SummaryCard label="Needs Review" value={allDocs.filter((d) => d.status === 'Needs Review').length} tone="warning" />
        <SummaryCard label="Failed" value={allDocs.filter((d) => d.status === 'Failed').length} tone="danger" />
      </section>
      <FilterPanel
        actions={
          <Button variant="outline" onClick={() => { setQ(''); setCategory('all'); setStatus('all') }}>
            Reset
          </Button>
        }
      >
        <FormField label="Search" htmlFor="repo-search" className="sm:col-span-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input id="repo-search" className="pl-8" placeholder="Document, product or uploader" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </FormField>
        <FormField label="Document Type" htmlFor="repo-category">
          <Select id="repo-category" value={category} onValueChange={setCategory} options={[{ value: 'all', label: 'All document types' }, ...DOC_CATEGORIES]} />
        </FormField>
        <FormField label="Status" htmlFor="repo-status">
          <Select id="repo-status" value={status} onValueChange={setStatus} options={[{ value: 'all', label: 'All statuses' }, 'Processed', 'Processing', 'Needs Review', 'Failed']} />
        </FormField>
      </FilterPanel>
      <ContentPanel title="Documents" flush>
        <DataTable columns={columns} rows={rows} rowKey={(d) => d.id} noun="documents" />
      </ContentPanel>
    </>
  )
}

/* ---------- Approvals ---------- */

export function Approvals() {
  const navigate = useNavigate()
  const { products, openProduct } = useStore()
  const [view, setView] = React.useState('In Review')
  const rows = products.filter((p) => (view === 'all' ? ['In Review', 'Approved', 'Rejected'].includes(p.status) : p.status === view))
  const n = (s: Product['status']) => products.filter((p) => p.status === s).length

  const columns: Column<Product>[] = [
    { key: 'name', header: 'Product Name', cell: (p) => <span className="block max-w-64 truncate font-medium text-slate-900" title={p.name}>{p.name}</span> },
    { key: 'insurer', header: 'Insurer', cell: (p) => <span className="block max-w-56 truncate">{p.insurer}</span> },
    { key: 'uin', header: 'UIN', cell: (p) => <span className="font-mono text-xs">{p.uin}</span> },
    { key: 'type', header: 'Product Type', cell: (p) => p.type },
    { key: 'updated', header: 'Last Updated', cell: (p) => <span className="whitespace-nowrap tabular-nums">{formatDate(p.updated)}</span> },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (p) => (
        <Button variant="outline" size="sm" onClick={() => { openProduct(p); navigate('/workflow/validation') }}>
          {p.status === 'In Review' ? 'Review' : 'View'}
        </Button>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Home', to: '/dashboard' }, { label: 'Approvals' }]}
        title="Approvals"
        description="Product configurations submitted for approval and their decisions."
      />
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="Summary metrics">
        <SummaryCard label="Awaiting Decision" value={n('In Review')} tone="info" />
        <SummaryCard label="Approved" value={n('Approved')} tone="success" />
        <SummaryCard label="Rejected" value={n('Rejected')} tone="danger" />
      </section>
      <ContentPanel
        title="Approval Requests"
        flush
        actions={
          <Select
            value={view}
            onValueChange={setView}
            options={[{ value: 'In Review', label: 'Awaiting decision' }, 'Approved', 'Rejected', { value: 'all', label: 'All requests' }]}
            className="h-8 w-44"
            aria-label="Filter approval requests"
          />
        }
      >
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(p) => p.id}
          noun="requests"
          empty={<EmptyState title="No approval requests" description="Nothing matches this view right now." />}
        />
      </ContentPanel>
    </>
  )
}

/* ---------- Settings ---------- */

export function SettingsPage() {
  const { notify } = useStore()
  const [s, setS] = React.useState({
    org: 'CoverNova Insurance Studio',
    regulator: 'IRDAI',
    currency: 'INR (₹)',
    confidence: '80',
    language: 'English',
    ocr: 'Enabled',
    approver: 'Compliance Head',
    notify: 'Email and in-app',
  })
  const set = (k: keyof typeof s) => (v: string) => setS({ ...s, [k]: v })
  const confidenceInvalid = !/^\d+$/.test(s.confidence) || Number(s.confidence) < 50 || Number(s.confidence) > 100

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Home', to: '/dashboard' }, { label: 'Settings' }]}
        title="Settings"
        description="Workspace preferences for extraction, validation and approvals."
        actions={
          <Button disabled={confidenceInvalid} onClick={() => notify('success', 'Settings saved.')}>
            <Save /> Save Settings
          </Button>
        }
      />
      <ContentPanel title="Organisation" description="Defaults applied to new product configurations.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <FormField label="Organisation Name" htmlFor="set-org">
            <Input id="set-org" value={s.org} onChange={(e) => set('org')(e.target.value)} />
          </FormField>
          <FormField label="Regulator" htmlFor="set-reg">
            <Select id="set-reg" value={s.regulator} onValueChange={set('regulator')} options={['IRDAI', 'PFRDA']} />
          </FormField>
          <FormField label="Default Currency" htmlFor="set-cur">
            <Select id="set-cur" value={s.currency} onValueChange={set('currency')} options={['INR (₹)', 'USD ($)', 'AED (د.إ)']} />
          </FormField>
        </div>
      </ContentPanel>
      <ContentPanel title="AI Extraction" description="Controls how documents are processed and when values are flagged for review.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <FormField
            label="Review Threshold (%)"
            htmlFor="set-conf"
            hint={confidenceInvalid ? <span className="text-red-600">Enter a whole number from 50 to 100.</span> : 'Values below this confidence are marked Needs Review.'}
          >
            <Input id="set-conf" inputMode="numeric" value={s.confidence} onChange={(e) => set('confidence')(e.target.value)} aria-invalid={confidenceInvalid} />
          </FormField>
          <FormField label="Document Language" htmlFor="set-lang">
            <Select id="set-lang" value={s.language} onValueChange={set('language')} options={['English', 'Hindi', 'English and Hindi']} />
          </FormField>
          <FormField label="OCR for Scanned Documents" htmlFor="set-ocr">
            <Select id="set-ocr" value={s.ocr} onValueChange={set('ocr')} options={['Enabled', 'Disabled']} />
          </FormField>
        </div>
      </ContentPanel>
      <ContentPanel title="Approvals and Notifications">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <FormField label="Default Approver Role" htmlFor="set-appr">
            <Select id="set-appr" value={s.approver} onValueChange={set('approver')} options={['Compliance Head', 'Appointed Actuary', 'Chief Product Officer']} />
          </FormField>
          <FormField label="Notify Me By" htmlFor="set-notify">
            <Select id="set-notify" value={s.notify} onValueChange={set('notify')} options={['Email and in-app', 'In-app only', 'Email only']} />
          </FormField>
        </div>
      </ContentPanel>
    </>
  )
}
