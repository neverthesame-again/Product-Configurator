import type { StepStatus } from '../types/underwriting'

export function formatINR(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(amount)) return '—'
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount)
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '—'
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(1)} KB`
}

export function statusColorClasses(status: StepStatus | string): {
  dot: string
  badge: string
  text: string
  label: string
} {
  switch (status) {
    case 'COMPLETED':
    case 'DOWNLOADED':
    case 'EXTRACTED':
    case 'GRANTED':
    case 'PASS':
      return {
        dot: 'bg-emerald-600 text-white',
        badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        text: 'text-emerald-700',
        label: 'Completed',
      }
    case 'IN_PROGRESS':
    case 'DOWNLOADING':
      return {
        dot: 'bg-blue-600 text-white',
        badge: 'bg-blue-50 text-blue-700 border-blue-200',
        text: 'text-blue-700',
        label: 'In Progress',
      }
    case 'FAILED':
    case 'REVOKED':
    case 'EXPIRED':
    case 'FAIL':
      return {
        dot: 'bg-red-600 text-white',
        badge: 'bg-red-50 text-red-700 border-red-200',
        text: 'text-red-700',
        label: status === 'REVOKED' ? 'Revoked' : status === 'EXPIRED' ? 'Expired' : 'Failed',
      }
    case 'REQUIRES_USER_ACTION':
    case 'PAUSED':
    case 'WARN':
    case 'AWAITING_HUMAN_REVIEW':
      return {
        dot: 'bg-amber-500 text-white',
        badge: 'bg-amber-50 text-amber-800 border-amber-200',
        text: 'text-amber-700',
        label: status === 'PAUSED' ? 'Paused' : 'Action Required',
      }
    default:
      return {
        dot: 'bg-slate-200 text-slate-500',
        badge: 'bg-slate-100 text-slate-600 border-slate-200',
        text: 'text-slate-500',
        label: 'Pending',
      }
  }
}
