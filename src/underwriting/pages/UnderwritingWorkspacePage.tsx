import * as React from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LoaderCircle } from 'lucide-react'
import { illustrationsApi } from '@/api/illustrationsApi'
import type { Quote } from '@/types/illustration'
import { ApplicationHeader } from '../components/ApplicationHeader'
import { AgentExecutionDetails } from '../components/AgentExecutionDetails'
import { AgentExecutionWorkspace } from '../components/AgentExecutionWorkspace'
import { ConsentManagementPanel } from '../components/ConsentManagementPanel'
import { ErrorNotification } from '../components/ErrorNotification'
import { FinancialSummaryTable } from '../components/FinancialSummaryTable'
import { MedicalRecordsSummary } from '../components/MedicalRecordsSummary'
import { QuestionnaireForm } from '../components/QuestionnaireForm'
import { RiskAssessmentDashboard } from '../components/RiskAssessmentDashboard'
import { UnderwritingIndicators } from '../components/UnderwritingIndicators'
import { UnderwritingJourneyStepper } from '../components/UnderwritingJourneyStepper'
import { UnderwritingOutcomePanel } from '../components/UnderwritingOutcomePanel'
import { useUnderwritingEvents } from '../hooks/useUnderwritingEvents'
import { underwritingApi } from '../services/underwritingApi'
import { useUnderwritingStore } from '../store/useUnderwritingStore'
import type { ConsentType, UnderwritingApplicationSnapshot } from '../types/underwriting'

function annualPremiumFromQuote(q: Quote): number {
  if (!q.premium) return 42_000
  const base = q.premium.total_instalment || 42_000
  const mode = String(q.inputs.mode ?? '').toLowerCase()
  if (mode === 'monthly') return Math.round(base * 12)
  if (mode === 'quarterly') return Math.round(base * 4)
  if (mode === 'half_yearly') return Math.round(base * 2)
  return Math.round(base)
}

export default function UnderwritingWorkspacePage() {
  const { quoteId } = useParams<{ quoteId: string }>()
  const location = useLocation()
  const navState = location.state as { quote?: Quote; autoStart?: boolean } | null
  const passedQuote = navState?.quote
  const autoStartFromProceed = Boolean(navState?.autoStart)
  const autoStartedAppRef = React.useRef<string | null>(null)
  const queryClient = useQueryClient()

  const {
    activeStep,
    simulationSpeed,
    faultMode,
    authSession,
    activeRole,
    selectedExecutionId,
    liveEvents,
    sseConnected,
    lastError,
    setActiveStep,
    setSimulationSpeed,
    setFaultMode,
    setAuthSession,
    setSelectedExecutionId,
    setLiveEvents,
    setLastError,
    resetTransient,
  } = useUnderwritingStore()

  const [applicationId, setApplicationId] = React.useState<string | null>(null)
  const [booting, setBooting] = React.useState(true)
  const [busy, setBusy] = React.useState(false)

  // 1. Bootstrap demo OIDC JWT and create/resolve underwriting application from Quote or Master Demo
  const bootstrap = React.useCallback(async () => {
    setBooting(true)
    setLastError(null)
    try {
      const session = await underwritingApi.issueDemoToken(activeRole)
      setAuthSession(session)

      const isDemo = !quoteId || quoteId === 'demo'
      let quote: Quote | null = passedQuote && passedQuote.quote_id === quoteId ? passedQuote : null
      if (!isDemo && !quote && quoteId) {
        try {
          quote = await illustrationsApi.getQuote(quoteId)
        } catch {
          quote = null
        }
      }

      const created = await underwritingApi.createOrGetApplication(
        isDemo || !quote
          ? { demo_mode: true }
          : {
              quote_id: quote.quote_id,
              demo_mode: false,
              customer_name: quote.applicant.name,
              age: quote.applicant.age,
              gender: (quote.applicant.gender === 'F' ? 'F' : quote.applicant.gender === 'O' ? 'O' : 'M'),
              dob: quote.applicant.dob ?? null,
              masked_aadhaar: quote.applicant.aadhaar_masked,
              bancs_customer: quote.applicant.bancs_customer ?? null,
              associated_policies: quote.applicant.associated_policies,
              product_name: quote.product.name,
              requested_sum_assured: quote.inputs.sum_assured,
              annual_premium: annualPremiumFromQuote(quote),
              declared_annual_income: quote.inputs.annual_income,
            },
      )
      setApplicationId(created.id)
      setLiveEvents(created.events)
      queryClient.setQueryData(['underwriting-app', created.id], created)

      // Automatically start underwriting when user arrives from Proceed (no manual Start button click needed)
      const shouldAutoStart =
        (autoStartFromProceed || !isDemo) &&
        !created.is_running &&
        created.completed_steps <= 1 &&
        autoStartedAppRef.current !== created.id

      if (shouldAutoStart) {
        autoStartedAppRef.current = created.id
        setActiveStep('abha_medical_records')
        await underwritingApi.startWorkflow(created.id, {
          simulation_speed: simulationSpeed,
          fault_mode: faultMode,
        })
        const runningSnap = await underwritingApi.getApplication(created.id)
        setLiveEvents(runningSnap.events)
        queryClient.setQueryData(['underwriting-app', created.id], runningSnap)
      }
    } catch (e) {
      setLastError(e instanceof Error ? e.message : 'Unable to initialize Agentic Underwriting service')
    } finally {
      setBooting(false)
    }
  }, [quoteId, passedQuote, activeRole, queryClient, setAuthSession, setLastError, setLiveEvents])

  React.useEffect(() => {
    void bootstrap()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteId])

  // 2. TanStack Query snapshot with gentle fallback polling while workflow is active
  const { data: app, refetch } = useQuery<UnderwritingApplicationSnapshot>({
    queryKey: ['underwriting-app', applicationId],
    queryFn: async () => {
      const snap = await underwritingApi.getApplication(applicationId!)
      setLiveEvents(snap.events)
      return snap
    },
    enabled: Boolean(applicationId && authSession?.access_token),
    refetchInterval: (query) => (query.state.data?.is_running ? 1500 : false),
  })

  // 3. Real-time SSE subscription triggering immediate React Query refresh and smooth auto-follow across stages
  useUnderwritingEvents(applicationId ?? undefined, authSession?.access_token, (ev) => {
    if (applicationId) {
      void queryClient.invalidateQueries({ queryKey: ['underwriting-app', applicationId] })
    }
    if (ev.agent_name === 'MedicalRecordsAgent' && ev.status === 'IN_PROGRESS') {
      setActiveStep('abha_medical_records')
    }
    if (ev.agent_name === 'IncomeTaxRetrievalAgent' && ev.status === 'IN_PROGRESS') {
      setActiveStep('income_tax_records')
    }
    if (ev.agent_name === 'QuestionnaireAgent' && ev.status === 'IN_PROGRESS') {
      setActiveStep('detailed_questionnaire')
    }
    if (ev.event_type === 'AGENT_ACTION_REQUIRED' && ev.data?.step_key === 'detailed_questionnaire') {
      setActiveStep('detailed_questionnaire')
    }
    if (ev.agent_name === 'RiskAssessmentAgent' && ev.status === 'IN_PROGRESS') {
      setActiveStep('risk_assessment')
    }
    if (ev.event_type === 'WORKFLOW_AWAITING_HUMAN_REVIEW' || ev.event_type === 'WORKFLOW_COMPLETED') {
      setActiveStep('underwriting_outcome')
    }
  })

  async function runAction(fn: () => Promise<unknown>) {
    setBusy(true)
    setLastError(null)
    try {
      await fn()
      if (applicationId) await refetch()
    } catch (e) {
      setLastError(e instanceof Error ? e.message : 'Action failed')
    } finally {
      setBusy(false)
    }
  }

  if (booting && !app) {
    return (
      <div className="flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-slate-600">
        <LoaderCircle className="size-7 animate-spin text-navy-800" />
        <p className="text-sm font-medium">Initializing Agentic AI Underwriting Workspace…</p>
      </div>
    )
  }

  if (!app) {
    return (
      <ErrorNotification
        title="Underwriting Service Unavailable"
        message={lastError ?? 'Could not connect to the FastAPI underwriting backend on :8000.'}
        onRetry={() => void bootstrap()}
      />
    )
  }

  const itrConsentActive = app.consents.some((c) => c.consent_type === 'ITR_ACCESS' && c.is_active)
  const abhaConsentActive = app.consents.some((c) => c.consent_type === 'ABHA_MEDICAL' && c.is_active)
  const uwConsentActive = app.consents.some((c) => c.consent_type === 'UNDERWRITING_PROCESSING' && c.is_active)
  const allConsentsValid = itrConsentActive && abhaConsentActive && uwConsentActive

  const itrStep = app.steps.find((s) => s.step_key === 'income_tax_records')
  const abhaStep = app.steps.find((s) => s.step_key === 'abha_medical_records')
  const abhaDocuments = app.documents.filter((d) => d.document_type === 'ABHA_FHIR')
  const itrDocuments = app.documents.filter((d) => d.document_type === 'ITR_PDF')
  const mergedEvents = liveEvents.length >= app.events.length ? liveEvents : app.events
  const inspectedExecution = app.executions.find((e) => e.execution_id === selectedExecutionId) ?? null
  const failedExecution = [...app.executions].reverse().find((e) => e.status === 'FAILED') ?? null

  return (
    <div className="space-y-4 pb-6">
      <ApplicationHeader
        app={app}
        sseConnected={sseConnected}
        simulationSpeed={simulationSpeed}
        faultMode={faultMode}
        busy={busy}
        onStartDemo={() =>
          void runAction(async () => {
            setActiveStep(abhaStep?.status === 'COMPLETED' ? 'income_tax_records' : 'abha_medical_records')
            await underwritingApi.startWorkflow(app.id, { simulation_speed: simulationSpeed, fault_mode: faultMode })
          })
        }
        onPause={() => void runAction(() => underwritingApi.pauseWorkflow(app.id))}
        onResume={() => void runAction(() => underwritingApi.resumeWorkflow(app.id))}
        onReset={() =>
          void runAction(async () => {
            const fresh = await underwritingApi.resetApplication(app.id)
            resetTransient()
            setLiveEvents(fresh.events)
            queryClient.setQueryData(['underwriting-app', app.id], fresh)
          })
        }
        onSpeedChange={setSimulationSpeed}
        onFaultModeChange={setFaultMode}
      />

      <ErrorNotification
        message={lastError}
        onDismiss={() => setLastError(null)}
        onRetry={failedExecution ? () => void runAction(() => underwritingApi.retryExecution(failedExecution.execution_id)) : undefined}
      />

      {/* Three-Panel Primary Layout matching Section 2 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* A. Left Panel: Underwriting Journey Stepper */}
        <div className="lg:col-span-3 xl:col-span-3">
          <UnderwritingJourneyStepper
            steps={app.steps}
            activeStep={activeStep}
            consentsValid={allConsentsValid}
            onSelectStep={setActiveStep}
          />
        </div>

        {/* B. Center Panel: Agent Execution Workspace */}
        <div className="min-w-0 lg:col-span-5 xl:col-span-5">
          {activeStep === 'basic_details_consents' && (
            <ConsentManagementPanel
              customer={app.customer}
              consents={app.consents}
              busy={busy}
              onGrantConsent={(type: ConsentType, scope: string, purpose: string) =>
                void runAction(() =>
                  underwritingApi.grantConsent({ application_id: app.id, consent_type: type, scope, purpose }),
                )
              }
              onRevokeConsent={(consentId: string) =>
                void runAction(() => underwritingApi.revokeConsent(consentId))
              }
            />
          )}

          {activeStep === 'abha_medical_records' && (
            <MedicalRecordsSummary
              step={abhaStep}
              medical={app.medical_summary}
              abhaDocuments={abhaDocuments}
              events={mergedEvents}
              abhaConsentActive={abhaConsentActive}
              busy={busy}
              onRetrieveMedical={() =>
                void runAction(() =>
                  underwritingApi.retrieveMedical(app.id, { simulation_speed: simulationSpeed, fault_mode: faultMode }),
                )
              }
              onInspectExecution={setSelectedExecutionId}
              onRetryExecution={(execId) => void runAction(() => underwritingApi.retryExecution(execId))}
            />
          )}

          {activeStep === 'income_tax_records' && (
            <AgentExecutionWorkspace
              itrStep={itrStep}
              itrConsentActive={itrConsentActive}
              documents={itrDocuments}
              events={mergedEvents}
              hasFinancialRecords={app.financial_summary.years.length > 0}
              hasIndicators={Boolean(app.financial_summary.indicators)}
              busy={busy}
              onTriggerITR={() =>
                void runAction(() =>
                  underwritingApi.retrieveIncomeTax(app.id, { simulation_speed: simulationSpeed, fault_mode: faultMode }),
                )
              }
              onInspectExecution={setSelectedExecutionId}
              onRetryExecution={(execId) => void runAction(() => underwritingApi.retryExecution(execId))}
            />
          )}

          {activeStep === 'detailed_questionnaire' && (
            <QuestionnaireForm
              questionnaire={app.questionnaire}
              busy={busy}
              onSubmit={(answers) =>
                void runAction(async () => {
                  await underwritingApi.submitQuestionnaire(app.id, answers)
                  setActiveStep('risk_assessment')
                })
              }
            />
          )}

          {activeStep === 'risk_assessment' && (
            <RiskAssessmentDashboard
              risk={app.risk_assessment}
              associatedPolicies={app.associated_policies ?? []}
              bancsCustomer={app.bancs_customer}
              policyMultiplicity={app.policy_multiplicity}
            />
          )}

          {activeStep === 'underwriting_outcome' && (
            <UnderwritingOutcomePanel
              recommendation={app.recommendation}
              productName={app.product_name}
              requestedSumAssured={app.requested_sum_assured}
              annualPremium={app.annual_premium}
            />
          )}
        </div>

        {/* C. Right Panel: Underwriting Intelligence */}
        <div className="space-y-4 lg:col-span-4 xl:col-span-4">
          <FinancialSummaryTable
            years={app.financial_summary.years}
            completedSteps={app.completed_steps}
            totalSteps={app.total_steps}
            overallPercentage={app.overall_progress_percentage}
            itrProgressPercentage={itrStep?.progress_percentage ?? 0}
          />
          <UnderwritingIndicators indicators={app.financial_summary.indicators} />
        </div>
      </div>

      {/* Automated Underwriting Disclaimer */}
      <div className="rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 text-center text-xs text-slate-500 shadow-xs">
        Straight-through automated underwriting with instant approval and counter-offer evaluation.
      </div>

      {/* Agent Execution Inspector Drawer */}
      <AgentExecutionDetails
        execution={inspectedExecution}
        onClose={() => setSelectedExecutionId(null)}
        onRetry={(execId) => {
          setSelectedExecutionId(null)
          void runAction(() => underwritingApi.retryExecution(execId))
        }}
      />
    </div>
  )
}
