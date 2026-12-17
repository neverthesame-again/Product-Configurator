import * as React from 'react'
import {
  Check,
  CircleCheck,
  CircleHelp,
  Layers,
  ListChecks,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  X,
} from 'lucide-react'
import {
  JARGON_DICTIONARY,
  POLICY_CATALOG,
  computeRecommendation,
  type BuyerMotiveProfile,
  type PolicyProductSpec,
} from '@/data/insurance-advisor'
import {
  evaluateMotiveReadiness,
  runFormalAgentTurn,
  type AgentConfig,
  type AgentMessage,
  type LLMProvider,
} from '@/data/agent-engine'
import { cn, uid } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/form'
import { Modal } from '@/components/ui/overlay'

const INITIAL_MESSAGES: AgentMessage[] = [
  {
    id: 'welcome',
    role: 'assistant',
    timestamp: '',
    content:
      'Welcome! Are you looking to **protect your family**, **build guaranteed savings** for a goal, or ask a quick question about insurance?',
  },
]

const INITIAL_SUGGESTIONS = [
  'Protect my family',
  'Guaranteed savings',
  'Cover a home loan',
  "Save for child's future",
  'Insurance vs FD?',
]

export default function InsuranceAdvisor() {
  const [profile, setProfile] = React.useState<BuyerMotiveProfile>({ selectedBoosters: [] })
  const [messages, setMessages] = React.useState<AgentMessage[]>(INITIAL_MESSAGES)
  const [suggestedReplies, setSuggestedReplies] = React.useState<string[]>(INITIAL_SUGGESTIONS)
  const [input, setInput] = React.useState('')
  const [thinking, setThinking] = React.useState(false)
  const [showRecommender, setShowRecommender] = React.useState(false)
  const [finalized, setFinalized] = React.useState(false)
  const [sideTab, setSideTab] = React.useState<'snapshot' | 'jargon' | 'plans'>('snapshot')
  const [jargonSearch, setJargonSearch] = React.useState('')

  const [agentConfig, setAgentConfig] = React.useState<AgentConfig>({
    provider: 'vertex-gemini',
    apiKey: '',
    model: 'gemini-3-flash-preview',
  })
  const [vertexProject, setVertexProject] = React.useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = React.useState(false)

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
            setAgentConfig({ provider: 'builtin', apiKey: '', model: 'autonomous-v1' })
          }
        },
      )
      .catch(() => {
        setAgentConfig({ provider: 'builtin', apiKey: '', model: 'autonomous-v1' })
      })
  }, [])

  const rec = React.useMemo(() => computeRecommendation(profile), [profile])
  const readiness = React.useMemo(() => evaluateMotiveReadiness(profile), [profile])

  const [selectedProductId, setSelectedProductId] = React.useState<PolicyProductSpec['id']>(rec.primary.id)
  const [chosenPayout, setChosenPayout] = React.useState<string>(rec.recommendedPayoutId)
  const [chosenShape, setChosenShape] = React.useState<string>(rec.recommendedCoverShapeId)
  const [chosenPayment, setChosenPayment] = React.useState<string>(rec.recommendedPaymentId)
  const [chosenHorizon, setChosenHorizon] = React.useState<string>(rec.recommendedHorizon)
  const [chosenBoosters, setChosenBoosters] = React.useState<string[]>(rec.recommendedBoosters)

  React.useEffect(() => {
    setSelectedProductId(rec.primary.id)
    setChosenPayout(rec.recommendedPayoutId)
    setChosenShape(rec.recommendedCoverShapeId)
    setChosenPayment(rec.recommendedPaymentId)
    setChosenHorizon(rec.recommendedHorizon)
    setChosenBoosters(rec.recommendedBoosters)
  }, [rec])

  const activeProduct = POLICY_CATALOG[selectedProductId]

  const switchProduct = (id: PolicyProductSpec['id']) => {
    const p = POLICY_CATALOG[id]
    setSelectedProductId(id)
    setChosenPayout(p.payoutOptions[0]?.id ?? '')
    setChosenShape(p.coverShapes[0]?.id ?? '')
    setChosenPayment(p.paymentOptions[0]?.id ?? '')
    setChosenHorizon(p.horizonOptions[0] ?? '20 Years')
    setChosenBoosters(p.boosters[0] ? [p.boosters[0].id] : [])
  }

  const scrollEndRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, thinking, showRecommender, finalized])

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim()
    if (!trimmed || thinking) return

    const userMsg: AgentMessage = {
      id: uid('u'),
      role: 'user',
      content: trimmed,
      timestamp: '',
    }
    const nextHistory = [...messages, userMsg]
    setMessages(nextHistory)
    setInput('')
    setThinking(true)

    try {
      const turn = await runFormalAgentTurn(trimmed, nextHistory, profile, showRecommender, agentConfig)
      setProfile(turn.updatedProfile)
      if (turn.switchedProductId) switchProduct(turn.switchedProductId)
      if (turn.readyToRecommend) setShowRecommender(true)
      if (turn.shouldFinalize) {
        setShowRecommender(true)
        setFinalized(true)
      }
      setSuggestedReplies(turn.suggestedReplies)
      setMessages((prev) => [
        ...prev,
        { id: uid('a'), role: 'assistant', content: turn.reply, timestamp: '' },
      ])
    } finally {
      setThinking(false)
    }
  }

  const handleReset = () => {
    setProfile({ selectedBoosters: [] })
    setMessages(INITIAL_MESSAGES)
    setSuggestedReplies(INITIAL_SUGGESTIONS)
    setShowRecommender(false)
    setFinalized(false)
    setInput('')
  }

  const selectedPayoutObj =
    activeProduct.payoutOptions.find((o) => o.id === chosenPayout) ?? activeProduct.payoutOptions[0]
  const selectedShapeObj =
    activeProduct.coverShapes.find((o) => o.id === chosenShape) ?? activeProduct.coverShapes[0]
  const selectedPayObj =
    activeProduct.paymentOptions.find((o) => o.id === chosenPayment) ?? activeProduct.paymentOptions[0]

  const filteredJargon = JARGON_DICTIONARY.filter(
    (j) =>
      !jargonSearch.trim() ||
      j.term.toLowerCase().includes(jargonSearch.toLowerCase()) ||
      j.plainTitle.toLowerCase().includes(jargonSearch.toLowerCase()),
  )

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      {/* Minimal 1-Line Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-navy-800 text-white">
            <Sparkles className="size-4" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold text-navy-900 sm:text-base">Insurance Advisor</h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                {agentConfig.provider === 'vertex-gemini' ? 'Gemini Live' : agentConfig.provider}
              </span>
            </div>
            <p className="text-xs text-slate-500">Plain English · Zero proofs needed until quote stage</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!showRecommender && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => sendMessage('Show my best plan match now')}
            >
              Skip to Match
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={handleReset} title="Start new chat">
            <RotateCcw /> Reset
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setSettingsOpen(true)}
            aria-label="Engine settings"
            title="Engine settings"
          >
            <Settings />
          </Button>
        </div>
      </div>

      {/* Clean Split Grid */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {/* Main Chat Column (8 cols) */}
        <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs lg:col-span-8">
          {/* Thin 3-Step Progress Bar */}
          <div className="h-1 w-full bg-slate-100">
            <div
              className="h-1 bg-navy-800 transition-all duration-300"
              style={{
                width: finalized
                  ? '100%'
                  : showRecommender
                    ? '90%'
                    : `${Math.max(18, Math.round((readiness.filledCount / 3) * 80))}%`,
              }}
            />
          </div>

          {/* Crisp Message Stream */}
          <div className="max-h-[560px] min-h-[340px] space-y-3.5 overflow-y-auto p-4 sm:p-5">
            {messages.map((m) => (
              <div
                key={m.id}
                className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}
              >
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl px-4 py-2.5 text-[14px] leading-relaxed',
                    m.role === 'user'
                      ? 'rounded-br-xs bg-navy-800 text-white'
                      : 'rounded-bl-xs border border-slate-200 bg-slate-50 text-slate-800',
                  )}
                >
                  <SimpleRichText text={m.content} />
                </div>
              </div>
            ))}

            {thinking && (
              <div className="flex items-center gap-2 px-1 text-xs text-slate-400">
                <span className="size-2 animate-pulse rounded-full bg-navy-700" />
                <span>Thinking...</span>
              </div>
            )}

            {/* Compact, Scannable Plan Card (Pill Selectors, Zero Fluff) */}
            {showRecommender && !finalized && (
              <div className="animate-fade-in space-y-3.5 rounded-xl border-2 border-navy-200 bg-navy-50/30 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                      <CircleCheck className="size-3" /> {rec.matchScore}% Match · {activeProduct.plainCategory}
                    </span>
                    <h2 className="mt-1 text-base font-bold text-navy-900">{activeProduct.name}</h2>
                    <p className="text-xs text-slate-600">{rec.whyItFits[0]}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      switchProduct(
                        selectedProductId === rec.runnerUp.id ? rec.primary.id : rec.runnerUp.id,
                      )
                    }
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {selectedProductId === rec.runnerUp.id
                      ? `Back to ${rec.primary.name}`
                      : `Try ${rec.runnerUp.name}`}
                  </button>
                </div>

                {/* Compact Pill Selectors */}
                <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5 text-xs">
                  <PillRow
                    label="Payout"
                    options={activeProduct.payoutOptions.map((o) => ({ id: o.id, label: o.plainLabel }))}
                    value={chosenPayout}
                    onChange={setChosenPayout}
                    hint={selectedPayoutObj?.summary}
                  />

                  {activeProduct.coverShapes.length > 1 && (
                    <PillRow
                      label="Cover Style"
                      options={activeProduct.coverShapes.map((o) => ({ id: o.id, label: o.plainLabel }))}
                      value={chosenShape}
                      onChange={setChosenShape}
                    />
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {activeProduct.paymentOptions.length > 1 && (
                      <PillRow
                        label="Payment"
                        options={activeProduct.paymentOptions.map((o) => ({
                          id: o.id,
                          label: o.plainLabel.replace(/\s*\(.*\)/, ''),
                        }))}
                        value={chosenPayment}
                        onChange={setChosenPayment}
                      />
                    )}
                    <PillRow
                      label="Duration"
                      options={activeProduct.horizonOptions.map((h) => ({ id: h, label: h }))}
                      value={chosenHorizon}
                      onChange={setChosenHorizon}
                    />
                  </div>

                  {activeProduct.boosters.length > 0 && (
                    <div>
                      <span className="mb-1.5 block font-semibold text-slate-600">Optional Add-ons</span>
                      <div className="flex flex-wrap gap-1.5">
                        {activeProduct.boosters.map((b) => {
                          const on = chosenBoosters.includes(b.id)
                          return (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() =>
                                setChosenBoosters((list) =>
                                  on ? list.filter((x) => x !== b.id) : [...list, b.id],
                                )
                              }
                              className={cn(
                                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition',
                                on
                                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                              )}
                            >
                              {on && <Check className="size-3" />}
                              {b.plainLabel.replace(/\s*\(.*\)/, '')}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
                    <span className="text-[11px] text-slate-400">UIN: {activeProduct.uin}</span>
                    <Button variant="success" size="sm" onClick={() => setFinalized(true)}>
                      <CircleCheck /> Finalize Plan
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Crisp Finalized Summary Card */}
            {finalized && (
              <div className="animate-fade-in space-y-3 rounded-xl border-2 border-emerald-400 bg-emerald-50/40 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                      <CircleCheck className="size-3" /> Plan Finalized
                    </span>
                    <h3 className="mt-1 text-base font-bold text-navy-900">{activeProduct.name}</h3>
                    <p className="text-xs text-slate-500">
                      {activeProduct.insurer} · {activeProduct.uin}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setFinalized(false)}>
                    Edit
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-lg border border-emerald-200 bg-white p-3 text-xs">
                  <div>
                    <span className="text-slate-400">Payout</span>
                    <p className="font-semibold text-slate-800">{selectedPayoutObj?.plainLabel}</p>
                  </div>
                  <div>
                    <span className="text-slate-400">Duration</span>
                    <p className="font-semibold text-slate-800">{chosenHorizon}</p>
                  </div>
                  <div>
                    <span className="text-slate-400">Cover Style</span>
                    <p className="font-semibold text-slate-800">{selectedShapeObj?.plainLabel}</p>
                  </div>
                  <div>
                    <span className="text-slate-400">Payment</span>
                    <p className="font-semibold text-slate-800">{selectedPayObj?.plainLabel}</p>
                  </div>
                </div>

                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
                  <strong>Next (Quote Stage):</strong> Exact DOB, smoker/health check &amp; KYC will be collected
                  only when calculating your rupee quote.
                </p>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Quick-Tap Chips + Clean Input */}
          <div className="border-t border-slate-200 bg-slate-50/70 p-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {suggestedReplies.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={thinking}
                  onClick={() => sendMessage(chip)}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-navy-800 shadow-2xs transition hover:border-navy-700 hover:bg-navy-50 disabled:opacity-50"
                >
                  {chip}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                sendMessage(input)
              }}
              className="flex items-center gap-2"
            >
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={thinking}
                placeholder="Ask a quick question or type your goal..."
                aria-label="Message Insurance Advisor"
                className="bg-white"
              />
              <Button type="submit" disabled={thinking || !input.trim()}>
                <Send /> Send
              </Button>
            </form>
          </div>
        </section>

        {/* Slim Right Column (4 cols) */}
        <aside className="space-y-3 lg:col-span-4">
          <div className="flex rounded-lg border border-slate-200 bg-white p-1 text-xs font-semibold shadow-2xs">
            {[
              { id: 'snapshot' as const, label: 'Snapshot', icon: ListChecks },
              { id: 'plans' as const, label: '4 Plans', icon: Layers },
              { id: 'jargon' as const, label: 'Glossary', icon: CircleHelp },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSideTab(t.id)}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 transition',
                  sideTab === t.id ? 'bg-navy-800 text-white' : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                <t.icon className="size-3.5" />
                {t.label}
              </button>
            ))}
          </div>

          {sideTab === 'snapshot' && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-2xs">
              <div className="grid grid-cols-2 gap-2">
                <MiniStat
                  label="Goal"
                  value={
                    profile.category === 'protection'
                      ? 'Family Cover'
                      : profile.category === 'savings'
                        ? 'Guaranteed Savings'
                        : '—'
                  }
                />
                <MiniStat label="Age Group" value={profile.ageBracket ?? '—'} />
              </div>

              <div className="border-t border-slate-100 pt-3">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Leading Fit
                </span>
                <p className="mt-0.5 text-sm font-bold text-navy-900">{activeProduct.name}</p>
                <p className="text-slate-500">{activeProduct.plainCategory}</p>

                <div className="mt-2.5 space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-slate-600">
                  <p>
                    <strong className="text-slate-800">Family Shield:</strong>{' '}
                    {activeProduct.category === 'Protection'
                      ? '100% cover (lump sum or monthly income)'
                      : activeProduct.id === 'lic-bima-jyoti'
                        ? '125% base goal + yearly bonuses'
                        : '10× yearly payment over 5 yrs'}
                  </p>
                  <p>
                    <strong className="text-slate-800">At Maturity:</strong>{' '}
                    {activeProduct.category === 'Protection'
                      ? '₹0 (pure low-cost cover)'
                      : activeProduct.id === 'lic-bima-jyoti'
                        ? 'Base goal + 5% bonus/yr'
                        : '5 yearly payouts + 7× lump sum'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {sideTab === 'plans' && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-2xs">
              {Object.values(POLICY_CATALOG).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    switchProduct(p.id)
                    setShowRecommender(true)
                    setFinalized(false)
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-lg border p-2.5 text-left transition',
                    selectedProductId === p.id
                      ? 'border-navy-800 bg-navy-50/60'
                      : 'border-slate-200 hover:bg-slate-50',
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-navy-900">{p.name}</p>
                    <p className="truncate text-[11px] text-slate-500">{p.plainCategory}</p>
                  </div>
                  <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {p.category}
                  </span>
                </button>
              ))}
            </div>
          )}

          {sideTab === 'jargon' && (
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-2xs">
              <div className="relative">
                <Input
                  value={jargonSearch}
                  onChange={(e) => setJargonSearch(e.target.value)}
                  placeholder="Lookup term..."
                  className="h-8 text-xs"
                />
                {jargonSearch && (
                  <button
                    type="button"
                    onClick={() => setJargonSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
              <div className="max-h-[380px] space-y-2 overflow-y-auto">
                {filteredJargon.map((j) => (
                  <div key={j.term} className="rounded-lg bg-slate-50 p-2.5">
                    <div className="flex items-center justify-between gap-1 font-semibold">
                      <span className="text-slate-600">{j.term}</span>
                      <span className="text-emerald-700">= {j.plainTitle}</span>
                    </div>
                    <p className="mt-1 text-slate-600">{j.simpleMeaning}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Engine Settings Modal */}
      <Modal
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        title="Advisor Engine"
        size="sm"
        footer={
          <Button size="sm" onClick={() => setSettingsOpen(false)}>
            Done
          </Button>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">Provider</label>
            <Select
              value={agentConfig.provider}
              onValueChange={(val) => {
                const p = val as LLMProvider
                setAgentConfig((c) => ({
                  ...c,
                  provider: p,
                  model:
                    p === 'vertex-gemini'
                      ? 'gemini-3-flash-preview'
                      : p === 'gemini'
                        ? 'gemini-2.5-flash'
                        : p === 'openai'
                          ? 'gpt-4o-mini'
                          : p === 'anthropic'
                            ? 'claude-3-5-haiku-latest'
                            : 'autonomous-v1',
                }))
              }}
              options={[
                {
                  value: 'vertex-gemini',
                  label: `Vertex AI Gemini (${vertexProject ?? 'Service Account'})`,
                },
                { value: 'builtin', label: 'Offline Instant Engine' },
                { value: 'gemini', label: 'Gemini API Key' },
                { value: 'openai', label: 'OpenAI API Key' },
                { value: 'anthropic', label: 'Anthropic API Key' },
              ]}
            />
          </div>

          {agentConfig.provider !== 'builtin' && agentConfig.provider !== 'vertex-gemini' && (
            <div>
              <label className="mb-1 block font-semibold text-slate-700">API Key</label>
              <Input
                type="password"
                value={agentConfig.apiKey}
                onChange={(e) => setAgentConfig((c) => ({ ...c, apiKey: e.target.value }))}
                placeholder="Paste API key"
              />
            </div>
          )}
        </div>
      </Modal>
    </div>
  )
}

/* ---------- Compact Subcomponents ---------- */

function PillRow({
  label,
  options,
  value,
  onChange,
  hint,
}: {
  label: string
  options: { id: string; label: string }[]
  value: string
  onChange: (id: string) => void
  hint?: string
}) {
  return (
    <div>
      <span className="mb-1.5 block font-semibold text-slate-600">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={cn(
              'rounded-lg border px-2.5 py-1.5 font-medium transition',
              value === opt.id
                ? 'border-navy-800 bg-navy-800 text-white'
                : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100',
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
    </div>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2">
      <span className="text-[11px] text-slate-400">{label}</span>
      <p className="truncate font-semibold text-slate-800">{value}</p>
    </div>
  )
}

function SimpleRichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
  return (
    <p>
      {parts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <strong key={i} className="font-semibold">
              {part.slice(2, -2)}
            </strong>
          )
        }
        if (part.startsWith('*') && part.endsWith('*')) {
          return <em key={i}>{part.slice(1, -1)}</em>
        }
        return <React.Fragment key={i}>{part}</React.Fragment>
      })}
    </p>
  )
}
