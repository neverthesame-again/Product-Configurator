import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, LoaderCircle, Lock, PanelRightOpen, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Notice, PageHeader } from '@/components/page'
import { AssociatedPoliciesCards } from '@/components/AssociatedPoliciesCards'
import { cn } from '@/lib/utils'
import { ApiError, illustrationsApi as api } from '@/api/illustrationsApi'
import { useAgentStream } from '@/hooks/useAgentStream'
import type { DiseaseGroup, IncomeBand } from '@/types/illustration'
import {
  currentStep, financialsValid, healthDone, initialState, reducer, selectedProduct, stepDone, STEPS, validateFinancials,
  type FinancialsState, type StepKey,
} from './state'
import { AadhaarInput } from './components/AadhaarInput'
import { AgentActivityPanel } from './components/AgentActivityPanel'
import { DecisionWhy, RecommendationWhy, WhyThisDrawer } from './components/WhyThisDrawer'
import { ConditionsQuestion } from './components/ConditionsQuestion'
import { FinancialForm } from './components/FinancialForm'
import { ProductGrid } from './components/ProductGrid'
import { ProfileCard, ProfileSkeleton } from './components/ProfileCard'
import { QuotationCard } from './components/QuotationCard'
import { Stepper, type StepState } from './components/Stepper'

/* ---------- toasts ---------- */

interface Toast {
  id: number
  tone: 'error' | 'success' | 'info' | 'warning'
  title: string
  body?: string
}

function useToasts() {
  const [items, setItems] = React.useState<Toast[]>([])
  const dismiss = React.useCallback((id: number) => setItems((x) => x.filter((t) => t.id !== id)), [])
  const push = React.useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random()
    setItems((x) => [...x.slice(-2), { ...t, id }])
    window.setTimeout(() => dismiss(id), 7000)
  }, [dismiss])
  return { items, push, dismiss }
}

/* ---------- a numbered step section ---------- */

function StepSection({ id, n, title, description, locked, done, children }: {
  id: string
  n: string
  title: string
  description: string
  locked: boolean
  done: boolean
  children: React.ReactNode
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      aria-disabled={locked || undefined}
      className={cn('scroll-mt-5 overflow-hidden rounded-xl border bg-white shadow-xs', locked ? 'border-dashed border-slate-300 bg-slate-50/70' : 'border-slate-200/90')}
    >
      <header className="flex items-center gap-3 px-5 py-4">
        <span
          className={cn(
            'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
            done ? 'bg-emerald-600 text-white' : locked ? 'bg-slate-200 text-slate-500' : 'bg-navy-900 text-white',
          )}
          aria-hidden
        >
          {done ? <Check className="size-4" /> : locked ? <Lock className="size-3.5" /> : n}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`${id}-title`} className={cn('text-base font-semibold', locked ? 'text-slate-500' : 'text-navy-900')}>
            {title}
          </h2>
          <p className="text-xs text-slate-500">{locked ? 'Complete the previous step to unlock.' : description}</p>
        </div>
      </header>
      {!locked && <div className="border-t border-slate-200 px-5 py-5">{children}</div>}
    </section>
  )
}

const SECTION_ID: Record<StepKey, string> = {
  identity: 'sec-identity',
  product: 'sec-product',
  health: 'sec-health',
  financials: 'sec-financials',
  quotation: 'sec-quotation',
  proceed: 'sec-quotation',
}

export default function IllustrationsPage() {
  const navigate = useNavigate()
  const [state, dispatch] = React.useReducer(reducer, initialState)
  const { events, connected } = useAgentStream(state.sessionId)
  const { items: toasts, push, dismiss } = useToasts()

  const [bootError, setBootError] = React.useState<string | null>(null)
  const [groups, setGroups] = React.useState<DiseaseGroup[] | null>(null)
  const [incomeBands, setIncomeBands] = React.useState<IncomeBand[]>([])
  const [panelOpen, setPanelOpen] = React.useState(false)
  const [why, setWhy] = React.useState<'recommendation' | 'decision' | null>(null)
  const [touched, setTouched] = React.useState<Record<string, boolean>>({})

  const product = selectedProduct(state)
  const allErrors = validateFinancials(state)
  // Only show a field's error once the user has touched it; the Generate button stays disabled until all are valid.
  const errors = Object.fromEntries(Object.entries(allErrors).filter(([k]) => touched[k])) as typeof allErrors

  function changeFinancials(patch: Partial<FinancialsState>) {
    setTouched((t) => ({ ...t, ...Object.fromEntries(Object.keys(patch).map((k) => [k, true])) }))
    dispatch({ type: 'fin/set', patch })
  }

  /* ----- boot: session + reference data ----- */
  const boot = React.useCallback(async () => {
    setBootError(null)
    try {
      const [s, dz, bands] = await Promise.all([api.createSession(), api.diseases(), api.incomeBands()])
      dispatch({ type: 'session', id: s.session_id })
      setGroups(dz.systems)
      setIncomeBands(bands)
    } catch (e) {
      setBootError(e instanceof Error ? e.message : 'Could not start the Illustrations service.')
    }
  }, [])
  React.useEffect(() => {
    void boot()
  }, [boot])

  const fail = React.useCallback((e: unknown, title: string) => {
    const err = e instanceof ApiError ? e : null
    push({ tone: 'error', title, body: [err?.message ?? (e instanceof Error ? e.message : 'Something went wrong'), err?.suggestion].filter(Boolean).join(' ') })
  }, [push])

  /* ----- steps 2-4: fetch Aadhaar, get the recommendation ----- */
  const errorText = (e: unknown, fallback: string) => {
    const err = e instanceof ApiError ? e : null
    return [err?.message ?? fallback, err?.suggestion].filter(Boolean).join(' ')
  }

  async function sendOtp() {
    if (!state.sessionId) return
    dispatch({ type: 'otp/sending' })
    try {
      const sent = await api.sendOtp(state.sessionId, state.aadhaar)
      dispatch({ type: 'otp/sent', resendAfterSeconds: sent.resend_after })
    } catch (e) {
      dispatch({ type: 'otp/error', message: errorText(e, 'Could not send the OTP.') })
    }
  }

  async function verifyAndFetch() {
    if (!state.sessionId) return
    dispatch({ type: 'fetch/start' })
    try {
      const result = await api.fetchAadhaar(state.sessionId, state.aadhaar, state.otp)
      dispatch({ type: 'fetch/success', result })
    } catch (e) {
      // A locked or expired OTP no longer exists on the server: send the user back to "Send OTP".
      const code = e instanceof ApiError ? e.code : undefined
      dispatch({
        type: 'fetch/error',
        message: errorText(e, 'Could not fetch the Aadhaar profile.'),
        resetOtp: code === 'OTP_LOCKED' || code === 'OTP_EXPIRED' || code === 'OTP_NOT_SENT',
      })
    }
  }

  /* ----- product choice (the agent logs overrides) ----- */
  async function chooseProduct(code: string) {
    if (!state.sessionId || code === state.selectedCode) return
    dispatch({ type: 'product/select', code })
    try {
      await api.selectProduct(state.sessionId, code)
    } catch (e) {
      fail(e, 'Could not record the product choice')
    }
  }

  /* ----- agent-suggested sum assured and re-rank, once income is known ----- */
  React.useEffect(() => {
    const bandCode = state.fin.incomeBand
    if (!state.sessionId || !state.selectedCode || !bandCode) return
    let cancelled = false
    const t = window.setTimeout(async () => {
      try {
        const s = await api.suggest(state.sessionId!, state.selectedCode!, bandCode)
        if (!cancelled) dispatch({ type: 'suggestion', value: s })
      } catch {
        /* the suggestion is a convenience; the form still works without it */
      }
    }, 600)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [state.sessionId, state.selectedCode, state.fin.incomeBand])

  const rerank = state.suggestion?.recommendation
  const rerankProduct =
    rerank?.differs_from_selected && rerank.recommended_code
      ? (rerank.products.find((p) => p.code === rerank.recommended_code) ?? null)
      : null

  /* ----- steps 8-9: quotation ----- */
  async function generateQuote(override?: Partial<FinancialsState>) {
    const fin = { ...state.fin, ...override }
    if (!state.sessionId || !state.profile || !product) return
    if (!financialsValid({ ...state, fin })) return
    dispatch({ type: 'quote/start' })
    window.setTimeout(() => document.getElementById('sec-quotation')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    try {
      const quote = await api.generateQuote({
        session_id: state.sessionId,
        aadhaar_ref: state.profile.aadhaar_ref,
        product_code: product.code,
        diseases: state.conditions,
        income_band: fin.incomeBand,
        smoker: fin.smoker === true,
        sum_assured: Number(fin.sumAssured),
        policy_term: Number(fin.policyTerm),
        ppt: fin.ppt,
        mode: fin.mode,
        existing_premiums: Number(fin.existingPremiums || 0),
      })
      dispatch({ type: 'quote/success', quote })
    } catch (e) {
      const err = e instanceof ApiError ? e : null
      dispatch({ type: 'quote/error', issue: { message: err?.message ?? 'Quotation failed', field: err?.field, suggestion: err?.suggestion } })
      fail(e, 'Quotation could not be generated')
    }
  }

  function applySuggestedAndRequote(sa: number) {
    dispatch({ type: 'fin/set', patch: { sumAssured: String(sa) } })
    void generateQuote({ sumAssured: String(sa) })
  }

  async function startOver() {
    try {
      const s = await api.createSession()
      dispatch({ type: 'reset', sessionId: s.session_id })
      setTouched({})
      setWhy(null)
    } catch (e) {
      fail(e, 'Could not start a new case')
    }
  }

  /* ----- stepper ----- */
  const current: StepKey = state.quoteStatus === 'loading' ? 'quotation' : currentStep(state)
  const states = Object.fromEntries(
    STEPS.map((s) => [s.key, s.key === current ? 'current' : stepDone(state, s.key) ? 'done' : 'todo']),
  ) as Record<StepKey, StepState>
  const reachable: Record<StepKey, boolean> = {
    identity: true,
    product: !!state.profile,
    health: !!state.selectedCode,
    financials: healthDone(state),
    quotation: !!state.quote || state.quoteStatus !== 'idle',
    proceed: !!state.quote,
  }
  const jump = (k: StepKey) => document.getElementById(SECTION_ID[k])?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  const quoteBusy = state.quoteStatus === 'loading'

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Home', to: '/explore' }, { label: 'Illustrations' }]}
        title="Illustrations"
        description="Agentic underwriting illustration: verify identity, recommend a product, assess medical and financial risk, and calculate your premium. Every agent decision is visible on the right."
        actions={
          <>
            <Button variant="outline" onClick={() => navigate('/illustrations/demo/proposal')}>
              Underwriting Workspace
            </Button>
            {!panelOpen && (
              <Button variant="outline" onClick={() => setPanelOpen(true)}>
                <PanelRightOpen /> Agent activity
              </Button>
            )}
            <Button variant="outline" onClick={startOver} disabled={!state.sessionId}>
              <RotateCcw /> Start over
            </Button>
          </>
        }
      />

      {bootError && (
        <Notice tone="error" title="Illustrations service unavailable" action={<Button size="sm" variant="outline" onClick={() => void boot()}>Retry</Button>}>
          {bootError} Start the backend with <code className="rounded bg-red-100 px-1">uvicorn app.main:app --reload --port 8000</code> from the backend folder.
        </Notice>
      )}

      <Stepper states={states} reachable={reachable} onJump={jump} />

      <div className="flex flex-col items-stretch gap-5 xl:flex-row xl:items-start">
        <div className="min-w-0 flex-1 space-y-5">
          {/* 1-3 Identity */}
          <StepSection id="sec-identity" n="1" title="Identity" description="Enter the Aadhaar number, then confirm with the OTP to verify the eKYC profile." locked={false} done={!!state.profile}>
            <div className="space-y-4">
              <AadhaarInput
                value={state.aadhaar}
                onChange={(v) => dispatch({ type: 'aadhaar/input', value: v })}
                otpStatus={state.otpStatus}
                otp={state.otp}
                onOtpChange={(v) => dispatch({ type: 'otp/input', value: v })}
                resendAt={state.otpResendAt}
                onSendOtp={() => void sendOtp()}
                onVerify={() => void verifyAndFetch()}
                verifying={state.fetchStatus === 'loading'}
                serverError={state.fetchError}
                verified={!!state.profile}
              />
              {state.fetchStatus === 'loading' && <ProfileSkeleton />}
              {state.profile && (
                <>
                  <ProfileCard profile={state.profile} />
                  <AssociatedPoliciesCards
                    policies={state.profile.associated_policies ?? []}
                    bancsCustomer={state.profile.bancs_customer}
                    multiplicity={state.profile.policy_multiplicity}
                    variant="identity"
                  />
                </>
              )}
            </div>
          </StepSection>

          {/* 4-5 Product */}
          <StepSection
            id="sec-product" n="2" title="Product"
            description="The Recommender Agent picks the best eligible product. You can override it; the agent logs the override."
            locked={!state.profile} done={!!state.selectedCode}
          >
            <ProductGrid
              products={state.products}
              selectedCode={state.selectedCode}
              confidence={state.confidence}
              reason={state.recommendationReason}
              onSelect={(c) => void chooseProduct(c)}
              onWhy={() => setWhy('recommendation')}
            />
          </StepSection>

          {/* 6 Health */}
          <StepSection
            id="sec-health" n="3" title="Pre-existing conditions"
            description="A simple Yes or No. Only a Yes asks which conditions."
            locked={!state.selectedCode} done={healthDone(state)}
          >
            <ConditionsQuestion
              answer={state.hasConditions}
              onAnswer={(value) => dispatch({ type: 'conditions/answer', value })}
              groups={groups}
              selected={state.conditions}
              onToggle={(code) => dispatch({ type: 'conditions/toggle', code })}
            />
          </StepSection>

          {/* 7-8 Financials */}
          <StepSection
            id="sec-financials" n="4" title="Financial details"
            description="Salary range, smoker status and the cover you want. Limits come from the selected product."
            locked={!healthDone(state)} done={healthDone(state) && financialsValid(state)}
          >
            {product && (
              <div className="space-y-4">
                <FinancialForm
                  product={product}
                  fin={state.fin}
                  errors={errors}
                  showErrors
                  suggestion={state.suggestion}
                  incomeBands={incomeBands}
                  onChange={changeFinancials}
                  onApplySuggested={() => state.suggestion && dispatch({ type: 'fin/set', patch: { sumAssured: String(state.suggestion.suggested_sum_assured) } })}
                  rerankProduct={rerankProduct}
                  onSwitchProduct={(c) => void chooseProduct(c)}
                />
                {state.quoteStatus === 'error' && state.quoteIssue && (
                  <Notice tone="error" title={state.quoteIssue.message}>{state.quoteIssue.suggestion}</Notice>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                  <p className="text-[13px] text-slate-600">
                    {financialsValid(state) ? 'All details are complete. Ready to calculate your premium.' : 'Fill in every required field to calculate your premium.'}
                  </p>
                  <Button onClick={() => void generateQuote()} disabled={!financialsValid(state) || quoteBusy} className="btn-shine">
                    {quoteBusy && <LoaderCircle className="animate-spin" />}
                    {quoteBusy ? 'Calculating Premium…' : 'Calculate Premium'}
                  </Button>
                </div>
              </div>
            )}
          </StepSection>

          {/* 9-10 Premium Calculation + Proceed */}
          <StepSection
            id="sec-quotation" n="5" title="Premium Calculation"
            description="Step-by-step premium breakdown, underwriting math, decision reasons, and required documents."
            locked={!state.quote && state.quoteStatus === 'idle'} done={!!state.quote}
          >
            {quoteBusy && (
              <div className="animate-pulse space-y-3" aria-busy="true" aria-label="Calculating premium">
                <div className="h-5 w-56 rounded bg-slate-200" />
                <div className="h-20 rounded bg-slate-100" />
                <div className="h-40 rounded bg-slate-100" />
              </div>
            )}
            {!quoteBusy && state.quote && (
              <QuotationCard
                quote={state.quote}
                busy={quoteBusy}
                onProceed={() =>
                  navigate(`/illustrations/${state.quote!.quote_id}/proposal`, {
                    state: { quote: state.quote, autoStart: true },
                  })
                }
                onWhy={() => setWhy('decision')}
                onApplySuggested={applySuggestedAndRequote}
                onEdit={() => jump('financials')}
              />
            )}
            {!quoteBusy && !state.quote && state.quoteStatus === 'error' && (
              <Notice tone="error" title="Premium could not be calculated">Fix the issue shown in the financial details and try again.</Notice>
            )}
          </StepSection>

          <p className="pb-2 text-center text-xs text-slate-500">Illustrative quotation for reference only. Not an offer of insurance.</p>
        </div>

        <AgentActivityPanel
          events={events}
          connected={connected}
          open={panelOpen}
          onToggle={() => setPanelOpen((o) => !o)}
          canAsk={!!state.sessionId && !!state.profile}
          onAsk={async (q) => (await api.ask(state.sessionId!, q, state.quote?.quote_id)).answer}
        />
      </div>

      <WhyThisDrawer
        open={why !== null}
        onOpenChange={(o) => !o && setWhy(null)}
        title={why === 'decision' ? 'Why this decision?' : 'Why this recommendation?'}
      >
        {why === 'recommendation' && state.products.find((p) => p.recommended) && (
          <RecommendationWhy
            product={state.products.find((p) => p.recommended)!}
            allProducts={state.products}
            confidence={state.confidence}
            reason={state.recommendationReason}
          />
        )}
        {why === 'decision' && state.quote && <DecisionWhy quote={state.quote} />}
      </WhyThisDrawer>

      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="assertive">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto shadow-lg">
            <Notice tone={t.tone} title={t.title} onDismiss={() => dismiss(t.id)}>{t.body}</Notice>
          </div>
        ))}
      </div>
    </>
  )
}
