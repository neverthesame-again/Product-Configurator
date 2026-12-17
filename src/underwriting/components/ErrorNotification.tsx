import * as React from 'react'
import { AlertCircle, RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface Props {
  title?: string
  message: string | null
  onRetry?: () => void
  onDismiss?: () => void
}

export function ErrorNotification({ title = 'Action Required / Error', message, onRetry, onDismiss }: Props) {
  if (!message) return null
  return (
    <div
      role="alert"
      className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-900"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-600" />
        <div>
          <p className="text-xs font-semibold">{title}</p>
          <p className="mt-0.5 text-xs text-red-800">{message}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {onRetry && (
          <Button size="sm" variant="outline" onClick={onRetry} className="h-7 border-red-300 bg-white text-xs text-red-800 hover:bg-red-100">
            <RefreshCw className="size-3" /> Retry
          </Button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss error"
            className="rounded p-1 text-red-600 hover:bg-red-100"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}
