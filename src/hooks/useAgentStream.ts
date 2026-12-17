import * as React from 'react'
import type { AgentEvent } from '@/types/illustration'

/**
 * Subscribes to the agent trace (Server-Sent Events) for a session.
 * EventSource reconnects by itself on network blips (the browser sends Last-Event-ID and the server
 * resumes). When the browser gives up (readyState CLOSED) we reopen manually with exponential backoff.
 */
export function useAgentStream(sessionId: string | null) {
  const [events, setEvents] = React.useState<AgentEvent[]>([])
  const [connected, setConnected] = React.useState(false)

  React.useEffect(() => {
    setEvents([])
    setConnected(false)
    if (!sessionId) return

    let es: EventSource | null = null
    let timer: number | undefined
    let lastId = 0
    let attempt = 0

    const open = () => {
      es = new EventSource(`/api/agent/stream/${sessionId}?after=${lastId}`)
      es.onopen = () => {
        attempt = 0
        setConnected(true)
      }
      es.addEventListener('agent', (e) => {
        const ev = JSON.parse((e as MessageEvent<string>).data) as AgentEvent
        if (ev.id <= lastId) return
        lastId = ev.id
        setEvents((prev) => [...prev, ev])
      })
      es.onerror = () => {
        setConnected(false)
        if (es && es.readyState === EventSource.CLOSED) {
          es.close()
          attempt += 1
          timer = window.setTimeout(open, Math.min(10000, 1000 * 2 ** attempt))
        }
      }
    }
    open()

    return () => {
      window.clearTimeout(timer)
      es?.close()
    }
  }, [sessionId])

  return { events, connected }
}
