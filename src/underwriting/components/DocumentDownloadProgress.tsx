import * as React from 'react'
import { AlertCircle, CheckCircle2, FileText, LoaderCircle, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { DocumentItem } from '../types/underwriting'
import { formatBytes, statusColorClasses } from '../utils/format'

interface Props {
  documents: DocumentItem[]
}

const EXPECTED_PLACEHOLDERS = [
  { ay: 'AY 2025–26', file_name: 'ITR-1_AY2025-26_Verified.pdf' },
  { ay: 'AY 2024–25', file_name: 'ITR-1_AY2024-25_Verified.pdf' },
  { ay: 'AY 2023–24', file_name: 'ITR-1_AY2023-24_Verified.pdf' },
]

export function DocumentDownloadProgress({ documents }: Props) {
  const rows =
    documents.length > 0
      ? documents
      : EXPECTED_PLACEHOLDERS.map((p) => ({
          id: p.file_name,
          application_id: '',
          document_type: 'ITR_PDF',
          assessment_year: p.ay,
          file_name: p.file_name,
          mime_type: 'application/pdf',
          size_bytes: 0,
          download_progress: 0,
          sha256_checksum: '',
          extraction_status: 'PENDING',
          source_provider: 'Income Tax Department',
          status: 'PENDING',
          error_message: null,
          updated_at: null,
        }))

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-navy-900">ITR Document Downloads</h3>
          <p className="text-[11px] text-slate-500">Verified ITR PDF returns with SHA-256 integrity verification</p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
          {documents.filter((d) => d.status === 'DOWNLOADED').length}/{rows.length} Verified
        </span>
      </div>

      <div className="space-y-2.5">
        {rows.map((doc) => {
          const colors = statusColorClasses(doc.status)
          return (
            <div key={doc.id} className="rounded-lg border border-slate-200 bg-slate-50/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-navy-50 text-navy-800">
                    <FileText className="size-4" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-navy-900">{doc.file_name}</span>
                      {doc.assessment_year && (
                        <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                          {doc.assessment_year}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span>{formatBytes(doc.size_bytes)}</span>
                      {doc.sha256_checksum && (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-700">
                          <ShieldCheck className="size-3" />
                          SHA256:{doc.sha256_checksum.slice(0, 10)}…
                        </span>
                      )}
                      <span>Extraction: {doc.extraction_status}</span>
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
                    'h-full rounded-full transition-all duration-300',
                    doc.status === 'FAILED'
                      ? 'bg-red-500'
                      : doc.status === 'DOWNLOADED'
                        ? 'bg-emerald-600'
                        : 'bg-sky-600',
                  )}
                  style={{ width: `${doc.download_progress}%` }}
                />
              </div>

              {doc.error_message && <p className="mt-1.5 text-[11px] text-red-600">{doc.error_message}</p>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
