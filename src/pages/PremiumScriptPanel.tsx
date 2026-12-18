import * as React from 'react'
import { premiumScriptApi, PremiumScriptError } from '@/api/premiumScriptApi'
import type { PersistedProductRecord } from '@/api/productRegistryApi'
import { ContentPanel, Notice } from '@/components/page'
import { Button } from '@/components/ui/button'
import { useStore } from '@/store'

/** Shows the Groovy script behind the open product's premium; onboarded products can be edited here. */
export function PremiumScriptPanel() {
  const { active, docs, config, validation, agentRun } = useStore()
  const [script, setScript] = React.useState('')
  const [builtIn, setBuiltIn] = React.useState(false)
  const [status, setStatus] = React.useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null)
  const code = active?.id
  const draft = agentRun.profile?.premiumScript ?? ''

  React.useEffect(() => {
    if (!code) return
    let cancelled = false
    setScript('')
    setBuiltIn(false)
    setStatus(null)
    premiumScriptApi
      .get(code)
      .then((saved) => {
        if (cancelled) return
        setScript(saved.script)
        setBuiltIn(saved.built_in)
      })
      .catch((err) => {
        if (cancelled) return
        setScript(draft)
        setStatus(
          err instanceof PremiumScriptError && err.code === 'NO_SCRIPT'
            ? { tone: 'info', text: 'No script saved yet, so this product cannot be quoted. Add one and save.' }
            : { tone: 'error', text: err instanceof Error ? err.message : 'Calculation service is not reachable.' },
        )
      })
    return () => {
      cancelled = true
    }
  }, [code, draft])

  if (!active) return null

  async function save() {
    const record: PersistedProductRecord = {
      product: active!,
      docs,
      config,
      validation,
      agentProfile: agentRun.profile as PersistedProductRecord['agentProfile'],
    }
    try {
      await premiumScriptApi.save(record, script)
      setStatus({ tone: 'success', text: 'Saved. The Illustrations page now uses this script.' })
    } catch (err) {
      setStatus({ tone: 'error', text: err instanceof Error ? err.message : 'Could not save the script.' })
    }
  }

  return (
    <ContentPanel
      title="Premium Script"
      description={
        builtIn
          ? `Built-in product: edit calculation-service/premium-scripts/${code}/premium.groovy to change it.`
          : 'Groovy script that calculates this product\'s premium on the Illustrations page.'
      }
      actions={
        builtIn ? undefined : (
          <Button size="sm" onClick={() => void save()} disabled={!script.trim()}>
            Save Script
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {status && <Notice tone={status.tone} title={status.text} />}
        <textarea
          aria-label="Premium script"
          className="h-96 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs"
          spellCheck={false}
          readOnly={builtIn}
          value={script}
          onChange={(e) => setScript(e.target.value)}
        />
      </div>
    </ContentPanel>
  )
}
