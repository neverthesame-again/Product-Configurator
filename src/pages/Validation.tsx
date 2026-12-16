import * as React from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Ban, Check, CircleAlert, CircleCheck, CircleHelp, FileWarning, GitCompareArrows, ListChecks, MessageSquare, Pencil, Save, Search, Send } from 'lucide-react'
import type { FieldStatus, ValidationField } from '@/data/mock'
import { useStore } from '@/store'
import { Button } from '@/components/ui/button'
import { Input, Select, Textarea } from '@/components/ui/form'
import { Modal } from '@/components/ui/overlay'
import { ActionBar, ConfirmDialog, ContentPanel, FilterPanel, FormField, Notice, SourceRef, StatusBadge, SummaryCard } from '@/components/page'
import { DataTable, type Column } from '@/components/data-table'
import { WorkflowLayout } from '@/components/workflow'

type Dialog = 'draft' | 'submit' | 'approve' | 'reject' | null

export default function Validation() {
  const { active, validation, setValidation, setProductStatus, notify } = useStore()
  const [query, setQuery] = React.useState('')
  const [status, setStatus] = React.useState('all')
  const [editing, setEditing] = React.useState<ValidationField | null>(null)
  const [commentOnly, setCommentOnly] = React.useState(false)
  const [dialog, setDialog] = React.useState<Dialog>(null)
  const [reason, setReason] = React.useState('')

  const count = (s: FieldStatus) => validation.filter((v) => v.status === s).length
  const open = validation.length - count('Verified')
  const productStatus = active?.status ?? 'Draft'
  const inReview = productStatus === 'In Review'
  const closed = productStatus === 'Approved' || productStatus === 'Active'
  const canSubmit = productStatus === 'Draft' || productStatus === 'Rejected'

  const rows = validation.filter((v) => {
    if (status !== 'all' && v.status !== status) return false
    const q = query.trim().toLowerCase()
    return !q || [v.field, v.value, v.sourceDoc].some((x) => x.toLowerCase().includes(q))
  })

  const verify = (id: string) => {
    setValidation((list) => list.map((v) => (v.id === id ? { ...v, status: 'Verified', note: undefined } : v)))
    notify('success', 'Field marked as verified.')
  }

  const saveEdit = (markVerified: boolean) => {
    if (!editing) return
    setValidation((list) =>
      list.map((v) => (v.id === editing.id ? { ...editing, status: markVerified ? 'Verified' : editing.status, note: markVerified ? undefined : editing.note } : v)),
    )
    notify('success', commentOnly ? 'Comment saved.' : markVerified ? 'Value corrected and verified.' : 'Value saved.')
    setEditing(null)
  }

  const columns: Column<ValidationField>[] = [
    { key: 'field', header: 'Field Name', cell: (v) => <span className="font-medium text-slate-900">{v.field}</span> },
    {
      key: 'value',
      header: 'Extracted Value',
      cell: (v) => (
        <div className="min-w-48 max-w-sm whitespace-normal">
          {v.value ? <span>{v.value}</span> : <span className="italic text-slate-400">No value extracted</span>}
          {v.note && <p className="mt-0.5 text-xs text-slate-500">{v.note}</p>}
          {v.comment && (
            <p className="mt-1 flex items-start gap-1 text-xs text-blue-800">
              <MessageSquare className="mt-0.5 size-3 shrink-0" /> {v.comment}
            </p>
          )}
        </div>
      ),
    },
    { key: 'source', header: 'Source Document', cell: (v) => <SourceRef doc={v.sourceDoc} /> },
    { key: 'page', header: 'Page', align: 'right', cell: (v) => <span className="tabular-nums">{v.page}</span> },
    { key: 'status', header: 'Validation Status', cell: (v) => <StatusBadge status={v.status} /> },
    {
      key: 'actions',
      header: 'User Action',
      align: 'right',
      cell: (v) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="icon" aria-label={`Correct value for ${v.field}`} title="Correct value" disabled={closed} onClick={() => { setCommentOnly(false); setEditing({ ...v }) }}>
            <Pencil />
          </Button>
          <Button variant="ghost" size="icon" aria-label={`Add comment to ${v.field}`} title="Add comment" onClick={() => { setCommentOnly(true); setEditing({ ...v }) }}>
            <MessageSquare />
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="w-[88px]"
            disabled={v.status === 'Verified' || !v.value || closed}
            title={!v.value ? 'Enter a value before verifying' : undefined}
            onClick={() => verify(v.id)}
          >
            <Check /> {v.status === 'Verified' ? 'Verified' : 'Verify'}
          </Button>
        </div>
      ),
    },
  ]

  return (
    <WorkflowLayout step={4}>
      {productStatus === 'Approved' && (
        <Notice tone="success" title="Product configuration approved">
          {active?.name} is approved and ready to be published to policy administration.
        </Notice>
      )}
      {inReview && (
        <Notice tone="info" title="Submitted for approval">
          The configuration is awaiting an approver decision. Approve or reject it using the actions below.
        </Notice>
      )}
      {productStatus === 'Rejected' && (
        <Notice tone="error" title="Configuration rejected">
          Address the reviewer comments, then submit the configuration for approval again.
        </Notice>
      )}

      <section className="grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-6" aria-label="Validation summary">
        <SummaryCard label="Total Extracted Fields" value={validation.length} icon={<ListChecks />} />
        <SummaryCard label="Verified Fields" value={count('Verified')} icon={<CircleCheck />} tone="success" />
        <SummaryCard label="Requiring Review" value={count('Needs Review')} icon={<CircleHelp />} tone="warning" />
        <SummaryCard label="Missing Information" value={count('Missing')} icon={<FileWarning />} tone="danger" />
        <SummaryCard label="Conflicts Across Docs" value={count('Conflict')} icon={<GitCompareArrows />} tone="warning" />
        <SummaryCard label="Validation Errors" value={count('Error')} icon={<CircleAlert />} tone="danger" />
      </section>

      <FilterPanel
        actions={
          <Button variant="outline" onClick={() => { setQuery(''); setStatus('all') }}>
            Reset
          </Button>
        }
      >
        <FormField label="Search" htmlFor="val-search" className="sm:col-span-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input id="val-search" className="pl-8" placeholder="Field name, value or source document" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </FormField>
        <FormField label="Validation Status" htmlFor="val-status">
          <Select id="val-status" value={status} onValueChange={setStatus} options={[{ value: 'all', label: 'All statuses' }, 'Verified', 'Needs Review', 'Missing', 'Conflict', 'Error']} />
        </FormField>
      </FilterPanel>

      <ContentPanel title="Field Validation" description="Correct extracted values, mark them as verified, or add a comment for the approver." flush>
        <DataTable columns={columns} rows={rows} rowKey={(v) => v.id} noun="fields" pageSize={12} />
      </ContentPanel>

      <ActionBar
        left={
          <>
            <Button variant="outline" asChild>
              <Link to="/workflow/documents">
                <ArrowLeft /> Document Summary
              </Link>
            </Button>
            <span>{closed ? 'This configuration is approved.' : inReview ? 'Awaiting approver decision.' : `${open} of ${validation.length} fields still need attention.`}</span>
          </>
        }
      >
        <Button variant="outline" disabled={closed || inReview} onClick={() => setDialog('draft')}>
          <Save /> Save as Draft
        </Button>
        <Button variant="destructive-outline" disabled={!inReview} title={inReview ? undefined : 'Available after submission'} onClick={() => { setReason(''); setDialog('reject') }}>
          <Ban /> Reject
        </Button>
        <Button variant={canSubmit ? 'default' : 'outline'} disabled={!canSubmit} onClick={() => setDialog('submit')}>
          <Send /> Submit for Approval
        </Button>
        <Button variant="success" disabled={!inReview} title={inReview ? undefined : 'Available after submission'} onClick={() => setDialog('approve')}>
          <Check /> Approve
        </Button>
      </ActionBar>

      <Modal
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title={commentOnly ? `Comment on ${editing?.field}` : `Correct ${editing?.field}`}
        description={editing?.note}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            {commentOnly ? (
              <Button onClick={() => saveEdit(false)}>Save Comment</Button>
            ) : (
              <>
                <Button variant="outline" onClick={() => saveEdit(false)}>
                  Save Value
                </Button>
                <Button disabled={!editing?.value.trim()} onClick={() => saveEdit(true)}>
                  Save and Verify
                </Button>
              </>
            )}
          </>
        }
      >
        {editing && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-600">
              <StatusBadge status={editing.status} />
              <SourceRef doc={editing.sourceDoc} page={editing.page} />
            </div>
            {!commentOnly && (
              <FormField label="Value" htmlFor="val-value" required>
                <Input id="val-value" value={editing.value} onChange={(e) => setEditing({ ...editing, value: e.target.value })} autoFocus />
              </FormField>
            )}
            <FormField label="Comment" htmlFor="val-comment" hint="Visible to the approver.">
              <Textarea id="val-comment" value={editing.comment ?? ''} onChange={(e) => setEditing({ ...editing, comment: e.target.value })} />
            </FormField>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={dialog === 'draft'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Save as draft?"
        description="Your corrections and comments are saved. You can return to this product from Product Search."
        confirmLabel="Save Draft"
        onConfirm={() => {
          setProductStatus('Draft')
          notify('success', 'Configuration saved as draft.')
        }}
      />
      <ConfirmDialog
        open={dialog === 'submit'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Submit for approval?"
        description={
          open > 0
            ? `${open} fields are not verified (${count('Error')} errors, ${count('Conflict')} conflicts, ${count('Missing')} missing). The approver will see them as open items.`
            : 'All fields are verified. The configuration will move to In Review.'
        }
        confirmLabel="Submit for Approval"
        onConfirm={() => {
          setProductStatus('In Review')
          notify('success', 'Configuration submitted for approval.')
        }}
      />
      <ConfirmDialog
        open={dialog === 'approve'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Approve product configuration?"
        description={`${active?.name} will be marked as approved.${open > 0 ? ` ${open} fields remain unverified.` : ''}`}
        confirmLabel="Approve"
        tone="success"
        onConfirm={() => {
          setProductStatus('Approved')
          notify('success', 'Product configuration approved.')
        }}
      />
      <ConfirmDialog
        open={dialog === 'reject'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Reject product configuration?"
        description="The configuration returns to the product analyst for correction."
        confirmLabel="Reject"
        tone="destructive"
        confirmDisabled={!reason.trim()}
        onConfirm={() => {
          setProductStatus('Rejected')
          notify('info', 'Configuration rejected and returned to the analyst.')
        }}
      >
        <FormField label="Reason for rejection" htmlFor="reject-reason" required>
          <Textarea id="reject-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Describe what needs to be corrected" />
        </FormField>
      </ConfirmDialog>
    </WorkflowLayout>
  )
}
