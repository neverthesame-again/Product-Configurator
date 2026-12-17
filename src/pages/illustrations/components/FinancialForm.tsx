import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/form'
import { FormField, Notice } from '@/components/page'
import { cn } from '@/lib/utils'
import type { IncomeBand, ProductOption, SuggestResult } from '@/types/illustration'
import type { FinErrors, FinancialsState } from '../state'
import { amountInWords, digitsOnly, formatINR, groupIndian, modeLabel, pptLabel } from '../format'

interface Props {
  product: ProductOption
  fin: FinancialsState
  errors: FinErrors
  showErrors: boolean
  suggestion: SuggestResult | null
  incomeBands: IncomeBand[]
  onChange: (patch: Partial<FinancialsState>) => void
  onApplySuggested: () => void
  /** A product the Recommender Agent now ranks first (only set once income is known). */
  rerankProduct: ProductOption | null
  onSwitchProduct: (code: string) => void
}

function RupeeInput({ id, value, onChange, placeholder, invalid, describedBy }: {
  id: string
  value: string
  onChange: (digits: string) => void
  placeholder?: string
  invalid?: boolean
  describedBy?: string
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500" aria-hidden>₹</span>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        value={groupIndian(value)}
        onChange={(e) => onChange(digitsOnly(e.target.value).slice(0, 12))}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className="pl-7 tabular-nums"
      />
    </div>
  )
}

const err = (show: boolean, e?: string) => (show && e ? <span className="text-red-700">{e}</span> : null)

export function FinancialForm({
  product, fin, errors, showErrors, suggestion, incomeBands, onChange, onApplySuggested, rerankProduct, onSwitchProduct,
}: Props) {
  const band = incomeBands.find((b) => b.code === fin.incomeBand)
  const sa = Number(fin.sumAssured)
  const cap = suggestion?.hlv.max_hlv
  const overCap = cap !== undefined && sa > cap
  const saRange = product.sum_assured
  const saHint =
    saRange.max === null ? `Minimum ${formatINR(saRange.min)}` : `${formatINR(saRange.min)} – ${formatINR(saRange.max)}`

  return (
    <div className="space-y-4">
      {rerankProduct && (
        <Notice
          tone="info"
          title={`With this income, the Recommender Agent now ranks ${rerankProduct.name} first`}
          action={<Button size="sm" variant="outline" onClick={() => onSwitchProduct(rerankProduct.code)}>Switch product</Button>}
        >
          {rerankProduct.score_breakdown.filter((b) => b.points > 0).slice(0, 2).map((b) => b.detail).join('; ')}
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
        <FormField
          label="Annual salary range (INR)"
          htmlFor="income"
          required
          hint={
            err(showErrors, errors.incomeBand) ??
            (band
              ? `Underwriting assesses ${formatINR(band.assessed_income)} a year for this range.`
              : 'Gross annual income, for example ₹5,00,000 – ₹10,00,000')
          }
        >
          <Select
            id="income"
            value={fin.incomeBand}
            onValueChange={(incomeBand) => onChange({ incomeBand })}
            placeholder={incomeBands.length ? 'Select salary range' : 'Loading ranges…'}
            options={incomeBands.map((b) => ({ value: b.code, label: b.label }))}
            aria-label="Annual salary range"
          />
        </FormField>

        <FormField label="Smoker / tobacco user" required hint={err(showErrors, errors.smoker) ?? 'Used for the smoker rate where the product has one'}>
          <div role="radiogroup" aria-label="Smoker status" className="flex gap-2">
            {[{ v: true, l: 'Yes' }, { v: false, l: 'No' }].map((o) => (
              <button
                key={o.l}
                type="button"
                role="radio"
                aria-checked={fin.smoker === o.v}
                onClick={() => onChange({ smoker: o.v })}
                className={cn(
                  'h-9 min-w-20 rounded-lg border px-4 text-sm font-medium transition-colors',
                  fin.smoker === o.v ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
                )}
              >
                {o.l}
              </button>
            ))}
          </div>
        </FormField>

        <FormField
          label="Requested sum assured (INR)"
          htmlFor="sa"
          required
          hint={
            err(showErrors, errors.sumAssured) ?? (
              <>
                {sa > 0 && <span className="mr-1 font-medium text-slate-700">{amountInWords(sa)}.</span>}
                Allowed {saHint}.
              </>
            )
          }
        >
          <RupeeInput id="sa" value={fin.sumAssured} onChange={(sumAssured) => onChange({ sumAssured })} invalid={showErrors && !!errors.sumAssured} />
        </FormField>

        <FormField label="Agent-suggested sum assured" hint={cap !== undefined ? `HLV cap ${formatINR(cap)} (income × ${suggestion!.hlv.multiplier})` : 'Enter the annual salary to get a suggestion'}>
          <div className="flex h-9 items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 text-sm">
            <span className="tabular-nums text-slate-800">{suggestion ? formatINR(suggestion.suggested_sum_assured) : '—'}</span>
            <Button size="sm" variant="ghost" disabled={!suggestion || fin.sumAssured === String(suggestion.suggested_sum_assured)} onClick={onApplySuggested}>
              Use suggested
            </Button>
          </div>
        </FormField>

        <FormField
          label="Policy term (years)"
          htmlFor="term"
          required
          hint={err(showErrors, errors.policyTerm) ?? (product.term_range ? `Between ${product.term_range.min} and ${product.term_range.max} years for this applicant` : undefined)}
        >
          <Input
            id="term"
            type="number"
            inputMode="numeric"
            min={product.term_range?.min}
            max={product.term_range?.max}
            value={fin.policyTerm}
            onChange={(e) => onChange({ policyTerm: e.target.value })}
            aria-invalid={showErrors && !!errors.policyTerm}
            className="tabular-nums"
          />
        </FormField>

        <FormField label="Premium payment term" htmlFor="ppt" required hint={err(showErrors, errors.ppt)}>
          <Select
            id="ppt"
            value={fin.ppt}
            onValueChange={(ppt) => onChange({ ppt })}
            options={product.ppt_options.map((p) => ({ value: p, label: pptLabel(p) }))}
          />
        </FormField>

        <FormField label="Premium mode" htmlFor="mode" required hint={err(showErrors, errors.mode)}>
          <Select
            id="mode"
            value={fin.mode}
            onValueChange={(mode) => onChange({ mode })}
            options={product.premium_modes.map((m) => ({ value: m, label: modeLabel(m) }))}
          />
        </FormField>

        <FormField
          label="How much do you pay now for other insurance? (Optional)"
          htmlFor="existing"
          hint="Yearly amount you already pay toward other policies—helps us check comfortable affordability. Leave blank if none."
        >
          <RupeeInput id="existing" value={fin.existingPremiums} onChange={(existingPremiums) => onChange({ existingPremiums })} placeholder="0" />
        </FormField>
      </div>

      {overCap && suggestion && (
        <Notice
          tone="warning"
          title="Counter-offer likely"
          action={<Button size="sm" variant="outline" onClick={onApplySuggested}>Apply {formatINR(suggestion.suggested_sum_assured)}</Button>}
        >
          Your requested SA {formatINR(sa)} exceeds the HLV cap {formatINR(cap!)}. Apply the suggested SA?
        </Notice>
      )}
    </div>
  )
}
