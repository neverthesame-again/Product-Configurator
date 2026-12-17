import * as React from 'react'
import { Link, NavLink, Navigate, useNavigate } from 'react-router-dom'
import { Check, ChevronDown, FileSearch, Lock, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { ContentPanel, EmptyState, PageHeader, ProgressIndicator, StatusBadge } from '@/components/page'

export const STEPS = [
  { id: 'upload', label: 'Upload Documents', path: '/workflow/upload', title: 'Create New Insurance Product', description: 'Upload the product filing and supporting documents. The AI engine extracts product information, rules and rate tables from them.' },
  { id: 'processing', label: 'AI Document Processing', path: '/workflow/processing', title: 'AI Document Processing', description: 'Documents are classified and analysed in ten extraction stages. Review flagged stages once processing completes.' },
  { id: 'configuration', label: 'Product Configuration', path: '/workflow/configuration/basic', title: 'Product Configuration Workspace', description: 'Review and edit the extracted configuration. Every value links back to its source document and page.' },
  { id: 'documents', label: 'Document Summary', path: '/workflow/documents', title: 'Document Summary', description: 'AI-generated summaries, key clauses and extracted information for each uploaded document.' },
  { id: 'validation', label: 'Validation & Approval', path: '/workflow/validation', title: 'Validation & Approval', description: 'Resolve review items, conflicts and errors, then submit the product configuration for approval.' },
] as const

export const CONFIG_SECTIONS = [
  { id: 'basic', label: 'Basic Product Information' },
  { id: 'benefits', label: 'Benefits & Riders' },
  { id: 'events', label: 'Policy Events' },
  { id: 'attributes', label: 'Event Attributes' },
  { id: 'validation-rules', label: 'Validation Rules' },
  { id: 'calculation-rules', label: 'Calculation Rules' },
  { id: 'terms', label: 'Product Terms & Conditions' },
  { id: 'rate-tables', label: 'Rate Tables' },
] as const

function WorkflowStepper({ current }: { current: number }) {
  const { active, isNew, reached, processed, docs } = useStore()
  const [open, setOpen] = React.useState(false)
  const done = Math.min(STEPS.length, Math.max(reached, current))
  const completed = (i: number) => i < done && i !== current
  const completedCount = STEPS.filter((_, i) => completed(i)).length + (reached >= STEPS.length ? 1 : 0)
  const count = Math.min(STEPS.length, completedCount)

  const reachable = (i: number) => {
    if (i === current) return true
    if (i >= 2) return processed
    if (i === 1) return processed || docs.some((d) => d.status === 'Uploaded')
    return true
  }

  return (
    <aside className="rounded-xl border border-slate-200/90 bg-white shadow-xs lg:sticky lg:top-0" aria-label="Workflow navigation">
      <div className="border-b border-slate-200 px-4 py-3.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{isNew ? 'New product setup' : 'Product configuration'}</p>
        <p className="mt-0.5 truncate text-sm font-semibold text-navy-900" title={active?.name}>
          {active?.name ?? 'No product selected'}
        </p>
        <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
          <span>
            {count} of {STEPS.length} steps complete
          </span>
          <span className="tabular-nums font-medium">{Math.round((count / STEPS.length) * 100)}%</span>
        </div>
        <ProgressIndicator value={(count / STEPS.length) * 100} tone={count === STEPS.length ? 'success' : 'default'} className="mt-1.5" label="Workflow completion" />
        <button
          type="button"
          className="mt-3 flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 lg:hidden"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
        >
          Step {current + 1} of {STEPS.length}: {STEPS[current].label}
          <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
        </button>
      </div>

      <ol className={cn('p-2', open ? 'block' : 'hidden', 'lg:block')}>
        {STEPS.map((step, i) => {
          const isCurrent = i === current
          const isDone = completed(i)
          const canOpen = reachable(i)
          const body = (
            <>
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                  isDone && 'border-emerald-600 bg-emerald-600 text-white',
                  isCurrent && 'border-navy-900 bg-navy-900 text-white',
                  !isDone && !isCurrent && 'border-slate-300 bg-white text-slate-500',
                )}
              >
                {isDone ? <Check className="size-3.5" /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate text-[13px] font-medium', isCurrent ? 'text-navy-900' : canOpen ? 'text-slate-700' : 'text-slate-400')}>
                  {step.label}
                </span>
                <span className="block text-xs text-slate-500">{isCurrent ? 'In progress' : isDone ? 'Completed' : 'Pending'}</span>
              </span>
              {!canOpen && <Lock className="size-3.5 shrink-0 text-slate-400" aria-label="Locked" />}
            </>
          )
          const rowClass = cn(
            'flex items-center gap-3 rounded-lg px-2.5 py-2 transition-colors',
            isCurrent && 'bg-navy-50 shadow-[inset_3px_0_0_var(--color-navy-900)]',
            canOpen && !isCurrent && 'hover:bg-slate-50',
          )
          return (
            <li key={step.id}>
              {canOpen ? (
                <Link to={step.path} className={rowClass} aria-current={isCurrent ? 'step' : undefined}>
                  {body}
                </Link>
              ) : (
                <div className={rowClass} aria-disabled>
                  {body}
                </div>
              )}
              {step.id === 'configuration' && isCurrent && (
                <ul className="mb-1 ml-[21px] mt-1 border-l border-slate-200 pl-3">
                  {CONFIG_SECTIONS.map((s, idx) => (
                    <li key={s.id}>
                      <NavLink
                        to={`/workflow/configuration/${s.id}`}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-600 transition-colors hover:bg-slate-50 hover:text-navy-900',
                            isActive && 'bg-navy-50 font-semibold text-navy-900 hover:bg-navy-50',
                          )
                        }
                      >
                        <span className="w-3.5 shrink-0 text-xs font-semibold text-slate-400">{String.fromCharCode(65 + idx)}</span>
                        <span className="truncate">{s.label}</span>
                      </NavLink>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ol>
    </aside>
  )
}

interface WorkflowLayoutProps {
  step: number
  actions?: React.ReactNode
  children: React.ReactNode
}

/** Two-column workflow workspace: ~25% workflow navigation, ~75% active step content. */
export function WorkflowLayout({ step, actions, children }: WorkflowLayoutProps) {
  const { active, products, processed, markReached, startNewProduct, openProduct } = useStore()
  const navigate = useNavigate()
  const meta = STEPS[step]
  const blocked = step >= 2 && !processed

  React.useEffect(() => {
    if (active && !blocked) markReached(step)
  }, [active, blocked, step, markReached])

  const createNew = () => {
    startNewProduct()
    navigate('/workflow/upload')
  }

  if (!active) {
    const registered = products.filter((p) => p.featured || p.custom)
    return (
      <>
        <PageHeader
          breadcrumbs={[{ label: 'Explore Plans', to: '/explore' }, { label: 'Config Studio' }]}
          title="Product Config Studio"
          description="Open one of your registered products to edit its rules & documents, or upload 1–3 documents to register a single new product."
          actions={
            <Button onClick={createNew}>
              <Plus /> Register New Product
            </Button>
          }
        />
        <ContentPanel
          title={`Registered Products (${registered.length})`}
          description="Includes the 4 built-in plans plus every custom product registered locally."
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {registered.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  openProduct(p)
                  navigate('/workflow/configuration/basic')
                }}
                className="flex flex-col items-start gap-1.5 rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-navy-400 hover:bg-slate-50/70"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="rounded-full bg-navy-50 px-2 py-0.5 text-[11px] font-semibold text-navy-800">
                    {p.custom ? 'Custom Registered' : p.type}
                  </span>
                  <StatusBadge status={p.status} />
                </div>
                <p className="mt-0.5 line-clamp-1 text-sm font-semibold text-navy-900">{p.name}</p>
                <p className="line-clamp-1 text-xs text-slate-500">{p.insurer}</p>
                <p className="font-mono text-[11px] text-slate-400">UIN: {p.uin}</p>
              </button>
            ))}
          </div>
        </ContentPanel>
      </>
    )
  }

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Home', to: '/explore' }, { label: 'Product Catalogue', to: '/products' }, { label: active.name }, { label: meta.label }]}
        title={meta.title}
        description={meta.description}
        status={<StatusBadge status={active.status} />}
        actions={
          <>
            {actions}
            <Button variant="outline" asChild>
              <Link to="/products">Exit to Products</Link>
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-4">
        <WorkflowStepper current={step} />
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-3">
          {blocked ? (
            <ContentPanel>
              <EmptyState
                icon={<FileSearch />}
                title="Documents have not been processed yet"
                description="This step becomes available once the uploaded documents have been processed by the AI extraction engine."
                action={
                  <Button asChild>
                    <Link to="/workflow/upload">Go to Upload Documents</Link>
                  </Button>
                }
              />
            </ContentPanel>
          ) : (
            children
          )}
        </div>
      </div>
    </>
  )
}

export function WorkflowIndex() {
  const { active, processed } = useStore()
  if (!active) return <WorkflowLayout step={2}>{null}</WorkflowLayout>
  return <Navigate to={processed ? '/workflow/configuration/basic' : '/workflow/upload'} replace />
}
