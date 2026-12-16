import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { Sparkles, Upload } from 'lucide-react'
import { ACCEPTED_EXTENSIONS, DOC_CATEGORIES, MAX_FILE_BYTES, SAMPLE_DOCS, guessCategory, type DocCategory, type WorkflowDoc } from '@/data/mock'
import { uid } from '@/lib/utils'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { ActionBar, ContentPanel, EmptyState, Notice } from '@/components/page'
import { DocumentList, FileUploadZone } from '@/components/upload'
import { WorkflowLayout } from '@/components/workflow'

export default function UploadDocuments() {
  const navigate = useNavigate()
  const { docs, setDocs, processed, markReached, notify } = useStore()
  const [dismissed, setDismissed] = React.useState(false)

  const queued = docs.filter((d) => d.status === 'Queued').length
  const uploading = docs.some((d) => d.status === 'Uploading')
  const uploaded = docs.filter((d) => d.status === 'Uploaded').length
  const failed = docs.filter((d) => d.status === 'Failed').length
  const canProcess = uploaded > 0 && queued === 0 && !uploading

  // Simulated upload progress
  React.useEffect(() => {
    if (!uploading) return
    const t = window.setInterval(() => {
      setDocs((list) =>
        list.map((d) => {
          if (d.status !== 'Uploading') return d
          const progress = d.progress + 12 + Math.round(Math.random() * 14)
          return progress >= 100 ? { ...d, status: 'Uploaded', progress: 100 } : { ...d, progress }
        }),
      )
    }, 220)
    return () => window.clearInterval(t)
  }, [uploading, setDocs])

  const addFiles = (files: File[]) => {
    const next: WorkflowDoc[] = files.map((f) => {
      const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
      const base = { id: uid('doc'), name: f.name, category: guessCategory(f.name), size: f.size, progress: 0 }
      if (!ACCEPTED_EXTENSIONS.includes(ext)) return { ...base, status: 'Failed', error: `Unsupported file type (.${ext || 'unknown'}).` }
      if (f.size > MAX_FILE_BYTES) return { ...base, status: 'Failed', error: 'File exceeds the 25 MB limit.' }
      return { ...base, status: 'Queued' }
    })
    setDocs((list) => [...list, ...next])
    setDismissed(false)
  }

  const addSamples = () => {
    setDocs((list) => [...list, ...SAMPLE_DOCS.filter((s) => !list.some((d) => d.name === s.name)).map((s) => ({ ...s, id: uid('doc') }))])
    setDismissed(false)
  }

  const startUpload = () => {
    setDocs((list) => list.map((d) => (d.status === 'Queued' ? { ...d, status: 'Uploading', progress: 4 } : d)))
    setDismissed(false)
  }

  const missingCategories = (['Product Filing Document'] as DocCategory[]).filter(
    (c) => !docs.some((d) => d.category === c && d.status !== 'Failed'),
  )

  return (
    <WorkflowLayout step={0}>
      {canProcess && !dismissed && (
        <Notice tone="success" title={`${uploaded} ${uploaded === 1 ? 'document' : 'documents'} uploaded successfully`} onDismiss={() => setDismissed(true)}>
          Review the document categories below, then select Process Documents to start AI extraction.
        </Notice>
      )}
      {failed > 0 && (
        <Notice tone="error" title={`${failed} ${failed === 1 ? 'file' : 'files'} could not be added`}>
          Remove the failed files or replace them with a supported format under 25 MB.
        </Notice>
      )}

      <ContentPanel
        title="Upload Product Documents"
        description="Add the documents that define this product. Multiple files can be uploaded together; each file is assigned a document category."
      >
        <FileUploadZone onFiles={addFiles} onSample={addSamples} compact={docs.length > 0} />
        <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-slate-600">
          <span className="font-medium text-slate-700">Document categories:</span>
          {DOC_CATEGORIES.map((c) => (
            <span key={c} className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5">
              {c}
            </span>
          ))}
        </div>
      </ContentPanel>

      <ContentPanel
        title="Uploaded Documents"
        description={docs.length ? `${docs.length} selected · ${uploaded} uploaded · ${queued} waiting to upload` : 'Files you add appear here with their category and upload status.'}
        flush
      >
        {docs.length === 0 ? (
          <EmptyState
            icon={<Upload />}
            title="No documents added yet"
            description="Add at least a Product Filing Document. A Proposal Form and Claim Document improve extraction of events and attributes."
          />
        ) : (
          <DocumentList
            docs={docs}
            onCategory={(id, category) => setDocs((list) => list.map((d) => (d.id === id ? { ...d, category } : d)))}
            onRemove={(doc) => {
              setDocs((list) => list.filter((d) => d.id !== doc.id))
              notify('info', `${doc.name} removed.`)
            }}
          />
        )}
      </ContentPanel>

      <ActionBar
        left={
          docs.length > 0 && missingCategories.length > 0 ? (
            <span className="text-amber-700">A Product Filing Document is recommended before processing.</span>
          ) : queued > 0 ? (
            <span>
              {queued} {queued === 1 ? 'file is' : 'files are'} waiting to upload.
            </span>
          ) : null
        }
      >
        <Button variant={queued > 0 ? 'default' : 'outline'} disabled={queued === 0 || uploading} onClick={startUpload}>
          <Upload /> {uploading ? 'Uploading…' : 'Upload Documents'}
        </Button>
        <Button
          variant={canProcess ? 'default' : 'outline'}
          disabled={!canProcess}
          onClick={() => {
            markReached(1)
            navigate('/workflow/processing')
          }}
        >
          <Sparkles /> {processed ? 'View Processing Results' : 'Process Documents'}
        </Button>
      </ActionBar>
    </WorkflowLayout>
  )
}
