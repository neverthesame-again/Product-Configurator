import * as React from 'react'
import type { UnderwritingEvent } from '../types/underwriting'
import { localUnderwritingV1Engine } from '../services/localUnderwritingV1Engine'
import { useUnderwritingStore } from '../store/useUnderwritingStore'

const EVENT_TYPES = [
  'AGENT_PROGRESS',
  'AGENT_RETRY',
  'AGENT_ERROR',
  'AGENT_ACTION_REQUIRED',
  'CONSENT_UPDATED',
  'CONSENT_REVOKED',
  'WORKFLOW_STARTED',
  'WORKFLOW_PAUSED',
  'WORKFLOW_AWAITING_HUMAN_REVIEW',
  'WORKFLOW_COMPLETED',
]

/**
 * Subscribes to the persistent backend SSE stream with Last-Event-ID / `?after=` cursor tracking
 * and automatic reconnection after transient network interruptions.
 * When running in local browser-fallback mode (no FastAPI backend on :8000), attaches directly
 * to the in-browser event bus instead.
 */
export function useUnderwritingEvents(
  applicationId: string | undefined,
  token: string | undefined,
  onEvent: (ev: UnderwritingEvent) => void,
) {
  const setSseConnected = useUnderwritingStore((s) => s.setSseConnected)
  const appendLiveEvent = useUnderwritingStore((s) => s.appendLiveEvent)
  const lastSeqRef = React.useRef<number>(0)
  const onEventRef = React.useRef(onEvent)
  onEventRef.current = onEvent

  React.useEffect(() => {
    if (!applicationId || !token) return

    if (localUnderwritingV1Engine.isLocalToken(token)) {
      setSseConnected(true)
      const unsubscribe = localUnderwritingV1Engine.subscribe(applicationId, (ev) => {
        if (typeof ev.sequence_no === 'number' && ev.sequence_no > lastSeqRef.current) {
          lastSeqRef.current = ev.sequence_no
        }
        appendLiveEvent(ev)
        onEventRef.current(ev)
      })
      return () => {
        setSseConnected(false)
        unsubscribe()
      }
    }

    let closed = false
    let source: EventSource | null = null
    let retryTimer: number | null = null
    let attempt = 0

    const connect = () => {
      if (closed) return
      const params = new URLSearchParams({
        after: String(lastSeqRef.current),
        token,
      })
      const url = `/api/v1/underwriting/${applicationId}/events?${params.toString()}`
      source = new EventSource(url)

      source.onopen = () => {
        attempt = 0
        setSseConnected(true)
      }

      const handleMessage = (raw: MessageEvent<string>) => {
        try {
          const ev = JSON.parse(raw.data) as UnderwritingEvent
          if (typeof ev.sequence_no === 'number' && ev.sequence_no > lastSeqRef.current) {
            lastSeqRef.current = ev.sequence_no
          }
          appendLiveEvent(ev)
          onEventRef.current(ev)
        } catch {
          // ignore malformed keepalives
        }
      }

      source.onmessage = handleMessage
      for (const et of EVENT_TYPES) {
        source.addEventListener(et, handleMessage as EventListener)
      }

      source.onerror = () => {
        setSseConnected(false)
        source?.close()
        if (!closed) {
          const delay = Math.min(1000 * 2 ** attempt, 8000)
          attempt += 1
          retryTimer = window.setTimeout(connect, delay)
        }
      }
    }

    lastSeqRef.current = 0
    connect()

    return () => {
      closed = true
      setSseConnected(false)
      if (retryTimer !== null) window.clearTimeout(retryTimer)
      source?.close()
    }
  }, [applicationId, token, setSseConnected, appendLiveEvent])
}
