/**
 * Bridge exposing newly onboarded (custom) products to the Instant Illustrations
 * recommendation/pricing engine and the Guided Buyer Advisor so they behave
 * identically to CoverNova's 4 built-in flagship plans.
 */
import type { PersistedProductRecord } from '@/api/productRegistryApi'
import type { AgentProfile, RatingBasis } from '@/agents/onboardingTypes'
import { inferRatingBasis } from '@/agents/productOnboardingAgent'
import type { PlainOption, PolicyProductSpec } from '@/data/insurance-advisor'

const STORAGE_KEY = 'covernova_registered_products_v1'
const RECURRING_MODES = new Set(['YEARLY', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY'])

export interface IllustrationCatalogProduct {
  code: string
  name: string
  insurer: string
  uin: string
  type: string
  category: 'TERM' | 'SAVINGS' | 'HEALTH'
  entry_age: { min: number; max: number | null }
  maturity_age?: { min: number; max: number | null }
  sum_assured: { min: number; max: number | null }
  policy_term: { min: number; max: number }
  premium_modes: string[]
  ppt_options: string[]
  min_instalment_premium?: number
  rider?: string
  addons?: string[]
  highlights: string[]
  _note?: string
  ratingBasis?: RatingBasis
}

export function loadRegisteredCustomRecords(): PersistedProductRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as { customRecords?: Record<string, PersistedProductRecord> }
    if (!parsed.customRecords || typeof parsed.customRecords !== 'object') return []
    return Object.values(parsed.customRecords).filter((r) => Boolean(r?.product?.id))
  } catch {
    return []
  }
}

export function getRegisteredIllustrationProducts(): IllustrationCatalogProduct[] {
  const records = loadRegisteredCustomRecords()
  return records.map((rec) => {
    const p = rec.product
    const ap: AgentProfile | null | undefined = rec.agentProfile
    const e = ap?.eligibility

    const category: IllustrationCatalogProduct['category'] =
      p.type === 'Health' ? 'HEALTH' : p.type === 'Savings' || p.type === 'Retirement' ? 'SAVINGS' : 'TERM'

    const rawModes = e?.premiumModes?.filter((m) => RECURRING_MODES.has(m)) ?? []
    const premium_modes = rawModes.length ? rawModes : ['YEARLY', 'HALF_YEARLY']
    const ppt_options = e?.pptOptions?.length ? e.pptOptions : ['REGULAR', 'LIMITED_10']
    const ratingBasis = ap?.ratingBasis ?? inferRatingBasis(p.type, p.insurer, ppt_options)

    const highlights = ap?.perks?.length
      ? [...ap.perks.slice(0, 2), `${ap.keyMetricLabel}: ${ap.keyMetricValue}`]
      : [
          `${p.type} · ${p.lob}`,
          `Registered UIN ${p.uin}`,
        ]

    return {
      code: p.id,
      name: p.name,
      insurer: p.insurer,
      uin: p.uin,
      type: ap ? `${p.type} (${ap.linkage}, ${ap.participation})` : `${p.type} (${p.lob})`,
      category,
      entry_age: {
        min: e?.entryAgeMin ?? 18,
        max: e?.entryAgeMax ?? 65,
      },
      maturity_age: e?.maturityAgeMax
        ? { min: e.maturityAgeMin ?? 28, max: e.maturityAgeMax }
        : undefined,
      sum_assured: {
        min: e?.sumAssuredMin ?? (category === 'TERM' ? 500_000 : 100_000),
        max: e?.sumAssuredMax ?? null,
      },
      policy_term: {
        min: e?.policyTermMin ?? 10,
        max: e?.policyTermMax ?? 30,
      },
      premium_modes,
      ppt_options,
      min_instalment_premium: e?.minInstalmentPremium ?? 2000,
      addons: ap?.riders?.length ? ap.riders.slice(0, 4).map((r) => r.name) : undefined,
      highlights,
      _note: `BaNCS Calculation API · Rating basis ${ratingBasis}`,
      ratingBasis,
    }
  })
}

const PAYOUT_LABELS: Record<string, PlainOption> = {
  'lump-sum': {
    id: 'lump-sum',
    plainLabel: 'One Full Lump-Sum Payout',
    officialTerm: 'Lump-Sum Benefit',
    summary: 'Full guaranteed benefit paid in a single lump sum.',
    badge: 'Most popular',
  },
  'monthly-income': {
    id: 'monthly-income',
    plainLabel: 'Steady Monthly / Instalment Income',
    officialTerm: 'Income / Settlement Option',
    summary: 'Benefit paid as regular periodic instalments to support household bills.',
  },
  'split-50-50': {
    id: 'split-50-50',
    plainLabel: 'Lump-Sum + Income Split',
    officialTerm: 'Combination Payout',
    summary: 'Part upfront lump sum to clear urgent needs, plus steady recurring payouts.',
  },
  'five-year-stream': {
    id: 'five-year-stream',
    plainLabel: 'Structured Multi-Year Stream',
    officialTerm: 'Periodic Survival / Maturity Payout',
    summary: 'Scheduled annual payouts across key milestone years.',
  },
}

const PAYMENT_LABELS: Record<string, PlainOption> = {
  REGULAR: {
    id: 'regular',
    plainLabel: 'Pay Throughout the Plan',
    officialTerm: 'Regular Premium',
    summary: 'Spread smaller payments evenly across the full policy term.',
  },
  LIMITED_TERM_MINUS_5: {
    id: 'limited-ppt',
    plainLabel: 'Finish Paying 5 Years Early',
    officialTerm: 'Limited Pay (Term − 5 yrs)',
    summary: 'Pay for Term − 5 years while benefits continue till maturity.',
    badge: 'Built-in',
  },
  LIMITED_10: {
    id: 'limited-10',
    plainLabel: 'Finish Paying in 10 Years',
    officialTerm: 'Limited Pay (10 yrs)',
    summary: 'Complete all payments in 10 years and stay covered for the full term.',
  },
  LIMITED_15: {
    id: 'limited-15',
    plainLabel: 'Finish Paying in 15 Years',
    officialTerm: 'Limited Pay (15 yrs)',
    summary: 'Pay for 15 years while protection continues through maturity.',
  },
  SINGLE: {
    id: 'single',
    plainLabel: 'Pay Once & Done',
    officialTerm: 'Single Premium',
    summary: 'One upfront payment with zero renewal bills.',
  },
}

function formatRupeesCompact(n: number): string {
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(n % 10_000_000 === 0 ? 0 : 1)} Cr`
  if (n >= 100_000) return `₹${(n / 100_000).toFixed(n % 100_000 === 0 ? 0 : 1)} Lakh`
  return `₹${n.toLocaleString('en-IN')}`
}

export function buildAdvisorSpecFromRecord(rec: PersistedProductRecord): PolicyProductSpec {
  const p = rec.product
  const ap = rec.agentProfile
  const e = ap?.eligibility
  const isSavings = p.type === 'Savings' || p.type === 'Retirement'

  const minAge = e?.entryAgeMin ?? 18
  const maxAge = e?.entryAgeMax ?? 65
  const saMin = e?.sumAssuredMin ?? (isSavings ? 100_000 : 500_000)
  const saMax = e?.sumAssuredMax ?? null

  const payoutPrefs = ap?.advisor?.payoutPreferences?.length ? ap.advisor.payoutPreferences : ['lump-sum']
  const payoutOptions: PlainOption[] = payoutPrefs
    .map((k) => PAYOUT_LABELS[k])
    .filter((o): o is PlainOption => Boolean(o))
  if (!payoutOptions.length) payoutOptions.push(PAYOUT_LABELS['lump-sum'])

  const rawPpts = e?.pptOptions?.length ? e.pptOptions : ['REGULAR', 'LIMITED_10']
  const paymentOptions: PlainOption[] = rawPpts.slice(0, 3).map((code) => {
    if (PAYMENT_LABELS[code]) return PAYMENT_LABELS[code]
    const yrs = code.replace('LIMITED_', '')
    return {
      id: code.toLowerCase(),
      plainLabel: `Finish Paying in ${yrs} Years`,
      officialTerm: `Limited Pay (${yrs} yrs)`,
      summary: `Pay premiums for ${yrs} years while cover runs for the full policy term.`,
    }
  })

  const tMin = e?.policyTermMin ?? 10
  const tMax = e?.policyTermMax ?? 25
  const mid = Math.round((tMin + tMax) / 2)
  const horizonOptions = Array.from(new Set([tMin, mid, tMax])).map((y) => `${y} Years`)

  const boosters: PlainOption[] = ap?.riders?.length
    ? ap.riders.slice(0, 4).map((r, i) => ({
        id: `rider-${i + 1}`,
        plainLabel: r.name,
        officialTerm: r.name,
        summary: r.description,
      }))
    : []

  const lifeHappensSafety = ap
    ? [
        `Free-Look Window: ${ap.comparison.freeLook}`,
        `Grace Period: ${ap.comparison.gracePeriod}`,
        `Surrender & Loan: ${ap.comparison.surrenderLoan}`,
      ]
    : ['Standard 15–30 day IRDAI Free-Look return window', '30-day renewal grace period (15 days monthly)']

  return {
    id: p.id,
    name: p.name,
    insurer: p.insurer,
    uin: p.uin,
    category: isSavings ? 'Savings' : 'Protection',
    plainCategory: ap?.advisor?.plainCategory || (isSavings ? 'Guaranteed Savings Plan' : `${p.type} Safety Net`),
    tagline: ap?.tagline || `${p.type} Plan · ${p.insurer}`,
    oneLinePlain: ap?.advisor?.oneLinePlain || ap?.summary || `${p.name} registered from official policy documents.`,
    entryAgeSummary: `Age ${minAge} to ${maxAge} years`,
    coverRangeSummary: saMax
      ? `${formatRupeesCompact(saMin)} – ${formatRupeesCompact(saMax)}`
      : `${formatRupeesCompact(saMin)} & above (no upper cap)`,
    whatYouGetIfOutlive:
      ap?.advisor?.whatYouGetIfOutlive ||
      (isSavings
        ? 'Guaranteed maturity benefits as specified in the policy schedule.'
        : 'Pure protection cover — focuses premium on high risk coverage.'),
    whatFamilyGets:
      ap?.advisor?.whatFamilyGets ||
      'Insured claim benefits paid to your nominee as per policy wording.',
    payoutOptions,
    coverShapes: [
      {
        id: 'standard-cover',
        plainLabel: ap?.badge || `${p.type} Structure`,
        officialTerm: `${ap?.linkage ?? 'Non-Linked'}, ${ap?.participation ?? 'Non-Participating'}`,
        summary: ap?.summary || `Configured directly from ${p.name} policy documentation.`,
        badge: 'Policy-aligned',
      },
    ],
    paymentOptions,
    horizonOptions,
    boosters,
    lifeHappensSafety,
    evidenceDeferredNote: [
      'Exact rupee premium is calculated when you proceed to Instant Illustrations',
      'Age & underwriting requirements apply as stated in the policy schedule',
    ],
    bestForBullets: ap?.bestFor?.length
      ? ap.bestFor
      : [`Buyers aged ${minAge}–${maxAge} seeking ${p.type.toLowerCase()} cover from ${p.insurer}`],
    advisorFit: ap?.advisor,
    simulatorRoute: `/plans/${p.id}`,
  }
}

export function buildAdvisorSpecsFromRecords(
  customRecords: Record<string, PersistedProductRecord>,
): PolicyProductSpec[] {
  return Object.values(customRecords)
    .filter((r) => Boolean(r?.product?.id))
    .map(buildAdvisorSpecFromRecord)
}
