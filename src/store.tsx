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
import { cn, uid } from '@/lib/utils'

interface Toast {
  id: string
  tone: 'success' | 'error' | 'info'
  message: string
}

interface Store {
  products: Product[]
  active: Product | null
  isNew: boolean
  docs: WorkflowDoc[]
  setDocs: React.Dispatch<React.SetStateAction<WorkflowDoc[]>>
  processed: boolean
  reached: number
  markReached: (step: number) => void
  config: ProductConfig
  updateConfig: <K extends keyof ProductConfig>(key: K, value: ProductConfig[K]) => void
  validation: ValidationField[]
  setValidation: React.Dispatch<React.SetStateAction<ValidationField[]>>
  startNewProduct: () => void
  openProduct: (product: Product) => void
  completeProcessing: () => void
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

const DRAFT: Product = { ...NEW_PRODUCT, id: 'new', name: 'New Product', uin: '—' }

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [products, setProducts] = React.useState<Product[]>(PRODUCTS)
  const [active, setActive] = React.useState<Product | null>(null)
  const [isNew, setIsNew] = React.useState(false)
  const [docs, setDocs] = React.useState<WorkflowDoc[]>([])
  const [processed, setProcessed] = React.useState(false)
  const [reached, setReached] = React.useState(0)
  const [config, setConfig] = React.useState<ProductConfig>(() => createConfig(NEW_PRODUCT))
  const [validation, setValidation] = React.useState<ValidationField[]>(() => createValidation(NEW_PRODUCT))
  const [toasts, setToasts] = React.useState<Toast[]>([])

  const notify = React.useCallback((tone: Toast['tone'], message: string) => {
    const id = uid('toast')
    setToasts((t) => [...t, { id, tone, message }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500)
  }, [])

  const markReached = React.useCallback((step: number) => setReached((r) => Math.max(r, step)), [])

  const startNewProduct = React.useCallback(() => {
    setActive(DRAFT)
    setIsNew(true)
    setDocs([])
    setProcessed(false)
    setReached(0)
    setConfig(createConfig(NEW_PRODUCT))
    setValidation(createValidation(NEW_PRODUCT))
  }, [])

  const openProduct = React.useCallback((product: Product) => {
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
  }, [])

  const completeProcessing = React.useCallback(() => {
    const product: Product = { ...NEW_PRODUCT, updated: today() }
    setProcessed(true)
    setActive(product)
    setProducts((list) => (list.some((p) => p.id === product.id) ? list : [product, ...list]))
    setReached((r) => Math.max(r, 2))
  }, [])

  const setProductStatus = React.useCallback((status: ProductStatus) => {
    setActive((a) => {
      if (!a) return a
      const next = { ...a, status, updated: today() }
      setProducts((list) => list.map((p) => (p.id === a.id ? next : p)))
      return next
    })
    if (status === 'Approved') setReached(5)
  }, [])

  const updateConfig = React.useCallback(<K extends keyof ProductConfig>(key: K, value: ProductConfig[K]) => {
    setConfig((c) => ({ ...c, [key]: value }))
    if (key === 'basic') {
      const b = value as ProductConfig['basic']
      setActive((a) => {
        if (!a) return a
        const next = { ...a, name: b.name, insurer: b.insurer, uin: b.uin, type: b.type as Product['type'], lob: b.lob as Product['lob'] }
        setProducts((list) => list.map((p) => (p.id === a.id ? next : p)))
        return next
      })
    }
  }, [])

  const value: Store = {
    products, active, isNew, docs, setDocs, processed, reached, markReached, config, updateConfig,
    validation, setValidation, startNewProduct, openProduct, completeProcessing, setProductStatus, notify,
  }

  return (
    <StoreContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 top-[68px] z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              'animate-fade-in pointer-events-auto flex items-start gap-2.5 rounded-lg border bg-white px-3.5 py-3 text-[13px] shadow-lg',
              t.tone === 'success' && 'border-emerald-200',
              t.tone === 'error' && 'border-red-200',
              t.tone === 'info' && 'border-blue-200',
            )}
          >
            {t.tone === 'success' && <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />}
            {t.tone === 'error' && <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-600" />}
            {t.tone === 'info' && <Info className="mt-0.5 size-4 shrink-0 text-blue-600" />}
            <p className="flex-1 text-slate-800">{t.message}</p>
            <button
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-slate-400 hover:text-slate-700"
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
