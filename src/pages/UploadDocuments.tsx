import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { Bot, CheckCircle2, Layers, Sparkles, TriangleAlert, Upload } from 'lucide-react'
import {
  ACCEPTED_EXTENSIONS,
  DOC_CATEGORIES,
  MAX_FILE_BYTES,
  SAMPLE_DOCS,
  guessCategory,
  type DocCategory,
  type Product,
  type WorkflowDoc,
} from '@/data/mock'
import { uid } from '@/lib/utils'
import { registerDocumentFile, removeDocumentFile } from '@/agents/documentFileRegistry'
import { isInvalidProductName } from '@/agents/productOnboardingAgent'
import { useStore, type NewProductDraftMeta } from '@/store'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/form'
import { ActionBar, ContentPanel, EmptyState, FormField, Notice } from '@/components/page'
import { DocumentList, FileUploadZone } from '@/components/upload'
import { WorkflowLayout } from '@/components/workflow'

const MAX_DOCS_PER_PRODUCT = 3

const AUTO_LABEL = 'Auto-detect from document'

export default function UploadDocuments() {
  const navigate = useNavigate()
  const {
    docs,
    setDocs,
    draftMeta,
    setDraftMeta,
    setDraftMetaEditedFields,
    processed,
    markReached,
    resetAgentRun,
    notify,
  } = useStore()
  const [dismissed, setDismissed] = React.useState(false)

  const queued = docs.filter((d) => d.status === 'Queued').length
  const uploading = docs.some((d) => d.status === 'Uploading')
  const uploaded = docs.filter((d) => d.status === 'Uploaded').length
  const failed = docs.filter((d) => d.status === 'Failed').length
  const canProcess = uploaded > 0 && queued === 0 && !uploading

  // Clear overrides whenever the batch becomes empty (never pre-fill Product Name from filenames)
  React.useEffect(() => {
    if (docs.length === 0) {
      setDraftMetaEditedFields([])
      setDraftMeta({ name: '', insurer: '', uin: '', type: '', lob: '' })
    }
  }, [docs.length, setDraftMeta, setDraftMetaEditedFields])

  const editOverride = <K extends keyof NewProductDraftMeta>(field: K, value: NewProductDraftMeta[K]) => {
    setDraftMeta((m) => ({ ...m, [field]: value }))
    setDraftMetaEditedFields((prev) => {
      const hasVal = String(value).trim().length > 0
      if (hasVal) return prev.includes(field) ? prev : [...prev, field]
      return prev.filter((f) => f !== field)
    })
  }

  // Upload progress animation
  React.useEffect(() => {
    if (!uploading) return
    const t = window.setInterval(() => {
      setDocs((list) =>
        list.map((d) => {
          if (d.status !== 'Uploading') return d
          const progress = d.progress + 18 + Math.round(Math.random() * 18)
          return progress >= 100 ? { ...d, status: 'Uploaded', progress: 100 } : { ...d, progress }
        }),
      )
    }, 150)
    return () => window.clearInterval(t)
  }, [uploading, setDocs])

  const addFiles = (files: File[]) => {
    const remainingSlots = Math.max(0, MAX_DOCS_PER_PRODUCT - docs.length)
    if (remainingSlots === 0) {
      notify('info', `Each upload registers one new product (1 to ${MAX_DOCS_PER_PRODUCT} documents). Remove a file or finish registering this product first.`)
      return
    }

    const acceptedBatch = files.slice(0, remainingSlots)
    if (files.length > remainingSlots) {
      notify(
        'info',
        `A single product registration accepts up to ${MAX_DOCS_PER_PRODUCT} documents. Added the first ${remainingSlots} ${remainingSlots === 1 ? 'file' : 'files'}.`,
      )
    }

    const next: WorkflowDoc[] = acceptedBatch.map((f) => {
      const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
      const id = uid('doc')
      const base = { id, name: f.name, category: guessCategory(f.name), size: f.size, progress: 0 }
      if (!ACCEPTED_EXTENSIONS.includes(ext)) return { ...base, status: 'Failed', error: `Unsupported file type (.${ext || 'unknown'}).` }
      if (f.size > MAX_FILE_BYTES) return { ...base, status: 'Failed', error: 'File exceeds the 25 MB limit.' }
      registerDocumentFile(id, f)
      return { ...base, status: 'Queued' }
    })
    setDocs((list) => [...list, ...next])
    setDismissed(false)
  }

  const addSamples = () => {
    setDocs((list) => {
      const slots = Math.max(0, MAX_DOCS_PER_PRODUCT - list.length)
      const fresh = SAMPLE_DOCS.filter((s) => !list.some((d) => d.name === s.name))
        .slice(0, slots)
        .map((s) => ({ ...s, id: uid('doc') }))
      return [...list, ...fresh]
    })
    setDismissed(false)
  }

  const startUpload = () => {
    setDocs((list) => list.map((d) => (d.status === 'Queued' ? { ...d, status: 'Uploading', progress: 12 } : d)))
    setDismissed(false)
  }

  const missingCategories = (['Product Filing Document'] as DocCategory[]).filter(
    (c) => !docs.some((d) => d.category === c && d.status !== 'Failed'),
  )

  const nameLooksLikeCode =
    draftMeta.name.trim().length > 0 &&
    isInvalidProductName(
      draftMeta.name,
      docs.map((d) => d.name),
    )

  return (
    <WorkflowLayout step={0}>
      {canProcess && !dismissed && (
        <Notice
          tone="success"
          title={`${uploaded} ${uploaded === 1 ? 'document' : 'documents'} ready — bundled as 1 new product`}
          onDismiss={() => setDismissed(true)}
        >
          Click <strong>Run Onboarding Agent</strong> below. Our Product Onboarding Agent will read inside your document(s) to extract the official product name, insurer, UIN, benefits &amp; eligibility (never blindly using the filename), map BaNCS pricing, and publish it alongside the flagship plans.
        </Notice>
      )}
      {failed > 0 && (
        <Notice tone="error" title={`${failed} ${failed === 1 ? 'file' : 'files'} could not be added`}>
          Remove the failed files or replace them with a supported format under 25 MB.
        </Notice>
      )}

      <ContentPanel
        title="Upload Documents for One New Product"
        description={`Upload 1 document or up to ${MAX_DOCS_PER_PRODUCT} supporting documents together (e.g. Policy Document, Proposal Form & Claim Manual). The Product Onboarding Agent reads PDFs & images directly and registers them as a single live product.`}
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-50 px-3 py-1 text-xs font-semibold text-navy-800">
            <Layers className="size-3.5" />
            {docs.length} / {MAX_DOCS_PER_PRODUCT} files · 1 Product
          </span>
        }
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

      {docs.length > 0 && (
        <ContentPanel
          title="Optional Manual Overrides (Leave Blank for Agent Extraction)"
          description="Leave these fields empty — the Product Onboarding Agent reads the official product name, insurer, UIN, and category directly from inside your uploaded document(s) and rejects filenames or UIN codes as names."
          actions={
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="size-3.5" /> Persists in local SQL DB
            </span>
          }
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FormField label="Product Name (optional)" htmlFor="new-prod-name" className="sm:col-span-2">
              <Input
                id="new-prod-name"
                value={draftMeta.name}
                placeholder="Auto-extracted from inside uploaded document…"
                onChange={(e) => editOverride('name', e.target.value)}
              />
              {nameLooksLikeCode && (
                <p className="mt-1 inline-flex items-center gap-1 text-xs text-amber-700">
                  <TriangleAlert className="size-3.5 shrink-0" />
                  Guardrail: Looks like a filename or UIN code — clear this box so the agent reads the official product name from the PDF.
                </p>
              )}
            </FormField>
            <FormField label="Insurer (optional)" htmlFor="new-prod-insurer">
              <Input
                id="new-prod-insurer"
                value={draftMeta.insurer}
                placeholder="Auto-extracted from document…"
                onChange={(e) => editOverride('insurer', e.target.value)}
              />
            </FormField>
            <FormField label="UIN (optional)" htmlFor="new-prod-uin">
              <Input
                id="new-prod-uin"
                value={draftMeta.uin}
                placeholder="Auto-extracted (e.g. 130N104V01)"
                className="font-mono"
                onChange={(e) => editOverride('uin', e.target.value)}
              />
            </FormField>
            <FormField label="Product Category (optional)" htmlFor="new-prod-type">
              <Select
                id="new-prod-type"
                value={draftMeta.type || AUTO_LABEL}
                onValueChange={(v) => editOverride('type', v === AUTO_LABEL ? '' : (v as Product['type']))}
                options={[AUTO_LABEL, 'Protection', 'Health', 'Savings', 'Retirement']}
              />
            </FormField>
            <FormField label="Line of Business (optional)" htmlFor="new-prod-lob">
              <Select
                id="new-prod-lob"
                value={draftMeta.lob || AUTO_LABEL}
                onValueChange={(v) => editOverride('lob', v === AUTO_LABEL ? '' : (v as Product['lob']))}
                options={[AUTO_LABEL, 'Individual', 'Group']}
              />
            </FormField>
          </div>
        </ContentPanel>
      )}

      <ContentPanel
        title="Documents in This Product Batch"
        description={
          docs.length
            ? `${docs.length} of ${MAX_DOCS_PER_PRODUCT} selected · ${uploaded} uploaded · ${queued} waiting to upload`
            : 'Files you add (1 to 3 documents) appear here and will be read by the Product Onboarding Agent.'
        }
        flush
      >
        {docs.length === 0 ? (
          <EmptyState
            icon={<Upload />}
            title="No documents added yet"
            description="Drop 1 policy document or up to 3 supporting documents — the Product Onboarding Agent will extract everything and publish the product."
          />
        ) : (
          <DocumentList
            docs={docs}
            onCategory={(id, category) => setDocs((list) => list.map((d) => (d.id === id ? { ...d, category } : d)))}
            onRemove={(doc) => {
              removeDocumentFile(doc.id)
              setDocs((list) => list.filter((d) => d.id !== doc.id))
              notify('info', `${doc.name} removed.`)
            }}
          />
        )}
      </ContentPanel>

      <ActionBar
        left={
          docs.length > 0 && missingCategories.length > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <Bot className="size-4 text-navy-700" />
              Uploading 1–3 files lets the Product Onboarding Agent read inside the document &amp; publish 1 full product.
            </span>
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
            if (!processed) resetAgentRun()
            markReached(1)
            navigate('/workflow/processing')
          }}
        >
          <Sparkles /> {processed ? 'View Agent Results' : 'Run Onboarding Agent'}
        </Button>
      </ActionBar>
    </WorkflowLayout>
  )
}
