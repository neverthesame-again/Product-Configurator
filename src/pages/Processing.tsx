import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  Circle,
  Compass,
  ExternalLink,
  FileText,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from 'lucide-react'
import type { AgentStepStatus } from '@/agents/onboardingTypes'
import { cn } from '@/lib/utils'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { ActionBar, ContentPanel, EmptyState, Notice, ProgressIndicator, StatusBadge } from '@/components/page'
import { DeviationModelDashboard } from '@/components/DeviationModelDashboard'
import { WorkflowLayout } from '@/components/workflow'

function formatDuration(ms: number): string {
  if (ms < 1000) return '<1s'
  const sec = ms / 1000
  return sec < 10 ? `${sec.toFixed(1)}s` : `${Math.round(sec)}s`
}

function stepBadge(status: AgentStepStatus): string {
  switch (status) {
    case 'done':
      return 'Completed'
    case 'running':
      return 'Processing'
    case 'warning':
      return 'Needs Review'
    case 'error':
      return 'Error'
    default:
      return 'Pending'
  }
}

export default function Processing() {
  const navigate = useNavigate()
  const { docs, processed, active, agentRun, runOnboardingAgent } = useStore()
  const uploadedDocs = docs.filter((d) => d.status === 'Uploaded')
  const [logOpen, setLogOpen] = React.useState(false)
  const [now, setNow] = React.useState(() => Date.now())

  // Launch the Product Onboarding Agent automatically when arriving with newly uploaded documents
  React.useEffect(() => {
    if (!processed && agentRun.status === 'idle' && uploadedDocs.length > 0) {
      void runOnboardingAgent()
    }
  }, [processed, agentRun.status, uploadedDocs.length, runOnboardingAgent])

  // Live elapsed timer while the agent is actively working
  React.useEffect(() => {
    if (agentRun.status !== 'running') return
    const t = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(t)
  }, [agentRun.status])

  if (uploadedDocs.length === 0) {
    return (
      <WorkflowLayout step={1}>
        <ContentPanel>
          <EmptyState
            icon={<FileText />}
            title="No uploaded documents to analyse"
            description="Upload 1 to 3 product documents so the Product Onboarding Agent can read and register the product."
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

  const steps = agentRun.steps
  const completedSteps = steps.filter((s) => s.status === 'done' || s.status === 'warning').length
  const runningSteps = steps.filter((s) => s.status === 'running')
  const warningSteps = steps.filter((s) => s.status === 'warning').length
  const isRunning = agentRun.status === 'running'
  const isDone = agentRun.status === 'done'
  const isError = agentRun.status === 'error'

  const overall = isDone
    ? 100
    : Math.min(96, Math.round(((completedSteps + runningSteps.length * 0.45) / Math.max(1, steps.length)) * 100))

  const elapsedMs = agentRun.startedAt
    ? (agentRun.finishedAt ?? now) - agentRun.startedAt
    : 0

  const preview = agentRun.profile ?? agentRun.preview
  const targetProductId = agentRun.productId ?? active?.id ?? null

  return (
    <WorkflowLayout step={1}>
      {isDone && (
        <Notice
          tone="success"
          title={`Product onboarded & live in CoverNova${preview.name ? ` — ${preview.name}` : ''}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => navigate('/workflow/configuration/calculation-rules')}>
                <Sparkles className="size-3.5" /> Inspect &amp; Simulate Groovy Script
              </Button>
              {targetProductId && (
                <Button size="sm" variant="outline" onClick={() => navigate(`/plans/${targetProductId}`)}>
                  Open Plan Page <ExternalLink className="size-3.5" />
                </Button>
              )}
              <Button size="sm" onClick={() => navigate('/explore')}>
                <Compass className="size-3.5" /> View in Explore Plans
              </Button>
            </div>
          }
        >
          Completed in {formatDuration(elapsedMs)} · {steps.length - warningSteps} steps clean
          {warningSteps > 0 ? ` · ${warningSteps} with review notes` : ''}. This product is now active across Explore Plans, Guided Buyer Advisor, and Instant Illustrations.
        </Notice>
      )}

      {isError && (
        <Notice
          tone="error"
          title="Product Onboarding Agent could not complete"
          action={
            <Button size="sm" variant="outline" onClick={() => void runOnboardingAgent()}>
              <RotateCcw className="size-3.5" /> Retry Agent
            </Button>
          }
        >
          {agentRun.error || 'An unexpected error occurred while reading the uploaded document(s).'}
        </Notice>
      )}

      {/* Overall Progress Panel */}
      <ContentPanel
        title="Product Onboarding Agent"
        description={`${uploadedDocs.length} ${uploadedDocs.length === 1 ? 'document' : 'documents'} · ${uploadedDocs.map((d) => d.name).join(', ')}`}
        actions={
          <StatusBadge
            status={isDone ? 'Completed' : isError ? 'Error' : 'Processing'}
          />
        }
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-2xl font-semibold tabular-nums text-navy-900">{overall}%</p>
            <p className="text-[13px] text-slate-600">
              {completedSteps} of {steps.length} agent steps finished
              {isRunning && runningSteps.length > 0 && ` · currently ${runningSteps.map((s) => s.title.toLowerCase()).join(' & ')}`}
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <Bot className={cn('size-4 text-navy-700', isRunning && 'animate-pulse')} />
            <span>Autonomous document reader &amp; catalogue builder</span>
            {elapsedMs > 0 && (
              <span className="border-l border-slate-300 pl-2 font-mono text-[11px] tabular-nums text-slate-500">
                {formatDuration(elapsedMs)}
              </span>
            )}
          </div>
        </div>
        <ProgressIndicator
          value={overall}
          tone={isDone ? 'success' : isError ? 'warning' : 'default'}
          className="mt-3 h-2"
          label="Product Onboarding Agent progress"
        />
      </ContentPanel>

      {/* Main 2-column grid: Agent Steps + Live Extracted Preview */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Live Agent Pipeline Steps */}
        <div className="xl:col-span-7">
          <ContentPanel
            title="Live Agent Pipeline"
            description="Reads the uploaded document(s), extracts policy rules, maps BaNCS pricing and publishes the product."
            flush
          >
            <ol>
              {steps.map((step, i) => {
                const stepDuration =
                  step.startedAt && (step.finishedAt || step.status === 'running')
                    ? (step.finishedAt ?? now) - step.startedAt
                    : null
                return (
                  <li
                    key={step.id}
                    className={cn(
                      'grid grid-cols-[auto_1fr_auto] items-center gap-x-3.5 gap-y-1.5 border-b border-slate-200/80 px-5 py-3.5 last:border-0',
                      step.status === 'running' && 'bg-sky-50/50',
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-7 items-center justify-center rounded-full border text-xs font-semibold',
                        step.status === 'done' && 'border-emerald-600 bg-emerald-600 text-white',
                        step.status === 'warning' && 'border-amber-500 bg-amber-500 text-white',
                        step.status === 'error' && 'border-red-600 bg-red-600 text-white',
                        step.status === 'running' && 'border-sky-600 bg-white text-sky-600',
                        step.status === 'pending' && 'border-slate-300 bg-white text-slate-400',
                      )}
                    >
                      {step.status === 'done' && <Check className="size-4" />}
                      {(step.status === 'warning' || step.status === 'error') && <TriangleAlert className="size-3.5" />}
                      {step.status === 'running' && <LoaderCircle className="size-4 animate-spin" />}
                      {step.status === 'pending' && <Circle className="size-2 fill-current" />}
                    </span>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className={cn('text-[13px] font-semibold', step.status === 'pending' ? 'text-slate-500' : 'text-slate-900')}>
                          {i + 1}. {step.title}
                        </p>
                        {step.metric && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {step.metric}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">{step.detail || step.description}</p>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <StatusBadge status={stepBadge(step.status)} />
                      {stepDuration !== null && (
                        <span className="font-mono text-[11px] tabular-nums text-slate-400">
                          {formatDuration(stepDuration)}
                        </span>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          </ContentPanel>
        </div>

        {/* Right: Live Extracted Product Profile Preview */}
        <div className="xl:col-span-5">
          <ContentPanel
            title="Extracted Product Snapshot"
            description="Populates live as the agent reads your uploaded document(s)."
            actions={
              preview.confidence !== undefined ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                  <ShieldCheck className="size-3.5" /> {Math.round(preview.confidence * 100)}% confidence
                </span>
              ) : isRunning ? (
                <span className="inline-flex items-center gap-1 text-xs text-sky-700">
                  <LoaderCircle className="size-3.5 animate-spin" /> Reading…
                </span>
              ) : null
            }
          >
            {!preview.name ? (
              <div className="flex flex-col items-center justify-center gap-2.5 py-10 text-center text-xs text-slate-500">
                <Sparkles className="size-6 animate-pulse text-navy-600" />
                <p className="font-medium text-slate-700">Reading product document(s)…</p>
                <p className="max-w-xs">
                  Identity, eligibility, benefits, riders and sample BaNCS pricing will appear here as soon as the agent extracts them.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Identity header */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {preview.badge && (
                      <span className="rounded-full bg-navy-900 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        {preview.badge}
                      </span>
                    )}
                    {preview.type && (
                      <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800">
                        {preview.type}
                      </span>
                    )}
                    {preview.uin && (
                      <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700">
                        UIN {preview.uin}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-base font-bold text-navy-900">{preview.name}</h3>
                  {preview.insurer && <p className="text-xs text-slate-600">{preview.insurer}</p>}
                  {preview.summary && <p className="mt-2 text-xs leading-relaxed text-slate-700">{preview.summary}</p>}
                </div>

                {/* Key metric + Sample BaNCS Quote */}
                {(preview.keyMetricValue || preview.samplePremium) && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {preview.keyMetricValue && (
                      <div className="rounded-xl border border-navy-200/80 bg-navy-50/60 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-700">
                          {preview.keyMetricLabel || 'Highlight'}
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-navy-900">{preview.keyMetricValue}</p>
                      </div>
                    )}
                    {preview.samplePremium && (
                      <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                          Sample Quote ({preview.samplePremium.ratingBasis})
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-emerald-950">
                          ₹{preview.samplePremium.annualPremiumWithGst.toLocaleString('en-IN')}/yr
                        </p>
                        <p className="text-[11px] text-emerald-800/80">
                          Age {preview.samplePremium.age} · SA ₹{(preview.samplePremium.sumAssured / 100_000).toFixed(1)}L · incl. {preview.samplePremium.gstPct}% GST
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Perks */}
                {preview.perks && preview.perks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {preview.perks.map((perk) => (
                      <span
                        key={perk}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                      >
                        <Check className="size-3 text-emerald-600" /> {perk}
                      </span>
                    ))}
                  </div>
                )}

                {/* Eligibility summary */}
                {preview.eligibility && (
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
                    <div>
                      <span className="text-slate-500">Entry Age</span>
                      <p className="font-semibold text-slate-900">
                        {preview.eligibility.entryAgeMin}–{preview.eligibility.entryAgeMax} yrs
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Policy Term</span>
                      <p className="font-semibold text-slate-900">
                        {preview.eligibility.policyTermMin}–{preview.eligibility.policyTermMax} yrs
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Min Sum Assured</span>
                      <p className="font-semibold text-slate-900">
                        {preview.eligibility.sumAssuredMin
                          ? `₹${preview.eligibility.sumAssuredMin.toLocaleString('en-IN')}`
                          : 'Per schedule'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Payment Modes</span>
                      <p className="truncate font-semibold text-slate-900">
                        {preview.eligibility.premiumModes.map((m) => m.replace('_', ' ')).join(', ')}
                      </p>
                    </div>
                  </div>
                )}

                {/* Extracted structure counters */}
                {(preview.benefits || preview.riders || preview.terms || preview.calcRules) && (
                  <div className="grid grid-cols-4 gap-2 text-center">
                    {[
                      { label: 'Benefits', count: preview.benefits?.length ?? 0 },
                      { label: 'Riders', count: preview.riders?.length ?? 0 },
                      { label: 'Terms', count: preview.terms?.length ?? 0 },
                      { label: 'Formulas', count: preview.calcRules?.length ?? 0 },
                    ].map((stat) => (
                      <div key={stat.label} className="rounded-lg border border-slate-200 bg-slate-50 py-2">
                        <p className="text-base font-bold tabular-nums text-navy-900">{stat.count}</p>
                        <p className="text-[11px] text-slate-500">{stat.label}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Warnings / review notes */}
                {preview.warnings && preview.warnings.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
                    <p className="font-semibold">Review notes</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {preview.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </ContentPanel>
        </div>
      </div>

      {/* Collapsible Activity Log */}
      {agentRun.log.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
          <button
            type="button"
            onClick={() => setLogOpen((v) => !v)}
            className="flex w-full items-center justify-between px-5 py-3 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <span className="inline-flex items-center gap-2">
              <Bot className="size-4 text-navy-700" />
              Agent Activity Log ({agentRun.log.length} events)
            </span>
            <ChevronDown className={cn('size-4 text-slate-400 transition-transform', logOpen && 'rotate-180')} />
          </button>
          {logOpen && (
            <ul className="divide-y divide-slate-100 border-t px-5 py-2 text-xs">
              {agentRun.log.map((entry) => (
                <li key={entry.id} className="flex items-start gap-3 py-2">
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                    {new Date(entry.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                  <span className="w-20 shrink-0 font-semibold uppercase tracking-wide text-slate-500">
                    {entry.step}
                  </span>
                  <span
                    className={cn(
                      'flex-1',
                      entry.tone === 'success' && 'text-emerald-800',
                      entry.tone === 'warning' && 'text-amber-800',
                      entry.tone === 'error' && 'text-red-700',
                      entry.tone === 'info' && 'text-slate-700',
                    )}
                  >
                    {entry.message}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Graphical Deviation & Launch Readiness Summary right after onboarding completes */}
      {isDone && targetProductId && (
        <ContentPanel
          title="Premium Calculation Deviation & Launch Readiness"
          description="Actuarial verification of the generated Groovy premium calculation script across boundary ages, payment frequencies, and underwriting profiles."
          actions={
            <Button size="sm" variant="outline" onClick={() => navigate('/workflow/configuration/calculation-rules')}>
              <Sparkles className="size-3.5" /> Open Full Deviation Register
            </Button>
          }
        >
          <DeviationModelDashboard
            productCode={targetProductId}
            productName={preview.name || active?.name || targetProductId}
            uin={preview.uin || active?.uin || '—'}
            productType={preview.type || active?.type}
            insurer={preview.insurer || active?.insurer}
            ratingBasis={agentRun.profile?.ratingBasis}
            eligibility={agentRun.profile?.eligibility}
            vertexScript={agentRun.profile?.premiumScript || undefined}
            haikuScript={agentRun.profile?.haikuPremiumScript || undefined}
            compact
          />
        </ContentPanel>
      )}

      <ActionBar
        left={
          isRunning ? (
            <span>Reading documents and publishing your product — typically takes 10–25 seconds.</span>
          ) : null
        }
      >
        <Button variant="outline" asChild>
          <Link to="/workflow/upload">Back to Documents</Link>
        </Button>
        {isDone && (
          <Button variant="outline" onClick={() => navigate('/workflow/configuration/basic')}>
            Review Configuration <ArrowRight />
          </Button>
        )}
        {isDone && targetProductId && (
          <Button variant="outline" onClick={() => navigate(`/plans/${targetProductId}`)}>
            Open Plan Page <ExternalLink />
          </Button>
        )}
        <Button disabled={!isDone} onClick={() => navigate('/explore')}>
          <Compass /> View in Explore Plans
        </Button>
      </ActionBar>
    </WorkflowLayout>
  )
}
