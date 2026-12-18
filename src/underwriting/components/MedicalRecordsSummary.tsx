import * as React from 'react'
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  FileHeart,
  HeartPulse,
  LoaderCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type {
  DocumentItem,
  JourneyStep,
  MedicalSummary,
  StepStatus,
  UnderwritingEvent,
} from '../types/underwriting'
import { formatBytes, statusColorClasses } from '../utils/format'
import { AgentProcessFlow, type ProcessStageItem } from './AgentProcessFlow'
import { LiveAgentActivityTimeline } from './LiveAgentActivityTimeline'

interface Props {
  step: JourneyStep | undefined
  medical: MedicalSummary | null
  abhaDocuments: DocumentItem[]
  events: UnderwritingEvent[]
  abhaConsentActive: boolean
  busy: boolean
  onRetrieveMedical: () => void
  onInspectExecution: (executionId: string) => void
  onRetryExecution: (executionId: string) => void
}

const DEFAULT_ABHA_BUNDLES = [
  { file_name: 'ABDM_Diagnostic_Lab_Panels.fhir.json', category: 'Lab Panels', hip: 'Apex Diagnostics Lab' },
  { file_name: 'ABDM_Preventive_Vitals_ECG.fhir.json', category: 'Vitals & ECG', hip: 'City Preventive Health Clinic' },
  { file_name: 'ABDM_OPD_Clinical_Summary.fhir.json', category: 'OPD & Prescriptions', hip: 'City Preventive Health Clinic' },
]

function deriveAbhaStages(
  step: JourneyStep | undefined,
  abhaDocuments: DocumentItem[],
  events: UnderwritingEvent[],
  hasMedical: boolean,
): ProcessStageItem[] {
  const stageFromEvents = (key: string): StepStatus => {
    const matching = events.filter((e) => e.data?.abha_stage === key)
    if (matching.length === 0) return 'NOT_STARTED'
    const last = matching[matching.length - 1]
    if (last.status === 'FAILED' || last.event_type === 'AGENT_ERROR') return 'FAILED'
    if (last.data?.stage_status === 'COMPLETED' || last.status === 'COMPLETED') return 'COMPLETED'
    return 'IN_PROGRESS'
  }

  const allDone = step?.status === 'COMPLETED' || hasMedical
  const consent = allDone ? 'COMPLETED' : stageFromEvents('consent')
  const discover = allDone ? 'COMPLETED' : stageFromEvents('discover')
  const fetch: StepStatus = allDone
    ? 'COMPLETED'
    : abhaDocuments.length > 0 && abhaDocuments.every((d) => d.status === 'DOWNLOADED')
      ? 'COMPLETED'
      : stageFromEvents('fetch')
  const extract = allDone ? 'COMPLETED' : stageFromEvents('extract')
  const compile = allDone ? 'COMPLETED' : stageFromEvents('compile')

  return [
    { key: 'consent', label: 'Verify ABHA Consent', status: consent },
    { key: 'discover', label: 'Discover Linked HIPs', status: discover },
    { key: 'fetch', label: 'Fetch Health Records', status: fetch },
    { key: 'extract', label: 'Extract Clinical Data', status: extract },
    { key: 'compile', label: 'Compile Medical Summary', status: compile },
  ]
}

export function MedicalRecordsSummary({
  step,
  medical,
  abhaDocuments,
  events,
  abhaConsentActive,
  busy,
  onRetrieveMedical,
  onInspectExecution,
  onRetryExecution,
}: Props) {
  const stepColors = statusColorClasses(step?.status ?? 'IN_PROGRESS')
  const stages = deriveAbhaStages(step, abhaDocuments, events, Boolean(medical))

  const bundleRows =
    abhaDocuments.length > 0
      ? abhaDocuments
      : DEFAULT_ABHA_BUNDLES.map((b) => ({
          id: b.file_name,
          application_id: '',
          document_type: 'ABHA_FHIR',
          assessment_year: b.category,
          file_name: b.file_name,
          mime_type: 'application/fhir+json',
          size_bytes: 0,
          download_progress: 0,
          sha256_checksum: '',
          extraction_status: 'PENDING',
          source_provider: b.hip,
          status: 'PENDING',
          error_message: null,
          updated_at: null,
        }))

  return (
    <div className="space-y-4">
      {/* Header Card: Ayushman Bharat Digital Mission (ABHA / ABDM) */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-emerald-950 via-emerald-900 to-teal-800 px-5 py-4 text-white">
          <div className="flex items-center gap-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
              <HeartPulse className="size-6 text-emerald-200" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold tracking-tight text-white">ABHA / ABDM Health Exchange</h2>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                    abhaConsentActive
                      ? 'bg-emerald-400/20 text-emerald-100 ring-1 ring-emerald-300/40'
                      : 'bg-red-500/20 text-red-200 ring-1 ring-red-400/40',
                  )}
                >
                  {abhaConsentActive ? <ShieldCheck className="size-3.5" /> : <ShieldAlert className="size-3.5" />}
                  {abhaConsentActive ? 'ABHA Consent Active' : 'ABHA Consent Required'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-emerald-100/80">
                National Health Authority · Consent-Gated FHIR Clinical Records Gateway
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
              disabled={busy || !abhaConsentActive}
              onClick={onRetrieveMedical}
              className="border-white/25 bg-white/10 text-xs text-white hover:bg-white/20 hover:text-white"
            >
              <RefreshCw className="size-3.5" /> Fetch ABHA Records
            </Button>
          </div>
        </div>

        {!abhaConsentActive && (
          <div className="border-t border-amber-200 bg-amber-50 px-5 py-2.5 text-xs font-medium text-amber-900">
            ABHA_MEDICAL consent is revoked or missing. Grant consent in Step 1 before retrieving health records.
          </div>
        )}
      </section>

      {/* 5-Stage ABHA / ABDM Automated Process Flow */}
      <AgentProcessFlow title="ABHA / ABDM Automated Process Flow" stages={stages} />

      {/* Individual FHIR Clinical Bundle Downloads */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-navy-900">ABDM Clinical FHIR Bundles</h3>
            <p className="text-xs text-slate-500">Encrypted health records fetched from linked hospitals &amp; diagnostic labs</p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
            {abhaDocuments.filter((d) => d.status === 'DOWNLOADED').length}/{bundleRows.length} Verified
          </span>
        </div>

        <div className="space-y-2.5">
          {bundleRows.map((doc) => {
            const colors = statusColorClasses(doc.status)
            return (
              <div key={doc.id} className="rounded-lg border border-slate-200 bg-slate-50/50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                      <FileHeart className="size-4" />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-navy-900">{doc.file_name}</span>
                        {doc.assessment_year && (
                          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                            {doc.assessment_year}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span>{doc.source_provider}</span>
                        <span>· {formatBytes(doc.size_bytes)}</span>
                        {doc.sha256_checksum && (
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-700">
                            <ShieldCheck className="size-3" />
                            SHA256:{doc.sha256_checksum.slice(0, 10)}…
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className={cn('inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold', colors.badge)}>
                      {doc.status === 'DOWNLOADING' && <LoaderCircle className="size-3 animate-spin" />}
                      {doc.status === 'DOWNLOADED' && <CheckCircle2 className="size-3" />}
                      {doc.status === 'FAILED' && <AlertCircle className="size-3" />}
                      {doc.status}
                    </span>
                    <span className="w-9 text-right font-mono text-xs font-semibold text-slate-700">
                      {doc.download_progress}%
                    </span>
                  </div>
                </div>

                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-500',
                      doc.status === 'FAILED'
                        ? 'bg-red-500'
                        : doc.status === 'DOWNLOADED'
                          ? 'bg-emerald-600'
                          : 'bg-teal-600',
                    )}
                    style={{ width: `${doc.download_progress}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Extracted Clinical Summary & Labs (Populated live once ABHA extraction finishes) */}
      {medical && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs text-emerald-950">
            <div className="mb-1 flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="size-4 text-emerald-600" />
              Structured Clinical Summary (Non-Diagnostic · {medical.record_date})
            </div>
            <p className="leading-relaxed text-slate-700">{medical.summary_text}</p>
            {medical.hip_sources && (
              <p className="mt-1.5 text-[11px] text-slate-500">
                Sources: {medical.hip_sources.join(' · ')}
              </p>
            )}
          </div>

          {medical.vitals && (
            <div className="grid grid-cols-3 gap-3">
              {Object.entries(medical.vitals).map(([k, v]) => (
                <div key={k} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                  <p className="text-[11px] uppercase tracking-wide text-slate-400">{k.replace(/_/g, ' ')}</p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-navy-900">{String(v)}</p>
                </div>
              ))}
            </div>
          )}

          {medical.lab_panels && medical.lab_panels.length > 0 && (
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Activity className="size-3.5 text-sky-600" /> Diagnostic Lab Panels
              </h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Test</th>
                      <th className="px-3 py-2 font-semibold">Result</th>
                      <th className="px-3 py-2 font-semibold">Reference</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {medical.lab_panels.map((lp) => (
                      <tr key={lp.test}>
                        <td className="px-3 py-2 font-medium text-navy-900">{lp.test}</td>
                        <td className="px-3 py-2 font-mono font-semibold text-slate-800">{lp.value}</td>
                        <td className="px-3 py-2 text-slate-500">{lp.reference_range}</td>
                        <td className="px-3 py-2">
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                            {lp.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {medical.diagnoses && medical.diagnoses.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Recorded Conditions</h4>
                <ul className="mt-2 space-y-1.5 text-xs">
                  {medical.diagnoses.map((d) => (
                    <li key={d.condition} className="flex items-center justify-between">
                      <span className="font-medium text-slate-800">
                        {d.condition} <span className="font-mono text-[10px] text-slate-400">({d.icd10})</span>
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {d.status}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-lg border border-slate-200 p-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Active Medications</h4>
                <ul className="mt-2 space-y-1.5 text-xs">
                  {(medical.medications ?? []).map((m) => (
                    <li key={m.name} className="flex items-center justify-between">
                      <span className="font-medium text-slate-800">{m.name}</span>
                      <span className="text-[11px] text-slate-500">{m.status}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Live Agent Activity Timeline */}
      <LiveAgentActivityTimeline
        events={events}
        onInspectExecution={onInspectExecution}
        onRetryExecution={onRetryExecution}
      />
    </div>
  )
}
