import { Notice } from '@/components/page'
import type { ProductOption } from '@/types/illustration'
import { ProductCard } from './ProductCard'

interface Props {
  products: ProductOption[]
  selectedCode: string | null
  confidence: number | null
  reason: string | null
  onSelect: (code: string) => void
  onWhy: () => void
}

export function ProductGrid({ products, selectedCode, confidence, reason, onSelect, onWhy }: Props) {
  const anyEligible = products.some((p) => p.eligible)
  return (
    <div className="space-y-4">
      {!anyEligible && (
        <Notice tone="warning" title="No product is available for this applicant">
          Every product in the catalog has an entry age that excludes this applicant, so an illustration cannot be generated.
        </Notice>
      )}
      <div role="radiogroup" aria-label="Products" className="grid grid-cols-1 gap-x-4 gap-y-5 pt-2 lg:grid-cols-2">
        {products.map((p) => (
          <ProductCard
            key={p.code}
            product={p}
            selected={p.code === selectedCode}
            confidence={confidence}
            reason={reason}
            onSelect={onSelect}
            onWhy={onWhy}
          />
        ))}
      </div>
    </div>
  )
}
