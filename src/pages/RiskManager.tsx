import * as React from 'react'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  Bot,
  Check,
  CircleCheck,
  Coins,
  Play,
  Plus,
  RotateCcw,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  TrendingDown,
  Users,
} from 'lucide-react'
import { cn, uid } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input, Select, Textarea } from '@/components/ui/form'
import { Modal } from '@/components/ui/overlay'
import { ActionBar, ContentPanel, FormField, Notice, PageHeader, SummaryCard } from '@/components/page'
import type { AgentConfig, LLMProvider } from '@/data/agent-engine'
import {
  CURRENT_MONTH,
  INCIDENT_TEMPLATES,
  INITIAL_FEED,
  INITIAL_RISK_PRODUCTS,
  LINE_FIT_MATRIX,
  MONTHS,
  RISK_LINES,
  buildDeterministicNoise,
  buildInitialSales,
  computeMonthlyProductStat,
  computeUnitEconomics,
  formatInrLakh,
  formatPct,
  rollupProductRange,
  simulatePayoutSplit,
  type IssuedPolicyCertificate,
  type RiskFeedEvent,
  type RiskLine,
  type RiskProduct,
  type SaleRecord,
  type SettlementKind,
} from '@/data/risk-manager'
import {
  buildGroundedBlueprint,
  countFilledIntake,
  getInitialAssessorGreeting,
  runRiskAssessmentTurn,
  type CustomerRiskBlueprint,
  type CustomerRiskIntake,
  type RiskChatMessage,
} from '@/data/risk-agent'

type WorkspaceMode = 'guided' | 'configure' | 'portfolio'
type GuidedStep = 1 | 2 | 3 | 4

const GUIDED_STEPS: { step: GuidedStep; title: string; subtitle: string }[] = [
  { step: 1, title: 'Choose Risk Product', subtitle: 'Pick what to protect' },
  { step: 2, title: 'AI Risk Assessment', subtitle: '3 quick questions' },
  { step: 3, title: 'Risk Definition & Cover', subtitle: 'How we prevent & insure' },
  { step: 4, title: 'Insure Customer', subtitle: 'Issue active cover' },
]

function renderBoldMarkdown(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, idx) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={idx} className="font-semibold text-navy-950">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  )
}

function niceAxisMax(v: number): number {
  if (v <= 0) return 1
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  const n = v / p
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10
  return m * p
}

function RatingDots({ count, inverse = false }: { count: number; inverse?: boolean }) {
  const goodPalette = ['#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981']
  const badPalette = [...goodPalette].reverse()
  const color = (inverse ? badPalette : goodPalette)[Math.max(0, Math.min(4, count - 1))]
  return (
    <span className="inline-flex items-center gap-1" aria-label={`${count} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className="size-2.5 rounded-full"
          style={{ backgroundColor: i <= count ? color : '#e2e8f0' }}
        />
      ))}
    </span>
  )
}

export default function RiskManager() {
  /* ---------- Exclusive Risk Manager Catalogue & Portfolio State ---------- */
  const [products, setProducts] = React.useState<RiskProduct[]>(() =>
    JSON.parse(JSON.stringify(INITIAL_RISK_PRODUCTS)),
  )
  const [sales, setSales] = React.useState<SaleRecord[]>(() => buildInitialSales(INITIAL_RISK_PRODUCTS))
  const [feed, setFeed] = React.useState<RiskFeedEvent[]>(INITIAL_FEED)
  const [nextSaleId, setNextSaleId] = React.useState(1000)

  const noiseMap = React.useMemo(() => buildDeterministicNoise(products), [products])
  const productById = React.useMemo(() => {
    const m: Record<string, RiskProduct> = {}
    for (const p of products) m[p.id] = p
    return m
  }, [products])

  /* ---------- LLM Provider Auto-Detection & Settings ---------- */
  const [agentConfig, setAgentConfig] = React.useState<AgentConfig>({
    provider: 'vertex-gemini',
    apiKey: '',
    model: 'gemini-3-flash-preview',
  })
  const [vertexProject, setVertexProject] = React.useState<string | null>(null)
  const [llmSettingsOpen, setLlmSettingsOpen] = React.useState(false)

  React.useEffect(() => {
    fetch('/api/agent')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          d: {
            hasVertexServiceAccount?: boolean
            vertexProjectId?: string | null
            vertexDefaultModel?: string
            hasGeminiEnv?: boolean
            hasOpenAIEnv?: boolean
            hasAnthropicEnv?: boolean
          } | null,
        ) => {
          if (!d) return
          if (d.hasVertexServiceAccount) {
            setVertexProject(d.vertexProjectId ?? null)
            setAgentConfig({
              provider: 'vertex-gemini',
              apiKey: '',
              model: d.vertexDefaultModel || 'gemini-3-flash-preview',
            })
          } else if (d.hasGeminiEnv) {
            setAgentConfig({ provider: 'gemini', apiKey: '', model: 'gemini-2.5-flash' })
          } else if (d.hasOpenAIEnv) {
            setAgentConfig({ provider: 'openai', apiKey: '', model: 'gpt-4o-mini' })
          } else if (d.hasAnthropicEnv) {
            setAgentConfig({ provider: 'anthropic', apiKey: '', model: 'claude-3-5-haiku-latest' })
          } else {
            setAgentConfig({ provider: 'builtin', apiKey: '', model: 'built-in-assessor' })
          }
        },
      )
      .catch(() => {
        setAgentConfig({ provider: 'builtin', apiKey: '', model: 'built-in-assessor' })
      })
  }, [])

  /* ---------- Mode & Guided Stepper State ---------- */
  const [mode, setMode] = React.useState<WorkspaceMode>('guided')
  const [step, setStep] = React.useState<GuidedStep>(1)
  const [lineFilter, setLineFilter] = React.useState<'all' | RiskLine>('all')
  const [selectedProductId, setSelectedProductId] = React.useState<string>('cs')
  const [bannerMsg, setBannerMsg] = React.useState<string | null>(null)

  const selectedProduct = productById[selectedProductId] ?? products[0]
  const lineFilteredProducts = React.useMemo(
    () => (lineFilter === 'all' ? products : products.filter((p) => p.line === lineFilter)),
    [products, lineFilter],
  )

  /* ---------- Step 2 & 3: LLM Risk Assessment & Blueprint State ---------- */
  const [chatMessages, setChatMessages] = React.useState<RiskChatMessage[]>(() => [
    getInitialAssessorGreeting(INITIAL_RISK_PRODUCTS[0]).message,
  ])
  const [suggestedReplies, setSuggestedReplies] = React.useState<string[]>(
    () => getInitialAssessorGreeting(INITIAL_RISK_PRODUCTS[0]).suggestedReplies,
  )
  const [chatInput, setChatInput] = React.useState('')
  const [thinking, setThinking] = React.useState(false)
  const [intake, setIntake] = React.useState<CustomerRiskIntake>({ units: 1 })
  const [assessmentComplete, setAssessmentComplete] = React.useState(false)
  const [llmBlueprint, setLlmBlueprint] = React.useState<CustomerRiskBlueprint | null>(null)
  const chatBottomRef = React.useRef<HTMLDivElement>(null)

  /* ---------- Step 3 & 4: Quote, Slider & Policy Certificate State ---------- */
  const [customerName, setCustomerName] = React.useState<string>('Orion Textiles Pvt Ltd')
  const [units, setUnits] = React.useState<number>(1)
  const [sliderVal, setSliderVal] = React.useState<number>(45)
  const [issuedCertificates, setIssuedCertificates] = React.useState<IssuedPolicyCertificate[]>([])
  const [activeCertificate, setActiveCertificate] = React.useState<IssuedPolicyCertificate | null>(null)

  React.useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [chatMessages, thinking])

  const syncSliderToProduct = React.useCallback((p: RiskProduct, qty: number) => {
    if (p.kind === 'param') setSliderVal(70)
    else if (p.kind === 'events') setSliderVal(1)
    else setSliderVal(Number((p.limit * Math.max(1, qty) * 0.45).toFixed(2)))
  }, [])

  const startAssessmentForProduct = React.useCallback(
    (p: RiskProduct, advanceToStep2: boolean) => {
      setSelectedProductId(p.id)
      const defaultUnits = p.id === 'rs' ? 10 : 1
      const init = getInitialAssessorGreeting(p)
      setChatMessages([init.message])
      setSuggestedReplies(init.suggestedReplies)
      setChatInput('')
      setIntake({ units: defaultUnits })
      setAssessmentComplete(false)
      setLlmBlueprint(null)
      setCustomerName(p.sampleCustomers[0] ?? 'Enterprise Client')
      setUnits(defaultUnits)
      syncSliderToProduct(p, defaultUnits)
      setActiveCertificate(null)
      if (advanceToStep2) {
        setMode('guided')
        setStep(2)
      }
    },
    [syncSliderToProduct],
  )

  const handleSendAssessmentAnswer = async (answerText: string, forceComplete = false) => {
    const trimmed = answerText.trim()
    if ((!trimmed && !forceComplete) || thinking) return

    // If assessment is already complete and user clicks the proceed chip
    if (assessmentComplete && /proceed|step 3|risk definition/i.test(trimmed)) {
      setStep(3)
      return
    }

    const nextHistory: RiskChatMessage[] = trimmed
      ? [...chatMessages, { id: uid('u'), role: 'user', content: trimmed }]
      : [...chatMessages]

    if (trimmed) {
      setChatMessages(nextHistory)
      setChatInput('')
    }
    setThinking(true)

    const result = await runRiskAssessmentTurn({
      product: selectedProduct,
      userInput: trimmed,
      history: nextHistory,
      currentIntake: intake,
      forceComplete,
      config: agentConfig,
    })

    setThinking(false)
    setIntake(result.intake)
    if (result.intake.customerName) setCustomerName(result.intake.customerName)
    if (result.intake.units) {
      setUnits(result.intake.units)
      syncSliderToProduct(selectedProduct, result.intake.units)
    }
    setSuggestedReplies(result.suggestedReplies)
    setAssessmentComplete(result.assessmentComplete)
    setLlmBlueprint(result.blueprint)
    setChatMessages((prev) => [...prev, { id: uid('a'), role: 'assistant', content: result.reply }])

    if (forceComplete) {
      setStep(3)
    }
  }

  // Always have an up-to-date blueprint in Step 3 & 4 (LLM-generated or grounded live)
  const effectiveBlueprint = React.useMemo<CustomerRiskBlueprint>(() => {
    const grounded = buildGroundedBlueprint(selectedProduct, {
      ...intake,
      customerName,
      units,
    })
    if (!llmBlueprint) return grounded
    return {
      ...llmBlueprint,
      coveragePlan:
        units !== (intake.units ?? units) || customerName !== (intake.customerName ?? customerName)
          ? grounded.coveragePlan
          : llmBlueprint.coveragePlan,
      businessModelSummary: grounded.businessModelSummary,
    }
  }, [selectedProduct, intake, customerName, units, llmBlueprint])

  const economics = React.useMemo(
    () => computeUnitEconomics(selectedProduct, units),
    [selectedProduct, units],
  )
  const payoutSim = React.useMemo(
    () => simulatePayoutSplit(selectedProduct, sliderVal, units),
    [selectedProduct, sliderVal, units],
  )

  /* ---------- Issue Policy (Step 4 Core Outcome) ---------- */
  const pushFeedEvent = React.useCallback((kind: RiskFeedEvent['kind'], text: string) => {
    const color = kind === 'prevented' ? '#10b981' : kind === 'payout' ? '#3b82f6' : '#f59e0b'
    setFeed((prev) => [
      { id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, color, text, when: 'Just now', kind },
      ...prev.slice(0, 24),
    ])
  }, [])

  const handleConfirmAndInsureCustomer = () => {
    const cleanQty = Math.max(1, Math.min(500, Math.floor(units) || 1))
    const cleanCust = customerName.trim() || selectedProduct.sampleCustomers[0] || 'Insured Customer'
    const newId = nextSaleId
    setNextSaleId((n) => n + 1)
    setSales((prev) => [...prev, { id: newId, pid: selectedProduct.id, cust: cleanCust, m: CURRENT_MONTH, qty: cleanQty }])

    const eq = computeUnitEconomics(selectedProduct, cleanQty)
    const cert: IssuedPolicyCertificate = {
      policyNumber: `RM-${selectedProduct.id.toUpperCase()}-${String(202600 + newId).slice(-5)}`,
      issuedAt: 'Dec 2026 · Active Immediately',
      customerName: cleanCust,
      segmentNote: effectiveBlueprint.riskDefinition,
      product: JSON.parse(JSON.stringify(selectedProduct)),
      units: cleanQty,
      annualFeeLakh: eq.annualFee,
      serviceFeeLakh: eq.serviceFee,
      riskCoverFeeLakh: eq.riskCoverFee,
      totalCoverLimitLakh: selectedProduct.limit * cleanQty,
      deductibleLakh: selectedProduct.ded * cleanQty,
      retainedCapLakh: selectedProduct.ret * cleanQty,
      reinsuredLayerLakh: Math.max(0, (selectedProduct.limit - selectedProduct.ret) * cleanQty),
      baselineLossLakh: eq.baselineLoss,
      expectedResidualLossLakh: eq.residualLoss,
      riskAvertedLakh: eq.riskAverted,
    }

    setActiveCertificate(cert)
    setIssuedCertificates((prev) => [cert, ...prev])
    pushFeedEvent(
      'sale',
      `Customer insured: ${cleanCust} covered under ${selectedProduct.name} (${cleanQty} ${cleanQty === 1 ? 'unit' : 'units'} · ${formatInrLakh(cert.totalCoverLimitLakh)} insured).`,
    )
  }

  /* ---------- Product Configurator Helpers ---------- */
  const updateSelectedProduct = (patch: Partial<RiskProduct>) => {
    setProducts((prev) =>
      prev.map((item) => {
        if (item.id !== selectedProduct.id) return item
        const updated = { ...item, ...patch }
        if (updated.ded > updated.ret) updated.ret = updated.ded
        if (updated.ret > updated.limit) updated.limit = updated.ret
        return updated
      }),
    )
  }

  const updateProductStep = (idx: number, field: 'title' | 'actor' | 'desc', val: string) => {
    const nextSteps = selectedProduct.steps.map((s, i) => (i === idx ? { ...s, [field]: val } : s))
    updateSelectedProduct({ steps: nextSteps })
  }

  const handleAddNewRiskProduct = () => {
    const customIndex = products.length - INITIAL_RISK_PRODUCTS.length + 1
    const newId = `rm-custom-${Date.now().toString(36).slice(-4)}`
    const created: RiskProduct = {
      id: newId,
      line: lineFilter === 'all' ? 'Cyber and business' : lineFilter,
      name: `Custom Risk Shield ${customIndex}`,
      tag: 'Custom RaaS',
      color: '#6366f1',
      fee: 5.0,
      gs: 0.55,
      limit: 100,
      baseline: 2.2,
      red: 0.3,
      svc: 1.4,
      reins: 0.4,
      ded: 2,
      ret: 15,
      desc: 'Custom Risk-as-a-Service protection bundling continuous prevention telemetry with 3-layer financial risk insurance.',
      controlLabel: 'Control baseline',
      controls: 'Continuous telemetry connected + baseline safety controls active',
      ramp: [0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6],
      sampleCustomers: ['Horizon Manufacturing', 'Vanguard Logistics', 'Sterling Healthcare'],
      kind: 'idem',
      incidentLabel: 'Verified operational risk loss',
      triggerSummary: 'Verified incident loss above deductible while active prevention controls hold',
      carrierStructure: 'Licensed Carrier Partner + Excess Reinsurance Treaty',
      settlementSla: 'Rapid containment in < 30 mins · Verified claim settled in 7 days',
      steps: [
        { icon: '🔍', title: 'Assess', desc: 'Baseline risk exposure & control readiness scored digitally.', actor: 'Customer + Risk Manager' },
        { icon: '🛡️', title: 'Prevent', desc: 'Active safeguards & continuous monitoring reduce incident frequency.', actor: 'Prevention Platform' },
        { icon: '📡', title: 'Detect', desc: 'Real-time anomaly alerts flag emerging incidents early.', actor: '24x7 Telemetry' },
        { icon: '⚡', title: 'Respond', desc: 'Guided containment playbook limits operational disruption.', actor: 'Response Team' },
        { icon: '💸', title: 'Insure & Reward', desc: 'Verified loss above deductible paid up to cover limit; clean year earns rebate.', actor: 'Risk Pool + Reinsurer' },
      ],
    }
    setProducts((prev) => [...prev, created])
    setSelectedProductId(newId)
    setBannerMsg(`Added "${created.name}" under Risk Manager. You can configure its terms below and assess customers with AI.`)
  }

  /* ---------- Portfolio & Simulation State ---------- */
  const [rangeMonths, setRangeMonths] = React.useState<3 | 6 | 12>(12)
  const [portfolioFocusId, setPortfolioFocusId] = React.useState<string>('all')
  const [simRunning, setSimRunning] = React.useState(false)
  const simTicksRef = React.useRef(0)

  React.useEffect(() => {
    if (!simRunning) return
    simTicksRef.current = 0
    const timer = window.setInterval(() => {
      simTicksRef.current += 1
      const p = products[Math.floor(Math.random() * products.length)]
      if (!p) return
      if (simTicksRef.current % 3 === 0) {
        const tpl = INCIDENT_TEMPLATES[p.id]
        const cust = p.sampleCustomers[Math.floor(Math.random() * p.sampleCustomers.length)] ?? 'Insured Client'
        const isPayout = Math.random() < 0.35
        const raw = tpl
          ? isPayout
            ? tpl.payout
            : tpl.prevented
          : isPayout
            ? `Verified risk claim settled for {c} under ${p.name}.`
            : `Active prevention alert stopped potential loss at {c} under ${p.name}.`
        pushFeedEvent(isPayout ? 'payout' : 'prevented', raw.replace('{c}', cust))
      } else {
        const randQty = p.id === 'rs' ? 5 + Math.floor(Math.random() * 15) : 1 + Math.floor(Math.random() * 2)
        const cust = p.sampleCustomers[Math.floor(Math.random() * p.sampleCustomers.length)] ?? 'Enterprise Client'
        setSales((prev) => [...prev, { id: Date.now() + Math.random(), pid: p.id, cust, m: CURRENT_MONTH, qty: randQty }])
        pushFeedEvent(
          'sale',
          `Live policy bound: ${randQty} × ${p.name} for ${cust} (${formatInrLakh(randQty * p.limit)} insured).`,
        )
      }
      if (simTicksRef.current >= 40) setSimRunning(false)
    }, 1800)
    return () => window.clearInterval(timer)
  }, [simRunning, products, pushFeedEvent])

  const portfolioProducts = React.useMemo(
    () =>
      portfolioFocusId !== 'all' && productById[portfolioFocusId]
        ? [productById[portfolioFocusId]]
        : lineFilteredProducts,
    [portfolioFocusId, productById, lineFilteredProducts],
  )
  const fromMonth = CURRENT_MONTH - rangeMonths + 1
  const currentRollup = React.useMemo(
    () => rollupProductRange(fromMonth, CURRENT_MONTH, portfolioProducts, sales, noiseMap),
    [fromMonth, portfolioProducts, sales, noiseMap],
  )
  const lossRatio = currentRollup.guar > 0 ? currentRollup.claims / currentRollup.guar : 0
  const netMargin = currentRollup.rev > 0 ? currentRollup.contrib / currentRollup.rev : 0

  const filledIntakeCount = countFilledIntake(intake)
  const llmLabel =
    agentConfig.provider === 'vertex-gemini'
      ? `Vertex AI · ${agentConfig.model}`
      : agentConfig.provider === 'builtin'
        ? 'Built-in Assessor'
        : `${agentConfig.provider} · ${agentConfig.model}`

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[{ label: 'Product Office', to: '/dashboard' }, { label: 'Risk Manager' }]}
        title="Risk Manager"
        description="Guided AI Risk Assessment & Insurance Studio — pick a product, answer 3 simple questions so the LLM defines the customer's risk, see how we prevent and cover it, and issue active protection."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLlmSettingsOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              title="Configure LLM provider for customer risk assessment"
            >
              <Bot className="size-3.5 text-blue-600" />
              <span>{llmLabel}</span>
              <Settings className="size-3 text-slate-400" />
            </button>

            <Button
              variant={mode === 'guided' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setMode('guided')}
            >
              <ShieldCheck /> Guided Risk Cover
            </Button>
            <Button
              variant={mode === 'configure' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setMode('configure')}
            >
              <SlidersHorizontal /> Configure Products ({products.length})
            </Button>
            <Button
              variant={mode === 'portfolio' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setMode('portfolio')}
            >
              <BarChart3 /> Portfolio ({issuedCertificates.length} new)
            </Button>
          </div>
        }
      />

      {bannerMsg && (
        <Notice tone="success" title="Risk Manager Updated" onDismiss={() => setBannerMsg(null)}>
          {bannerMsg}
        </Notice>
      )}

      {/* =====================================================================
          PRIMARY MODE: SIMPLIFIED 4-STEP GUIDED PROCESS TO COVER RISK
         ===================================================================== */}
      {mode === 'guided' && (
        <div className="space-y-5 animate-fade-in">
          {/* Clean 4-Step Visual Progress Bar */}
          <nav
            aria-label="Guided risk protection steps"
            className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-4"
          >
            {GUIDED_STEPS.map((s) => {
              const isCurrent = step === s.step
              const isDone = step > s.step || (s.step === 4 && Boolean(activeCertificate))
              return (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => setStep(s.step)}
                  className={cn(
                    'flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-all',
                    isCurrent
                      ? 'border-navy-800 bg-navy-900 text-white shadow-xs'
                      : isDone
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950 hover:bg-emerald-50'
                        : 'border-slate-200 bg-slate-50/60 text-slate-600 hover:bg-slate-100',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                      isCurrent
                        ? 'bg-white text-navy-950'
                        : isDone
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-700',
                    )}
                  >
                    {isDone && !isCurrent ? <Check className="size-4" /> : s.step}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold">{s.title}</span>
                    <span
                      className={cn(
                        'block truncate text-[11px]',
                        isCurrent ? 'text-navy-200' : isDone ? 'text-emerald-700' : 'text-slate-500',
                      )}
                    >
                      {s.subtitle}
                    </span>
                  </span>
                </button>
              )
            })}
          </nav>

          {/* -----------------------------------------------------------------
              STEP 1: CHOOSE RISK PRODUCT
             ----------------------------------------------------------------- */}
          {step === 1 && (
            <ContentPanel
              title="Step 1 · Select a Risk Product to Assess & Insure"
              description="Every product bundles active day-to-day prevention with capped financial insurance. Pick a product to start the 3-question AI customer risk assessment."
              actions={
                <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                  {RISK_LINES.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setLineFilter(l.id)}
                      className={cn(
                        'rounded-md px-3 py-1 text-xs font-semibold transition-colors',
                        lineFilter === l.id
                          ? 'bg-navy-800 text-white'
                          : 'text-slate-600 hover:text-slate-900',
                      )}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              }
            >
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {lineFilteredProducts.map((p) => {
                  const selected = p.id === selectedProduct.id
                  const mech =
                    p.kind === 'param'
                      ? 'Parametric Auto-Payout'
                      : p.kind === 'events'
                        ? '100% Fixed Benefit + Rebates'
                        : 'Indemnity + Prevention'
                  return (
                    <div
                      key={p.id}
                      className={cn(
                        'flex flex-col justify-between rounded-xl border p-4 transition-all',
                        selected
                          ? 'border-navy-800 bg-navy-50/40 ring-1 ring-navy-800/20'
                          : 'border-slate-200 bg-white hover:border-slate-300',
                      )}
                      style={{ borderTopWidth: '4px', borderTopColor: p.color }}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-[11px] font-bold uppercase tracking-wider"
                            style={{ color: p.color }}
                          >
                            {p.tag}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {mech}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-navy-950">{p.name}</h3>
                        <p className="text-[13px] text-slate-600 leading-relaxed">{p.desc}</p>
                      </div>

                      <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <div>
                            <span className="block text-slate-500">Annual Fee</span>
                            <strong className="text-sm text-navy-950">{formatInrLakh(p.fee)}</strong>
                          </div>
                          <div>
                            <span className="block text-slate-500">Cover Limit</span>
                            <strong className="text-sm text-emerald-700">{formatInrLakh(p.limit)}</strong>
                          </div>
                          <div>
                            <span className="block text-slate-500">Risk Cut</span>
                            <strong className="text-sm text-blue-700">-{formatPct(p.red)}</strong>
                          </div>
                        </div>

                        <Button
                          className="w-full"
                          variant={selected ? 'default' : 'secondary'}
                          onClick={() => startAssessmentForProduct(p, true)}
                        >
                          <Sparkles /> Assess Customer with AI <ArrowRight />
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </ContentPanel>
          )}

          {/* -----------------------------------------------------------------
              STEP 2: AI CUSTOMER RISK ASSESSMENT (LLM Q&A)
             ----------------------------------------------------------------- */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Compact Selected Product Strip */}
              <div
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"
                style={{ borderLeftWidth: '5px', borderLeftColor: selectedProduct.color }}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className="rounded-full px-2.5 py-0.5 text-xs font-bold text-white"
                    style={{ backgroundColor: selectedProduct.color }}
                  >
                    {selectedProduct.tag}
                  </span>
                  <strong className="text-[15px] text-navy-950">{selectedProduct.name}</strong>
                  <span className="text-xs text-slate-500">
                    · Cover {formatInrLakh(selectedProduct.limit)}/unit · Fee {formatInrLakh(selectedProduct.fee)}/yr
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                    Change Product
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => startAssessmentForProduct(selectedProduct, false)}>
                    <RotateCcw /> Restart Chat
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Focused AI Risk Assessor Chat */}
                <ContentPanel
                  className="lg:col-span-8"
                  title="Step 2 · AI Customer Risk Assessment"
                  description="Answer 3 short questions (or tap the quick chips) so the LLM defines the customer's risk and builds their coverage plan."
                  actions={
                    !assessmentComplete && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={thinking}
                        onClick={() => handleSendAssessmentAnswer('', true)}
                      >
                        <Sparkles /> Auto-Complete &amp; Build Plan →
                      </Button>
                    )
                  }
                >
                  <div className="flex flex-col space-y-4">
                    {/* Conversation Thread */}
                    <div className="max-h-80 min-h-56 space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                      {chatMessages.map((m) => (
                        <div
                          key={m.id}
                          className={cn(
                            'flex',
                            m.role === 'user' ? 'justify-end' : 'justify-start',
                          )}
                        >
                          <div
                            className={cn(
                              'max-w-[85%] rounded-2xl px-4 py-2.5 text-[13.5px] leading-relaxed shadow-2xs',
                              m.role === 'user'
                                ? 'bg-navy-800 text-white'
                                : 'border border-slate-200 bg-white text-slate-800',
                            )}
                          >
                            {m.role === 'assistant' ? renderBoldMarkdown(m.content) : m.content}
                          </div>
                        </div>
                      ))}

                      {thinking && (
                        <div className="flex justify-start">
                          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-500">
                            Assessing risk profile with {llmLabel}…
                          </div>
                        </div>
                      )}
                      <div ref={chatBottomRef} />
                    </div>

                    {/* Quick-Reply Chips */}
                    {suggestedReplies.length > 0 && !thinking && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-slate-500">Quick answers:</span>
                        {suggestedReplies.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => handleSendAssessmentAnswer(chip)}
                            className="rounded-full border border-navy-200 bg-navy-50 px-3 py-1 text-xs font-semibold text-navy-900 hover:bg-navy-100 transition-colors"
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Free-Text Input */}
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault()
                        handleSendAssessmentAnswer(chatInput)
                      }}
                    >
                      <Input
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Type a short answer (e.g. company/family name, main risk worry, or current safeguards)…"
                        disabled={thinking}
                      />
                      <Button type="submit" disabled={thinking || !chatInput.trim()}>
                        <Send /> Send
                      </Button>
                    </form>

                    {assessmentComplete && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                        <div className="flex items-center gap-2 text-[13px] font-semibold text-emerald-950">
                          <CircleCheck className="size-4 text-emerald-600 shrink-0" />
                          Risk Definition &amp; Coverage Plan ready for {customerName}!
                        </div>
                        <Button variant="success" onClick={() => setStep(3)}>
                          View Risk Definition &amp; How We Cover It <ArrowRight />
                        </Button>
                      </div>
                    )}
                  </div>
                </ContentPanel>

                {/* Live 3-Slot Risk Intake Card */}
                <ContentPanel
                  className="lg:col-span-4"
                  title="Assessment Progress"
                  description={`${filledIntakeCount} of 3 basic items captured`}
                >
                  <div className="space-y-3">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${Math.round((filledIntakeCount / 3) * 100)}%` }}
                      />
                    </div>

                    <div className="space-y-2.5 text-xs">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="flex items-center justify-between font-semibold text-slate-700">
                          <span>1. Customer &amp; Units</span>
                          {intake.customerName && <Check className="size-3.5 text-emerald-600" />}
                        </div>
                        <p className="mt-1 text-navy-950 font-medium">
                          {intake.customerName
                            ? `${intake.customerName} · ${units} ${units === 1 ? 'unit' : 'units'} (${formatInrLakh(selectedProduct.limit * units)} cover)`
                            : 'Waiting for answer…'}
                        </p>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="flex items-center justify-between font-semibold text-slate-700">
                          <span>2. Primary Risk Exposure</span>
                          {intake.exposureSummary && <Check className="size-3.5 text-emerald-600" />}
                        </div>
                        <p className="mt-1 text-navy-950 font-medium">
                          {intake.exposureSummary ?? 'Waiting for answer…'}
                        </p>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="flex items-center justify-between font-semibold text-slate-700">
                          <span>3. Current Safeguards</span>
                          {intake.currentSafeguards && <Check className="size-3.5 text-emerald-600" />}
                        </div>
                        <p className="mt-1 text-navy-950 font-medium">
                          {intake.currentSafeguards ?? 'Waiting for answer…'}
                        </p>
                      </div>
                    </div>
                  </div>
                </ContentPanel>
              </div>

              <ActionBar
                left={
                  <Button variant="outline" onClick={() => setStep(1)}>
                    <ArrowLeft /> Back to Products
                  </Button>
                }
              >
                <Button onClick={() => setStep(3)}>
                  Continue to Risk Definition &amp; Cover Plan <ArrowRight />
                </Button>
              </ActionBar>
            </div>
          )}

          {/* -----------------------------------------------------------------
              STEP 3: RISK DEFINITION & HOW WE COVER & INSURE THE CUSTOMER
             ----------------------------------------------------------------- */}
          {step === 3 && (
            <div className="space-y-5">
              {/* Top Card: AI-Generated Customer Risk Definition + Quick Scale Adjuster */}
              <ContentPanel
                title={`Step 3 · Risk Definition & Protection Plan for ${customerName}`}
                description={`Prepared for ${selectedProduct.name} — adjust units if needed; cover layers and pricing update instantly.`}
                actions={
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold',
                      effectiveBlueprint.riskTier === 'High'
                        ? 'border-red-200 bg-red-50 text-red-800'
                        : effectiveBlueprint.riskTier === 'Elevated'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800',
                    )}
                  >
                    <ShieldAlert className="size-3.5" />
                    Assessed Risk Tier: {effectiveBlueprint.riskTier}
                  </span>
                }
              >
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* Bespoke Risk Statement */}
                  <div className="lg:col-span-8 space-y-3 rounded-xl border border-navy-200 bg-navy-50/40 p-4">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-navy-800">
                      <Sparkles className="size-3.5 text-blue-600" />
                      AI Risk Definition
                    </div>
                    <p className="text-sm leading-relaxed text-navy-950 font-medium">
                      {effectiveBlueprint.riskDefinition}
                    </p>

                    {/* Clean Before vs After Expected Loss Strip */}
                    <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
                      <div className="rounded-lg border border-slate-200 bg-white p-3">
                        <span className="text-[11px] font-semibold uppercase text-slate-500">
                          Without Protection (Self-Borne)
                        </span>
                        <p className="mt-0.5 text-lg font-bold text-slate-800">
                          {formatInrLakh(economics.baselineLoss)} / yr expected loss
                        </p>
                        <span className="text-xs text-slate-500">Plus 100% uncapped tail risk</span>
                      </div>
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                        <span className="text-[11px] font-semibold uppercase text-emerald-800">
                          With {selectedProduct.name}
                        </span>
                        <p className="mt-0.5 text-lg font-bold text-emerald-700">
                          -{formatPct(selectedProduct.red)} risk cut ({formatInrLakh(economics.riskAverted)}/yr saved)
                        </p>
                        <span className="text-xs text-emerald-800">
                          Insured up to <strong>{formatInrLakh(selectedProduct.limit * units)}</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Quick Customer & Units Adjuster */}
                  <div className="lg:col-span-4 flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <div className="space-y-3">
                      <FormField label="Customer / Household Name">
                        <Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
                      </FormField>
                      <FormField label="Units Covered">
                        <Input
                          type="number"
                          min={1}
                          max={500}
                          value={units}
                          onChange={(e) => {
                            const nextQ = Math.max(1, Math.min(500, Math.floor(Number(e.target.value)) || 1))
                            setUnits(nextQ)
                            syncSliderToProduct(selectedProduct, nextQ)
                          }}
                        />
                      </FormField>
                    </div>
                    <div className="flex items-baseline justify-between border-t border-slate-200 pt-3">
                      <span className="text-xs font-medium text-slate-600">Annual Subscription &amp; Cover</span>
                      <strong className="text-lg text-navy-950">{formatInrLakh(economics.annualFee)} / yr</strong>
                    </div>
                  </div>
                </div>
              </ContentPanel>

              {/* Side-by-Side: (A) How We Prevent It & (B) How We Financially Cover & Insure It */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                {/* Left: Active Prevention & 5-Stage Service Flow */}
                <ContentPanel
                  title="1. How We Actively Reduce the Risk"
                  description="Prevention comes built in so fewer incidents happen in the first place."
                >
                  <div className="space-y-4">
                    <ul className="space-y-2">
                      {effectiveBlueprint.preventionActions.map((act, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-[13px] text-slate-800"
                        >
                          <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                          <span>{act}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Compact 5-Step Journey */}
                    <div className="space-y-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        5-Stage Service-to-Settlement Flow
                      </span>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
                        {selectedProduct.steps.map((st, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs"
                            style={{ borderTopWidth: '3px', borderTopColor: selectedProduct.color }}
                          >
                            <div className="flex items-center justify-between font-bold text-navy-950">
                              <span>
                                {idx + 1}. {st.title}
                              </span>
                              <span>{st.icon}</span>
                            </div>
                            <p className="mt-1 text-[11px] text-slate-600 leading-snug">{st.desc}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-xs text-navy-950">
                      <strong>{selectedProduct.controlLabel}:</strong> {selectedProduct.controls}.{' '}
                      {selectedProduct.note ?? ''}
                    </div>
                  </div>
                </ContentPanel>

                {/* Right: How We Financially Cover & Insure Residual Risk + Business Model */}
                <ContentPanel
                  title="2. How We Cover & Insure the Customer"
                  description="Test any incident scenario below to see who pays what and how the business model works."
                >
                  <div className="space-y-4">
                    <p className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-[13px] text-emerald-950">
                      {effectiveBlueprint.coveragePlan}
                    </p>

                    {/* Clean Interactive Incident Slider */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-600">Simulate an incident:</span>
                        <strong className="text-navy-950">{payoutSim.headline}</strong>
                      </div>

                      <input
                        type="range"
                        aria-label="Simulate incident severity"
                        className="h-2 w-full cursor-pointer accent-orange-600"
                        min={0}
                        max={
                          selectedProduct.kind === 'param'
                            ? 100
                            : selectedProduct.kind === 'events'
                              ? (selectedProduct.events?.length ?? 2) - 1
                              : Number((selectedProduct.limit * units * 1.2).toFixed(2))
                        }
                        step={
                          selectedProduct.kind === 'param' || selectedProduct.kind === 'events'
                            ? 1
                            : Math.max(0.01, Number(((selectedProduct.limit * units) / 150).toFixed(2)))
                        }
                        value={sliderVal}
                        onChange={(e) => setSliderVal(Number(e.target.value))}
                      />

                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="rounded-lg border border-slate-200 bg-white p-2.5 border-t-3 border-t-slate-500">
                          <span className="block text-[11px] text-slate-500">Customer Pays</span>
                          <strong className="text-base text-slate-900">{formatInrLakh(payoutSim.customerPays)}</strong>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-2.5 border-t-3 border-t-orange-500">
                          <span className="block text-[11px] text-slate-500">Risk Pool Pays</span>
                          <strong className="text-base text-orange-600">
                            {formatInrLakh(payoutSim.riskManagerPays)}
                          </strong>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-2.5 border-t-3 border-t-blue-600">
                          <span className="block text-[11px] text-slate-500">Reinsurer Pays</span>
                          <strong className="text-base text-blue-700">{formatInrLakh(payoutSim.reinsurerPays)}</strong>
                        </div>
                      </div>
                      <p className="text-[11.5px] text-slate-600">{payoutSim.explanation}</p>
                    </div>

                    {/* Crisp Business Model Fee Bar */}
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <strong className="text-navy-950">
                          How the {formatInrLakh(economics.annualFee)}/yr Business Model Works
                        </strong>
                        <span className="font-semibold text-emerald-700">
                          {formatPct(economics.marginPct)} Net Contribution
                        </span>
                      </div>
                      <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          style={{ width: `${(economics.serviceCost / economics.annualFee) * 100}%` }}
                          className="bg-blue-500"
                          title={`Prevention Service: ${formatInrLakh(economics.serviceCost)}`}
                        />
                        <div
                          style={{ width: `${(economics.reinsuranceCost / economics.annualFee) * 100}%` }}
                          className="bg-slate-500"
                          title={`Reinsurance: ${formatInrLakh(economics.reinsuranceCost)}`}
                        />
                        <div
                          style={{ width: `${(economics.expectedClaims / economics.annualFee) * 100}%` }}
                          className="bg-red-500"
                          title={`Expected Claims: ${formatInrLakh(economics.expectedClaims)}`}
                        />
                        <div
                          style={{ width: `${(economics.adminAndRebate / economics.annualFee) * 100}%` }}
                          className="bg-amber-500"
                          title={`Admin & Customer Rebate: ${formatInrLakh(economics.adminAndRebate)}`}
                        />
                        <div
                          style={{
                            width: `${Math.max(0, economics.netContribution / economics.annualFee) * 100}%`,
                          }}
                          className="bg-emerald-500"
                          title={`Net Contribution: ${formatInrLakh(economics.netContribution)}`}
                        />
                      </div>
                      <p className="text-xs text-slate-600">{effectiveBlueprint.businessModelSummary}</p>
                    </div>
                  </div>
                </ContentPanel>
              </div>

              <ActionBar
                left={
                  <Button variant="outline" onClick={() => setStep(2)}>
                    <ArrowLeft /> Back to AI Assessment
                  </Button>
                }
              >
                <Button variant="success" onClick={() => setStep(4)}>
                  Proceed to Insure {customerName} <ArrowRight />
                </Button>
              </ActionBar>
            </div>
          )}

          {/* -----------------------------------------------------------------
              STEP 4: CORE OUTCOME — INSURE CUSTOMER FOR RISK
             ----------------------------------------------------------------- */}
          {step === 4 && (
            <div className="space-y-5">
              {!activeCertificate ? (
                <ContentPanel
                  title={`Step 4 · Confirm & Issue Risk Cover for ${customerName}`}
                  description="Review the customer's risk definition, 3-layer insurance backing, and annual fee before activating protection."
                >
                  <div className="mx-auto max-w-3xl space-y-5">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                        <span className="text-slate-500">Customer Insured</span>
                        <strong className="text-base text-navy-950">{customerName}</strong>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                        <span className="text-slate-500">Product &amp; Scale</span>
                        <strong className="text-navy-950">
                          {selectedProduct.name} · {units} {units === 1 ? 'unit' : 'units'}
                        </strong>
                      </div>
                      <div className="border-b border-slate-200 pb-2.5">
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Insured Risk Definition
                        </span>
                        <p className="mt-1 text-[13px] text-slate-800">{effectiveBlueprint.riskDefinition}</p>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                        <span className="text-slate-500">Total Insured Cover Limit</span>
                        <strong className="text-lg text-emerald-700">
                          {formatInrLakh(selectedProduct.limit * units)}
                        </strong>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                        <span className="text-slate-500">3-Layer Risk Backing</span>
                        <span className="text-xs font-semibold text-slate-800">
                          Deductible {formatInrLakh(selectedProduct.ded * units)} → Risk Pool{' '}
                          {formatInrLakh(selectedProduct.ret * units)} → Reinsured{' '}
                          {formatInrLakh(selectedProduct.limit * units)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-slate-500">Annual Prevention + Risk Cover Fee</span>
                        <strong className="text-lg text-navy-950">{formatInrLakh(economics.annualFee)} / yr</strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <Button variant="outline" onClick={() => setStep(3)}>
                        <ArrowLeft /> Back to Coverage Plan
                      </Button>
                      <Button variant="success" className="h-11 px-6 text-sm font-semibold" onClick={handleConfirmAndInsureCustomer}>
                        <ShieldCheck className="size-4.5" /> Confirm &amp; Insure Customer Now
                      </Button>
                    </div>
                  </div>
                </ContentPanel>
              ) : (
                <div className="rounded-2xl border-2 border-emerald-500 bg-gradient-to-br from-emerald-50/90 via-white to-blue-50/50 p-6 shadow-md space-y-5 animate-fade-in">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-emerald-200 pb-4">
                    <div className="flex items-start gap-3.5">
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                        <Award className="size-6" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-white">
                            Active Risk Policy Issued
                          </span>
                          <span className="font-mono text-xs font-semibold text-slate-600">
                            #{activeCertificate.policyNumber}
                          </span>
                          <span className="text-xs text-slate-500">· {activeCertificate.issuedAt}</span>
                        </div>
                        <h2 className="mt-1 text-xl font-bold text-navy-950">
                          {activeCertificate.customerName} is now insured under {activeCertificate.product.name}
                        </h2>
                        <p className="mt-1 max-w-3xl text-[13px] text-slate-700">{activeCertificate.segmentNote}</p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-emerald-200 bg-white p-4">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Total Risk Insured
                      </span>
                      <p className="mt-1 text-2xl font-bold text-emerald-700">
                        {formatInrLakh(activeCertificate.totalCoverLimitLakh)}
                      </p>
                      <span className="text-xs text-slate-600">
                        {activeCertificate.units} covered {activeCertificate.units === 1 ? 'unit' : 'units'}
                      </span>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Annual Fee Split
                      </span>
                      <p className="mt-1 text-2xl font-bold text-navy-950">
                        {formatInrLakh(activeCertificate.annualFeeLakh)}
                      </p>
                      <span className="text-xs text-slate-600">
                        {formatInrLakh(activeCertificate.serviceFeeLakh)} Prevention +{' '}
                        {formatInrLakh(activeCertificate.riskCoverFeeLakh)} Cover
                      </span>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Expected Annual Risk Averted
                      </span>
                      <p className="mt-1 text-2xl font-bold text-blue-700">
                        {formatInrLakh(activeCertificate.riskAvertedLakh)} / yr
                      </p>
                      <span className="text-xs text-slate-600">
                        -{formatPct(activeCertificate.product.red)} via active prevention
                      </span>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Settlement Guarantee
                      </span>
                      <p className="mt-1 text-sm font-bold text-navy-950 leading-snug">
                        {activeCertificate.product.settlementSla}
                      </p>
                      <span className="text-xs text-slate-500">{activeCertificate.product.carrierStructure}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setActiveCertificate(null)
                        setStep(1)
                      }}
                    >
                      Assess &amp; Insure Another Customer
                    </Button>
                    <Button variant="default" onClick={() => setMode('portfolio')}>
                      <BarChart3 /> View Live Portfolio Impact
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          SECONDARY MODE: CONFIGURE ALL RISK PRODUCTS (EXCLUSIVE TO RISK MANAGER)
         ===================================================================== */}
      {mode === 'configure' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 animate-fade-in">
          <ContentPanel
            className="lg:col-span-4"
            title="Risk Manager Products"
            description="Configured exclusively under Risk Manager."
            actions={
              <Button size="sm" onClick={handleAddNewRiskProduct}>
                <Plus /> Add Product
              </Button>
            }
          >
            <div className="space-y-4">
              {(['Cyber and business', 'Life', 'General'] as RiskLine[]).map((ln) => {
                const group = products.filter((p) => p.line === ln)
                if (group.length === 0) return null
                return (
                  <div key={ln} className="space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {ln === 'General' ? 'General & Health' : ln} ({group.length})
                    </p>
                    {group.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedProductId(p.id)}
                        className={cn(
                          'flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors',
                          p.id === selectedProduct.id
                            ? 'border-navy-800 bg-navy-50 font-semibold text-navy-950'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
                          <span className="truncate">{p.name}</span>
                        </span>
                        <span className="shrink-0 text-[11px] text-slate-500">
                          {formatInrLakh(p.fee)} · {formatInrLakh(p.limit)}
                        </span>
                      </button>
                    ))}
                  </div>
                )
              })}
            </div>
          </ContentPanel>

          <ContentPanel
            className="lg:col-span-8"
            title={`Configure: ${selectedProduct.name}`}
            description="Edit pricing, risk layers, prevention assumptions, and steps—then launch AI assessment for this product."
            actions={
              <Button size="sm" onClick={() => startAssessmentForProduct(selectedProduct, true)}>
                <Sparkles /> Save &amp; Assess Customer with AI
              </Button>
            }
          >
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <FormField label="Product Name">
                  <Input
                    value={selectedProduct.name}
                    onChange={(e) => updateSelectedProduct({ name: e.target.value })}
                  />
                </FormField>
                <FormField label="Line of Business">
                  <Select
                    value={selectedProduct.line}
                    onValueChange={(v) => updateSelectedProduct({ line: v as RiskLine })}
                    options={[
                      { value: 'Cyber and business', label: 'Cyber & Business' },
                      { value: 'Life', label: 'Life Protection' },
                      { value: 'General', label: 'General & Health' },
                    ]}
                  />
                </FormField>
                <FormField label="Settlement Mechanism">
                  <Select
                    value={selectedProduct.kind}
                    onValueChange={(v) => updateSelectedProduct({ kind: v as SettlementKind })}
                    options={[
                      { value: 'idem', label: 'Indemnity (Loss above deductible)' },
                      { value: 'param', label: 'Parametric (Auto index trigger)' },
                      { value: 'events', label: 'Fixed Benefit Events (Life / Rider)' },
                    ]}
                  />
                </FormField>

                <FormField label="Annual Fee / Unit (₹ Lakh)">
                  <Input
                    type="number"
                    step="0.05"
                    min="0.02"
                    value={selectedProduct.fee}
                    onChange={(e) => updateSelectedProduct({ fee: Math.max(0.01, Number(e.target.value) || 0.1) })}
                  />
                </FormField>
                <FormField label="Cover Limit / Unit (₹ Lakh)">
                  <Input
                    type="number"
                    step="1"
                    min="1"
                    value={selectedProduct.limit}
                    onChange={(e) => updateSelectedProduct({ limit: Math.max(0.5, Number(e.target.value) || 1) })}
                  />
                </FormField>
                <FormField label="Risk-Cover Fee Share (%)">
                  <Input
                    type="number"
                    min={10}
                    max={95}
                    value={Math.round(selectedProduct.gs * 100)}
                    onChange={(e) =>
                      updateSelectedProduct({
                        gs: Math.min(0.95, Math.max(0.1, (Number(e.target.value) || 50) / 100)),
                      })
                    }
                  />
                </FormField>

                <FormField label="Customer Deductible (₹ Lakh)">
                  <Input
                    type="number"
                    step="0.1"
                    min="0"
                    value={selectedProduct.ded}
                    onChange={(e) => updateSelectedProduct({ ded: Math.max(0, Number(e.target.value) || 0) })}
                  />
                </FormField>
                <FormField label="Risk Pool Retained Cap (₹ Lakh)">
                  <Input
                    type="number"
                    step="0.5"
                    min="0.1"
                    value={selectedProduct.ret}
                    onChange={(e) => updateSelectedProduct({ ret: Math.max(0.1, Number(e.target.value) || 1) })}
                  />
                </FormField>
                <FormField label="Prevention Loss Reduction (%)">
                  <Input
                    type="number"
                    min={5}
                    max={80}
                    value={Math.round(selectedProduct.red * 100)}
                    onChange={(e) =>
                      updateSelectedProduct({
                        red: Math.min(0.8, Math.max(0.05, (Number(e.target.value) || 25) / 100)),
                      })
                    }
                  />
                </FormField>
              </div>

              <FormField label="Product Description">
                <Textarea
                  value={selectedProduct.desc}
                  onChange={(e) => updateSelectedProduct({ desc: e.target.value })}
                  className="min-h-16"
                />
              </FormField>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label="Controls / Wellness Reward Rule">
                  <Input
                    value={selectedProduct.controls}
                    onChange={(e) => updateSelectedProduct({ controls: e.target.value })}
                  />
                </FormField>
                <FormField label="Response & Claim Settlement SLA">
                  <Input
                    value={selectedProduct.settlementSla}
                    onChange={(e) => updateSelectedProduct({ settlementSla: e.target.value })}
                  />
                </FormField>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  5-Stage Protection Steps
                </span>
                {selectedProduct.steps.map((st, i) => (
                  <div key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-3">
                      <Input
                        value={st.title}
                        onChange={(e) => updateProductStep(i, 'title', e.target.value)}
                        aria-label={`Step ${i + 1} title`}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <Input
                        value={st.actor}
                        onChange={(e) => updateProductStep(i, 'actor', e.target.value)}
                        aria-label={`Step ${i + 1} actor`}
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <Input
                        value={st.desc}
                        onChange={(e) => updateProductStep(i, 'desc', e.target.value)}
                        aria-label={`Step ${i + 1} description`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </ContentPanel>
        </div>
      )}

      {/* =====================================================================
          SECONDARY MODE: PORTFOLIO & BUSINESS MODEL ANALYTICS
         ===================================================================== */}
      {mode === 'portfolio' && (
        <div className="space-y-5 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                {([3, 6, 12] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRangeMonths(r)}
                    className={cn(
                      'rounded-md px-3 py-1 text-xs font-semibold transition-colors',
                      rangeMonths === r ? 'bg-navy-800 text-white' : 'text-slate-600 hover:text-slate-900',
                    )}
                  >
                    {r}M View
                  </button>
                ))}
              </div>

              {portfolioFocusId !== 'all' && productById[portfolioFocusId] && (
                <button
                  type="button"
                  onClick={() => setPortfolioFocusId('all')}
                  className="rounded-full border border-navy-200 bg-navy-50 px-3 py-1 text-xs font-semibold text-navy-900"
                >
                  Focused: {productById[portfolioFocusId].name} ×
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={simRunning ? 'destructive' : 'outline'}
                size="sm"
                onClick={() => setSimRunning((s) => !s)}
              >
                {simRunning ? <Square /> : <Play />}
                {simRunning ? 'Stop Simulation' : 'Live Simulation'}
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setMode('guided')
                  setStep(1)
                }}
              >
                <Sparkles /> New Customer Assessment
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <SummaryCard
              label="Policies Sold"
              value={Math.round(currentRollup.sold).toLocaleString('en-IN')}
              hint={`${currentRollup.active.toLocaleString('en-IN')} active in Dec`}
              icon={<Users />}
              tone="info"
            />
            <SummaryCard
              label="Revenue Accrued"
              value={formatInrLakh(currentRollup.rev)}
              hint="Service + risk-cover fees"
              icon={<Coins />}
              tone="warning"
            />
            <SummaryCard
              label="Risk Averted"
              value={formatInrLakh(currentRollup.averted)}
              hint="Prevented below uninsured baseline"
              icon={<TrendingDown />}
              tone="success"
            />
            <SummaryCard
              label="Exposure Insured"
              value={formatInrLakh(currentRollup.expo)}
              hint="Active cover limits"
              icon={<ShieldCheck />}
              tone="info"
            />
            <SummaryCard
              label="Loss Ratio"
              value={formatPct(lossRatio)}
              hint="Claims ÷ risk-cover fees"
              icon={<Activity />}
              tone="success"
            />
            <SummaryCard
              label="Net Contribution"
              value={formatInrLakh(currentRollup.contrib)}
              hint={`${formatPct(netMargin)} net margin`}
              icon={<Sparkles />}
              tone="success"
            />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <ContentPanel
              title="Monthly Revenue Accrued"
              description="Service and risk-cover fees recognised monthly across active customers."
            >
              {(() => {
                const W = 620
                const H = 230
                const ML = 56
                const MR = 12
                const MT = 12
                const MB = 26
                const ms: number[] = []
                for (let m = fromMonth; m <= CURRENT_MONTH; m++) ms.push(m)
                const data = ms.map((m) =>
                  portfolioProducts.map((p) => computeMonthlyProductStat(p, m, sales, noiseMap).rev),
                )
                const maxVal = niceAxisMax(
                  Math.max(...data.map((row) => row.reduce((a, b) => a + b, 0)), 0.01),
                )
                const iw = W - ML - MR
                const ih = H - MT - MB
                const bw = iw / ms.length
                return (
                  <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Monthly revenue chart">
                    {[0, 1, 2, 3, 4].map((i) => {
                      const y = MT + ih - (ih * i) / 4
                      return (
                        <g key={i}>
                          <line x1={ML} x2={W - MR} y1={y} y2={y} stroke="#e2e8f0" />
                          <text x={ML - 6} y={y + 4} textAnchor="end" className="fill-slate-500 text-[11px]">
                            {formatInrLakh((maxVal * i) / 4)}
                          </text>
                        </g>
                      )
                    })}
                    {ms.map((m, i) => {
                      const x = ML + i * bw + bw * 0.16
                      const w = bw * 0.68
                      let acc = 0
                      return (
                        <g key={m}>
                          {portfolioProducts.map((p, j) => {
                            const v = data[i][j]
                            if (v <= 0) return null
                            const h = (ih * v) / maxVal
                            const y = MT + ih - (ih * acc) / maxVal - h
                            acc += v
                            return (
                              <rect key={p.id} x={x} y={y} width={w} height={Math.max(h, 0.5)} fill={p.color} rx={2} />
                            )
                          })}
                          <text x={x + w / 2} y={H - 8} textAnchor="middle" className="fill-slate-500 text-[11px]">
                            {MONTHS[m]}
                          </text>
                        </g>
                      )
                    })}
                  </svg>
                )
              })()}
            </ContentPanel>

            <ContentPanel
              title="Live Prevention & Claim Feed"
              description="Recent insured customers, prevented incidents, and fast payouts."
            >
              <ul className="max-h-60 space-y-2 overflow-y-auto pr-1">
                {feed.slice(0, 10).map((item) => (
                  <li
                    key={item.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs"
                    style={{ borderLeftWidth: '4px', borderLeftColor: item.color }}
                  >
                    <p className="text-slate-800">{item.text}</p>
                    <span className="text-[11px] text-slate-400">{item.when}</span>
                  </li>
                ))}
              </ul>
            </ContentPanel>
          </div>

          <ContentPanel
            title="Cross-Line Business Model Architecture"
            description="How Risk-as-a-Service adapts prevention, carrier paper, and customer reward rules across lines."
            flush
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-2.5">Line</th>
                    <th className="px-3 py-2.5 text-center">Prevention Lever</th>
                    <th className="px-3 py-2.5 text-center">Telemetry</th>
                    <th className="px-3 py-2.5 text-center">Claim Speed</th>
                    <th className="px-4 py-2.5">Who Holds Risk Paper</th>
                    <th className="px-4 py-2.5">Core Customer Rule</th>
                  </tr>
                </thead>
                <tbody>
                  {LINE_FIT_MATRIX.map((row) => (
                    <tr key={row.line} className="border-b border-slate-100">
                      <td className="px-4 py-2.5 font-semibold text-navy-950">{row.line}</td>
                      <td className="px-3 py-2.5 text-center">
                        <RatingDots count={row.preventionLever} />
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <RatingDots count={row.dataAvailable} />
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <RatingDots count={row.settlementSpeedup} />
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{row.paperHolder}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{row.designRule}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ContentPanel>
        </div>
      )}

      {/* LLM Provider Settings Modal */}
      <Modal
        open={llmSettingsOpen}
        onOpenChange={setLlmSettingsOpen}
        title="LLM Customer Risk Assessor Settings"
        description="Choose which LLM assesses customer answers and generates the Risk Definition & Coverage Plan."
        size="sm"
        footer={
          <Button onClick={() => setLlmSettingsOpen(false)}>Done</Button>
        }
      >
        <div className="space-y-4">
          <FormField
            label="LLM Provider"
            hint={
              agentConfig.provider === 'vertex-gemini' && vertexProject
                ? `Connected to GCP Vertex AI project: ${vertexProject}`
                : undefined
            }
          >
            <Select
              value={agentConfig.provider}
              onValueChange={(v) => {
                const nextProv = v as LLMProvider
                const defaultModel =
                  nextProv === 'vertex-gemini'
                    ? 'gemini-3-flash-preview'
                    : nextProv === 'gemini'
                      ? 'gemini-2.5-flash'
                      : nextProv === 'openai'
                        ? 'gpt-4o-mini'
                        : nextProv === 'anthropic'
                          ? 'claude-3-5-haiku-latest'
                          : 'built-in-assessor'
                setAgentConfig((prev) => ({ ...prev, provider: nextProv, model: defaultModel }))
              }}
              options={[
                { value: 'vertex-gemini', label: 'Google Cloud Vertex AI (Gemini)' },
                { value: 'gemini', label: 'Google Gemini API Key' },
                { value: 'openai', label: 'OpenAI (GPT-4o mini)' },
                { value: 'anthropic', label: 'Anthropic (Claude Haiku)' },
                { value: 'builtin', label: 'Built-in Instant Risk Assessor (Offline)' },
              ]}
            />
          </FormField>

          {agentConfig.provider !== 'builtin' && (
            <FormField label="Model Name">
              <Input
                value={agentConfig.model}
                onChange={(e) => setAgentConfig((prev) => ({ ...prev, model: e.target.value }))}
              />
            </FormField>
          )}

          {(agentConfig.provider === 'gemini' ||
            agentConfig.provider === 'openai' ||
            agentConfig.provider === 'anthropic') && (
            <FormField label="API Key (optional if set in environment)">
              <Input
                type="password"
                value={agentConfig.apiKey}
                onChange={(e) => setAgentConfig((prev) => ({ ...prev, apiKey: e.target.value }))}
                placeholder="Paste API key…"
              />
            </FormField>
          )}
        </div>
      </Modal>
    </div>
  )
}
