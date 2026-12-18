import * as React from 'react'
import {
  CheckCircle2,
  Code2,
  Copy,
  FileCode2,
  GitCompareArrows,
  LoaderCircle,
  Play,
  Save,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react'
import { DeviationModelDashboard } from '@/components/DeviationModelDashboard'
import {
  buildProductMeta,
  premiumScriptApi,
  PremiumScriptError,
  resolveScriptCode,
  type ConfidenceSuiteResponse,
} from '@/api/premiumScriptApi'
import type { PremiumCalcResponse } from '@/api/calculationApi'
import type { PersistedProductRecord } from '@/api/productRegistryApi'
import { ContentPanel, FormField, Notice, StatusBadge } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/form'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/overlay'
import { useStore } from '@/store'

const LOGIC_CHAIN = [
  { step: '1', label: 'Base Rate', detail: 'rate / 1,000 × SA' },
  { step: '2', label: 'High-SA Rebate', detail: '− rebate %' },
  { step: '3', label: 'PPT Factor', detail: '× payment term' },
  { step: '4', label: 'Medical Loading', detail: '+ EMR %' },
  { step: '5', label: 'Modal Loading', detail: '+ mode factor' },
  { step: '6', label: 'GST', detail: '+ statutory tax' },
]

function inr(n: number | undefined | null): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—'
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/**
 * Displays the product's Groovy premium calculation script (`calculation-service/premium-scripts/<CODE>/premium.groovy`),
 * lets users inspect/edit the logic, run interactive simulations with custom applicant inputs,
 * and execute a multi-scenario Launch Confidence Suite before launching the product.
 */
export function PremiumScriptPanel() {
  const { active, docs, config, validation, agentRun, notify } = useStore()
  const [script, setScript] = React.useState('')
  const [haikuScript, setHaikuScript] = React.useState('')
  const [builtIn, setBuiltIn] = React.useState(false)
  const [filePath, setFilePath] = React.useState<string>('')
  const [status, setStatus] = React.useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null)
  const [saving, setSaving] = React.useState(false)

  // Simulator state
  const elig = agentRun.profile?.eligibility
  const defaultAge = elig ? Math.round((elig.entryAgeMin + Math.min(elig.entryAgeMax, 50)) / 2) : 32
  const defaultSa = elig?.sumAssuredMin ? Math.max(elig.sumAssuredMin, 1_000_000) : 1_000_000
  const defaultTerm = elig ? Math.round((elig.policyTermMin + elig.policyTermMax) / 2) : 20
  const pptChoices = elig?.pptOptions?.length
    ? elig.pptOptions
    : ['REGULAR', 'LIMITED_10', 'LIMITED_15', 'LIMITED_TERM_MINUS_5', 'SINGLE']
  const modeChoices = elig?.premiumModes?.length
    ? elig.premiumModes.filter((m) => m !== 'SINGLE')
    : ['YEARLY', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY']

  const [simAge, setSimAge] = React.useState(String(defaultAge))
  const [simGender, setSimGender] = React.useState<'M' | 'F'>('M')
  const [simSmoker, setSimSmoker] = React.useState<'false' | 'true'>('false')
  const [simSa, setSimSa] = React.useState(String(defaultSa))
  const [simTerm, setSimTerm] = React.useState(String(defaultTerm))
  const [simPpt, setSimPpt] = React.useState(pptChoices[0] ?? 'REGULAR')
  const [simMode, setSimMode] = React.useState(modeChoices[0] ?? 'YEARLY')
  const [simLoading, setSimLoading] = React.useState('0')

  const [simRunning, setSimRunning] = React.useState(false)
  const [simResult, setSimResult] = React.useState<PremiumCalcResponse | null>(null)
  const [simError, setSimError] = React.useState<string | null>(null)

  // Launch confidence suite state
  const [suiteRunning, setSuiteRunning] = React.useState(false)
  const [suiteResult, setSuiteResult] = React.useState<ConfidenceSuiteResponse | null>(null)
  const [suiteError, setSuiteError] = React.useState<string | null>(null)

  const code = active?.id
  const draft = agentRun.profile?.premiumScript ?? ''
  const haikuDraft = agentRun.profile?.haikuPremiumScript ?? ''

  React.useEffect(() => {
    if (!code) return
    let cancelled = false
    setScript('')
    setHaikuScript('')
    setBuiltIn(false)
    setFilePath(`calculation-service/premium-scripts/${resolveScriptCode(code)}/premium.groovy`)
    setStatus(null)
    setSimResult(null)
    setSimError(null)
    setSuiteResult(null)
    setSuiteError(null)

    premiumScriptApi
      .get(code)
      .then((saved) => {
        if (cancelled) return
        setScript(saved.script)
        setHaikuScript(saved.haiku_script ?? haikuDraft)
        setBuiltIn(saved.built_in)
        setFilePath(saved.file_path ?? `calculation-service/premium-scripts/${resolveScriptCode(code)}/premium.groovy`)
      })
      .catch((err) => {
        if (cancelled) return
        setScript(draft)
        setHaikuScript(haikuDraft)
        setStatus(
          err instanceof PremiumScriptError && err.code === 'NO_SCRIPT'
            ? {
                tone: 'info',
                text: draft
                  ? 'Draft Groovy script loaded from onboarding — review, simulate, and click Save Script to write it to disk.'
                  : 'No script saved yet for this product. Add Groovy logic below and click Save Script.',
              }
            : { tone: 'error', text: err instanceof Error ? err.message : 'Calculation service is not reachable.' },
        )
      })
    return () => {
      cancelled = true
    }
  }, [code, draft, haikuDraft])

  React.useEffect(() => {
    setSimAge(String(defaultAge))
    setSimSa(String(defaultSa))
    setSimTerm(String(defaultTerm))
    setSimPpt(pptChoices[0] ?? 'REGULAR')
    setSimMode(modeChoices[0] ?? 'YEARLY')
  }, [code]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!active || !code) return null

  function buildRecord(): PersistedProductRecord {
    return {
      product: active!,
      docs,
      config,
      validation,
      agentProfile: agentRun.profile as PersistedProductRecord['agentProfile'],
    }
  }

  async function save() {
    setSaving(true)
    try {
      const saved = await premiumScriptApi.save(buildRecord(), script, haikuScript || undefined)
      if (saved.haiku_script) setHaikuScript(saved.haiku_script)
      setFilePath(saved.file_path ?? `calculation-service/premium-scripts/${code}/premium.groovy`)
      setStatus({
        tone: 'success',
        text: `Saved to ${saved.file_path ?? `calculation-service/premium-scripts/${code}/premium.groovy`}. Illustrations, Simulator & Deviation Model now use this script.`,
      })
      notify('success', 'Premium Groovy script saved and validated.')
    } catch (err) {
      setStatus({ tone: 'error', text: err instanceof Error ? err.message : 'Could not save the script.' })
    } finally {
      setSaving(false)
    }
  }

  async function runSimulation() {
    setSimRunning(true)
    setSimError(null)
    try {
      const res = await premiumScriptApi.simulate({
        product_code: code!,
        age: Number(simAge) || 30,
        gender: simGender,
        smoker: simSmoker === 'true',
        sum_assured: Number(simSa) || 1_000_000,
        policy_term: Number(simTerm) || 20,
        ppt: simPpt,
        mode: simPpt === 'SINGLE' ? 'YEARLY' : simMode,
        medical_loading_pct: Number(simLoading) || 0,
        script: script.trim() ? script : undefined,
      })
      setSimResult(res)
    } catch (err) {
      setSimResult(null)
      setSimError(err instanceof Error ? err.message : 'Simulation failed.')
    } finally {
      setSimRunning(false)
    }
  }

  async function runConfidenceSuite() {
    setSuiteRunning(true)
    setSuiteError(null)
    try {
      const meta = buildProductMeta(buildRecord())
      const res = await premiumScriptApi.confidenceSuite(code!, {
        script: script.trim() ? script : undefined,
        product: meta,
      })
      setSuiteResult(res)
    } catch (err) {
      setSuiteResult(null)
      setSuiteError(err instanceof Error ? err.message : 'Could not run launch confidence suite.')
    } finally {
      setSuiteRunning(false)
    }
  }

  function copyScript() {
    if (!script) return
    void navigator.clipboard?.writeText(script).then(() => notify('info', 'Copied Groovy script to clipboard.'))
  }

  const lineCount = script ? script.split('\n').length : 0

  return (
    <ContentPanel
      title="Groovy Premium Calculation Logic & Simulator"
      description={
        builtIn
          ? `Built-in product script at ${filePath}. Inspect the Groovy logic and run live launch simulations below.`
          : `Auto-generated & editable Groovy script saved at ${filePath}. Inspect the logic, simulate quotes, and run the launch confidence suite.`
      }
      actions={
        <>
          <Button variant="outline" size="sm" onClick={copyScript} disabled={!script.trim()}>
            <Copy className="size-3.5" /> Copy
          </Button>
          {!builtIn && (
            <Button size="sm" onClick={() => void save()} disabled={!script.trim() || saving}>
              {saving ? <LoaderCircle className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
              Save Script
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {/* File path + status strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs">
          <div className="flex items-center gap-2 font-mono text-slate-700">
            <FileCode2 className="size-4 shrink-0 text-navy-700" />
            <span className="break-all">{filePath}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200">
              {lineCount} lines
            </span>
            <StatusBadge status={builtIn ? 'Built-in' : 'Onboarded'} tone={builtIn ? 'info' : 'success'} />
          </div>
        </div>

        {/* Visual Premium Calculation Pipeline */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {LOGIC_CHAIN.map((item) => (
            <div
              key={item.step}
              className="flex flex-col rounded-lg border border-slate-200/90 bg-white px-3 py-2 shadow-2xs"
            >
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Step {item.step}
              </span>
              <span className="text-xs font-semibold text-navy-900">{item.label}</span>
              <span className="font-mono text-[11px] text-slate-500">{item.detail}</span>
            </div>
          ))}
        </div>

        {status && <Notice tone={status.tone} title={status.text} />}

        <Tabs defaultValue="logic" className="flex flex-col gap-4">
          <TabsList className="rounded-xl border border-slate-200/90 bg-slate-50/70 px-2">
            <TabsTrigger value="logic">
              <Code2 className="mr-1.5 size-3.5" /> Groovy Logic
            </TabsTrigger>
            <TabsTrigger value="simulate">
              <Play className="mr-1.5 size-3.5" /> Interactive Simulator
            </TabsTrigger>
            <TabsTrigger value="confidence">
              <ShieldCheck className="mr-1.5 size-3.5" /> Launch Confidence Suite
            </TabsTrigger>
            <TabsTrigger value="deviation">
              <GitCompareArrows className="mr-1.5 size-3.5" /> Deviation &amp; Launch Readiness
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Groovy Script Logic Viewer / Editor */}
          <TabsContent value="logic" className="flex flex-col gap-2">
            <p className="text-xs text-slate-600">
              Inputs provided to the script:{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
                gender, age, smoker, sumAssured, policyTerm, ppt, medicalLoadingPct
              </code>{' '}
              · Helpers:{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
                money(x), reject(code, msg)
              </code>
            </p>
            <textarea
              aria-label="Premium script"
              className="h-[420px] w-full rounded-lg border border-slate-200 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-100 focus:border-navy-600 focus:outline-none"
              spellCheck={false}
              readOnly={builtIn}
              value={script}
              onChange={(e) => setScript(e.target.value)}
            />
          </TabsContent>

          {/* TAB 2: Interactive Premium Simulator */}
          <TabsContent value="simulate" className="flex flex-col gap-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-navy-900">Simulate Applicant Quote</h4>
                  <p className="text-xs text-slate-600">
                    Executes the current Groovy script live (including unsaved edits) to verify pricing before launch.
                  </p>
                </div>
                <Button size="sm" onClick={() => void runSimulation()} disabled={simRunning || !script.trim()}>
                  {simRunning ? (
                    <LoaderCircle className="size-3.5 animate-spin" />
                  ) : (
                    <Play className="size-3.5" />
                  )}
                  Run Simulation
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <FormField label="Age (years)" htmlFor="sim-age">
                  <Input
                    id="sim-age"
                    type="number"
                    min={0}
                    max={90}
                    value={simAge}
                    onChange={(e) => setSimAge(e.target.value)}
                  />
                </FormField>
                <FormField label="Gender" htmlFor="sim-gender">
                  <Select
                    id="sim-gender"
                    value={simGender}
                    onValueChange={(v) => setSimGender(v === 'F' ? 'F' : 'M')}
                    options={[
                      { value: 'M', label: 'Male (M)' },
                      { value: 'F', label: 'Female (F)' },
                    ]}
                  />
                </FormField>
                <FormField label="Smoker Status" htmlFor="sim-smoker">
                  <Select
                    id="sim-smoker"
                    value={simSmoker}
                    onValueChange={(v) => setSimSmoker(v === 'true' ? 'true' : 'false')}
                    options={[
                      { value: 'false', label: 'Non-Smoker' },
                      { value: 'true', label: 'Smoker' },
                    ]}
                  />
                </FormField>
                <FormField label="Sum Assured (₹)" htmlFor="sim-sa">
                  <Input
                    id="sim-sa"
                    type="number"
                    min={10000}
                    step={100000}
                    value={simSa}
                    onChange={(e) => setSimSa(e.target.value)}
                  />
                </FormField>
                <FormField label="Policy Term (yrs)" htmlFor="sim-term">
                  <Input
                    id="sim-term"
                    type="number"
                    min={1}
                    max={65}
                    value={simTerm}
                    onChange={(e) => setSimTerm(e.target.value)}
                  />
                </FormField>
                <FormField label="Premium Payment Term" htmlFor="sim-ppt">
                  <Select
                    id="sim-ppt"
                    value={simPpt}
                    onValueChange={setSimPpt}
                    options={pptChoices.map((p) => ({ value: p, label: p.replace(/_/g, ' ') }))}
                  />
                </FormField>
                <FormField label="Payment Mode" htmlFor="sim-mode">
                  <Select
                    id="sim-mode"
                    value={simPpt === 'SINGLE' ? 'YEARLY' : simMode}
                    onValueChange={setSimMode}
                    options={modeChoices.map((m) => ({ value: m, label: m.replace(/_/g, ' ') }))}
                  />
                </FormField>
                <FormField label="Medical Loading (%)" htmlFor="sim-loading">
                  <Input
                    id="sim-loading"
                    type="number"
                    min={0}
                    max={300}
                    step={5}
                    value={simLoading}
                    onChange={(e) => setSimLoading(e.target.value)}
                  />
                </FormField>
              </div>
            </div>

            {simError && <Notice tone="error" title="Simulation rejected by Groovy script">{simError}</Notice>}

            {simResult && (
              <div className="flex flex-col gap-4">
                {/* Summary KPI cards */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-700">
                      Total Instalment ({simResult.mode})
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-emerald-950">
                      {inr(simResult.total_instalment)}
                    </p>
                    <p className="text-[11px] text-emerald-700">
                      incl. {simResult.gst_pct}% GST ({inr(simResult.gst_amount)})
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                      Annual Total (incl. GST)
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-navy-900">
                      {inr(simResult.annual_premium_with_gst)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {simResult.instalments_per_year}× per year
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                      Rate per ₹1,000 SA
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-navy-900">
                      ₹{simResult.rate_per_1000_sa}
                    </p>
                    <p className="text-[11px] text-slate-500">Age band {simResult.age_band}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                      Net Annual (pre-GST)
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-navy-900">
                      {inr(simResult.net_annual_premium)}
                    </p>
                    <p className="text-[11px] text-slate-500">PPT factor {simResult.ppt_factor}×</p>
                  </div>
                </div>

                {/* Step-by-step waterfall */}
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Step-by-Step Calculation Trace · {simResult.rate_label}
                  </div>
                  <table className="w-full border-collapse text-sm">
                    <tbody>
                      <tr className="border-b">
                        <td className="px-4 py-2.5 text-slate-700">1. Base Premium (Rate {simResult.rate_per_1000_sa} × SA / 1,000)</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">{inr(simResult.base_premium)}</td>
                      </tr>
                      <tr className="border-b">
                        <td className="px-4 py-2.5 text-slate-700">2. High Sum-Assured Rebate ({simResult.rebate_pct}%)</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">− {inr(simResult.rebate_amount)}</td>
                      </tr>
                      <tr className="border-b">
                        <td className="px-4 py-2.5 text-slate-700">3. PPT Adjustment (Factor {simResult.ppt_factor}×)</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">
                          {simResult.ppt_adjustment >= 0 ? '+ ' : ''}
                          {inr(simResult.ppt_adjustment)}
                        </td>
                      </tr>
                      <tr className="border-b">
                        <td className="px-4 py-2.5 text-slate-700">4. Medical Loading ({simResult.medical_loading_pct}% EMR)</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">+ {inr(simResult.medical_loading_amount)}</td>
                      </tr>
                      <tr className="border-b bg-slate-50/70 font-medium">
                        <td className="px-4 py-2.5 text-navy-900">Net Annual Premium (pre-mode, pre-GST)</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-navy-900">{inr(simResult.net_annual_premium)}</td>
                      </tr>
                      <tr className="border-b">
                        <td className="px-4 py-2.5 text-slate-700">5. Modal Loading ({simResult.mode} · {simResult.modal_loading_pct}%)</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">+ {inr(simResult.modal_loading_amount)}</td>
                      </tr>
                      <tr className="border-b">
                        <td className="px-4 py-2.5 text-slate-700">6. Instalment Pre-GST ({simResult.instalments_per_year}×/yr) + GST ({simResult.gst_pct}%)</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">
                          {inr(simResult.instalment_pre_gst)} + {inr(simResult.gst_amount)}
                        </td>
                      </tr>
                      <tr className="bg-emerald-50/50 font-semibold">
                        <td className="px-4 py-3 text-emerald-950">Total Instalment Payable ({simResult.mode})</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-950">{inr(simResult.total_instalment)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Modes comparison */}
                {simResult.modes && Object.keys(simResult.modes).length > 0 && (
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Offered Payment Modes Comparison
                    </div>
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="border-b text-xs text-slate-500">
                          <th className="px-4 py-2 text-left font-semibold">Mode</th>
                          <th className="px-4 py-2 text-right font-semibold">Loading</th>
                          <th className="px-4 py-2 text-right font-semibold">Instalments/Yr</th>
                          <th className="px-4 py-2 text-right font-semibold">Per Instalment (incl. GST)</th>
                          <th className="px-4 py-2 text-right font-semibold">Annual Total (incl. GST)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(simResult.modes).map(([modeKey, m]) => (
                          <tr key={modeKey} className="border-b last:border-0">
                            <td className="px-4 py-2 font-medium text-navy-900">{modeKey.replace(/_/g, ' ')}</td>
                            <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-600">{m.modal_loading_pct}%</td>
                            <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-600">{m.instalments_per_year}</td>
                            <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-900">{inr(m.total_instalment)}</td>
                            <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums text-navy-900">
                              {inr(m.annual_premium_with_gst)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </TabsContent>

          {/* TAB 3: Automated Launch Confidence Suite */}
          <TabsContent value="confidence" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div>
                <h4 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                  <Sparkles className="size-4 text-navy-700" />
                  Pre-Launch Confidence Verification Suite
                </h4>
                <p className="mt-0.5 text-xs text-slate-600">
                  Automatically stress-tests 6 realistic &amp; boundary applicant profiles (youngest/oldest entry age, male/female, smoker, high sum assured, and +25% medical loading) against your Groovy script.
                </p>
              </div>
              <Button size="sm" onClick={() => void runConfidenceSuite()} disabled={suiteRunning || !script.trim()}>
                {suiteRunning ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="size-3.5" />
                )}
                Run Launch Confidence Suite
              </Button>
            </div>

            {suiteError && <Notice tone="error" title="Confidence suite error">{suiteError}</Notice>}

            {suiteResult && (
              <div className="flex flex-col gap-3">
                <Notice
                  tone={suiteResult.confidence_pct === 100 ? 'success' : 'error'}
                  title={`Launch Confidence: ${suiteResult.confidence_pct}% (${suiteResult.passed_count} / ${suiteResult.total_count} scenarios passed)`}
                >
                  {suiteResult.confidence_pct === 100
                    ? 'All boundary, demographic, high sum-assured, and medical loading scenarios priced cleanly with positive premiums. This product script is ready to launch.'
                    : 'One or more test scenarios were rejected by the Groovy script. Review the failed rows below and update the script before launching.'}
                </Notice>

                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[680px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <th className="px-4 py-2.5 text-left font-semibold">Scenario</th>
                        <th className="px-4 py-2.5 text-left font-semibold">Profile</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Rate / 1K</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Rebate</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Annual (incl. GST)</th>
                        <th className="px-4 py-2.5 text-center font-semibold">Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {suiteResult.scenarios.map((s) => (
                        <tr key={s.id} className="border-b last:border-0">
                          <td className="px-4 py-2.5">
                            <p className="font-medium text-navy-900">{s.label}</p>
                            {s.error && <p className="mt-0.5 text-xs text-red-700">{s.error}</p>}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-600">
                            {s.inputs.age}y · {s.inputs.gender} · {s.inputs.smoker ? 'Smoker' : 'Non-Smoker'} · ₹
                            {(s.inputs.sum_assured / 100_000).toFixed(1)}L · {s.inputs.ppt}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {s.passed ? `₹${s.rate_per_1000_sa}` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {s.passed ? `${s.rebate_pct ?? 0}%` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-navy-900">
                            {s.passed ? inr(s.annual_premium_with_gst) : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            {s.passed ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                                <CheckCircle2 className="size-3.5" /> Pass
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 ring-1 ring-red-200">
                                <XCircle className="size-3.5" /> Fail
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </TabsContent>

          {/* TAB 4: Dual-Model Deviation Model (Vertex AI vs Claude Haiku) */}
          <TabsContent value="deviation" className="flex flex-col gap-4">
            <DeviationModelDashboard
              productCode={code}
              productName={active.name}
              uin={active.uin}
              productType={active.type}
              insurer={active.insurer}
              ratingBasis={agentRun.profile?.ratingBasis}
              eligibility={agentRun.profile?.eligibility}
              vertexScript={script || undefined}
              haikuScript={haikuScript || undefined}
            />
          </TabsContent>
        </Tabs>
      </div>
    </ContentPanel>
  )
}
