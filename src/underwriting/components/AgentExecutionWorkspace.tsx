import * as React from 'react'
import { Building2, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type {
  DocumentItem,
  JourneyStep,
  StepStatus,
  UnderwritingEvent,
} from '../types/underwriting'
import { statusColorClasses } from '../utils/format'
import { AgentProcessFlow, type ProcessStageItem } from './AgentProcessFlow'
import { DocumentDownloadProgress } from './DocumentDownloadProgress'
import { LiveAgentActivityTimeline } from './LiveAgentActivityTimeline'

interface Props {
  itrStep: JourneyStep | undefined
  itrConsentActive: boolean
  documents: DocumentItem[]
  events: UnderwritingEvent[]
  hasFinancialRecords: boolean
  hasIndicators: boolean
  busy: boolean
  onTriggerITR: () => void
  onInspectExecution: (executionId: string) => void
  onRetryExecution: (executionId: string) => void
}

function deriveProcessStages(
  itrStep: JourneyStep | undefined,
  documents: DocumentItem[],
  events: UnderwritingEvent[],
  hasFinancialRecords: boolean,
  hasIndicators: boolean,
): ProcessStageItem[] {
  const stageFromEvents = (key: string): StepStatus => {
    const matching = events.filter((e) => e.data?.stage === key)
    if (matching.length === 0) return 'NOT_STARTED'
    const last = matching[matching.length - 1]
    if (last.status === 'FAILED' || last.event_type === 'AGENT_ERROR') return 'FAILED'
    if (last.data?.stage_status === 'COMPLETED' || last.status === 'COMPLETED') return 'COMPLETED'
    return 'IN_PROGRESS'
  }

  const allDone = itrStep?.status === 'COMPLETED'
  const failed = itrStep?.status === 'FAILED'
  const connect = allDone ? 'COMPLETED' : stageFromEvents('connect')
  const download: StepStatus = allDone
    ? 'COMPLETED'
    : documents.some((d) => d.status === 'FAILED')
      ? 'FAILED'
      : documents.length > 0 && documents.every((d) => d.status === 'DOWNLOADED')
        ? 'COMPLETED'
        : stageFromEvents('download')
  const extract: StepStatus = allDone ? 'COMPLETED' : hasFinancialRecords ? 'COMPLETED' : stageFromEvents('extract')
  const analyse: StepStatus = allDone ? 'COMPLETED' : hasIndicators ? 'COMPLETED' : stageFromEvents('analyse')
  const compile: StepStatus = allDone ? 'COMPLETED' : stageFromEvents('compile')

  if (failed && connect === 'NOT_STARTED') {
    return [
      { key: 'connect', label: 'Connect to ITD (e-Verify)', status: 'FAILED' },
      { key: 'download', label: 'Download ITR Returns', status: 'NOT_STARTED' },
      { key: 'extract', label: 'Extract Financial Data', status: 'NOT_STARTED' },
      { key: 'analyse', label: 'Analyse Underwriting Metrics', status: 'NOT_STARTED' },
      { key: 'compile', label: 'Compile Financial Summary', status: 'NOT_STARTED' },
    ]
  }

  return [
    { key: 'connect', label: 'Connect to ITD (e-Verify)', status: connect },
    { key: 'download', label: 'Download ITR Returns', status: download },
    { key: 'extract', label: 'Extract Financial Data', status: extract },
    { key: 'analyse', label: 'Analyse Underwriting Metrics', status: analyse },
    { key: 'compile', label: 'Compile Financial Summary', status: compile },
  ]
}

export function AgentExecutionWorkspace({
  itrStep,
  itrConsentActive,
  documents,
  events,
  hasFinancialRecords,
  hasIndicators,
  busy,
  onTriggerITR,
  onInspectExecution,
  onRetryExecution,
}: Props) {
  const stepColors = statusColorClasses(itrStep?.status ?? 'IN_PROGRESS')
  const stages = deriveProcessStages(itrStep, documents, events, hasFinancialRecords, hasIndicators)

  return (
    <div className="space-y-4">
      {/* Header Card: Income Tax Department · Government of India · ITR Access Authorised */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-navy-950 via-navy-900 to-navy-800 px-5 py-4 text-white">
          <div className="flex items-center gap-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
              <Building2 className="size-6 text-sky-200" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold tracking-tight text-white">Income Tax Department</h2>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                    itrConsentActive
                      ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40'
                      : 'bg-red-500/20 text-red-200 ring-1 ring-red-400/40',
                  )}
                >
                  {itrConsentActive ? <ShieldCheck className="size-3.5" /> : <ShieldAlert className="size-3.5" />}
                  {itrConsentActive ? 'ITR Access Authorised' : 'ITR Consent Required'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-navy-200">
                Government of India · Consent-Verified e-Verify Gateway (DEMO Mock Provider)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className={cn('rounded-full border px-2.5 py-0.5 text-xs font-semibold', stepColors.badge)}>
              {stepColors.label}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !itrConsentActive}
              onClick={onTriggerITR}
              className="border-white/25 bg-white/10 text-xs text-white hover:bg-white/20 hover:text-white"
            >
              <RefreshCw className="size-3.5" /> Run ITR Pipeline
            </Button>
          </div>
        </div>

        {!itrConsentActive && (
          <div className="border-t border-red-200 bg-red-50 px-5 py-2.5 text-xs font-medium text-red-800">
            ITR_ACCESS consent is missing or revoked. Restore consent in Step 1 before connecting to the ITD provider.
          </div>
        )}
      </section>

      {/* 5-Stage Process Flow */}
      <AgentProcessFlow stages={stages} />

      {/* Individual File Download Progress */}
      <DocumentDownloadProgress documents={documents} />

      {/* Real-Time Agent Activity Timeline */}
      <LiveAgentActivityTimeline
        events={events}
        onInspectExecution={onInspectExecution}
        onRetryExecution={onRetryExecution}
      />
    </div>
  )
}
