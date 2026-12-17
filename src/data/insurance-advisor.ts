/* Policy-grounded knowledge base & agentic recommendation engine
   derived from the 4 scanned policy documents:
   1. Aviva Life Shield Premium (UIN: 122N136V01)
   2. POS-Aviva Dhan Suraksha (Non-Linked Non-Participating Savings Plan)
   3. LIC's Jeevan Raksha - Plan No. 894 (UIN: 512N368V01)
   4. LIC's Bima Jyoti (UIN: 512N339V01)
*/

import type { AgentAdvisorFit } from '@/agents/onboardingTypes'

export type MotiveCategory = 'protection' | 'savings' | 'unsure'
export type AgeBracket = '18-30' | '31-45' | '46-50' | '51+'
export type WhoFor = 'spouse-kids' | 'child-future' | 'parents' | 'loan-shield' | 'self-milestone'
export type ProtectionScale = 'budget-essential' | 'high-replacement' | 'loan-linked'
export type PayoutPreference = 'lump-sum' | 'monthly-income' | 'split-50-50' | 'five-year-stream'
export type PaymentPreference = 'limited-pay' | 'regular-pay' | 'single-pay'
export type FlexibilityPriority = 'loan-liquidity' | 'zero-hassle-pos' | 'child-waiver' | 'inflation-growth' | 'simplicity'

export interface BuyerMotiveProfile {
  category?: MotiveCategory
  whoFor?: WhoFor
  ageBracket?: AgeBracket
  protectionScale?: ProtectionScale
  payoutPreference?: PayoutPreference
  paymentPreference?: PaymentPreference
  flexibilityPriority?: FlexibilityPriority
  selectedBoosters: string[]
}

export interface PlainOption {
  id: string
  plainLabel: string
  officialTerm: string
  summary: string
  badge?: string
}

export interface JargonEntry {
  term: string
  plainTitle: string
  simpleMeaning: string
  example: string
  foundIn: string[]
}

export interface PolicyProductSpec {
  id: string
  name: string
  insurer: string
  uin: string
  category: 'Protection' | 'Savings'
  plainCategory: string
  tagline: string
  oneLinePlain: string
  entryAgeSummary: string
  coverRangeSummary: string
  whatYouGetIfOutlive: string
  whatFamilyGets: string
  payoutOptions: PlainOption[]
  coverShapes: PlainOption[]
  paymentOptions: PlainOption[]
  horizonOptions: string[]
  boosters: PlainOption[]
  lifeHappensSafety: string[]
  evidenceDeferredNote: string[]
  bestForBullets: string[]
  advisorFit?: AgentAdvisorFit
  simulatorRoute?: string
}

export const JARGON_DICTIONARY: JargonEntry[] = [
  {
    term: 'Pure Risk / Term Plan',
    plainTitle: 'Pure Family Safety Net',
    simpleMeaning:
      '100% of your payment goes toward protecting your family if you pass away during the plan. Nothing is paid back at the end if you outlive it—which is why you can get a much larger cover for a small payment.',
    example: 'Like wearing a seatbelt or insuring your car: you pay for peace of mind, not an investment return.',
    foundIn: ['Aviva Life Shield Premium', "LIC's Jeevan Raksha"],
  },
  {
    term: 'Non-Linked, Non-Participating Plan',
    plainTitle: '100% Fixed & Market-Safe',
    simpleMeaning:
      '"Non-Linked" means your money is NOT tied to the stock market. "Non-Participating" means benefits are fixed upfront in writing—they do not depend on company profit bonuses.',
    example: 'You know the exact rule for every rupee promised on Day 1, even if stock markets crash.',
    foundIn: ['All 4 Scanned Plans'],
  },
  {
    term: 'Sum Assured',
    plainTitle: 'Guaranteed Protection / Goal Amount',
    simpleMeaning:
      'The core rupee amount the insurer guarantees to pay for your family’s protection or your future savings milestone.',
    example: 'Choosing a ₹50 Lakh Sum Assured means ₹50 Lakh is the base promise your benefits are calculated on.',
    foundIn: ['All 4 Scanned Plans'],
  },
  {
    term: 'Limited Premium vs Regular Premium',
    plainTitle: 'Finish Paying Early vs Pay Throughout',
    simpleMeaning:
      'With Limited Pay, you finish all payments in a shorter window (say 10 or 15 years) while your protection or goal continues for 20–30 years. Regular Pay spreads smaller payments across the entire plan.',
    example: 'Finish paying while you are actively working at age 45, and stay covered till age 60 without another bill.',
    foundIn: ['All 4 Scanned Plans'],
  },
  {
    term: 'Guaranteed Additions',
    plainTitle: 'Locked-In Yearly Bonus Boost',
    simpleMeaning:
      'A fixed rupee bonus added to your savings pot every single policy year you pay on time—completely immune to market ups and downs.',
    example: "In LIC's Bima Jyoti, ₹50 is added every year for every ₹1,000 of your base goal (+5% every year!).",
    foundIn: ["LIC's Bima Jyoti"],
  },
  {
    term: 'Paid-Up Policy',
    plainTitle: 'Keep Proportionate Benefits If You Stop Paying',
    simpleMeaning:
      'In savings plans, once you have paid for 2–3 full years, stopping future payments does NOT wipe out your plan. Your goal and cover simply scale down in proportion to how many years you paid.',
    example: 'Pay 5 out of 10 planned years → your policy stays alive at 50% of the promised target.',
    foundIn: ["LIC's Bima Jyoti (after 2 yrs)", 'POS-Aviva Dhan Suraksha (after 3 yrs)'],
  },
  {
    term: 'Waiver of Premium / Rider',
    plainTitle: 'Optional Safety Booster ("Insurer Pays Your Bills")',
    simpleMeaning:
      'An optional extra shield you can snap onto your base plan. A Waiver booster means if an accident disables you—or if a parent passes away on a child’s plan—all future payments are waived, while 100% of the plan continues!',
    example: "Your child's college fund still matures in full on time without your family paying another rupee.",
    foundIn: ['Aviva Life Shield Premium', "LIC's Bima Jyoti", "LIC's Jeevan Raksha"],
  },
  {
    term: 'Early Exit / Unexpired Risk Value',
    plainTitle: 'Unused Cover Refund Option',
    simpleMeaning:
      'Even on pure protection plans where you paid upfront (Single Pay) or finished early (Limited Pay), you can exit later if you no longer need cover and get back a portion of your unused payments.',
    example: 'Kids become financially independent at 55? Exit early and get a pro-rated refund of unused cover.',
    foundIn: ['Aviva Life Shield Premium', "LIC's Jeevan Raksha"],
  },
  {
    term: 'Free-Look Period',
    plainTitle: '30-Day No-Stress Trial Window',
    simpleMeaning:
      'After receiving your policy document, you get 15 to 30 days to read everything calmly. If you change your mind for any reason, return it for a refund (minus tiny stamp/pro-rata days covered).',
    example: 'Like a 30-day return window when buying online.',
    foundIn: ['All 4 Scanned Plans'],
  },
]

export const POLICY_CATALOG: Record<PolicyProductSpec['id'], PolicyProductSpec> = {
  'aviva-shield-premium': {
    id: 'aviva-shield-premium',
    name: 'Aviva Life Shield Premium',
    insurer: 'Aviva Life Insurance Company India Ltd.',
    uin: '122N136V01',
    category: 'Protection',
    plainCategory: 'Customizable Family Safety Net',
    tagline: 'Tailor how your family gets paid—lump sum, 10-year monthly salary, or 50:50—plus cover that grows or shrinks with loans.',
    oneLinePlain:
      'High, flexible pure life cover with monthly-income options, built-in terminal illness help (on Lump-Sum), and loan/inflation cover shapes.',
    entryAgeSummary: 'Adult earners (up to age 75 for disability waiver)',
    coverRangeSummary: 'Flexible up to ₹1 Crore+ (Terminal Illness & Waiver capped at ₹1 Cr)',
    whatYouGetIfOutlive:
      ' ₹0 at maturity (100% of payments fund family protection). However, Single & Limited Pay include an Early Exit partial refund option!',
    whatFamilyGets:
      '100% Lump Sum (with 50% early payout on Terminal Illness), OR 1% every month for 10 years (120% total), OR 50% upfront + monthly income.',
    payoutOptions: [
      {
        id: 'protect-lump-sum',
        plainLabel: 'All at Once + Terminal Illness Advance',
        officialTerm: 'Protect Lump-Sum Option',
        summary:
          'Pays 100% cover at once. Bonus: pays 50% upfront (up to ₹1 Cr) and waives future payments if diagnosed with a terminal illness.',
        badge: 'Includes Terminal Illness',
      },
      {
        id: 'protect-income',
        plainLabel: '10-Year Monthly Family Paycheck',
        officialTerm: 'Protect Income Option',
        summary:
          'Pays 1% of your cover every single month for 10 years (120 months = 120% total payout) so monthly bills are handled automatically.',
        badge: '120% Total Payout',
      },
      {
        id: 'protect-50-50',
        plainLabel: 'Half Upfront + 10-Year Monthly Paycheck',
        officialTerm: 'Protect 50:50 Option',
        summary:
          'Pays 50% immediately to clear loans/urgent needs, plus 1% of the remaining half every month for 10 years.',
        badge: 'Most Balanced',
      },
    ],
    coverShapes: [
      {
        id: 'flat',
        plainLabel: 'Steady Cover Amount',
        officialTerm: 'Flat Sum Assured',
        summary: 'Your protection amount stays the same from start to finish.',
      },
      {
        id: 'increasing',
        plainLabel: 'Grows with Inflation (+10% every 5 yrs)',
        officialTerm: 'Increasing Sum Assured',
        summary: 'Automatically boosts cover by 10% every 5 years, up to 150% of your starting amount.',
        badge: 'Inflation Shield',
      },
      {
        id: 'decreasing',
        plainLabel: 'Shrinks with Your Home Loan',
        officialTerm: 'Decreasing Sum Assured',
        summary: 'Steps down evenly each year—ideal for matching a home mortgage or big loan.',
        badge: 'Loan Matcher',
      },
    ],
    paymentOptions: [
      {
        id: 'limited',
        plainLabel: 'Finish Paying Early (Limited Pay)',
        officialTerm: 'Limited Premium',
        summary: 'Complete payments faster while working; unlocks 60%-factor Early Exit refund later.',
      },
      {
        id: 'regular',
        plainLabel: 'Pay Steadily Throughout (Yearly / Half-Yearly / Monthly)',
        officialTerm: 'Regular Premium',
        summary: 'Spread contributions evenly across the full protection period.',
      },
      {
        id: 'single',
        plainLabel: 'One-Time Payment & Done',
        officialTerm: 'Single Premium',
        summary: 'Pay once upfront; unlocks 80%-factor Early Exit refund if you ever cancel early.',
      },
    ],
    horizonOptions: ['15 Years', '20 Years', '25 Years', '30 Years'],
    boosters: [
      {
        id: 'waiver-disability',
        plainLabel: 'Pause Payments if Disabled by Accident',
        officialTerm: 'Waiver of Premium Benefit Add-on',
        summary: 'Waives all future payments (up to ₹1 Cr cover) if an accident causes permanent total disability.',
      },
      {
        id: 'accidental-death',
        plainLabel: 'Extra Accident Shield (up to ₹50L)',
        officialTerm: 'Accidental Death Benefit Add-on',
        summary: 'Pays an additional lump sum (up to ₹50 Lakhs) if loss of life is due to an accident.',
      },
    ],
    lifeHappensSafety: [
      '15-day grace buffer on monthly payments (30 days on yearly/half-yearly)',
      '5-year window to restart a missed policy',
      'Early Exit Cash-Back available on Single & Limited Pay once payments finish',
      '30-day Free-Look return window for electronic/online purchases',
    ],
    evidenceDeferredNote: [
      'Exact Date of Birth & ID proof (to lock entry-age rate)',
      'Health & lifestyle declaration (to confirm cover eligibility)',
      'Income proof (only if choosing high cover slabs during quote generation)',
    ],
    bestForBullets: [
      'Families needing ₹25 Lakh to ₹1 Crore+ protection',
      'Anyone wanting a monthly salary payout for their spouse/parents instead of just a lump sum',
      'Home-loan borrowers (Decreasing cover) or young families beating inflation (Increasing cover)',
    ],
  },

  'lic-jeevan-raksha': {
    id: 'lic-jeevan-raksha',
    name: "LIC's Jeevan Raksha (Plan 894)",
    insurer: 'Life Insurance Corporation of India (LIC)',
    uin: '512N368V01',
    category: 'Protection',
    plainCategory: 'Simple, Budget-Friendly Safety Net',
    tagline: 'No-nonsense family protection from ₹5L to ₹24L starting at ₹2,000, with a 7.5% online discount.',
    oneLinePlain:
      'Clean, affordable pure life cover (₹5 Lakh – ₹24 Lakh) for ages 18–45 with LIC trust, flexible 5–15 yr family instalments, and lower rates for non-smokers & women.',
    entryAgeSummary: '18 to 45 years (covered up to age 60)',
    coverRangeSummary: '₹5 Lakhs to ₹24 Lakhs (starts from ₹2,000 instalment)',
    whatYouGetIfOutlive:
      '₹0 at maturity (pure protection). Single Pay and Limited Pay (after 3 yrs paid) offer an Unexpired Risk Value refund if surrendered early.',
    whatFamilyGets:
      '100% of chosen cover (or 7× yearly payment, never <105% of total paid), paid all at once OR spread across 5, 10, or 15 years with interest.',
    payoutOptions: [
      {
        id: 'lump-sum',
        plainLabel: '100% Paid All at Once',
        officialTerm: 'Lump Sum Death Benefit',
        summary: 'Your nominee receives the entire protection amount in one immediate transfer.',
      },
      {
        id: 'instalments-10yr',
        plainLabel: 'Steady Family Income Over 5, 10, or 15 Years',
        officialTerm: 'Death Benefit in Instalments',
        summary:
          'Convert full or partial claim into Monthly (min ₹5k), Quarterly, Half-Yearly, or Yearly payouts with interest.',
        badge: 'Flexible Income',
      },
    ],
    coverShapes: [
      {
        id: 'level-cover',
        plainLabel: 'Fixed Guaranteed Cover (₹5L – ₹24L)',
        officialTerm: 'Level Basic Sum Assured',
        summary: 'Guaranteed fixed protection throughout the plan; 5%–18% rate discounts on covers ₹7L and above!',
        badge: 'High-Cover Discount',
      },
    ],
    paymentOptions: [
      {
        id: 'limited-10-15',
        plainLabel: 'Finish Paying in 10 or 15 Years',
        officialTerm: 'Limited Premium (10 / 15 Yrs)',
        summary: 'Pay for 10 or 15 years, stay protected up to 42 years (max age 60).',
      },
      {
        id: 'regular',
        plainLabel: 'Pay Yearly or Half-Yearly Throughout',
        officialTerm: 'Regular Premium',
        summary: 'Lowest annual outgo—starts from just ₹2,000 per instalment.',
        badge: 'Starts @ ₹2,000',
      },
      {
        id: 'single',
        plainLabel: 'Pay Once & Done',
        officialTerm: 'Single Premium',
        summary: 'One single payment; 75%–90% unused risk value refundable if you ever exit early.',
      },
    ],
    horizonOptions: ['15 Years', '20 Years', '25 Years', 'Up to Age 60'],
    boosters: [
      {
        id: 'lic-accident-rider',
        plainLabel: 'Extra Accident Payout (up to 3× Base Cover)',
        officialTerm: "LIC's Accident Benefit Rider",
        summary:
          'Adds extra accidental death cover at just ₹0.50 per ₹1,000 cover/year (available on Regular/Limited pay).',
      },
    ],
    lifeHappensSafety: [
      '7.5% automatic rate discount on direct Online purchase (3% on Single Pay)',
      '30-day grace period on yearly & half-yearly payments',
      '5-year window to revive a lapsed policy',
      '30-day Free-Look cancellation window',
    ],
    evidenceDeferredNote: [
      'Age proof (to confirm 18–45 entry age bracket)',
      'Smoker / Non-Smoker declaration (unlocks lower Non-Smoker rate)',
      'Standard proposal health declaration at quote checkout',
    ],
    bestForBullets: [
      'First-time buyers aged 18–45 wanting an affordable ₹5L–₹24L safety net',
      'Budget-conscious earners wanting LIC reliability starting at ₹2,000',
      'Online buyers who want an instant 7.5% direct rebate without agent jargon',
    ],
  },

  'pos-aviva-dhan-suraksha': {
    id: 'pos-aviva-dhan-suraksha',
    name: 'POS-Aviva Dhan Suraksha',
    insurer: 'Aviva Life Insurance Company India Ltd.',
    uin: 'POS-Non-Linked-Savings',
    category: 'Savings',
    plainCategory: '5-Year Milestone Income + Savings Shield',
    tagline: 'Simple zero-hassle savings that pays you 5 annual payouts + a big final lump sum & age bonus.',
    oneLinePlain:
      'Guaranteed, market-safe savings with simple POS onboarding (no upfront medical tests—just a 90-day non-accident wait) that delivers 5 yearly payouts + a 7× lump sum.',
    entryAgeSummary: '18 to 50 years (younger entry unlocks up to +30% extra bonus)',
    coverRangeSummary: 'Total Maturity Payout = 14.5× Yearly Contribution + up to 30% Terminal Bonus',
    whatYouGetIfOutlive:
      '5 yearly payouts of 1.5× your Annual Contribution + a 7× Lump Sum at the end + 6%–30% Age Bonus (= up to 14.8× your Annual Contribution!).',
    whatFamilyGets:
      'Highest of 10× Annual Contribution, 105% paid, or Maturity Target—paid to your family as 5 yearly instalments (1.5×) + 7× lump sum + bonus.',
    payoutOptions: [
      {
        id: 'five-year-structured',
        plainLabel: '5 Annual Payouts (1.5×) + Final Lump Sum (7×) + Bonus',
        officialTerm: '5-Year Payout Period + Guaranteed Terminal Benefit',
        summary:
          'Great for college tuition years or a 5-year career transition: steady cash for 5 straight years plus a big finish!',
        badge: '14.5× + Bonus',
      },
    ],
    coverShapes: [
      {
        id: 'guaranteed-pos',
        plainLabel: '100% Fixed Schedule + Younger-Age Bonus (6%–30%)',
        officialTerm: 'Guaranteed Maturity + Terminal Benefit',
        summary:
          'Locked-in schedule with an extra age bonus (30% of 1 yr contribution if age 18–25, 25% if 26–30, 20% if 31–35).',
      },
    ],
    paymentOptions: [
      {
        id: 'limited-annual',
        plainLabel: 'Pay Once a Year for a Short Window (Limited Pay)',
        officialTerm: 'Limited Premium (Annual Frequency)',
        summary: 'Simple once-a-year contribution during your earning years, followed by the 5-year payout phase.',
      },
    ],
    horizonOptions: ['Medium Goal + 5-Yr Payout', 'Longer Goal + 5-Yr Payout'],
    boosters: [],
    lifeHappensSafety: [
      'Simple POS onboarding: 90-day waiting period (accidents covered Day 1; 100% refund if non-accident event in first 90 days)',
      'Safe after 3 years: automatically becomes a proportionate Paid-Up plan if you stop paying!',
      'Cash Surrender available anytime after 3 full years paid (30% to 100% Guaranteed Surrender Value)',
      'Even if only 1 or 2 years were paid and not revived, 30%–60% refund applies at revival expiry',
    ],
    evidenceDeferredNote: [
      'Basic age & address KYC at quote issuance (Point-of-Sale simplified rules)',
      'Nominee details so your family payout stream is registered',
    ],
    bestForBullets: [
      'Parents planning for a 4–5 year college tuition window',
      'People aged 18–50 who dislike medical tests and stock-market swings',
      'Savers who want disciplined annual payouts instead of blowing one lump sum',
    ],
  },

  'lic-bima-jyoti': {
    id: 'lic-bima-jyoti',
    name: "LIC's Bima Jyoti",
    insurer: 'Life Insurance Corporation of India (LIC)',
    uin: '512N339V01',
    category: 'Savings',
    plainCategory: 'Guaranteed Lump-Sum Wealth + 125% Shield',
    tagline: 'Adds a guaranteed +5% boost every single year, with 125% life cover, emergency loans, and child-goal protection.',
    oneLinePlain:
      'A 15-to-20-year guaranteed wealth builder that adds ₹50 per ₹1,000 (+5%) every year, includes 125% life cover, lets you borrow up to 90% in emergencies after 2 years, and can protect a child’s future.',
    entryAgeSummary: '90 days (infants/kids) up to adults',
    coverRangeSummary: '100% Base Goal + ₹50/₹1,000 Guaranteed Yearly Boost (+ 125% Life Cover)',
    whatYouGetIfOutlive:
      '100% of your Base Goal + ALL Yearly Guaranteed Boosts (+5% per year)—paid all at once OR in 5, 10, or 15-year instalments.',
    whatFamilyGets:
      '125% of your Base Goal (or 7× yearly payment) + ALL Guaranteed Boosts accrued so far (never <105% of payments made).',
    payoutOptions: [
      {
        id: 'maturity-lump-sum',
        plainLabel: 'Big Guaranteed Lump Sum at Goal Date',
        officialTerm: 'Sum Assured on Maturity + Guaranteed Additions',
        summary: 'Receive 100% of your Base Goal plus every single year’s +5% Guaranteed Addition at once.',
        badge: '+5% Every Year',
      },
      {
        id: 'settlement-instalments',
        plainLabel: 'Turn Maturity Into 5, 10, or 15-Year Income',
        officialTerm: 'Settlement Option',
        summary: 'Spread full or part of your maturity pot into Monthly, Quarterly, Half-Yearly, or Yearly payouts.',
      },
    ],
    coverShapes: [
      {
        id: 'guaranteed-additions-5pct',
        plainLabel: 'Base Goal + Fixed ₹50/₹1,000 Added Every Year (+ 125% Life Cover)',
        officialTerm: 'Basic Sum Assured + Guaranteed Additions',
        summary:
          'A 20-year plan adds 20 × 5% = +100% extra in Guaranteed Additions on top of your Base Goal!',
        badge: 'Zero Market Risk',
      },
    ],
    paymentOptions: [
      {
        id: 'limited-ppt',
        plainLabel: 'Finish Paying 5 Years Early (Limited Pay)',
        officialTerm: 'Limited Premium Paying Term',
        summary: 'Pay for a shorter window (e.g., 10–15 years) while your +5% yearly boost keeps compounding till maturity!',
      },
    ],
    horizonOptions: ['15 Years', '16 Years', '18 Years', '20 Years'],
    boosters: [
      {
        id: 'parent-waiver',
        plainLabel: "Parent Protection Lock (For Child's Plan)",
        officialTerm: "LIC's Premium Waiver Benefit Rider",
        summary:
          'Buying for a child under 18? If something happens to you, LIC waives future payments so your child still gets 100% of the goal!',
        badge: 'Must-Have for Parents',
      },
      {
        id: 'critical-illness',
        plainLabel: 'Serious Illness Cushion',
        officialTerm: "LIC's New Critical Illness Benefit Rider",
        summary: 'Extra financial support on diagnosis of covered critical illnesses (chosen at start).',
      },
      {
        id: 'accident-disability',
        plainLabel: 'Accident & Disability Shield',
        officialTerm: "LIC's Accidental Death & Disability Benefit Rider",
        summary: 'Extra protection against accidental loss of life or disability.',
      },
      {
        id: 'extra-term-cover',
        plainLabel: 'Extra Family Cover Boost',
        officialTerm: "LIC's New Term Assurance Rider",
        summary: 'Doubles down on pure family life cover right inside your savings plan.',
      },
    ],
    lifeHappensSafety: [
      'Emergency Cash Loan after just 2 years: borrow up to 90% of Surrender Value without cancelling!',
      'Safe after just 2 years: policy becomes Paid-Up with accrued +5% boosts locked in if you stop paying',
      'Auto-Cover Buffer: full life cover stays intact for 6 months after a missed payment (after 3 yrs paid) or 12 months (after 5 yrs paid)!',
      '30-day Free-Look window when bought online',
    ],
    evidenceDeferredNote: [
      'Age proof of person/child covered (adjusts exact quote)',
      'Standard health/rider declaration only if adding Critical Illness or Parent Waiver boosters',
    ],
    bestForBullets: [
      'Anyone wanting 100% guaranteed lump-sum wealth creation (wedding, home, retirement pot)',
      'Parents saving for a minor child who want the goal guaranteed even in their absence',
      'Savers who value emergency loan access (after 2 years) + extra-strong 125% life cover',
    ],
  },
}

export interface RecommendationResult {
  primary: PolicyProductSpec
  runnerUp: PolicyProductSpec
  matchScore: number
  whyItFits: string[]
  runnerUpContrast: string
  recommendedPayoutId: string
  recommendedCoverShapeId: string
  recommendedPaymentId: string
  recommendedHorizon: string
  recommendedBoosters: string[]
}

function scoreCustomSpec(
  spec: PolicyProductSpec,
  profile: BuyerMotiveProfile,
  isSavings: boolean,
): { spec: PolicyProductSpec; score: number; reasons: string[] } | null {
  const goal: 'protection' | 'savings' = isSavings ? 'savings' : 'protection'
  const fit = spec.advisorFit
  if (fit) {
    if (fit.goals.length && !fit.goals.includes(goal) && profile.category !== 'unsure') return null
  } else {
    const specGoal: 'protection' | 'savings' = spec.category === 'Savings' ? 'savings' : 'protection'
    if (specGoal !== goal && profile.category !== 'unsure') return null
  }

  let score = 52
  const reasons: string[] = []

  if (fit) {
    if (profile.ageBracket) {
      if (fit.ageBrackets.includes(profile.ageBracket)) {
        score += 18
      } else {
        score -= 28
      }
    }
    if (profile.whoFor && fit.whoFor.includes(profile.whoFor)) {
      score += 22
      reasons.push(`${spec.name} aligns with your family & goal priority (${spec.plainCategory}).`)
    }
    if (profile.protectionScale && fit.protectionScales.includes(profile.protectionScale)) {
      score += 18
    }
    if (profile.payoutPreference && fit.payoutPreferences.includes(profile.payoutPreference)) {
      score += 18
      reasons.push(`Supports your preferred payout style: ${spec.oneLinePlain}`)
    }
    if (profile.paymentPreference && fit.paymentPreferences.includes(profile.paymentPreference)) {
      score += 14
    }
    if (profile.flexibilityPriority && fit.flexibilityPriorities.includes(profile.flexibilityPriority)) {
      score += 18
      reasons.push(spec.lifeHappensSafety[0] ?? 'Aligned with your flexibility preference.')
    }
  }

  if (reasons.length === 0) {
    reasons.push(spec.oneLinePlain, ...(spec.bestForBullets.slice(0, 1)))
  }

  return { spec, score, reasons }
}

function computeBuiltInRecommendation(profile: BuyerMotiveProfile): {
  result: RecommendationResult
  primaryScore: number
  runnerUpScore: number
} {
  const isSavings = profile.category === 'savings' || profile.whoFor === 'child-future' || profile.whoFor === 'self-milestone'

  if (!isSavings) {
    // Protection comparison: Aviva Life Shield Premium vs LIC's Jeevan Raksha
    let avivaScore = 50
    let licScore = 50
    const reasons: string[] = []

    // Age check: LIC Jeevan Raksha caps entry age at 45!
    if (profile.ageBracket === '46-50' || profile.ageBracket === '51+') {
      avivaScore += 45
      licScore -= 35
      reasons.push(
        "You're in the 46+ bracket—LIC's Jeevan Raksha stops accepting new buyers at age 45, whereas Aviva Life Shield Premium comfortably covers your age group.",
      )
    }

    // Scale & loan check: LIC Jeevan Raksha caps at ₹24 Lakhs!
    if (profile.protectionScale === 'high-replacement') {
      avivaScore += 35
      licScore -= 20
      reasons.push(
        "You want a larger family income cushion (₹25L+), which goes beyond LIC Jeevan Raksha's ₹24 Lakh cap and fits Aviva Life Shield Premium.",
      )
    } else if (profile.protectionScale === 'loan-linked' || profile.whoFor === 'loan-shield') {
      avivaScore += 40
      reasons.push(
        'Your motive includes shielding a big loan—Aviva Life Shield Premium has a dedicated "Loan-Protector" Decreasing Cover that shrinks alongside your mortgage.',
      )
    } else if (profile.protectionScale === 'budget-essential') {
      licScore += 30
      reasons.push(
        "You want an essential, budget-friendly safety net (₹5L–₹24L)—LIC's Jeevan Raksha starts at just ₹2,000 per instalment with a 7.5% online discount.",
      )
    }

    // Payout style check
    if (profile.payoutPreference === 'split-50-50') {
      avivaScore += 25
      reasons.push(
        'You liked the "Half Upfront + 10-Year Monthly Paycheck" idea—Aviva’s Protect 50:50 option is purpose-built for clearing urgent debts AND paying monthly bills.',
      )
    } else if (profile.payoutPreference === 'monthly-income') {
      avivaScore += 15
      licScore += 5
      reasons.push(
        'Replacing monthly household income is easy—your family receives steady monthly payouts instead of worrying about where to invest a big cheque.',
      )
    } else if (profile.payoutPreference === 'lump-sum' && avivaScore >= licScore) {
      reasons.push(
        'Choosing Lump-Sum on Aviva also unlocks a built-in 50% early payout (up to ₹1 Cr) if ever diagnosed with a terminal illness.',
      )
    }

    // Inflation / disability priority
    if (profile.flexibilityPriority === 'inflation-growth') {
      avivaScore += 25
      reasons.push(
        'To keep up with rising living costs, Aviva’s Increasing Cover automatically boosts your family protection by +10% every 5 years (up to 150%).',
      )
    } else if (profile.flexibilityPriority === 'simplicity') {
      licScore += 18
    }

    const pickAviva = avivaScore >= licScore
    const primary = pickAviva ? POLICY_CATALOG['aviva-shield-premium'] : POLICY_CATALOG['lic-jeevan-raksha']
    const runnerUp = pickAviva ? POLICY_CATALOG['lic-jeevan-raksha'] : POLICY_CATALOG['aviva-shield-premium']

    if (reasons.length === 0) {
      reasons.push(
        pickAviva
          ? 'Gives your family maximum flexibility in how benefits are received, plus optional disability payment waiver.'
          : 'Delivers clean, sovereign-backed pure family protection with zero complexity and low starting payments.',
      )
    }

    const recommendedPayoutId = pickAviva
      ? profile.payoutPreference === 'monthly-income'
        ? 'protect-income'
        : profile.payoutPreference === 'split-50-50'
          ? 'protect-50-50'
          : 'protect-lump-sum'
      : profile.payoutPreference === 'monthly-income'
        ? 'instalments-10yr'
        : 'lump-sum'

    const recommendedCoverShapeId = pickAviva
      ? profile.protectionScale === 'loan-linked' || profile.whoFor === 'loan-shield'
        ? 'decreasing'
        : profile.flexibilityPriority === 'inflation-growth'
          ? 'increasing'
          : 'flat'
      : 'level-cover'

    const recommendedPaymentId = pickAviva
      ? profile.paymentPreference === 'single-pay'
        ? 'single'
        : profile.paymentPreference === 'regular-pay'
          ? 'regular'
          : 'limited'
      : profile.paymentPreference === 'single-pay'
        ? 'single'
        : profile.paymentPreference === 'regular-pay'
          ? 'regular'
          : 'limited-10-15'

    const recommendedBoosters = pickAviva
      ? profile.selectedBoosters.length > 0
        ? profile.selectedBoosters
        : ['waiver-disability']
      : profile.selectedBoosters.length > 0
        ? profile.selectedBoosters
        : ['lic-accident-rider']

    return {
      result: {
        primary,
        runnerUp,
        matchScore: Math.min(98, Math.max(86, pickAviva ? 62 + Math.round(avivaScore / 3) : 64 + Math.round(licScore / 3))),
        whyItFits: reasons.slice(0, 3),
        runnerUpContrast: pickAviva
          ? "If your cover need is ₹24 Lakhs or under and you are aged 18–45, LIC's Jeevan Raksha is a simpler, ultra-affordable alternative starting at ₹2,000."
          : 'If you later decide you want more than ₹24 Lakhs cover, decreasing loan protection, or disability waiver, switch to Aviva Life Shield Premium.',
        recommendedPayoutId,
        recommendedCoverShapeId,
        recommendedPaymentId,
        recommendedHorizon: '20 Years',
        recommendedBoosters,
      },
      primaryScore: pickAviva ? avivaScore : licScore,
      runnerUpScore: pickAviva ? licScore : avivaScore,
    }
  }

  // Savings + Protection comparison: LIC's Bima Jyoti vs POS-Aviva Dhan Suraksha
  let bimaScore = 52
  let dhanScore = 50
  const reasons: string[] = []

  if (profile.ageBracket === '51+') {
    bimaScore += 35
    dhanScore -= 25
    reasons.push(
      'POS-Aviva Dhan Suraksha caps entry at age 50, making LIC’s Bima Jyoti the stronger fit for your age group.',
    )
  }

  if (profile.whoFor === 'child-future' || profile.flexibilityPriority === 'child-waiver') {
    bimaScore += 35
    reasons.push(
      "You're planning for a child's future—LIC's Bima Jyoti can insure minors directly AND offers the Parent Protection Lock (waives future payments if something happens to you).",
    )
  }

  if (profile.payoutPreference === 'five-year-stream') {
    dhanScore += 35
    reasons.push(
      'You preferred receiving 5 steady annual payouts plus a final lump sum—POS-Aviva Dhan Suraksha pays 1.5× your yearly contribution for 5 straight years + 7× lump sum at the end.',
    )
  } else if (profile.payoutPreference === 'lump-sum') {
    bimaScore += 22
    reasons.push(
      'You want a guaranteed lump-sum corpus—LIC’s Bima Jyoti adds a locked-in ₹50 per ₹1,000 (+5% of your base goal) every single policy year.',
    )
  }

  if (profile.flexibilityPriority === 'loan-liquidity') {
    bimaScore += 28
    reasons.push(
      'Emergency liquidity matters to you—LIC’s Bima Jyoti lets you borrow up to 90% of cash value after just 2 years without breaking your plan.',
    )
  } else if (profile.flexibilityPriority === 'zero-hassle-pos') {
    dhanScore += 28
    reasons.push(
      'You wanted zero-hassle onboarding—POS-Aviva Dhan Suraksha is a Point-of-Sale plan designed for simple, no-medical-hurdle enrollment.',
    )
  }

  if (profile.ageBracket === '18-30' && dhanScore >= bimaScore) {
    reasons.push(
      'Because you are in the 18–30 bracket, POS-Aviva Dhan Suraksha rewards you with its highest Guaranteed Terminal Bonus (+25% to +30% extra!).',
    )
  }

  const pickBima = bimaScore >= dhanScore
  const primary = pickBima ? POLICY_CATALOG['lic-bima-jyoti'] : POLICY_CATALOG['pos-aviva-dhan-suraksha']
  const runnerUp = pickBima ? POLICY_CATALOG['pos-aviva-dhan-suraksha'] : POLICY_CATALOG['lic-bima-jyoti']

  if (reasons.length === 0) {
    reasons.push(
      pickBima
        ? 'Combines +5% yearly guaranteed additions, 125% family life cover, and 2-year emergency loan access.'
        : 'Delivers a predictable 5-year annual income stream + 7× lump sum with simple Point-of-Sale onboarding.',
    )
  }

  return {
    result: {
      primary,
      runnerUp,
      matchScore: Math.min(98, Math.max(87, pickBima ? 64 + Math.round(bimaScore / 3) : 64 + Math.round(dhanScore / 3))),
      whyItFits: reasons.slice(0, 3),
      runnerUpContrast: pickBima
        ? 'Prefer a simpler Point-of-Sale setup (no medical hurdles) that pays out across 5 annual instalments + a 7× lump sum? Check POS-Aviva Dhan Suraksha.'
        : "Want emergency loan access after 2 years, 125% life cover, or a child's plan with Parent Waiver? Switch to LIC's Bima Jyoti.",
      recommendedPayoutId: pickBima
        ? profile.payoutPreference === 'monthly-income'
          ? 'settlement-instalments'
          : 'maturity-lump-sum'
        : 'five-year-structured',
      recommendedCoverShapeId: pickBima ? 'guaranteed-additions-5pct' : 'guaranteed-pos',
      recommendedPaymentId: pickBima ? 'limited-ppt' : 'limited-annual',
      recommendedHorizon: pickBima ? '15 Years' : 'Medium Goal + 5-Yr Payout',
      recommendedBoosters: pickBima
        ? profile.whoFor === 'child-future'
          ? ['parent-waiver']
          : ['accident-disability']
        : [],
    },
    primaryScore: pickBima ? bimaScore : dhanScore,
    runnerUpScore: pickBima ? dhanScore : bimaScore,
  }
}

export function computeRecommendation(
  profile: BuyerMotiveProfile,
  extraSpecs: PolicyProductSpec[] = [],
): RecommendationResult {
  const builtin = computeBuiltInRecommendation(profile)
  if (!extraSpecs.length) return builtin.result

  const isSavings = profile.category === 'savings' || profile.whoFor === 'child-future' || profile.whoFor === 'self-milestone'
  const scoredCustom = extraSpecs
    .map((spec) => scoreCustomSpec(spec, profile, isSavings))
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.score - a.score)

  const topCustom = scoredCustom[0]
  if (!topCustom) return builtin.result

  if (topCustom.score > builtin.primaryScore) {
    const p = topCustom.spec
    return {
      primary: p,
      runnerUp: builtin.result.primary,
      matchScore: Math.min(98, Math.max(87, 62 + Math.round(topCustom.score / 3))),
      whyItFits: topCustom.reasons.slice(0, 3),
      runnerUpContrast: `Prefer a built-in flagship benchmark? Compare ${builtin.result.primary.name} (${builtin.result.primary.insurer}).`,
      recommendedPayoutId: p.payoutOptions[0]?.id ?? 'lump-sum',
      recommendedCoverShapeId: p.coverShapes[0]?.id ?? 'standard-cover',
      recommendedPaymentId: p.paymentOptions[0]?.id ?? 'regular',
      recommendedHorizon: p.horizonOptions[0] ?? '20 Years',
      recommendedBoosters: p.boosters[0] ? [p.boosters[0].id] : [],
    }
  }

  if (topCustom.score >= builtin.runnerUpScore) {
    return {
      ...builtin.result,
      runnerUp: topCustom.spec,
      runnerUpContrast: `Also consider ${topCustom.spec.name} (${topCustom.spec.insurer}) — ${topCustom.spec.oneLinePlain}`,
    }
  }

  return builtin.result
}

/* Natural-language helper for free-text questions & motive detection */
export function answerFreeTextQuery(input: string, currentProfile: BuyerMotiveProfile): {
  reply: string
  detectedUpdates?: Partial<BuyerMotiveProfile>
} {
  const q = input.toLowerCase()
  const updates: Partial<BuyerMotiveProfile> = {}

  // Detect life motives from natural speech
  if (/home loan|mortgage|emi|debt|housing loan/.test(q)) {
    updates.category = 'protection'
    updates.whoFor = 'loan-shield'
    updates.protectionScale = 'loan-linked'
  } else if (/child|daughter|son|kid|college|education|school|marriage/.test(q)) {
    updates.category = 'savings'
    updates.whoFor = 'child-future'
    updates.flexibilityPriority = 'child-waiver'
  } else if (/save|saving|maturity|return|wealth|goal|guaranteed/.test(q) && !/no return/.test(q)) {
    updates.category = 'savings'
  } else if (/protect|term|family safe|die|death|if something happens|income replace/.test(q)) {
    updates.category = 'protection'
  }

  // Answer specific policy / jargon questions in plain English!
  if (/stop pay|miss|can't pay|cant pay|lose money|lapse/.test(q)) {
    return {
      reply:
        '**Great question—life happens!** First, every plan gives you a **15 to 30-day grace buffer** with full cover intact. In our **Savings plans**, once you pay for **2 years (LIC Bima Jyoti)** or **3 years (POS-Aviva Dhan Suraksha)**, you *never* lose everything if you stop—your plan stays alive on a reduced ("Paid-Up") basis or can be cashed out. On **Protection plans**, you get **5 years to restart** a missed plan, and Single/Limited Pay even refund unused cover if you exit early!',
      detectedUpdates: Object.keys(updates).length ? updates : undefined,
    }
  }

  if (/loan|borrow|emergency cash|withdraw/.test(q) && !/home loan|mortgage/.test(q)) {
    return {
      reply:
        '**Emergency Cash Access:** **LIC’s Bima Jyoti** lets you borrow up to **90% of your plan’s cash value** after just **2 full years** of payments—without cancelling your goal! Pure protection plans (*Aviva Life Shield* & *LIC Jeevan Raksha*) and *POS-Aviva Dhan Suraksha* do not offer loans, though *Dhan Suraksha* can be cashed out after 3 years.',
      detectedUpdates: { ...updates, flexibilityPriority: 'loan-liquidity' },
    }
  }

  if (/medical|test|blood|document|proof|evidence|kyc|id/.test(q)) {
    return {
      reply:
        '**Zero paperwork right now!** We don’t ask for IDs, income slips, or medical reports here—our only job right now is matching the right product to *why* you’re buying. Any age/health/income proofs only come later when calculating your exact rupee quote. *(Tip: **POS-Aviva Dhan Suraksha** is specifically built for simplified Point-of-Sale onboarding without routine medical hurdles!)*',
      detectedUpdates: Object.keys(updates).length ? updates : undefined,
    }
  }

  if (/difference|compare|protection vs saving|which type/.test(q)) {
    return {
      reply:
        'Think of it this way:\n• **Pure Safety Net (Protection)** — *Aviva Life Shield Premium* & *LIC Jeevan Raksha*: Like a seatbelt. Low cost, huge cover for your family if you aren’t around, ₹0 back if you outlive it.\n• **Guaranteed Goal + Safety Net (Savings)** — *LIC Bima Jyoti* & *POS-Aviva Dhan Suraksha*: You build a 100% market-safe payout for a future goal (like college or retirement) *while* keeping your family protected along the way.',
      detectedUpdates: Object.keys(updates).length ? updates : undefined,
    }
  }

  if (/waiver|rider|booster|disability|illness/.test(q)) {
    return {
      reply:
        '**Safety Boosters ("Riders")** are optional add-ons:\n• **Pause Payments if Disabled** (*Aviva Life Shield*): Waives all future bills if an accident permanently disables you.\n• **Terminal Illness Advance** (*Aviva Lump-Sum*): Built-in! Pays 50% upfront (up to ₹1 Cr) on terminal diagnosis.\n• **Parent Protection Lock** (*LIC Bima Jyoti*): If saving for a minor child, LIC waives remaining payments if something happens to you—your child still gets 100% of the goal!',
      detectedUpdates: Object.keys(updates).length ? updates : undefined,
    }
  }

  if (Object.keys(updates).length > 0) {
    const summaryBit =
      updates.whoFor === 'loan-shield'
        ? "Got it—protecting your family from a **loan/EMI burden** points strongly toward a customizable Safety Net (especially Aviva's Loan-Protector cover!)."
        : updates.whoFor === 'child-future'
          ? "Got it—planning for your **child's milestone** points toward Guaranteed Goal Savings (especially LIC's Bima Jyoti with Parent Protection Lock or POS-Aviva's 5-year tuition stream!)."
          : updates.category === 'savings'
            ? 'Noted—you want **guaranteed money coming back for a future goal** alongside family cover.'
            : 'Noted—your priority is a **strong financial safety net** for your loved ones.'

    return {
      reply: `${summaryBit} Let's capture just a couple more preferences below so you can lock in your exact plan configuration!`,
      detectedUpdates: updates,
    }
  }

  const merged = { ...currentProfile, ...updates }
  const rec = computeRecommendation(merged)
  return {
    reply: `Here’s the plain-English takeaway: all 4 plans in our catalog are **100% market-safe** (zero stock-market risk) and include a **15–30 day Free-Look return window**. Based on what we know so far, **${rec.primary.name}** is leading the pack. Tap an option below or tell me what matters most to you!`,
  }
}
