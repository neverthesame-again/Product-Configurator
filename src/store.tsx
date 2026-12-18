import * as React from 'react'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import {
  NEW_PRODUCT,
  PRODUCTS,
  createConfig,
  createValidation,
  type Product,
  type ProductConfig,
  type ProductStatus,
  type ValidationField,
  type WorkflowDoc,
} from '@/data/mock'
import { getFlagshipDocs } from '@/data/flagshipProducts'
import { premiumScriptApi } from '@/api/premiumScriptApi'
import { productRegistryApi, type PersistedProductRecord } from '@/api/productRegistryApi'
import { clearDocumentFiles, getDocumentFile } from '@/agents/documentFileRegistry'
import type { AgentLogEntry, AgentProfile, AgentRunState, AgentStepId, AgentStepState } from '@/agents/onboardingTypes'
import {
  buildConfigFromProfile,
  buildValidationFromProfile,
  createInitialAgentRun,
  createInitialSteps,
  inferRatingBasis,
  isInvalidProductName,
  runProductOnboardingAgent,
} from '@/agents/productOnboardingAgent'
import { generateHaikuPremiumGroovyScript, generatePremiumGroovyScript } from '@/agents/premiumScriptGenerator'
import { cn, uid } from '@/lib/utils'

export const REGISTERED_PRODUCTS_STORAGE_KEY = 'covernova_registered_products_v1'
const STORAGE_KEY = REGISTERED_PRODUCTS_STORAGE_KEY

export interface NewProductDraftMeta {
  name: string
  insurer: string
  uin: string
  type: Product['type'] | ''
  lob: Product['lob'] | ''
}

interface PersistedState {
  customRecords: Record<string, PersistedProductRecord>
  overrides: Record<string, Partial<Product>>
  pendingSyncIds?: string[]
}

function loadPersistedState(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { customRecords: {}, overrides: {}, pendingSyncIds: [] }
    const parsed = JSON.parse(raw) as Partial<PersistedState>
    return {
      customRecords: parsed.customRecords && typeof parsed.customRecords === 'object' ? parsed.customRecords : {},
      overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
      pendingSyncIds: Array.isArray(parsed.pendingSyncIds) ? parsed.pendingSyncIds : [],
    }
  } catch {
    return { customRecords: {}, overrides: {}, pendingSyncIds: [] }
  }
}

function savePersistedState(state: PersistedState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    /* ignore storage quota errors */
  }
}

/**
 * Last-resort offline fallback metadata from document filenames (used ONLY if the
 * document cannot be read by the Product Onboarding Agent). Never returns a raw
 * filename, UIN code, or fiscal-year string as a product name.
 */
export function inferProductMetaFromDocs(docs: WorkflowDoc[]): {
  name: string
  insurer: string
  uin: string
  type: Product['type']
  lob: Product['lob']
} {
  const names = docs.map((d) => d.name)
  const primary = names[0] ?? 'Custom Insurance Plan'
  const joined = names.join(' ')

  // Detect IRDAI UIN pattern even when adjacent to underscores (e.g. 130N104V01_2021-22.pdf)
  const uinMatch = joined.match(/(?<![A-Z0-9])(\d{3}[NL]\d{3}V\d{2})(?![A-Z0-9])/i)
  const uin = uinMatch ? uinMatch[1].toUpperCase() : `CN-${Math.floor(100 + Math.random() * 900)}N${Math.floor(10 + Math.random() * 90)}V01`

  // Detect insurer from common Indian insurer keywords
  const lower = joined.toLowerCase()
  let insurer = 'CoverNova Partner Insurer'
  if (lower.includes('lic')) insurer = 'Life Insurance Corporation of India'
  else if (lower.includes('aviva')) insurer = 'Aviva Life Insurance Company India Ltd.'
  else if (lower.includes('bharti') || lower.includes('axa')) insurer = 'Bharti AXA Life Insurance Company Limited'
  else if (lower.includes('hdfc')) insurer = 'HDFC Life Insurance Co. Ltd.'
  else if (lower.includes('icici')) insurer = 'ICICI Prudential Life Insurance'
  else if (lower.includes('sbi')) insurer = 'SBI Life Insurance Co. Ltd.'
  else if (lower.includes('max') || lower.includes('axis')) insurer = 'Axis Max Life Insurance Ltd.'
  else if (lower.includes('tata')) insurer = 'Tata AIA Life Insurance Co. Ltd.'
  else if (lower.includes('bajaj')) insurer = 'Bajaj Allianz Life Insurance'
  else if (lower.includes('kotak')) insurer = 'Kotak Mahindra Life Insurance'

  // Infer product type
  let type: Product['type'] = 'Protection'
  if (/health|arogya|medi|hosp|surg|care|mediclaim/i.test(joined)) type = 'Health'
  else if (/pension|annuity|retire/i.test(joined)) type = 'Retirement'
  else if (/saving|jyoti|dhan|endow|wealth|ulip|income|money.?back|guaranteed|sampatti/i.test(joined)) type = 'Savings'

  const lob: Product['lob'] = /\bgroup\b/i.test(joined) ? 'Group' : 'Individual'

  // Strip extension, document noise, UIN codes, and fiscal years — then validate via guardrail
  let cleanName = primary
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/sample\s*policy\s*document/gi, '')
    .replace(/policy\s*document/gi, '')
    .replace(/product\s*filing/gi, '')
    .replace(/proposal\s*form/gi, '')
    .replace(/claims?\s*(manual|document)/gi, '')
    .replace(/with\s*logo/gi, '')
    .replace(/\bpd\b/gi, '')
    .replace(/uin\s*\d{3}[nl]\d{3}v\d{2}/gi, '')
    .replace(/(?<![A-Z0-9])\d{3}[nl]\d{3}v\d{2}(?![A-Z0-9])/gi, '')
    .replace(/(?<![A-Z0-9])20\d{2}\s*\d{2,4}(?![A-Z0-9])/g, '')
    .replace(/\(\d+\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (isInvalidProductName(cleanName, names)) {
    cleanName =
      insurer !== 'CoverNova Partner Insurer'
        ? `${insurer.split(/\s+/).slice(0, 2).join(' ')} ${type} Plan`
        : `Unidentified ${type} Plan (Review Required)`
  }

  return { name: cleanName, insurer, uin, type, lob }
}

interface Toast {
  id: string
  tone: 'success' | 'error' | 'info'
  message: string
}

interface Store {
  products: Product[]
  customRecords: Record<string, PersistedProductRecord>
  active: Product | null
  isNew: boolean
  draftMeta: NewProductDraftMeta
  setDraftMeta: React.Dispatch<React.SetStateAction<NewProductDraftMeta>>
  draftMetaEditedFields: Array<keyof NewProductDraftMeta>
  setDraftMetaEditedFields: React.Dispatch<React.SetStateAction<Array<keyof NewProductDraftMeta>>>
  docs: WorkflowDoc[]
  setDocs: React.Dispatch<React.SetStateAction<WorkflowDoc[]>>
  processed: boolean
  reached: number
  markReached: (step: number) => void
  config: ProductConfig
  updateConfig: <K extends keyof ProductConfig>(key: K, value: ProductConfig[K]) => void
  validation: ValidationField[]
  setValidation: React.Dispatch<React.SetStateAction<ValidationField[]>>
  agentRun: AgentRunState
  runOnboardingAgent: () => Promise<void>
  resetAgentRun: () => void
  startNewProduct: () => void
  openProduct: (product: Product) => void
  completeProcessing: (profile?: AgentProfile) => Promise<{ product: Product; dbSaved: boolean }>
  deleteCustomProduct: (productId: string) => void
  setProductStatus: (status: ProductStatus) => void
  notify: (tone: Toast['tone'], message: string) => void
}

const StoreContext = React.createContext<Store | null>(null)

export function useStore() {
  const ctx = React.useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used inside StoreProvider')
  return ctx
}

const today = () => new Date().toISOString().slice(0, 10)

const EMPTY_DRAFT_META: NewProductDraftMeta = {
  name: '',
  insurer: '',
  uin: '',
  type: '',
  lob: '',
}

const DRAFT: Product = { ...NEW_PRODUCT, id: 'new', name: 'New Product', uin: '—' }

function buildCompletedRunFromProfile(product: Product, profile: AgentProfile): AgentRunState {
  const steps: AgentStepState[] = createInitialSteps().map((s) => {
    switch (s.id) {
      case 'ingest':
        return { ...s, status: 'done', detail: `Analysed ${profile.documents.length} document(s).`, metric: `${profile.documents.length} doc${profile.documents.length === 1 ? '' : 's'}` }
      case 'profile':
        return { ...s, status: 'done', detail: `Identified "${profile.name}" (${profile.type} · ${profile.uin}).`, metric: `${Math.round(profile.confidence * 100)}% conf` }
      case 'structure':
        return { ...s, status: 'done', detail: `${profile.benefits.length} benefits, ${profile.riders.length} riders, ${profile.terms.length} terms, ${profile.calcRules.length} formulas.`, metric: `${profile.benefits.length}B · ${profile.riders.length}R` }
      case 'validate':
        return { ...s, status: profile.warnings.length ? 'warning' : 'done', detail: profile.warnings.length ? `${profile.warnings.length} review note(s).` : 'Validated.', metric: profile.uin }
      case 'rating':
        return { ...s, status: profile.samplePremium ? 'done' : 'warning', detail: `BaNCS rating basis ${profile.ratingBasis}.`, metric: profile.samplePremium ? `₹${profile.samplePremium.annualPremiumWithGst.toLocaleString('en-IN')}/yr` : profile.ratingBasis }
      case 'recommend':
        return { ...s, status: 'done', detail: `Indexed for Advisor (${profile.advisor.goals.join(' & ')}) & Illustrations.`, metric: 'Active' }
      case 'publish':
        return { ...s, status: 'done', detail: 'Published to Explore Plans & local SQL database.', metric: 'Saved' }
    }
  })
  return {
    status: 'done',
    steps,
    log: [],
    preview: profile,
    profile,
    productId: product.id,
    startedAt: Date.now() - profile.elapsedMs,
    finishedAt: Date.now(),
    error: null,
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [persisted, setPersisted] = React.useState<PersistedState>(() => loadPersistedState())
  const [active, setActive] = React.useState<Product | null>(null)
  const [isNew, setIsNew] = React.useState(false)
  const [draftMeta, setDraftMeta] = React.useState<NewProductDraftMeta>(EMPTY_DRAFT_META)
  const [draftMetaEditedFields, setDraftMetaEditedFields] = React.useState<Array<keyof NewProductDraftMeta>>([])
  const [docs, setDocs] = React.useState<WorkflowDoc[]>([])
  const [processed, setProcessed] = React.useState(false)
  const [reached, setReached] = React.useState(0)
  const [config, setConfig] = React.useState<ProductConfig>(() => createConfig(NEW_PRODUCT))
  const [validation, setValidation] = React.useState<ValidationField[]>(() => createValidation(NEW_PRODUCT))
  const [agentRun, setAgentRun] = React.useState<AgentRunState>(() => createInitialAgentRun())
  const [toasts, setToasts] = React.useState<Toast[]>([])
  const agentRunningRef = React.useRef(false)

  // Persist local cache whenever customRecords or overrides update
  React.useEffect(() => {
    savePersistedState(persisted)
  }, [persisted])

  // Hydrate registered custom products from the local SQL database on startup.
  // When the SQL DB is online it is the source of truth: products deleted from the DB
  // are removed from localStorage instead of being re-uploaded back into the DB.
  React.useEffect(() => {
    let cancelled = false
    productRegistryApi
      .list()
      .then((records) => {
        if (cancelled) return
        setPersisted((prev) => {
          const fromDb: Record<string, PersistedProductRecord> = {}
          for (const rec of records) {
            if (rec?.product?.id) {
              fromDb[rec.product.id] = rec
            }
          }
          const pending = new Set(prev.pendingSyncIds ?? [])
          const syncedIds: string[] = []
          // Only sync records that were explicitly queued while the SQL DB was offline
          for (const id of pending) {
            const localRec = prev.customRecords[id]
            if (localRec && !fromDb[id]) {
              fromDb[id] = localRec
              void productRegistryApi
                .save(localRec)
                .then(() => {
                  setPersisted((cur) => ({
                    ...cur,
                    pendingSyncIds: (cur.pendingSyncIds ?? []).filter((x) => x !== id),
                  }))
                })
                .catch(() => {})
            } else {
              syncedIds.push(id)
            }
          }
          return {
            ...prev,
            customRecords: fromDb,
            pendingSyncIds: (prev.pendingSyncIds ?? []).filter((id) => !syncedIds.includes(id) && Boolean(fromDb[id])),
          }
        })
      })
      .catch(() => {
        /* Local SQL DB temporarily unreachable; localStorage cache remains active */
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Merged list: all newly registered persisted products + built-in products (with any status/field edits)
  const products = React.useMemo<Product[]>(() => {
    const customList = Object.values(persisted.customRecords)
      .map((r) => r.product)
      .sort((a, b) => b.updated.localeCompare(a.updated))
    const baseList = PRODUCTS.map((p) => (persisted.overrides[p.id] ? { ...p, ...persisted.overrides[p.id] } : p))
    return [...customList, ...baseList]
  }, [persisted])

  const notify = React.useCallback((tone: Toast['tone'], message: string) => {
    const id = uid('toast')
    setToasts((t) => [...t, { id, tone, message }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500)
  }, [])

  const markReached = React.useCallback((step: number) => setReached((r) => Math.max(r, step)), [])

  const resetAgentRun = React.useCallback(() => {
    agentRunningRef.current = false
    setAgentRun(createInitialAgentRun())
  }, [])

  const startNewProduct = React.useCallback(() => {
    clearDocumentFiles()
    agentRunningRef.current = false
    setActive(DRAFT)
    setIsNew(true)
    setDraftMeta(EMPTY_DRAFT_META)
    setDraftMetaEditedFields([])
    setDocs([])
    setProcessed(false)
    setReached(0)
    setConfig(createConfig(NEW_PRODUCT))
    setValidation(createValidation(NEW_PRODUCT))
    setAgentRun(createInitialAgentRun())
  }, [])

  const openProduct = React.useCallback(
    (product: Product) => {
      const customRec = persisted.customRecords[product.id]
      if (customRec) {
        const done = customRec.product.status === 'Approved' || customRec.product.status === 'Active'
        setActive(customRec.product)
        setIsNew(false)
        setDocs(customRec.docs)
        setProcessed(true)
        setReached(done ? 5 : 4)
        setConfig(customRec.config)
        setValidation(customRec.validation)
        setAgentRun(
          customRec.agentProfile
            ? buildCompletedRunFromProfile(customRec.product, customRec.agentProfile)
            : createInitialAgentRun(),
        )
        return
      }

      const done = product.status === 'Approved' || product.status === 'Active'
      const slug = product.name.replace(/\s+/g, '_')
      const flagshipDocs = getFlagshipDocs(product)
      setActive(product)
      setIsNew(false)
      setDocs(
        flagshipDocs ?? [
          { id: uid('doc'), name: `${slug}_File_and_Use.pdf`, category: 'Product Filing Document', size: 4_610_000, status: 'Uploaded', progress: 100 },
          { id: uid('doc'), name: `${slug}_Proposal_Form.pdf`, category: 'Proposal Form', size: 1_180_000, status: 'Uploaded', progress: 100 },
          { id: uid('doc'), name: `${slug}_Claims_Manual.docx`, category: 'Claim Document', size: 790_000, status: 'Uploaded', progress: 100 },
        ],
      )
      setProcessed(true)
      setReached(done ? 5 : 4)
      setConfig(createConfig(product))
      setValidation(createValidation(product, done))
      setAgentRun(createInitialAgentRun())
    },
    [persisted.customRecords],
  )

  const completeProcessing = React.useCallback(
    async (profile?: AgentProfile): Promise<{ product: Product; dbSaved: boolean }> => {
      const uploadedDocs = docs.filter((d) => d.status === 'Uploaded')
      const inferred = inferProductMetaFromDocs(uploadedDocs)
      const edited = new Set(draftMetaEditedFields)

      const name = profile
        ? (edited.has('name') && draftMeta.name.trim() ? draftMeta.name.trim() : profile.name)
        : (edited.has('name') && draftMeta.name.trim() ? draftMeta.name.trim() : inferred.name)
      const insurer = profile
        ? (edited.has('insurer') && draftMeta.insurer.trim() ? draftMeta.insurer.trim() : profile.insurer)
        : (edited.has('insurer') && draftMeta.insurer.trim() ? draftMeta.insurer.trim() : inferred.insurer)
      const uin = profile
        ? (edited.has('uin') && draftMeta.uin.trim() ? draftMeta.uin.trim().toUpperCase() : profile.uin)
        : (edited.has('uin') && draftMeta.uin.trim() ? draftMeta.uin.trim().toUpperCase() : inferred.uin)
      const type: Product['type'] = profile
        ? (edited.has('type') && draftMeta.type ? draftMeta.type : profile.type)
        : (edited.has('type') && draftMeta.type ? draftMeta.type : inferred.type)
      const lob: Product['lob'] = profile
        ? (edited.has('lob') && draftMeta.lob ? draftMeta.lob : profile.lob)
        : (edited.has('lob') && draftMeta.lob ? draftMeta.lob : inferred.lob)

      const slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 36)
      const newId = `custom-${slug || 'product'}-${Date.now().toString(36)}`

      const product: Product = {
        id: newId,
        name,
        insurer,
        uin,
        type,
        lob,
        updated: today(),
        status: 'Active',
        featured: true,
        custom: true,
        sourceFiles: uploadedDocs.map((d) => d.name),
      }

      const generatedConfig = profile
        ? buildConfigFromProfile(product, profile, uploadedDocs)
        : createConfig(product)
      const generatedValidation = profile
        ? buildValidationFromProfile(product, profile, uploadedDocs)
        : createValidation(product, false)

      setProcessed(true)
      setIsNew(false)
      setActive(product)
      setConfig(generatedConfig)
      setValidation(generatedValidation)
      setReached((r) => Math.max(r, 2))

      const record: PersistedProductRecord = {
        product,
        docs: uploadedDocs,
        config: generatedConfig,
        validation: generatedValidation,
        agentProfile: profile ?? null,
      }

      setPersisted((prev) => ({
        ...prev,
        customRecords: {
          ...prev.customRecords,
          [product.id]: record,
        },
      }))

      let dbSaved = false
      try {
        await productRegistryApi.save(record)
        dbSaved = true
        notify(
          'success',
          `Onboarded "${product.name}" (${uploadedDocs.length} ${uploadedDocs.length === 1 ? 'doc' : 'docs'}) and saved to local SQL database.`,
        )
      } catch {
        setPersisted((prev) => ({
          ...prev,
          pendingSyncIds: Array.from(new Set([...(prev.pendingSyncIds ?? []), product.id])),
        }))
        notify(
          'info',
          `Onboarded "${product.name}" in browser storage (local SQL DB offline — will sync automatically when online).`,
        )
      }

      const draftInput = {
        code: product.id,
        name: product.name,
        uin: product.uin,
        insurer: product.insurer,
        type: product.type,
        ratingBasis: profile?.ratingBasis ?? inferRatingBasis(product.type, product.insurer, ['REGULAR']),
        eligibility: profile?.eligibility ?? {
          entryAgeMin: 18,
          entryAgeMax: 60,
          maturityAgeMin: 28,
          maturityAgeMax: 75,
          policyTermMin: 10,
          policyTermMax: 25,
          sumAssuredMin: 500_000,
          sumAssuredMax: null,
          premiumModes: ['YEARLY', 'HALF_YEARLY', 'MONTHLY'],
          pptOptions: ['REGULAR', 'LIMITED_10', 'LIMITED_15'],
          minInstalmentPremium: null,
        },
      }
      const scriptToSave = profile?.premiumScript?.trim() || generatePremiumGroovyScript(draftInput)
      const haikuScriptToSave =
        profile?.haikuPremiumScript?.trim() || generateHaikuPremiumGroovyScript(draftInput, scriptToSave)

      try {
        await premiumScriptApi.save(record, scriptToSave, haikuScriptToSave)
        notify(
          'success',
          `Created premium calculation script in calculation-service/premium-scripts/${product.id}/ — inspect & verify under Calculation Rules.`,
        )
      } catch (err) {
        notify(
          'info',
          `Premium script needs a fix under Calculation Rules: ${err instanceof Error ? err.message : 'not saved'}`,
        )
      }

      return { product, dbSaved }
    },
    [docs, draftMeta, draftMetaEditedFields, notify],
  )

  const runOnboardingAgent = React.useCallback(async () => {
    const uploadedDocs = docs.filter((d) => d.status === 'Uploaded')
    if (uploadedDocs.length === 0 || agentRunningRef.current) return
    agentRunningRef.current = true

    const startedAt = Date.now()
    setAgentRun({
      status: 'running',
      steps: createInitialSteps(),
      log: [],
      preview: {},
      profile: null,
      productId: null,
      startedAt,
      finishedAt: null,
      error: null,
    })

    const updateStep = (id: AgentStepId, patch: Partial<AgentStepState>) => {
      setAgentRun((prev) => ({
        ...prev,
        steps: prev.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }))
    }

    const pushLog = (step: AgentStepId, tone: AgentLogEntry['tone'], message: string) => {
      setAgentRun((prev) => ({
        ...prev,
        log: [...prev.log, { id: uid('log'), ts: Date.now(), step, tone, message }],
      }))
    }

    const mergePreview = (patch: Partial<AgentProfile>) => {
      setAgentRun((prev) => ({
        ...prev,
        preview: { ...prev.preview, ...patch },
      }))
    }

    try {
      const profile = await runProductOnboardingAgent({
        docs: uploadedDocs,
        getFile: getDocumentFile,
        hints: draftMeta,
        editedFields: draftMetaEditedFields,
        fallbackMeta: inferProductMetaFromDocs(uploadedDocs),
        onStep: updateStep,
        onLog: pushLog,
        onPreview: mergePreview,
      })

      updateStep('publish', {
        status: 'running',
        startedAt: Date.now(),
        detail: 'Publishing product to Explore Plans, Buyer Advisor & local SQL database…',
      })
      const { product, dbSaved } = await completeProcessing(profile)
      updateStep('publish', {
        status: dbSaved ? 'done' : 'warning',
        finishedAt: Date.now(),
        detail: dbSaved
          ? `Published "${product.name}" to local SQL database and live catalogue.`
          : `Published "${product.name}" to browser storage (local SQL DB offline).`,
        metric: dbSaved ? 'SQL DB Saved' : 'Local Cache',
      })
      pushLog(
        'publish',
        dbSaved ? 'success' : 'warning',
        dbSaved
          ? `Saved "${product.name}" (${product.id}) to local SQL database.`
          : `Saved "${product.name}" (${product.id}) locally; SQL DB unreachable.`,
      )

      setAgentRun((prev) => ({
        ...prev,
        status: 'done',
        profile,
        preview: profile,
        productId: product.id,
        finishedAt: Date.now(),
        error: null,
      }))
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Product Onboarding Agent failed unexpectedly.'
      pushLog('publish', 'error', message)
      setAgentRun((prev) => ({
        ...prev,
        status: 'error',
        finishedAt: Date.now(),
        error: message,
      }))
      notify('error', message)
    } finally {
      agentRunningRef.current = false
    }
  }, [completeProcessing, docs, draftMeta, draftMetaEditedFields, notify])

  const deleteCustomProduct = React.useCallback(
    (productId: string) => {
      setPersisted((prev) => {
        if (!prev.customRecords[productId]) return prev
        const nextCustom = { ...prev.customRecords }
        delete nextCustom[productId]
        return {
          ...prev,
          customRecords: nextCustom,
          pendingSyncIds: (prev.pendingSyncIds ?? []).filter((id) => id !== productId),
        }
      })
      setActive((a) => (a?.id === productId ? null : a))
      void productRegistryApi.remove(productId).catch(() => {})
      notify('info', 'Removed custom product from local database.')
    },
    [notify],
  )

  const setProductStatus = React.useCallback((status: ProductStatus) => {
    setActive((a) => {
      if (!a) return a
      const next = { ...a, status, updated: today() }
      setPersisted((prev) => {
        if (prev.customRecords[a.id]) {
          const updatedRecord: PersistedProductRecord = { ...prev.customRecords[a.id], product: next }
          void productRegistryApi.update(a.id, updatedRecord).catch(() => {})
          return {
            ...prev,
            customRecords: {
              ...prev.customRecords,
              [a.id]: updatedRecord,
            },
          }
        }
        return {
          ...prev,
          overrides: {
            ...prev.overrides,
            [a.id]: { ...(prev.overrides[a.id] ?? {}), status, updated: next.updated },
          },
        }
      })
      return next
    })
    if (status === 'Approved') setReached(5)
  }, [])

  const updateConfig = React.useCallback(<K extends keyof ProductConfig>(key: K, value: ProductConfig[K]) => {
    setConfig((prevConfig) => {
      const nextConfig = { ...prevConfig, [key]: value }
      setActive((a) => {
        if (!a) return a
        let nextProduct = a
        if (key === 'basic') {
          const b = value as ProductConfig['basic']
          nextProduct = {
            ...a,
            name: b.name,
            insurer: b.insurer,
            uin: b.uin,
            type: b.type as Product['type'],
            lob: b.lob as Product['lob'],
            updated: today(),
          }
        }
        setPersisted((prev) => {
          if (prev.customRecords[a.id]) {
            const updatedRecord: PersistedProductRecord = {
              ...prev.customRecords[a.id],
              product: nextProduct,
              config: nextConfig,
            }
            void productRegistryApi.update(a.id, updatedRecord).catch(() => {})
            return {
              ...prev,
              customRecords: {
                ...prev.customRecords,
                [a.id]: updatedRecord,
              },
            }
          }
          if (key === 'basic') {
            return {
              ...prev,
              overrides: {
                ...prev.overrides,
                [a.id]: {
                  ...(prev.overrides[a.id] ?? {}),
                  name: nextProduct.name,
                  insurer: nextProduct.insurer,
                  uin: nextProduct.uin,
                  type: nextProduct.type,
                  lob: nextProduct.lob,
                  updated: nextProduct.updated,
                },
              },
            }
          }
          return prev
        })
        return nextProduct
      })
      return nextConfig
    })
  }, [])

  const value: Store = {
    products,
    customRecords: persisted.customRecords,
    active,
    isNew,
    draftMeta,
    setDraftMeta,
    draftMetaEditedFields,
    setDraftMetaEditedFields,
    docs,
    setDocs,
    processed,
    reached,
    markReached,
    config,
    updateConfig,
    validation,
    setValidation,
    agentRun,
    runOnboardingAgent,
    resetAgentRun,
    startNewProduct,
    openProduct,
    completeProcessing,
    deleteCustomProduct,
    setProductStatus,
    notify,
  }

  return (
    <StoreContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 top-[68px] z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={cn(
              'animate-fade-in pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-white px-3.5 py-3 text-xs shadow-lg',
              t.tone === 'success' && 'border-emerald-200',
              t.tone === 'error' && 'border-red-200',
              t.tone === 'info' && 'border-sky-200',
            )}
          >
            {t.tone === 'success' && <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />}
            {t.tone === 'error' && <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden />}
            {t.tone === 'info' && <Info className="mt-0.5 size-4 shrink-0 text-sky-600" aria-hidden />}
            <p className="flex-1 text-slate-800">{t.message}</p>
            <button
              type="button"
              aria-label="Dismiss notification"
              className="rounded-lg p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              onClick={() => setToasts((list) => list.filter((x) => x.id !== t.id))}
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
    </StoreContext.Provider>
  )
}
