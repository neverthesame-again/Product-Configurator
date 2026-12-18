import * as React from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, FileText } from 'lucide-react'
import { getSummary, type DocCategory, type DocSummary, type Product, type WorkflowDoc } from '@/data/mock'
import { buildDocSummaryFromProfile } from '@/agents/productOnboardingAgent'
import type { AgentProfile } from '@/agents/onboardingTypes'
import { cn, formatBytes } from '@/lib/utils'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/form'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/overlay'
import { ActionBar, ContentPanel, EmptyState, StatusBadge } from '@/components/page'
import { DataTable, type Column } from '@/components/data-table'
import { WorkflowLayout } from '@/components/workflow'

function resolveSummary(category: DocCategory, active: Product | null, agentProfile?: AgentProfile | null): DocSummary {
  if (active && agentProfile) return buildDocSummaryFromProfile(category, active, agentProfile)
  return getSummary(category, active)
}

function DocumentViewer({ doc, page, setPage }: { doc: WorkflowDoc; page: number; setPage: (p: number) => void }) {
  const { active, customRecords } = useStore()
  const agentProfile = active ? customRecords[active.id]?.agentProfile : null
  const summary = resolveSummary(doc.category, active, agentProfile)
  const clauses = summary.clauses.filter((c) => c.page === page)
  const fields = summary.extracted.filter((e) => e.page === page)
  const hasContent = clauses.length + fields.length > 0
  const go = (p: number) => setPage(Math.max(1, Math.min(summary.pages, p)))

  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200/90">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Document Viewer</span>
        <div className="flex items-center gap-1.5 text-[13px] text-slate-600">
          <Button variant="outline" size="icon" aria-label="Previous page" disabled={page <= 1} onClick={() => go(page - 1)}>
            <ChevronLeft />
          </Button>
          <span>Page</span>
          <Input
            aria-label="Page number"
            inputMode="numeric"
            value={page}
            onChange={(e) => go(Number(e.target.value.replace(/\D/g, '')) || 1)}
            className="h-8 w-12 px-1 text-center tabular-nums"
          />
          <span>of {summary.pages}</span>
          <Button variant="outline" size="icon" aria-label="Next page" disabled={page >= summary.pages} onClick={() => go(page + 1)}>
            <ChevronRight />
          </Button>
        </div>
      </div>
      <div className="bg-slate-100 p-4">
        <div className="mx-auto flex min-h-[420px] w-full max-w-md flex-col gap-3 border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between border-b pb-2 text-[11px] text-slate-500">
            <span className="truncate">{doc.name}</span>
            <span className="shrink-0 tabular-nums">Page {page}</span>
          </div>
          {page === 1 && <p className="text-sm font-semibold text-slate-800">{doc.category}</p>}
          {clauses.map((c) => (
            <div key={c.ref} className="rounded border-l-2 border-amber-400 bg-amber-50 px-2.5 py-2 text-xs text-slate-800">
              <p className="font-semibold">
                {c.ref} · {c.title}
              </p>
              <p className="mt-0.5">{c.text}</p>
            </div>
          ))}
          {fields.map((f) => (
            <div key={f.label} className="rounded border-l-2 border-sky-500 bg-sky-50 px-2.5 py-2 text-xs text-slate-800">
              <span className="font-semibold">{f.label}:</span> {f.value}
            </div>
          ))}
          <div className="flex flex-col gap-2 pt-1" aria-hidden>
            {Array.from({ length: hasContent ? 6 : 12 }).map((_, i) => (
              <div key={i} className="h-2 rounded bg-slate-100" style={{ width: `${[96, 88, 93, 72, 90, 84][i % 6]}%` }} />
            ))}
          </div>
          <p className="mt-auto text-[11px] text-slate-400">
            {hasContent ? 'Highlighted regions were used for extraction.' : 'No information was extracted from this page.'}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t px-3 py-2 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-amber-400" /> Important clause
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-sky-500" /> Extracted value
        </span>
      </div>
    </div>
  )
}

export default function DocumentSummary() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { docs, active, customRecords } = useStore()
  const agentProfile = active ? customRecords[active.id]?.agentProfile : null
  const uploaded = docs.filter((d) => d.status === 'Uploaded')
  const fromParam = uploaded.find((d) => d.category === params.get('type'))
  const [selectedId, setSelectedId] = React.useState<string | undefined>(fromParam?.id ?? uploaded[0]?.id)
  const [page, setPage] = React.useState(Number(params.get('page')) || 1)
  const detailRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (fromParam) {
      setSelectedId(fromParam.id)
      setPage(Number(params.get('page')) || 1)
    }
  }, [fromParam, params])

  const selected = uploaded.find((d) => d.id === selectedId)
  const summary = selected ? resolveSummary(selected.category, active, agentProfile) : undefined
  const select = (d: WorkflowDoc) => {
    setSelectedId(d.id)
    setPage(1)
    window.setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0)
  }

  const columns: Column<WorkflowDoc>[] = [
    {
      key: 'name',
      header: 'Document Name',
      cell: (d) => (
        <div className="flex items-center gap-2.5">
          <FileText className="size-4 shrink-0 text-slate-400" />
          <span className="max-w-60 truncate font-medium text-navy-800" title={d.name}>
            {d.name}
          </span>
        </div>
      ),
    },
    { key: 'type', header: 'Document Type', cell: (d) => d.category },
    { key: 'desc', header: 'Brief Description', cell: (d) => <span className="block min-w-56 max-w-xs whitespace-normal text-slate-600">{resolveSummary(d.category, active, agentProfile).description}</span> },
    { key: 'key', header: 'Key Info', align: 'right', cell: (d) => <span className="tabular-nums">{resolveSummary(d.category, active, agentProfile).keyInfo.length}</span> },
    { key: 'clauses', header: 'Clauses', align: 'right', cell: (d) => <span className="tabular-nums">{resolveSummary(d.category, active, agentProfile).clauses.length}</span> },
    { key: 'fields', header: 'Extracted', align: 'right', cell: (d) => <span className="tabular-nums">{resolveSummary(d.category, active, agentProfile).extracted.length}</span> },
    { key: 'pages', header: 'Pages', align: 'right', cell: (d) => <span className="tabular-nums">{resolveSummary(d.category, active, agentProfile).pages}</span> },
    { key: 'status', header: 'Processing Status', cell: () => <StatusBadge status="Processed" /> },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (d) => (
        <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); select(d) }}>
          View Summary
        </Button>
      ),
    },
  ]

  return (
    <WorkflowLayout step={3}>
      <ContentPanel title="Processed Documents" description="Select a document to view its detailed summary and source pages." flush>
        <DataTable
          columns={columns}
          rows={uploaded}
          rowKey={(d) => d.id}
          noun="documents"
          onRowClick={select}
          selectedKey={selectedId}
          empty={<EmptyState icon={<FileText />} title="No processed documents" description="Upload and process documents to see their summaries here." />}
        />
      </ContentPanel>

      {selected && summary && (
        <div ref={detailRef} className="scroll-mt-5">
          <ContentPanel
            title={selected.name}
            description={`${selected.category} · ${summary.pages} pages · ${formatBytes(selected.size)}`}
            actions={<StatusBadge status="Processed" />}
          >
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              <DocumentViewer doc={selected} page={Math.min(page, summary.pages)} setPage={setPage} />
              <Tabs defaultValue="summary" className="min-w-0">
                <TabsList>
                  <TabsTrigger value="summary">Summary</TabsTrigger>
                  <TabsTrigger value="clauses">Important Clauses ({summary.clauses.length})</TabsTrigger>
                  <TabsTrigger value="extracted">Extracted Information ({summary.extracted.length})</TabsTrigger>
                </TabsList>
                <TabsContent value="summary" className="space-y-4 pt-4">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Brief Description</h3>
                    <p className="mt-1 text-[13px] text-slate-700">{summary.description}</p>
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Key Information Identified</h3>
                    <ul className="mt-1.5 space-y-1.5 text-[13px] text-slate-700">
                      {summary.keyInfo.map((k) => (
                        <li key={k} className="flex gap-2">
                          <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-navy-500" />
                          {k}
                        </li>
                      ))}
                    </ul>
                  </div>
                </TabsContent>
                <TabsContent value="clauses" className="pt-2">
                  <ul className="divide-y divide-slate-200">
                    {summary.clauses.map((c) => (
                      <li key={c.ref}>
                        <button onClick={() => setPage(c.page)} className={cn('flex w-full items-start justify-between gap-3 px-1 py-2.5 text-left hover:bg-slate-50', page === c.page && 'bg-amber-50/60')}>
                          <span className="min-w-0 text-[13px]">
                            <span className="font-medium text-slate-900">
                              {c.ref} · {c.title}
                            </span>
                            <span className="mt-0.5 block text-slate-600">{c.text}</span>
                          </span>
                          <span className="shrink-0 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs text-slate-600">p.{c.page}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </TabsContent>
                <TabsContent value="extracted" className="pt-2">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                        <th scope="col" className="h-9 px-1">Field</th>
                        <th scope="col" className="h-9 px-1">Extracted Value</th>
                        <th scope="col" className="h-9 px-1 text-right">Page</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.extracted.map((e) => (
                        <tr key={e.label} className={cn('border-b last:border-0', page === e.page && 'bg-sky-50/70')}>
                          <td className="px-1 py-2 font-medium text-slate-900">{e.label}</td>
                          <td className="px-1 py-2 text-slate-700">{e.value}</td>
                          <td className="px-1 py-2 text-right">
                            <button type="button" onClick={() => setPage(e.page)} className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-50" aria-label={`Go to page ${e.page}`}>
                              p.{e.page}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TabsContent>
              </Tabs>
            </div>
          </ContentPanel>
        </div>
      )}

      <ActionBar>
        <Button variant="outline" asChild>
          <Link to="/workflow/configuration/rate-tables">
            <ArrowLeft /> Back to Configuration
          </Link>
        </Button>
        <Button onClick={() => navigate('/workflow/validation')}>
          Continue to Validation <ArrowRight />
        </Button>
      </ActionBar>
    </WorkflowLayout>
  )
}
