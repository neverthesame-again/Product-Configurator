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
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
      {items.map((c, i) => {
        const isLast = i === items.length - 1
        return (
          <React.Fragment key={`${c.label}-${i}`}>
            {i > 0 && <ChevronRight className="size-3.5 text-slate-400" aria-hidden />}
            {c.to && !isLast ? (
              <Link to={c.to} className="transition-colors hover:text-navy-900 hover:underline">
                {c.label}
              </Link>
            ) : (
              <span aria-current={isLast ? 'page' : undefined} className={isLast ? 'font-medium text-navy-900' : undefined}>
                {c.label}
              </span>
            )}
          </React.Fragment>
        )
      })}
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
    <header className="space-y-1.5">
      <Breadcrumbs items={breadcrumbs} />
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold leading-tight tracking-tight text-navy-900">{title}</h1>
            {status}
          </div>
          {description && <p className="mt-1 max-w-3xl text-sm text-slate-600">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  )
}

/* ---------- StatusBadge ---------- */

export type Tone = 'success' | 'info' | 'warning' | 'danger' | 'neutral'

const STATUS_TONE: Record<string, Tone> = {
  Active: 'success',
  Approved: 'success',
  APPROVED: 'success',
  Completed: 'success',
  COMPLETED: 'success',
  Verified: 'success',
  Uploaded: 'success',
  Processed: 'success',
  GRANTED: 'success',
  DOWNLOADED: 'success',
  EXTRACTED: 'success',
  PASS: 'success',
  OPTIMAL: 'success',
  STP_ACCEPT: 'success',
  RATED: 'success',
  Mandatory: 'info',
  Processing: 'info',
  Uploading: 'info',
  'In Review': 'info',
  IN_PROGRESS: 'info',
  DOWNLOADING: 'info',
  MODERATE: 'info',
  'Needs Review': 'warning',
  Conflict: 'warning',
  REQUIRES_USER_ACTION: 'warning',
  AWAITING_HUMAN_REVIEW: 'warning',
  APPROVED_WITH_COUNTER_OFFER: 'warning',
  PAUSED: 'warning',
  WARN: 'warning',
  ELEVATED: 'warning',
  MANUAL_REVIEW: 'warning',
  COUNTER_OFFER: 'warning',
  Rejected: 'danger',
  Error: 'danger',
  Failed: 'danger',
  FAILED: 'danger',
  Missing: 'danger',
  DECLINED: 'danger',
  DECLINE: 'danger',
  REVOKED: 'danger',
  EXPIRED: 'danger',
  FAIL: 'danger',
  ALERT: 'danger',
  Draft: 'neutral',
  Pending: 'neutral',
  PENDING: 'neutral',
  NOT_STARTED: 'neutral',
  Queued: 'neutral',
  Withdrawn: 'neutral',
  Optional: 'neutral',
}

const TONE_CLASS: Record<Tone, string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  info: 'border-sky-200 bg-sky-50 text-sky-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  danger: 'border-red-200 bg-red-50 text-red-800',
  neutral: 'border-slate-200 bg-slate-100 text-slate-700',
}

const DOT_CLASS: Record<Tone, string> = {
  success: 'bg-emerald-600',
  info: 'bg-sky-600',
  warning: 'bg-amber-500',
  danger: 'bg-red-600',
  neutral: 'bg-slate-400',
}

export function StatusBadge({ status, tone, className }: { status: string; tone?: Tone; className?: string }) {
  const t = tone ?? STATUS_TONE[status] ?? 'neutral'
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium',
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
  if (!doc) return <span className="text-xs text-slate-500">Manual entry</span>
  return (
    <Link
      to={`/workflow/documents?type=${encodeURIComponent(doc)}${page ? `&page=${page}` : ''}`}
      title={`Open source: ${doc}${page ? `, page ${page}` : ''}`}
      className={cn(
        'inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800',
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
  info: 'bg-sky-50 text-sky-700',
  warning: 'bg-amber-50 text-amber-700',
  danger: 'bg-red-50 text-red-700',
  neutral: 'bg-navy-50 text-navy-800',
}

export function SummaryCard({ label, value, hint, icon, tone = 'neutral' }: SummaryCardProps) {
  return (
    <div className="card-lift flex items-start justify-between gap-3 rounded-xl border border-slate-200/90 bg-white px-4 py-4 shadow-xs">
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <p className="mt-1.5 text-2xl font-bold leading-7 tabular-nums text-navy-900">{value}</p>
        {hint && <p className="mt-1 truncate text-xs text-slate-500">{hint}</p>}
      </div>
      {icon && (
        <div className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4', ICON_TONE[tone])}>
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
    <section className={cn('overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs', className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            {title && <h2 className="text-base font-semibold text-navy-900">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-slate-600">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? undefined : 'p-5'}>{children}</div>
      {footer && <div className="border-t border-slate-200 bg-slate-50/50 px-5 py-3">{footer}</div>}
    </section>
  )
}

/* ---------- FilterPanel + FormField ---------- */

export function FilterPanel({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs" aria-label="Search and filters">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{children}</div>
      {actions && <div className="mt-4 flex flex-wrap justify-end gap-2">{actions}</div>}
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
        {required && <span className="ml-0.5 text-red-600" aria-hidden>*</span>}
      </Label>
      {children}
      {hint && <div className="text-xs text-slate-500">{hint}</div>}
    </div>
  )
}

/* ---------- ActionBar: secondary left, next-step actions bottom-right ---------- */

export function ActionBar({ left, children }: { left?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white px-5 py-3.5 shadow-xs">
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-slate-600">{left}</div>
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
      className={cn('h-2 w-full overflow-hidden rounded-full bg-slate-200', className)}
    >
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-300',
          tone === 'default' && 'bg-navy-800',
          tone === 'success' && 'bg-emerald-600',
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
  info: { cls: 'border-sky-200 bg-sky-50 text-sky-950', icon: <Info className="text-sky-600" /> },
  warning: { cls: 'border-amber-200 bg-amber-50 text-amber-950', icon: <TriangleAlert className="text-amber-600" /> },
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
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border px-4 py-3.5', n.cls)}
    >
      <div className="flex min-w-[260px] flex-1 items-start gap-3">
        <span className="mt-0.5 shrink-0 [&_svg]:size-4" aria-hidden>{n.icon}</span>
        <div className="min-w-0 flex-1 text-xs leading-relaxed">
          <p className="text-sm font-semibold leading-snug">{title}</p>
          {children && <div className="mt-1 opacity-90">{children}</div>}
        </div>
      </div>
      {(action || onDismiss) && (
        <div className="flex flex-wrap items-center gap-2 pl-7 sm:pl-0">
          {action}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 opacity-75 transition-opacity hover:bg-black/5 hover:opacity-100"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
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
        <div className="mb-3 flex size-11 items-center justify-center rounded-xl bg-navy-50 text-navy-700 [&_svg]:size-5">
          {icon}
        </div>
      )}
      <p className="text-sm font-semibold text-navy-900">{title}</p>
      {description && <p className="mt-1 max-w-md text-xs text-slate-600">{description}</p>}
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
