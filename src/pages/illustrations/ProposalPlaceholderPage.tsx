import * as React from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowLeft, Construction } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContentPanel, EmptyState, Notice, PageHeader } from '@/components/page'
import { illustrationsApi } from '@/api/illustrationsApi'
import type { Quote } from '@/types/illustration'
import { DecisionBadge } from './components/DecisionBadge'
import { formatINR, formatINR2, modeLabel, pptLabel } from './format'

/** Target of "Proceed". The real proposal journey is not built yet; this shows the quote that was passed on. */
export default function ProposalPlaceholderPage() {
  const { quoteId } = useParams()
  const location = useLocation()
  const passed = (location.state as { quote?: Quote } | null)?.quote
  const [quote, setQuote] = React.useState<Quote | null>(passed && passed.quote_id === quoteId ? passed : null)
  const [error, setError] = React.useState<string | null>(null)

  // Direct visits and refreshes lose router state, so fall back to the quote persisted by the backend.
  React.useEffect(() => {
    if (quote || !quoteId) return
    illustrationsApi.getQuote(quoteId).then(setQuote, (e: unknown) => setError(e instanceof Error ? e.message : 'Quote not found'))
  }, [quote, quoteId])

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Home', to: '/dashboard' }, { label: 'Illustrations', to: '/illustrations' }, { label: 'Proposal' }]}
        title="Proposal"
        description="The proposal journey is the next step and is not built yet. This page shows the quotation you are proceeding with."
        actions={
          <Button asChild variant="outline">
            <Link to="/illustrations"><ArrowLeft /> Back to illustrations</Link>
          </Button>
        }
      />

      {error && <Notice tone="error" title="Quote not available">{error}</Notice>}

      {quote && (
        <ContentPanel
          title={`Quote ${quote.quote_id}`}
          description={`${quote.product.name} · ${quote.product.insurer}`}
          actions={<DecisionBadge decision={quote.decision} />}
        >
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4">
            {[
              ['Applicant', `${quote.applicant.name}, ${quote.applicant.age}`],
              ['Aadhaar', quote.applicant.aadhaar_masked],
              ['Sum assured', formatINR(quote.inputs.sum_assured)],
              ['Policy term', `${quote.inputs.policy_term} years`],
              ['Premium payment', pptLabel(quote.inputs.ppt)],
              ['Mode', modeLabel(quote.inputs.mode)],
              ['Annual salary', quote.inputs.income_band?.label ?? formatINR(quote.inputs.annual_income)],
              ['Premium incl. GST', quote.premium ? formatINR2(quote.premium.total_instalment) : '—'],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{k}</dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900">{v}</dd>
              </div>
            ))}
          </dl>
          {quote.documents.length > 0 && (
            <div className="mt-5">
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Documents to collect</h3>
              <ul className="list-disc space-y-0.5 pl-5 text-[13px] text-slate-700">
                {quote.documents.map((d) => <li key={d}>{d}</li>)}
              </ul>
            </div>
          )}
          <p className="mt-5 text-xs text-slate-500">{quote.disclaimer}</p>
        </ContentPanel>
      )}

      {!quote && !error && <ContentPanel><EmptyState icon={<Construction />} title="Loading quote…" /></ContentPanel>}
    </>
  )
}
