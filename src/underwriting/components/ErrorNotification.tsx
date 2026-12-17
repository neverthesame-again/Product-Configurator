import * as React from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/page'

interface Props {
  title?: string
  message: string | null
  onRetry?: () => void
  onDismiss?: () => void
}

/** Unified error banner delegating to the global CoverNova Notice component. */
export function ErrorNotification({ title = 'Action Required / Error', message, onRetry, onDismiss }: Props) {
  if (!message) return null
  return (
    <Notice
      tone="error"
      title={title}
      onDismiss={onDismiss}
      action={
        onRetry ? (
          <Button size="sm" variant="destructive-outline" onClick={onRetry}>
            <RefreshCw className="size-3.5" /> Retry
          </Button>
        ) : undefined
      }
    >
      {message}
    </Notice>
  )
}
