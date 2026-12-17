import * as React from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, CircleAlert, CircleCheck, FileText, Info, TriangleAlert, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/form'
import { Modal } from '@/components/ui/overlay'

/* ---------- Breadcrumbs + PageHeader ---------- */

export interface Crumb {
  label: string
  to?: string
}

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-[13px] text-slate-500">
      {items.map((c, i) => (
        <React.Fragment key={`${c.label}-${i}`}>
          {i > 0 && <ChevronRight className="size-3.5 text-slate-400" aria-hidden />}
          {c.to && i < items.length - 1 ? (
            <Link to={c.to} className="hover:text-navy-800 hover:underline">
              {c.label}
            </Link>
          ) : (
            <span className={i === items.length - 1 ? 'font-medium text-slate-700' : undefined}>{c.label}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
  )
}

interface PageHeaderProps {
  breadcrumbs: Crumb[]
  title: string
  description?: React.ReactNode
  status?: React.ReactNode
  actions?: React.ReactNode
}

export function PageHeader({ breadcrumbs, title, description, status, actions }: PageHeaderProps) {
  return (
    <header className="space-y-2">
      <Breadcrumbs items={breadcrumbs} />
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[22px] font-semibold leading-7 text-navy-900">{title}</h1>
            {status}
          </div>
          {description && <p className="mt-1 max-w-3xl text-[13px] text-slate-600">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  )
}

/* ---------- StatusBadge ---------- */

type Tone = 'success' | 'info' | 'warning' | 'danger' | 'neutral'

const STATUS_TONE: Record<string, Tone> = {
  Active: 'success',
  Approved: 'success',
  Completed: 'success',
  Verified: 'success',
  Uploaded: 'success',
  Processed: 'success',
  Mandatory: 'info',
  Processing: 'info',
  Uploading: 'info',
  'In Review': 'info',
  'Needs Review': 'warning',
  Conflict: 'warning',
  Rejected: 'danger',
  Error: 'danger',
  Failed: 'danger',
  Missing: 'danger',
  Draft: 'neutral',
  Pending: 'neutral',
  Queued: 'neutral',
  Withdrawn: 'neutral',
  Optional: 'neutral',
}

const TONE_CLASS: Record<Tone, string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  info: 'border-blue-200 bg-blue-50 text-blue-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  danger: 'border-red-200 bg-red-50 text-red-800',
  neutral: 'border-slate-200 bg-slate-100 text-slate-700',
}

const DOT_CLASS: Record<Tone, string> = {
  success: 'bg-emerald-500',
  info: 'bg-blue-500',
  warning: 'bg-amber-500',
  danger: 'bg-red-500',
  neutral: 'bg-slate-400',
}

export function StatusBadge({ status, tone, className }: { status: string; tone?: Tone; className?: string }) {
  const t = tone ?? STATUS_TONE[status] ?? 'neutral'
  return (
    <span
      className={cn(
        'inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-xs font-medium',
        TONE_CLASS[t],
        className,
      )}
    >
      <span className={cn('size-1.5 rounded-full', DOT_CLASS[t])} aria-hidden />
      {status}
    </span>
  )
}

/* ---------- SourceRef: where an extracted value came from ---------- */

const SHORT_DOC: Record<string, string> = {
  'Product Filing Document': 'Product Filing',
  'Proposal Form': 'Proposal Form',
  'Policy Document': 'Policy Document',
  'Claim Document': 'Claim Document',
  'Other Supporting Documents': 'Supporting Doc',
}

export function SourceRef({ doc, page, className }: { doc?: string; page?: string | number; className?: string }) {
  if (!doc) return <span className="text-xs text-slate-400">Manual entry</span>
  return (
    <Link
      to={`/workflow/documents?type=${encodeURIComponent(doc)}${page ? `&page=${page}` : ''}`}
      title={`Open source: ${doc}${page ? `, page ${page}` : ''}`}
      className={cn(
        'inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800',
        className,
      )}
    >
      <FileText className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{SHORT_DOC[doc] ?? doc}</span>
      {page ? <span className="text-slate-400">· p.{page}</span> : null}
    </Link>
  )
}

/* ---------- SummaryCard ---------- */

interface SummaryCardProps {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  icon?: React.ReactNode
  tone?: Tone
}

const ICON_TONE: Record<Tone, string> = {
  success: 'bg-emerald-50 text-emerald-700',
  info: 'bg-blue-50 text-blue-700',
  warning: 'bg-amber-50 text-amber-700',
  danger: 'bg-red-50 text-red-700',
  neutral: 'bg-navy-50 text-navy-700',
}

export function SummaryCard({ label, value, hint, icon, tone = 'neutral' }: SummaryCardProps) {
  return (
    <div className="card-lift flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5">
      <div className="min-w-0">
        <p className="truncate text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        <p className="mt-1 text-2xl font-semibold leading-7 tabular-nums text-navy-900">{value}</p>
        {hint && <p className="mt-0.5 truncate text-xs text-slate-500">{hint}</p>}
      </div>
      {icon && (
        <div className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4', ICON_TONE[tone])}>
          {icon}
        </div>
      )}
    </div>
  )
}

/* ---------- ContentPanel ---------- */

interface ContentPanelProps {
  title?: string
  description?: React.ReactNode
  actions?: React.ReactNode
  footer?: React.ReactNode
  children?: React.ReactNode
  flush?: boolean
  className?: string
}

export function ContentPanel({ title, description, actions, footer, children, flush, className }: ContentPanelProps) {
  return (
    <section className={cn('rounded-lg border border-slate-200 bg-white', className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-3.5">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold text-navy-900">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-slate-600">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? undefined : 'p-5'}>{children}</div>
      {footer && <div className="border-t px-5 py-3">{footer}</div>}
    </section>
  )
}

/* ---------- FilterPanel + FormField ---------- */

export function FilterPanel({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5" aria-label="Search and filters">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{children}</div>
      {actions && <div className="mt-4 flex justify-end gap-2">{actions}</div>}
    </section>
  )
}

interface FormFieldProps {
  label: string
  htmlFor?: string
  hint?: React.ReactNode
  required?: boolean
  className?: string
  children: React.ReactNode
}

export function FormField({ label, htmlFor, hint, required, className, children }: FormFieldProps) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {required && <span className="ml-0.5 text-red-600">*</span>}
      </Label>
      {children}
      {hint && <div className="text-xs text-slate-500">{hint}</div>}
    </div>
  )
}

/* ---------- ActionBar: secondary left, next-step actions bottom-right ---------- */

export function ActionBar({ left, children }: { left?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-5 py-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-[13px] text-slate-600">{left}</div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{children}</div>
    </div>
  )
}

/* ---------- ProgressIndicator ---------- */

export function ProgressIndicator({
  value,
  label,
  tone = 'default',
  className,
}: {
  value: number
  label?: string
  tone?: 'default' | 'success' | 'warning'
  className?: string
}) {
  const v = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div
      role="progressbar"
      aria-valuenow={v}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? 'Progress'}
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-slate-200', className)}
    >
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-200',
          tone === 'default' && 'bg-blue-600',
          tone === 'success' && 'bg-emerald-500',
          tone === 'warning' && 'bg-amber-500',
        )}
        style={{ width: `${v}%` }}
      />
    </div>
  )
}

/* ---------- Notice (inline notification) ---------- */

const NOTICE: Record<string, { cls: string; icon: React.ReactNode }> = {
  success: { cls: 'border-emerald-200 bg-emerald-50 text-emerald-900', icon: <CircleCheck className="text-emerald-600" /> },
  info: { cls: 'border-blue-200 bg-blue-50 text-blue-900', icon: <Info className="text-blue-600" /> },
  warning: { cls: 'border-amber-200 bg-amber-50 text-amber-900', icon: <TriangleAlert className="text-amber-600" /> },
  error: { cls: 'border-red-200 bg-red-50 text-red-900', icon: <CircleAlert className="text-red-600" /> },
}

export function Notice({
  tone = 'info',
  title,
  children,
  onDismiss,
  action,
}: {
  tone?: 'success' | 'info' | 'warning' | 'error'
  title: string
  children?: React.ReactNode
  onDismiss?: () => void
  action?: React.ReactNode
}) {
  const n = NOTICE[tone]
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex items-start gap-3 rounded-lg border px-4 py-3', n.cls)}>
      <span className="mt-0.5 [&_svg]:size-4">{n.icon}</span>
      <div className="min-w-0 flex-1 text-[13px]">
        <p className="font-semibold">{title}</p>
        {children && <div className="mt-0.5 opacity-90">{children}</div>}
      </div>
      {action}
      {onDismiss && (
        <button onClick={onDismiss} aria-label="Dismiss" className="rounded p-0.5 opacity-70 hover:opacity-100">
          <X className="size-4" />
        </button>
      )}
    </div>
  )
}

/* ---------- EmptyState ---------- */

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode
  title: string
  description?: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-navy-50 text-navy-600 [&_svg]:size-5">
          {icon}
        </div>
      )}
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      {description && <p className="mt-1 max-w-md text-[13px] text-slate-600">{description}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}

/* ---------- ConfirmDialog ---------- */

interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: React.ReactNode
  confirmLabel: string
  tone?: 'default' | 'destructive' | 'success'
  confirmDisabled?: boolean
  onConfirm: () => void
  children?: React.ReactNode
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  tone = 'default',
  confirmDisabled,
  onConfirm,
  children,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant={tone}
            disabled={confirmDisabled}
            onClick={() => {
              onConfirm()
              onOpenChange(false)
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  )
}
