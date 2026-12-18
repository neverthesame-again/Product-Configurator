import * as React from 'react'
import {
  AlertTriangle,
  Bot,
  Check,
  CircleCheck,
  Code2,
  Copy,
  FileCheck2,
  FileText,
  FileUp,
  Play,
  RefreshCw,
  Settings,
  Sparkles,
  UploadCloud,
  Wrench,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input, Select, Textarea } from '@/components/ui/form'
import { Modal } from '@/components/ui/overlay'
import { ContentPanel, FormField, Notice, PageHeader } from '@/components/page'
import type { AgentConfig, LLMProvider } from '@/data/agent-engine'
import {
  BANCS_ENDPOINTS,
  DEFAULT_ONE_TIME_RULE_TEMPLATES,
  EXTERNAL_SOURCE_SYSTEMS,
  buildBancsRequestJson,
  createBaseBancsMappings,
  getUnmappedGuidance,
  readUploadedFilingFile,
  runBancsLlmDocumentRead,
  simulateBancsApiResponse,
  type BancsEndpointId,
  type BancsFieldMapping,
  type ExternalSourceId,
  type ExtractedProductSummary,
  type OneTimeProductRule,
  type UploadedFilingPayload,
} from '@/data/bancs-configurator'

export default function BancsConfigurator() {
  /* ---------- LLM Provider Auto-Detection ---------- */
  const [agentConfig, setAgentConfig] = React.useState<AgentConfig>({
    provider: 'vertex-gemini',
    apiKey: '',
    model: 'gemini-3-flash-preview',
  })
  const [vertexProject, setVertexProject] = React.useState<string | null>(null)
  const [llmSettingsOpen, setLlmSettingsOpen] = React.useState(false)
  const [pasteModalOpen, setPasteModalOpen] = React.useState(false)
  const [sandboxModalOpen, setSandboxModalOpen] = React.useState(false)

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
            setAgentConfig({ provider: 'builtin', apiKey: '', model: 'built-in-parser' })
          }
        },
      )
      .catch(() => {
        setAgentConfig({ provider: 'builtin', apiKey: '', model: 'built-in-parser' })
      })
  }, [])

  /* ---------- Uploaded Document & LLM Mapping State (No Hardcoded Insurer) ---------- */
  const [uploadPayload, setUploadPayload] = React.useState<UploadedFilingPayload | null>(null)
  const [pastedDocName, setPastedDocName] = React.useState<string>('Policy_Filing_Document.txt')
  const [pastedText, setPastedText] = React.useState<string>('')

  const [summary, setSummary] = React.useState<ExtractedProductSummary | null>(null)
  const [mappings, setMappings] = React.useState<BancsFieldMapping[]>(() => createBaseBancsMappings())
  const [oneTimeRules, setOneTimeRules] = React.useState<OneTimeProductRule[]>(DEFAULT_ONE_TIME_RULE_TEMPLATES)
  const [scanning, setScanning] = React.useState(false)
  const [dragOver, setDragOver] = React.useState(false)
  const [statusNotice, setStatusNotice] = React.useState<string | null>(null)

  const [endpoint, setEndpoint] = React.useState<BancsEndpointId>('lob-all')
  const [sourceFilter, setSourceFilter] = React.useState<'all' | ExternalSourceId>('all')

  /* ---------- Sandbox Modal State ---------- */
  const [useSpecDefaults, setUseSpecDefaults] = React.useState(false)
  const [apiResponse, setApiResponse] = React.useState<Record<string, unknown> | null>(null)
  const [callingApi, setCallingApi] = React.useState(false)
  const [copied, setCopied] = React.useState(false)

  const fileInputRef = React.useRef<HTMLInputElement>(null)

  const triggerLlmScan = async (payload: UploadedFilingPayload) => {
    setUploadPayload(payload)
    setScanning(true)
    setStatusNotice(null)
    const result = await runBancsLlmDocumentRead({
      upload: payload,
      config: agentConfig,
    })
    setScanning(false)
    setSummary(result.summary)
    setMappings(result.mappings)
    setOneTimeRules(result.oneTimeRules)
    setEndpoint(result.summary.recommendedEndpoint)
    setStatusNotice(
      `LLM extracted "${result.summary.productName}" (${result.summary.insurerName}) from "${payload.fileName}" via ${result.summary.modelUsed}.`,
    )
  }

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return
    const payload = await readUploadedFilingFile(file)
    setPastedDocName(file.name)
    setPastedText(payload.extractedText)
    await triggerLlmScan(payload)
  }

  const updateFieldValue = (fieldKey: string, val: string) => {
    setMappings((prev) =>
      prev.map((m) => (m.endpoint === endpoint && m.field === fieldKey ? { ...m, configuredValue: val } : m)),
    )
  }

  /* ---------- 3 Clean Sections Derived Data ---------- */
  const endpointFields = React.useMemo(
    () => mappings.filter((m) => m.endpoint === endpoint),
    [mappings, endpoint],
  )
  const docMappedFields = React.useMemo(
    () => endpointFields.filter((m) => m.category === 'doc-mapped'),
    [endpointFields],
  )
  const oneTimeFields = React.useMemo(
    () => endpointFields.filter((m) => m.category === 'one-time-master'),
    [endpointFields],
  )
  const unmappedFields = React.useMemo(
    () => endpointFields.filter((m) => m.category === 'unmapped-external'),
    [endpointFields],
  )
  const filteredUnmappedFields = React.useMemo(
    () =>
      sourceFilter === 'all'
        ? unmappedFields
        : unmappedFields.filter((f) => f.externalSourceId === sourceFilter),
    [unmappedFields, sourceFilter],
  )

  const activeSourceSystems = React.useMemo(() => {
    const ids = new Set<ExternalSourceId>()
    unmappedFields.forEach((f) => {
      if (f.externalSourceId) ids.add(f.externalSourceId)
    })
    return Array.from(ids).map((id) => EXTERNAL_SOURCE_SYSTEMS[id])
  }, [unmappedFields])

  const liveRequestPayload = React.useMemo(
    () => buildBancsRequestJson(endpoint, mappings, useSpecDefaults),
    [endpoint, mappings, useSpecDefaults],
  )

  const handleInvokeBancsSandbox = () => {
    setCallingApi(true)
    window.setTimeout(() => {
      setApiResponse(simulateBancsApiResponse(endpoint, liveRequestPayload, summary))
      setCallingApi(false)
    }, 350)
  }

  const llmLabel =
    agentConfig.provider === 'vertex-gemini'
      ? `Vertex AI · ${agentConfig.model}`
      : agentConfig.provider === 'builtin'
        ? 'Built-in Filing Reader'
        : `${agentConfig.provider} · ${agentConfig.model}`

  const epSpec = BANCS_ENDPOINTS[endpoint]

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[{ label: 'Product Office', to: '/dashboard' }, { label: 'BaNCS Configurator' }]}
        title="BaNCS Product Configurator"
        description="Upload a Policy Filing Document so the LLM extracts the product name, insurer, and clauses into 3 clean TCS BaNCS v14.2 sections: Data from Document, One-Time Data, and Unmapped Fields with Sample & Guidance."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLlmSettingsOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Bot className="size-3.5 text-blue-600" />
              <span>{llmLabel}</span>
              <Settings className="size-3 text-slate-400" />
            </button>
            <Button variant="outline" size="sm" onClick={() => setPasteModalOpen(true)}>
              <FileText /> {summary ? 'Filing Text' : 'Paste Filing Text'}
            </Button>
            {summary && (
              <Button
                variant="default"
                size="sm"
                onClick={() => {
                  setSandboxModalOpen(true)
                  if (!apiResponse) handleInvokeBancsSandbox()
                }}
              >
                <Code2 /> Test BaNCS API JSON
              </Button>
            )}
          </div>
        }
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt,.md,.json"
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0])}
      />

      {statusNotice && (
        <Notice tone="success" title="LLM Document Read Complete" onDismiss={() => setStatusNotice(null)}>
          {statusNotice}
        </Notice>
      )}

      {/* =====================================================================
          EMPTY / UPLOAD STATE (Shown until a document is uploaded or pasted)
         ===================================================================== */}
      {!summary ? (
        <section
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragOver(false)
            handleFileSelected(e.dataTransfer.files?.[0])
          }}
          className={cn(
            'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed bg-white px-6 py-14 text-center transition-colors',
            dragOver ? 'border-blue-500 bg-blue-50/40' : 'border-slate-300',
          )}
        >
          <div className="flex size-14 items-center justify-center rounded-2xl bg-navy-50 text-navy-800">
            {scanning ? <RefreshCw className="size-7 animate-spin text-blue-600" /> : <UploadCloud className="size-7" />}
          </div>

          <h2 className="mt-4 text-lg font-bold text-navy-950">
            {scanning ? 'LLM is reading your Policy Filing Document…' : 'Upload a Policy Filing Document to Configure BaNCS'}
          </h2>
          <p className="mt-1.5 max-w-xl text-[13px] text-slate-600">
            Drop a policy filing PDF or text file here. The LLM will extract the <strong>Product Name</strong>,{' '}
            <strong>Insurer</strong>, <strong>UIN</strong>, and map every <strong>TCS BaNCS v14.2</strong> API field
            into 3 clear sections: <em>Data from Document</em>, <em>One-Time Data</em>, and{' '}
            <em>Unmapped with Sample &amp; Guidance</em>.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button onClick={() => fileInputRef.current?.click()} disabled={scanning}>
              <FileUp /> Choose Policy Filing (.PDF, .TXT, .MD)
            </Button>
            <Button variant="outline" onClick={() => setPasteModalOpen(true)} disabled={scanning}>
              <FileText /> Or Paste Policy Text
            </Button>
          </div>
        </section>
      ) : (
        <>
          {/* =================================================================
              UPLOADED PRODUCT BAR + 3-SECTION OVERVIEW
             ================================================================= */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 animate-fade-in">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-white">
                  <FileCheck2 className="size-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="truncate text-base text-navy-950">{summary.productName}</strong>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                      {summary.insurerName}
                    </span>
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                      UIN: {summary.uin}
                    </span>
                    <span className="text-xs text-slate-400">({summary.fileName})</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{summary.llmExecutiveRead}</p>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} disabled={scanning}>
                  <FileUp /> Upload Different Doc
                </Button>
                {uploadPayload && (
                  <Button onClick={() => triggerLlmScan(uploadPayload)} disabled={scanning}>
                    {scanning ? <RefreshCw className="animate-spin" /> : <Sparkles />}
                    {scanning ? 'LLM Reading…' : 'Re-Read with LLM'}
                  </Button>
                )}
              </div>
            </div>

            {/* Endpoint Toggle + 3-Section Proportional Bar */}
            <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-5 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-semibold text-slate-500">BaNCS API:</span>
                {(['lob-all', 'lob-annuity'] as BancsEndpointId[]).map((epId) => {
                  const active = endpoint === epId
                  return (
                    <button
                      key={epId}
                      type="button"
                      onClick={() => {
                        setEndpoint(epId)
                        setSourceFilter('all')
                        setApiResponse(null)
                      }}
                      className={cn(
                        'rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors',
                        active
                          ? 'border-navy-900 bg-navy-900 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100',
                      )}
                    >
                      {BANCS_ENDPOINTS[epId].shortTitle}
                    </button>
                  )
                })}
              </div>

              <div className="lg:col-span-7 space-y-1.5">
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    style={{ width: `${(docMappedFields.length / endpointFields.length) * 100}%` }}
                    className="bg-emerald-500 transition-all"
                  />
                  <div
                    style={{ width: `${(oneTimeFields.length / endpointFields.length) * 100}%` }}
                    className="bg-indigo-500 transition-all"
                  />
                  <div
                    style={{ width: `${(unmappedFields.length / endpointFields.length) * 100}%` }}
                    className="bg-amber-500 transition-all"
                  />
                </div>
                <div className="flex flex-wrap justify-between gap-2 text-xs">
                  <a
                    href="#sec-doc"
                    className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 hover:underline"
                  >
                    <span className="size-2.5 rounded-full bg-emerald-500" />
                    1. From Document: {docMappedFields.length} fields
                  </a>
                  <a
                    href="#sec-onetime"
                    className="inline-flex items-center gap-1.5 font-semibold text-indigo-800 hover:underline"
                  >
                    <span className="size-2.5 rounded-full bg-indigo-500" />
                    2. One-Time Data: {oneTimeFields.length} codes + {oneTimeRules.length} rules
                  </a>
                  <a
                    href="#sec-unmapped"
                    className="inline-flex items-center gap-1.5 font-semibold text-amber-900 hover:underline"
                  >
                    <span className="size-2.5 rounded-full bg-amber-500" />
                    3. Unmapped (Sample + Guidance): {unmappedFields.length} fields
                  </a>
                </div>
              </div>
            </div>
          </section>

          {/* =================================================================
              SECTION 1: DATA COMING FROM DOCUMENT (LLM EXTRACTED)
             ================================================================= */}
          <div id="sec-doc">
            <ContentPanel
              className="border-t-4 border-t-emerald-500"
              title={`1. Data Coming from Document — ${summary.productName} (${docMappedFields.length} Fields)`}
              description={`Extracted directly by the LLM from "${summary.fileName}".`}
              actions={
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                  <CircleCheck className="size-3.5 text-emerald-600" />
                  Read from Uploaded Filing
                </span>
              }
              flush
            >
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-5 py-2.5">BaNCS API Field</th>
                      <th className="px-4 py-2.5">Extracted Value</th>
                      <th className="px-5 py-2.5">Document Clause &amp; Evidence Read by LLM</th>
                    </tr>
                  </thead>
                  <tbody>
                    {docMappedFields.map((row) => (
                      <tr key={row.field} className="border-b border-slate-100 hover:bg-emerald-50/30 align-top">
                        <td className="px-5 py-3">
                          <code className="font-mono text-[12.5px] font-bold text-navy-950">{row.field}</code>
                          <span className="mt-0.5 block text-[11px] text-slate-500">{row.description}</span>
                        </td>
                        <td className="px-4 py-3 w-64">
                          <Input
                            value={row.configuredValue}
                            onChange={(e) => updateFieldValue(row.field, e.target.value)}
                            placeholder='"" (blank — Not Applicable)'
                            className="h-8 font-mono text-xs border-emerald-200 bg-emerald-50/40 font-semibold text-emerald-950"
                            aria-label={`Extracted value for ${row.field}`}
                          />
                        </td>
                        <td className="px-5 py-3">
                          <span className="inline-block rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                            {row.docCitation}
                          </span>
                          <p className="mt-1 text-slate-600">{row.extractedClause}</p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </ContentPanel>
          </div>

          {/* =================================================================
              SECTION 2: ONE-TIME CONFIGURATOR DATA
             ================================================================= */}
          <div id="sec-onetime">
            <ContentPanel
              className="border-t-4 border-t-indigo-500"
              title={`2. One-Time Configurator Data (${oneTimeFields.length} API Setup Codes + ${oneTimeRules.length} Product Master Rules)`}
              description={`Configured once when onboarding "${summary.productName}" into TCS BaNCS — never re-keyed per policy.`}
              actions={
                <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-800">
                  <Wrench className="size-3.5 text-indigo-600" />
                  Configure Once at Launch
                </span>
              }
            >
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-5 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                    A. One-Time BaNCS API Reference Codes ({oneTimeFields.length})
                  </h3>
                  <div className="space-y-2">
                    {oneTimeFields.map((row) => (
                      <div
                        key={row.field}
                        className="flex items-center justify-between gap-3 rounded-lg border border-indigo-100 bg-indigo-50/40 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <code className="font-mono text-[12.5px] font-bold text-navy-950">{row.field}</code>
                          <span className="block truncate text-[11px] text-slate-600">{row.masterTableLocation}</span>
                        </div>
                        <Input
                          value={row.configuredValue}
                          onChange={(e) => updateFieldValue(row.field, e.target.value)}
                          className="h-8 w-36 shrink-0 font-mono text-xs font-semibold"
                          aria-label={`One-time value for ${row.field}`}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-7 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                    B. Filing Rules Configured Once in BaNCS Product Master ({oneTimeRules.length})
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {oneTimeRules.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <strong className="text-navy-950">{rule.ruleName}</strong>
                            <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-500 border border-slate-200">
                              {rule.docPage}
                            </span>
                          </div>
                          <p className="mt-1 text-[11.5px] text-slate-600 leading-relaxed">{rule.extractedRule}</p>
                        </div>
                        <p className="mt-2 border-t border-slate-200/80 pt-1.5 text-[11px] font-semibold text-indigo-700">
                          → {rule.bancsTargetModule}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </ContentPanel>
          </div>

          {/* =================================================================
              SECTION 3: UNMAPPED FIELDS — SAMPLE VALUES & SOURCING GUIDANCE
             ================================================================= */}
          <div id="sec-unmapped">
            <ContentPanel
              className="border-t-4 border-t-amber-500"
              title={`3. Unmapped in Document — Sample Values & Sourcing Guidance (${unmappedFields.length} Fields)`}
              description="Policy filing documents do not contain runtime customer, proposal, payment, or quote values. Each unmapped field includes a sample value and guidance on where to source it."
              actions={
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSourceFilter('all')}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors',
                      sourceFilter === 'all'
                        ? 'border-amber-600 bg-amber-500 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100',
                    )}
                  >
                    All ({unmappedFields.length})
                  </button>
                  {activeSourceSystems.map((sys) => (
                    <button
                      key={sys.id}
                      type="button"
                      onClick={() => setSourceFilter(sourceFilter === sys.id ? 'all' : sys.id)}
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors',
                        sourceFilter === sys.id
                          ? 'border-amber-600 bg-amber-500 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100',
                      )}
                    >
                      {sys.shortLabel}
                    </button>
                  ))}
                </div>
              }
              flush
            >
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-5 py-2.5">Unmapped BaNCS Field</th>
                      <th className="px-4 py-2.5">Sample Value (Editable)</th>
                      <th className="px-4 py-2.5">Where to Source</th>
                      <th className="px-5 py-2.5">Sourcing Guidance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUnmappedFields.map((row) => {
                      const sys = row.externalSourceId ? EXTERNAL_SOURCE_SYSTEMS[row.externalSourceId] : null
                      return (
                        <tr key={row.field} className="border-b border-slate-100 hover:bg-amber-50/25 align-top">
                          <td className="px-5 py-3">
                            <code className="font-mono text-[12.5px] font-bold text-navy-950">{row.field}</code>
                            <span className="mt-0.5 block text-[11px] text-slate-400">
                              Spec sample: {row.bancsSpecSample === '' ? '""' : row.bancsSpecSample.slice(0, 28)}
                            </span>
                          </td>
                          <td className="px-4 py-3 w-60">
                            <Input
                              value={row.configuredValue}
                              onChange={(e) => updateFieldValue(row.field, e.target.value)}
                              placeholder='"" (optional / blank)'
                              className="h-8 font-mono text-xs border-amber-200 bg-amber-50/30"
                              aria-label={`Sample value for ${row.field}`}
                            />
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {sys ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-950">
                                <AlertTriangle className="size-3 text-amber-600" />
                                {sys.shortLabel}
                              </span>
                            ) : (
                              <span className="text-slate-500">Runtime Input</span>
                            )}
                          </td>
                          <td className="px-5 py-3 text-slate-700 leading-relaxed">{getUnmappedGuidance(row)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </ContentPanel>
          </div>
        </>
      )}

      {/* =====================================================================
          MODAL: PREVIEW & TEST ASSEMBLED BaNCS v14.2 API PAYLOAD
         ===================================================================== */}
      <Modal
        open={sandboxModalOpen}
        onOpenChange={setSandboxModalOpen}
        title={`Test Assembled BaNCS API Call — ${epSpec.shortTitle}`}
        description={`POST ${epSpec.url}`}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setUseSpecDefaults((v) => !v)}
              className="mr-auto rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              {useSpecDefaults ? 'Payload: Raw BaNCS Spec Sample' : 'Payload: Uploaded Doc + Samples'}
            </button>
            <Button
              variant="outline"
              onClick={() => {
                navigator.clipboard?.writeText(JSON.stringify(liveRequestPayload, null, 2))
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }}
            >
              {copied ? <Check /> : <Copy />}
              {copied ? 'Copied' : 'Copy Request JSON'}
            </Button>
            <Button variant="success" onClick={handleInvokeBancsSandbox} disabled={callingApi}>
              <Play /> {callingApi ? 'Calling BaNCS…' : 'Execute Sandbox Call'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Request JSON</span>
            <pre className="max-h-80 overflow-auto rounded-xl bg-slate-950 p-3.5 font-mono text-[11.5px] leading-relaxed text-emerald-300">
              {JSON.stringify(liveRequestPayload, null, 2)}
            </pre>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">BaNCS v14.2 Response</span>
            <pre className="max-h-80 overflow-auto rounded-xl bg-slate-950 p-3.5 font-mono text-[11.5px] leading-relaxed text-sky-300">
              {apiResponse ? JSON.stringify(apiResponse, null, 2) : '// Click "Execute Sandbox Call" to test'}
            </pre>
          </div>
        </div>
      </Modal>

      {/* Modal: Paste or Inspect Policy Filing Text */}
      <Modal
        open={pasteModalOpen}
        onOpenChange={setPasteModalOpen}
        title="Paste or Inspect Policy Filing Text"
        description="Paste text from any Policy Filing Document and click 'Read with LLM' to populate all 3 BaNCS sections."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setPasteModalOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!pastedText.trim() || scanning}
              onClick={() => {
                setPasteModalOpen(false)
                triggerLlmScan({
                  fileName: pastedDocName.trim() || 'Uploaded_Filing_Document.txt',
                  extractedText: pastedText,
                })
              }}
            >
              <Sparkles /> Read with LLM
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <FormField label="Document Name">
            <Input
              value={pastedDocName}
              onChange={(e) => setPastedDocName(e.target.value)}
              placeholder="e.g. Term_Shield_Policy_Filing.txt"
            />
          </FormField>
          <FormField label="Policy Filing Clauses / OCR Text">
            <Textarea
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="Paste policy schedule, Part A–G definitions, benefits, currency, free-look, grace, and revival clauses here…"
              className="min-h-72 font-mono text-xs leading-relaxed"
            />
          </FormField>
        </div>
      </Modal>

      {/* Modal: LLM Provider Settings */}
      <Modal
        open={llmSettingsOpen}
        onOpenChange={setLlmSettingsOpen}
        title="LLM Document Reader Settings"
        description="Select which LLM reads uploaded policy filing documents."
        size="sm"
        footer={<Button onClick={() => setLlmSettingsOpen(false)}>Done</Button>}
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
                          : 'built-in-parser'
                setAgentConfig((prev) => ({ ...prev, provider: nextProv, model: defaultModel }))
              }}
              options={[
                { value: 'vertex-gemini', label: 'Google Cloud Vertex AI (Gemini)' },
                { value: 'gemini', label: 'Google Gemini API Key' },
                { value: 'openai', label: 'OpenAI (GPT-4o mini)' },
                { value: 'anthropic', label: 'Anthropic (Claude Haiku)' },
                { value: 'builtin', label: 'Built-in Filing Reader (Offline)' },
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
        </div>
      </Modal>
    </div>
  )
}
