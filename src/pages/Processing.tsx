import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Check, Circle, FileText, LoaderCircle, Sparkles, TriangleAlert } from 'lucide-react'
import { EVENTS } from '@/data/mock'
import { cn } from '@/lib/utils'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { ActionBar, ContentPanel, EmptyState, Notice, ProgressIndicator, StatusBadge } from '@/components/page'
import { WorkflowLayout } from '@/components/workflow'

const TICKS_PER_STAGE = 10
const TICK_MS = 130

type StageStatus = 'Pending' | 'Processing' | 'Completed' | 'Needs Review'

export default function Processing() {
  const navigate = useNavigate()
  const { docs, processed, config, validation, completeProcessing } = useStore()
  const uploadedDocs = docs.filter((d) => d.status === 'Uploaded')
  const issues = validation.filter((v) => v.status !== 'Verified').length

  const stages: { name: string; description: string; items?: string; review?: string }[] = [
    { name: 'Document Classification', description: 'Identifying each document type and its structure.', items: `${uploadedDocs.length} documents` },
    { name: 'Product Information Extraction', description: 'Reading insurer, product name, UIN, dates and product classification.', items: '9 fields' },
    { name: 'Benefits & Riders Identification', description: 'Locating base benefits, optional riders and their eligibility conditions.', items: `${config.benefits.length} benefits · ${config.riders.length} riders` },
    { name: 'Policy Events Identification', description: 'Mapping policy lifecycle events described across the documents.', items: `${EVENTS.length} events` },
    { name: 'Event Attributes Extraction', description: 'Extracting the data attributes captured at each policy event.', items: `${config.attributes.length} attributes` },
    { name: 'Business Rules Extraction', description: 'Deriving validation rules and conditions from policy wording.', items: `${config.validationRules.length} rules` },
    { name: 'Calculation Rules Extraction', description: 'Capturing premium, benefit and surrender value formulas.', items: `${config.calcRules.length} formulas` },
    { name: 'Rate Tables Extraction', description: 'Parsing premium rate annexures, loadings and discounts.', items: `${config.rateTables.length} tables`, review: 'One modal factor exceeds the filed cap.' },
    { name: 'Document Summary Generation', description: 'Summarising key information and important clauses per document.', items: `${uploadedDocs.length} summaries` },
    { name: 'Cross-Document Validation', description: 'Comparing extracted values across documents for conflicts and gaps.', items: `${issues} items to review`, review: 'Conflicting and missing values were found.' },
  ]

  const total = stages.length * TICKS_PER_STAGE
  const [tick, setTick] = React.useState(processed ? total : 0)
  const [autoOpen, setAutoOpen] = React.useState(!processed)
  const running = tick < total && uploadedDocs.length > 0
  const finished = tick >= total

  React.useEffect(() => {
    if (!running) return
    const t = window.setInterval(() => setTick((v) => Math.min(total, v + 1)), TICK_MS)
    return () => window.clearInterval(t)
  }, [running, total])

  React.useEffect(() => {
    if (finished && !processed) completeProcessing()
  }, [finished, processed, completeProcessing])

  // After successful processing, move on to the configuration workspace.
  React.useEffect(() => {
    if (!finished || !autoOpen) return
    const t = window.setTimeout(() => navigate('/workflow/configuration/basic'), 3200)
    return () => window.clearTimeout(t)
  }, [finished, autoOpen, navigate])

  const statusOf = (i: number): StageStatus => {
    const start = i * TICKS_PER_STAGE
    if (tick >= start + TICKS_PER_STAGE) return stages[i].review ? 'Needs Review' : 'Completed'
    if (tick >= start) return 'Processing'
    return 'Pending'
  }
  const progressOf = (i: number) => Math.max(0, Math.min(100, ((tick - i * TICKS_PER_STAGE) / TICKS_PER_STAGE) * 100))
  const doneCount = stages.filter((_, i) => ['Completed', 'Needs Review'].includes(statusOf(i))).length
  const reviewCount = stages.filter((_, i) => statusOf(i) === 'Needs Review').length
  const overall = (tick / total) * 100

  if (uploadedDocs.length === 0) {
    return (
      <WorkflowLayout step={1}>
        <ContentPanel>
          <EmptyState
            icon={<FileText />}
            title="No uploaded documents to process"
            description="Upload at least one document before starting AI processing."
            action={
              <Button asChild>
                <Link to="/workflow/upload">Go to Upload Documents</Link>
              </Button>
            }
          />
        </ContentPanel>
      </WorkflowLayout>
    )
  }

  return (
    <WorkflowLayout step={1}>
      {finished && (
        <Notice
          tone="success"
          title="Processing complete"
          action={
            autoOpen ? (
              <Button variant="ghost" size="sm" onClick={() => setAutoOpen(false)}>
                Stay on this page
              </Button>
            ) : undefined
          }
        >
          {stages.length - reviewCount} stages completed and {reviewCount} need review.{' '}
          {autoOpen ? 'Opening the configuration workspace…' : 'Extracted information is available in the configuration workspace.'}
        </Notice>
      )}

      <ContentPanel
        title="Extraction Progress"
        description={`${uploadedDocs.length} ${uploadedDocs.length === 1 ? 'document' : 'documents'} · ${uploadedDocs.map((d) => d.category).join(', ')}`}
        actions={<StatusBadge status={finished ? 'Completed' : 'Processing'} />}
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-2xl font-semibold tabular-nums text-navy-900">{Math.round(overall)}%</p>
            <p className="text-[13px] text-slate-600">
              {doneCount} of {stages.length} stages finished
              {!finished && ` · currently ${stages[Math.min(stages.length - 1, Math.floor(tick / TICKS_PER_STAGE))].name.toLowerCase()}`}
            </p>
          </div>
          <div className="flex items-center gap-2 text-[13px] text-slate-600">
            <Sparkles className="size-4 text-blue-600" />
            AI extraction engine · model v4.2
          </div>
        </div>
        <ProgressIndicator value={overall} tone={finished ? 'success' : 'default'} className="mt-3 h-2" label="Overall processing progress" />
      </ContentPanel>

      <ContentPanel title="Processing Stages" description="Each stage reports its own status and the number of items extracted." flush>
        <ol>
          {stages.map((stage, i) => {
            const status = statusOf(i)
            return (
              <li
                key={stage.name}
                className={cn('grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 border-b px-5 py-3 last:border-0 md:grid-cols-[auto_1fr_160px_150px_130px]', status === 'Processing' && 'bg-blue-50/50')}
              >
                <span
                  className={cn(
                    'flex size-7 items-center justify-center rounded-full border text-xs font-semibold',
                    status === 'Completed' && 'border-emerald-600 bg-emerald-600 text-white',
                    status === 'Needs Review' && 'border-amber-500 bg-amber-500 text-white',
                    status === 'Processing' && 'border-blue-600 bg-white text-blue-600',
                    status === 'Pending' && 'border-slate-300 bg-white text-slate-400',
                  )}
                >
                  {status === 'Completed' && <Check className="size-4" />}
                  {status === 'Needs Review' && <TriangleAlert className="size-3.5" />}
                  {status === 'Processing' && <LoaderCircle className="size-4 animate-spin" />}
                  {status === 'Pending' && <Circle className="size-2 fill-current" />}
                </span>
                <div className="min-w-0">
                  <p className={cn('text-[13px] font-medium', status === 'Pending' ? 'text-slate-500' : 'text-slate-900')}>
                    {i + 1}. {stage.name}
                  </p>
                  <p className="text-xs text-slate-500">{status === 'Needs Review' ? stage.review : stage.description}</p>
                </div>
                <div className="col-start-2 flex items-center gap-2 md:col-start-auto">
                  <ProgressIndicator
                    value={status === 'Pending' ? 0 : status === 'Processing' ? progressOf(i) : 100}
                    tone={status === 'Completed' ? 'success' : status === 'Needs Review' ? 'warning' : 'default'}
                    label={`${stage.name} progress`}
                  />
                  <span className="w-9 shrink-0 text-right text-xs tabular-nums text-slate-500">
                    {status === 'Pending' ? '0%' : status === 'Processing' ? `${Math.round(progressOf(i))}%` : '100%'}
                  </span>
                </div>
                <p className="col-start-2 text-xs text-slate-600 md:col-start-auto md:text-[13px]">
                  {status === 'Completed' || status === 'Needs Review' ? stage.items : <span className="text-slate-400">—</span>}
                </p>
                <div className="col-start-2 md:col-start-auto md:justify-self-end">
                  <StatusBadge status={status} />
                </div>
              </li>
            )
          })}
        </ol>
      </ContentPanel>

      <ActionBar left={finished ? null : <span>Extraction usually completes in under a minute.</span>}>
        <Button variant="outline" asChild>
          <Link to="/workflow/upload">Back to Documents</Link>
        </Button>
        <Button disabled={!finished} onClick={() => navigate('/workflow/configuration/basic')}>
          Open Configuration Workspace <ArrowRight />
        </Button>
      </ActionBar>
    </WorkflowLayout>
  )
}
