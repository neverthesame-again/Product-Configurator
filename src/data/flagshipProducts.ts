import type { DocCategory, DocSummary, Product, ProductConfig, RateTable, Row, ValidationField, WorkflowDoc } from './mock'

export interface FlagshipHighlight {
  label: string
  value: string
  detail: string
}

export interface FlagshipMeta {
  id: string
  slug: string
  tagline: string
  shortDescription: string
  accent: 'emerald' | 'amber' | 'indigo' | 'violet'
  badge: string
  bestFor: string[]
  keyMetricLabel: string
  keyMetricValue: string
  highlights: FlagshipHighlight[]
  howItWorks: { step: string; title: string; detail: string }[]
  sourcePdf: string
  pdfPages: number
  pdfSizeBytes: number
  comparison: {
    coverType: string
    payoutStyle: string
    riders: string
    surrenderLoan: string
    freeLook: string
    gracePeriod: string
    waitingPeriod: string
  }
}

const PD = 'Policy Document'
const PF = 'Product Filing Document'
const PR = 'Proposal Form'
const CL = 'Claim Document'

const makeRows = (prefix: string, keys: string[], data: string[][]): Row[] =>
  data.map((r, i) => ({ id: `${prefix}-${i + 1}`, ...Object.fromEntries(keys.map((k, j) => [k, r[j]])) }))

const attr = (
  prefix: string,
  event: string,
  name: string,
  dataType: string,
  mandatory: string,
  defaultValue: string,
  description: string,
  sourceDoc: string,
  sourcePage: string,
): Row => ({
  id: `${prefix}-${event}-${name}`.replace(/\s+/g, '-').toLowerCase(),
  event,
  name,
  dataType,
  mandatory,
  defaultValue,
  description,
  sourceDoc,
  sourcePage,
})

/* ============================================================================
 * 1. THE 4 FLAGSHIP PRODUCTS (EXTRACTED FROM THE PROVIDED POLICY PDFS)
 * ========================================================================== */

export const FLAGSHIP_PRODUCTS: Product[] = [
  {
    id: 'lic-jeevan-arogya',
    name: "LIC's Jeevan Arogya",
    insurer: 'Life Insurance Corporation of India',
    uin: '512N266V03',
    type: 'Health',
    lob: 'Individual',
    updated: '2026-12-17',
    status: 'Active',
    featured: true,
  },
  {
    id: 'lic-bima-jyoti',
    name: "LIC's Bima Jyoti",
    insurer: 'Life Insurance Corporation of India',
    uin: '512N339V01',
    type: 'Savings',
    lob: 'Individual',
    updated: '2026-12-17',
    status: 'Active',
    featured: true,
  },
  {
    id: 'aviva-life-shield-premium',
    name: 'Aviva Life Shield Premium',
    insurer: 'Aviva Life Insurance Company India Ltd.',
    uin: '122N136V01',
    type: 'Protection',
    lob: 'Individual',
    updated: '2026-12-17',
    status: 'Active',
    featured: true,
  },
  {
    id: 'pos-aviva-dhan-suraksha',
    name: 'POS-Aviva Dhan Suraksha',
    insurer: 'Aviva Life Insurance Company India Ltd.',
    uin: 'POS-AVIVA-DS-01',
    type: 'Savings',
    lob: 'Individual',
    updated: '2026-12-17',
    status: 'In Review',
    featured: true,
  },
]

export const FLAGSHIP_META: Record<string, FlagshipMeta> = {
  'lic-jeevan-arogya': {
    id: 'lic-jeevan-arogya',
    slug: 'lic-jeevan-arogya',
    tagline: 'Fixed-Benefit Family Health Shield with Auto-Growing Daily Cash & 140 Major Surgeries',
    shortDescription:
      'A non-linked, non-participating individual health plan that pays fixed lump-sum hospital cash, ICU, major surgical, and day-care benefits regardless of actual medical bills—covering self, spouse, children, and parents.',
    accent: 'emerald',
    badge: 'Fixed-Benefit Health',
    bestFor: ['Families seeking cash protection beyond indemnity cover', 'Covering parents, parents-in-law & children in one policy', 'No-claim bonus with zero upper cap'],
    keyMetricLabel: 'Major Surgical Cover',
    keyMetricValue: '100× Daily Benefit',
    highlights: [
      { label: 'Hospital & ICU Cash', value: '1× Ward · 2× ICU', detail: 'Paid per 24 hrs (up to 720 days lifetime; Day 1 paid for stays ≥ 7 days)' },
      { label: 'Surgical Protection', value: '140 Major + 140 Day Care', detail: 'Up to 100× ADB for major surgeries & 5× ADB for day care procedures' },
      { label: 'Auto Step-Up + NCB', value: '+5%/yr + 5% NCB', detail: 'Annual 5% step-up up to 1.5× IDB plus uncapped 5% No Claim Bonus every 3 yrs' },
    ],
    howItWorks: [
      { step: '01', title: 'Select Initial Daily Benefit', detail: 'Pick your base daily cash benefit and include spouse, children, and parents/in-laws on one schedule.' },
      { step: '02', title: 'Watch Cover Grow Automatically', detail: 'Your Applicable Daily Benefit rises +5% every policy year (up to 1.5×) plus +5% No Claim Benefit every 3 years.' },
      { step: '03', title: 'Fixed Lump-Sum Claims + Quick Cash', detail: 'Receive fixed payouts regardless of actual bills, plus 50% Quick Cash advance for Cat 1 & 2 surgeries.' },
    ],
    sourcePdf: "Sample Policy Document_LIC's Jeevan Arogya_UIN_512N266V03_2020-21.pdf",
    pdfPages: 31,
    pdfSizeBytes: 2_840_000,
    comparison: {
      coverType: 'Fixed-Benefit Health (Non-Linked, Non-Par)',
      payoutStyle: 'Daily Hospital/ICU Cash + 140 Major Surgeries + 140 Day Care',
      riders: 'Term Assurance & Accident Benefit (PI & Spouse)',
      surrenderLoan: 'No Surrender · No Loan · No Assignment',
      freeLook: '15 days from receipt',
      gracePeriod: '30 days (Yearly / Half-Yearly)',
      waitingPeriod: '90 days sickness · 2 yrs specific · 0 days accident',
    },
  },
  'lic-bima-jyoti': {
    id: 'lic-bima-jyoti',
    slug: 'lic-bima-jyoti',
    tagline: 'Guaranteed Savings Powerhouse with ₹50 per ₹1,000 Annual Guaranteed Additions',
    shortDescription:
      'A non-linked, non-participating individual savings plan combining life protection with guaranteed yearly additions, flexible instalment settlement options, policy loans up to 90%, and 5 optional riders.',
    accent: 'amber',
    badge: 'Guaranteed Savings',
    bestFor: ['Goal-based savers wanting 100% guaranteed returns', 'Parents securing a minor child with automatic vesting at 18', 'Policyholders needing loan liquidity (up to 90% SV)'],
    keyMetricLabel: 'Guaranteed Additions',
    keyMetricValue: '₹50 / ₹1,000 SA / yr',
    highlights: [
      { label: 'Guaranteed Additions', value: '₹50 per ₹1,000 BSA', detail: 'Accrues every in-force policy year for predictable wealth creation' },
      { label: 'Death Protection', value: '125% BSA or 7× AP', detail: 'Plus all accrued Guaranteed Additions (min 105% of total premiums paid)' },
      { label: 'Liquidity & Riders', value: '90% Loan · 5 Riders', detail: 'Surrender & loan after 2 yrs; 5/10/15-yr settlement instalments available' },
    ],
    howItWorks: [
      { step: '01', title: 'Choose Sum Assured & Term', detail: 'Pick Basic Sum Assured, Policy Term (15–20 yrs), payment frequency, and up to 5 optional riders.' },
      { step: '02', title: 'Earn ₹50/₹1,000 Every Year', detail: 'Guaranteed Additions automatically stack onto your policy at the end of every in-force year.' },
      { step: '03', title: 'Lump Sum or 5/10/15-Yr Income', detail: 'Receive Basic Sum Assured + Accrued Guaranteed Additions at maturity—or spread over instalments.' },
    ],
    sourcePdf: "LIC's Bima Jyoti_UIN_512N339V01_Policy_Document.pdf",
    pdfPages: 17,
    pdfSizeBytes: 1_920_000,
    comparison: {
      coverType: 'Guaranteed Savings (Non-Linked, Non-Par)',
      payoutStyle: 'BSA + ₹50/₹1,000/yr GA (Lump Sum or 5/10/15-yr Instalments)',
      riders: '5 Riders (ADDB/AB, Term, Critical Illness, PWB)',
      surrenderLoan: 'After 2 full yrs · Loan up to 90% SV (in-force)',
      freeLook: '15 days (30 days online)',
      gracePeriod: '30 days (Y/HY/Q) · 15 days (Monthly)',
      waitingPeriod: '90 days for POSP-LI non-accidental death',
    },
  },
  'aviva-life-shield-premium': {
    id: 'aviva-life-shield-premium',
    slug: 'aviva-life-shield-premium',
    tagline: 'Pure Risk Term Fortress with 3 Payout Modes, Increasing Cover & Terminal Illness Advance',
    shortDescription:
      'A high-flexibility pure risk life protection plan offering Lump-Sum, 10-Year Monthly Income, or 50:50 payouts—paired with Flat, Increasing (+50%), or Decreasing Sum Assured and Early Exit protection.',
    accent: 'indigo',
    badge: 'Pure Term Protection',
    bestFor: ['Primary earners protecting family lifestyle & home loans', 'Customers wanting monthly income replacement for 10 years', 'Limited/Single-pay buyers wanting an Early Exit Value option'],
    keyMetricLabel: 'Max Cover Growth',
    keyMetricValue: 'Up to 150% SA',
    highlights: [
      { label: '3 Death Payout Modes', value: 'Lump / Income / 50:50', detail: '100% lump sum, 1% SA/mo for 10 yrs (120%), or 50% lump + 1% of half monthly' },
      { label: 'Terminal Illness Cover', value: '50% Advance (≤ ₹1 Cr)', detail: 'Built into Protect Lump-Sum option + all future premiums waived' },
      { label: 'Early Exit Benefit', value: 'F = 60% / 80%', detail: 'Available for Limited Pay (60%) & Single Pay (80%) after full PPT' },
    ],
    howItWorks: [
      { step: '01', title: 'Pick Payout & Cover Trajectory', detail: 'Choose Lump-Sum, Income, or 50:50 payout and select Flat, Increasing (+10%/5yr), or Decreasing cover.' },
      { step: '02', title: 'Add Accidental & PTD Shields', detail: 'Enhance with Accidental Death Benefit (up to ₹50L) and Permanent Total Disability Premium Waiver (up to ₹1 Cr).' },
      { step: '03', title: 'Uninterrupted Family Security', detail: 'Guaranteed tax-efficient protection with 5-year revival window and Early Exit Value on Limited/Single Pay.' },
    ],
    sourcePdf: 'Aviva_Life_Shield_Premium_UIN_122N136V01_Policy_Document.pdf',
    pdfPages: 27,
    pdfSizeBytes: 2_380_000,
    comparison: {
      coverType: 'Pure Risk Term Life (Non-Linked, Non-Par)',
      payoutStyle: 'Lump-Sum, 1% Monthly×10 yrs (120%), or 50:50 Hybrid',
      riders: '2 Add-Ons: Accidental Death (≤₹50L) & PTD Waiver (≤₹1Cr)',
      surrenderLoan: 'No Surrender/Loan · Early Exit Value (Single/Limited Pay)',
      freeLook: '15 days (30 days Distance / Electronic)',
      gracePeriod: '30 days (Y/HY) · 15 days (Monthly)',
      waitingPeriod: '12-month suicide clause · 180-day PTD persistence',
    },
  },
  'pos-aviva-dhan-suraksha': {
    id: 'pos-aviva-dhan-suraksha',
    slug: 'pos-aviva-dhan-suraksha',
    tagline: 'Simple POS Savings & 5-Year Guaranteed Income Plan with Age-Based Terminal Bonus',
    shortDescription:
      'A straightforward Point-of-Sales limited-pay annual plan designed to be easy to understand—delivering 5 guaranteed annual payouts of 1.5× AP, a 7× AP final lump sum, and up to 30% Guaranteed Terminal Benefit.',
    accent: 'violet',
    badge: 'POS Assured Income',
    bestFor: ['First-time buyers wanting simple, paper-light POS onboarding', 'Savers seeking structured 5-year annual cashflows + lump sum', 'High surrender protection reaching 100% of premiums by Year 11'],
    keyMetricLabel: 'Guaranteed Payout',
    keyMetricValue: '14.5× AP + Bonus',
    highlights: [
      { label: '5-Yr Payout Stream', value: '5 × 1.5× AP + 7× AP', detail: 'Five annual instalments of 1.5× Annual Premium plus 7× AP final lump sum' },
      { label: 'Terminal Bonus', value: '6% to 30% of AP', detail: 'Age-linked Guaranteed Terminal Benefit paid with the final payout' },
      { label: 'Surrender Protection', value: '30% → 100% GSV', detail: 'Guaranteed Surrender Value scales from 30% in Yr 3 to 100% in Yr 11' },
    ],
    howItWorks: [
      { step: '01', title: 'Simple Limited-Pay Annual Plan', detail: 'Pay fixed annual premiums with zero complex medicals under streamlined POS rules.' },
      { step: '02', title: 'Protected Every Step', detail: 'Death cover of ≥10× Annual Premium (90-day POS waiting period for non-accidental death) + Paid-up from Year 3.' },
      { step: '03', title: '5-Year Income + Lump Sum Finale', detail: 'Collect 1.5× AP every year for 5 years, culminating in a 7× AP lump sum + Guaranteed Terminal Benefit.' },
    ],
    sourcePdf: 'POS_Aviva_Dhan_Suraksha_Policy_Document.pdf',
    pdfPages: 17,
    pdfSizeBytes: 1_640_000,
    comparison: {
      coverType: 'POS Limited-Pay Savings (Non-Linked, Non-Par)',
      payoutStyle: '5 Annual × 1.5× AP + 7× AP Lump Sum + 6%–30% GTB',
      riders: 'None (Streamlined POS Product)',
      surrenderLoan: 'GSV from Yr 3 (30%→100% by Yr 11) · No Loan',
      freeLook: '15 days (30 days Distance Marketing)',
      gracePeriod: '30 days (Annual mode)',
      waitingPeriod: '90 days POS waiting period (non-accidental)',
    },
  },
}

/* ============================================================================
 * 2. AUTHENTIC PRODUCT CONFIGURATIONS PER PRODUCT
 * ========================================================================== */

const JEEVAN_AROGYA_CONFIG: ProductConfig = {
  basic: {
    insurer: 'Life Insurance Corporation of India',
    name: "LIC's Jeevan Arogya",
    uin: '512N266V03',
    launchDate: '2020-05-01',
    approvedOn: '2020-04-15',
    type: 'Health',
    lob: 'Individual',
    unitLinked: 'Non-ULIP',
    participation: 'Non-Participating',
  },
  benefits: [
    {
      id: 'ja-b1',
      name: 'Hospital Cash Benefit (HCB)',
      description: 'Fixed daily cash payable on hospitalization exceeding 24 consecutive hours regardless of actual medical bills: 1× Applicable Daily Benefit (ADB) in general/special ward and 2× ADB in ICU.',
      eligibility: 'Principal Insured, Spouse, Children, Parents & Parents-in-law; hospitalization within India',
      conditions: 'First 24 hrs excluded if stay < 7 days; paid from Day 1 if stay ≥ 7 days. Max 30 days (15 ICU) in Yr 1; 90 days (45 ICU) Yr 2+; Lifetime max 720 days (360 ICU).',
      events: 'Claim Registration, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '8',
    },
    {
      id: 'ja-b2',
      name: 'Major Surgical Benefit (MSB)',
      description: 'Lump-sum percentage (100% / 60% / 40% / 20%) of Major Surgical Benefit Sum Assured (= 100× ADB) for 140 specified major surgeries across 15 body systems.',
      eligibility: 'All insured members covered under the schedule; surgery performed in India',
      conditions: 'Annual cap 100% MSB SA; Lifetime cap 800% MSB SA. Same surgery payable once only. Cat 1 & 2 include ₹1,000 ambulance benefit + 1-year total premium waiver.',
      events: 'Claim Registration, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '9',
    },
    {
      id: 'ja-b3',
      name: 'Day Care Procedure Benefit',
      description: 'Fixed lump sum equal to 5× Applicable Daily Benefit for undergoing any of the 140 listed Day Care Surgeries in a Hospital or registered Day Care Centre.',
      eligibility: 'All insured members; procedure listed in Day Care Annexure',
      conditions: 'Max 3 procedures per Policy Year and 24 procedures lifetime per insured. No HCB payable for the same Day Care Procedure.',
      events: 'Claim Registration, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '9',
    },
    {
      id: 'ja-b4',
      name: 'Other Surgical Benefit (OSB)',
      description: 'Daily benefit equal to 2× Applicable Daily Benefit for surgeries not listed under MSB or Day Care that require hospitalization exceeding 24 consecutive hours.',
      eligibility: 'All insured members; hospitalization in India',
      conditions: 'Max 15 days in Policy Year 1; 45 days in Year 2+; Lifetime cap 360 days per insured.',
      events: 'Claim Registration, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '9',
    },
    {
      id: 'ja-b5',
      name: 'Auto-Step-Up & No Claim Benefit',
      description: 'Automatic +5% of Initial Daily Benefit added to ADB every policy anniversary (up to 1.5× IDB), plus an uncapped +5% of IDB No Claim Benefit after every claim-free 3-year Automatic Renewal cycle.',
      eligibility: 'All in-force policies at anniversary / 3-year Automatic Renewal Date',
      conditions: 'No Claim Benefit applies only if no claim was made for any insured between two Automatic Renewal Dates; no maximum cap on NCB growth.',
      events: 'Policy Renewal',
      sourceDoc: PD,
      sourcePage: '5',
    },
    {
      id: 'ja-b6',
      name: 'Quick Cash Facility',
      description: '50% advance payment of eligible Major Surgical Benefit amount credited directly to PI bank account during hospitalization at listed network hospitals for Category 1 & 2 surgeries.',
      eligibility: 'Any insured undergoing Cat 1 or Cat 2 MSB surgery at a network hospital',
      conditions: 'Subject to Corporation approval; advance amount adjusted against final MSB claim settlement.',
      events: 'Claim Registration, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '17',
    },
  ],
  riders: [
    {
      id: 'ja-r1',
      name: "LIC's New Term Assurance Rider (512B210V01)",
      description: 'Provides lump-sum death benefit cover on the life of Principal Insured and/or Insured Spouse (base policy has no death benefit).',
      eligibility: 'Principal Insured & Insured Spouse only; available at inception/inclusion only',
      premiumType: 'Level',
      events: 'Create Proposal, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '10',
    },
    {
      id: 'ja-r2',
      name: "LIC's Accident Benefit Rider (512B203V03)",
      description: 'Additional accidental death cover on top of New Term Assurance Rider for Principal Insured and/or Insured Spouse.',
      eligibility: 'Requires New Term Assurance Rider; min 5 yrs outstanding PPT; before age 65',
      premiumType: 'Level',
      events: 'Create Proposal, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '10',
    },
  ],
  attributes: [
    attr('ja', 'Create Proposal', 'principalInsuredDob', 'Date', 'Mandatory', '—', 'DOB of Principal Insured; drives base rate & cover expiry.', PD, '4'),
    attr('ja', 'Create Proposal', 'initialDailyBenefit', 'Decimal', 'Mandatory', '2000', 'Initial Daily Benefit (Rs.) chosen per insured member.', PD, '4'),
    attr('ja', 'Create Proposal', 'insuredMembersCount', 'Integer', 'Mandatory', '1', 'Number of lives covered (PI, Spouse, Children, Parents/In-laws).', PD, '4'),
    attr('ja', 'Create Proposal', 'spouseContinuityOption', 'Boolean', 'Optional', 'true', 'Option for surviving Insured Spouse to become PI on PI death/expiry.', PD, '8'),
    attr('ja', 'Modify Proposal', 'newMemberEventProof', 'Enum', 'Optional', '—', 'Marriage (within 6 mo) or childbirth/adoption (≥3 mo) inclusion proof.', PD, '16'),
    attr('ja', 'Issue Policy', 'automaticRenewalCycleYrs', 'Integer', 'Mandatory', '3', 'Base premium rates guaranteed for 3-year blocks until Automatic Renewal Date.', PD, '5'),
    attr('ja', 'Cancel Policy', 'freeLookWindowDays', 'Integer', 'Mandatory', '15', '15 days from receipt of Policy Document (proportionate risk deducted post-WP).', PD, '18'),
    attr('ja', 'Premium Payment', 'paymentMode', 'Enum', 'Mandatory', 'Yearly', 'Yearly or Half-Yearly payment mode with 30-day grace period.', PD, '11'),
    attr('ja', 'Policy Renewal', 'noClaimPeriodYears', 'Integer', 'Mandatory', '3', 'Claim-free 3-year cycle unlocks +5% IDB No Claim Benefit.', PD, '10'),
    attr('ja', 'Policy Renewal', 'revivalDelayDays', 'Integer', 'Optional', '0', '≤90 days delay → 45-day general WP; >90 days → 90-day general & fresh 2-yr specific WP.', PD, '13'),
    attr('ja', 'Claim Registration', 'claimCategory', 'Enum', 'Mandatory', 'HCB', 'HCB, MSB (Cat 1–4), Day Care Procedure, OSB, or Quick Cash.', PD, '8'),
    attr('ja', 'Claim Registration', 'hospitalizationHours', 'Integer', 'Mandatory', '24', 'Must exceed 24 continuous hrs (4+ hrs for part-day); ICU needs ≥4 hrs for combined day.', PD, '9'),
    attr('ja', 'Claim Registration', 'dischargeNotificationDays', 'Integer', 'Mandatory', '30', 'Written claim notification required within 30 days of discharge.', PD, '18'),
    attr('ja', 'Claim Settlement', 'surgeryCategory', 'Enum', 'Optional', 'Category 1', 'Cat 1 (100%), Cat 2 (60%), Cat 3 (40%), Cat 4 (20%) of MSB SA.', PD, '26'),
    attr('ja', 'Claim Settlement', 'quickCashAdvancePct', 'Decimal', 'Optional', '50', '50% advance of MSB for Cat 1 & 2 surgeries at network hospitals.', PD, '17'),
  ],
  validationRules: [
    { id: 'JA-VR01', name: 'General Waiting Period', description: '90-day general waiting period for sickness claims (none for accidents).', condition: 'cause == "Accident" OR daysSinceCoverStart >= 90', errorMessage: '90-day general waiting period for sickness is active.', event: 'Claim Registration', sourceDoc: PD, sourcePage: '13' },
    { id: 'JA-VR02', name: 'Specific 2-Year Waiting Period', description: '17 listed ailments (Cataract, Hernia, Piles, Gall/Kidney stones, etc.) have a 2-year waiting period.', condition: 'ailment IN specificList17 => yearsSinceCoverStart >= 2', errorMessage: '2-year specific waiting period applies to this condition.', event: 'Claim Registration', sourceDoc: PD, sourcePage: '13' },
    { id: 'JA-VR03', name: 'Pre-Existing Disease (48 Months)', description: 'Conditions diagnosed or treated within 48 months prior to cover are excluded unless disclosed & accepted.', condition: 'preExisting48Mo == false OR underwrittenAccepted == true', errorMessage: 'Undisclosed pre-existing condition (48-month lookback) is excluded.', event: 'Claim Registration', sourceDoc: PD, sourcePage: '14' },
    { id: 'JA-VR04', name: 'HCB Annual & Lifetime Caps', description: 'Hospital Cash capped at 30 days Yr 1, 90 days Yr 2+, and 720 days lifetime (ICU half of each).', condition: 'yr1Days <= 30 AND yr2PlusDays <= 90 AND lifetimeDays <= 720', errorMessage: 'Hospital Cash Benefit day limit exceeded for this insured.', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '11' },
    { id: 'JA-VR05', name: 'MSB Same-Surgery & Lifetime Cap', description: 'Same surgery payable once; annual cap 100% MSB SA; lifetime cap 800% MSB SA.', condition: 'annualMsbPct <= 100 AND lifetimeMsbPct <= 800 AND !priorSameSurgery', errorMessage: 'Major Surgical Benefit limit or duplicate surgery rule breached.', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '12' },
    { id: 'JA-VR06', name: 'Day Care Procedure Caps', description: 'Max 3 Day Care Procedures per year, 24 lifetime; no HCB payable concurrently.', condition: 'annualDayCare <= 3 AND lifetimeDayCare <= 24 AND hcbClaimed == false', errorMessage: 'Day Care Procedure annual/lifetime limit exceeded.', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '12' },
    { id: 'JA-VR07', name: 'No Surrender / No Loan / No Assignment', description: 'Jeevan Arogya acquires no paid-up, surrender, or loan value and prohibits assignment.', condition: 'surrenderAllowed == false AND loanAllowed == false AND assignmentAllowed == false', errorMessage: 'Surrender, policy loan, and assignment are not permitted under this health plan.', event: 'Surrender Policy', sourceDoc: PD, sourcePage: '16' },
    { id: 'JA-VR08', name: 'Rider Eligibility Dependency', description: 'Accident Benefit Rider requires New Term Assurance Rider and applies only to PI & Spouse.', condition: 'abRider => (termRider == true AND role IN ["PI","Spouse"] AND outstandingPPT >= 5)', errorMessage: 'Accident Benefit Rider requires Term Rider on PI/Spouse with ≥5 yrs PPT.', event: 'Create Proposal', sourceDoc: PD, sourcePage: '10' },
  ],
  calcRules: [
    { id: 'JA-CR01', name: 'Applicable Daily Benefit (ADB)', formula: 'MIN(1.5 × IDB, IDB + 0.05 × IDB × (policyYear − 1)) + (0.05 × IDB × claimFree3YrCycles)', inputs: 'initialDailyBenefit (IDB), policyYear, claimFree3YrCycles', output: 'applicableDailyBenefit (ADB)', event: 'Policy Renewal', sourceDoc: PD, sourcePage: '5' },
    { id: 'JA-CR02', name: 'Hospital Cash Payout', formula: 'IF stayDays < 7 THEN (wardDays − 1)×ADB + icuDays×2×ADB ELSE wardDays×ADB + icuDays×2×ADB', inputs: 'stayDays, wardDays, icuDays, applicableDailyBenefit', output: 'hospitalCashPayout', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '9' },
    { id: 'JA-CR03', name: 'Major Surgical Benefit Payout', formula: '(100 × ADB) × categoryPct(Cat1:100%, Cat2:60%, Cat3:40%, Cat4:20%) + IF Cat1|2 THEN 1000 Ambulance', inputs: 'applicableDailyBenefit, surgeryCategory, ambulanceIncurred', output: 'majorSurgicalPayout', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '9' },
    { id: 'JA-CR04', name: 'Day Care Procedure Payout', formula: '5 × applicableDailyBenefit', inputs: 'applicableDailyBenefit', output: 'dayCarePayout', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '9' },
    { id: 'JA-CR05', name: 'Other Surgical Benefit Payout', formula: '2 × applicableDailyBenefit × eligibleHospitalDays', inputs: 'applicableDailyBenefit, eligibleHospitalDays', output: 'otherSurgicalPayout', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '9' },
    { id: 'JA-CR06', name: 'Quick Cash Advance', formula: '0.50 × eligibleMajorSurgicalPayout (Cat 1 & Cat 2 at network hospitals)', inputs: 'eligibleMajorSurgicalPayout', output: 'quickCashAdvance', event: 'Claim Registration', sourceDoc: PD, sourcePage: '17' },
  ],
  terms: [
    { id: 'ja-t1', name: 'Free-Look Period', description: '15 days from receipt of Policy Document; proportionate risk premium (not applicable during waiting period), medical charges & stamp duty deducted.', event: 'Cancel Policy', sourceDoc: PD, sourcePage: '18' },
    { id: 'ja-t2', name: 'Grace Period', description: 'One calendar month but not less than 30 days for Yearly and Half-Yearly modes; policy lapses if unpaid.', event: 'Premium Payment', sourceDoc: PD, sourcePage: '11' },
    { id: 'ja-t3', name: 'Automatic Renewal & 3-Year Rate Guarantee', description: 'Base premium guaranteed for 3 years; reviewable on every 3rd policy anniversary with 90 days prior notice after IRDAI approval.', event: 'Policy Renewal', sourceDoc: PD, sourcePage: '11' },
    { id: 'ja-t4', name: 'Revival Window', description: 'Lapsed policy can be revived within 5 consecutive years with arrears, half-yearly compounding interest, and continued insurability.', event: 'Policy Renewal', sourceDoc: PD, sourcePage: '15' },
    { id: 'ja-t5', name: 'Claim Notification & Interest Penalty', description: 'Intimate within 30 days of discharge; claims unsettled beyond 30 days (45 days if investigated) attract interest at Bank Rate + 2%.', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '20' },
    { id: 'ja-t6', name: 'Child Migration & Family Addition', description: 'Spouse/in-laws addable within 6 months of marriage; children covered from 3 months age and can migrate to a new policy within 90 days of exit age.', event: 'Modify Proposal', sourceDoc: PD, sourcePage: '17' },
  ],
  rateTables: [
    {
      id: 'ja-msb-categories',
      name: 'Major Surgical Benefit Categories (140 Surgeries)',
      description: 'Percentage of Major Surgical Benefit Sum Assured (= 100× ADB) payable by surgery category from Pages 26–29.',
      columns: [
        { key: 'category', label: 'Category' },
        { key: 'payoutPct', label: '% of MSB SA', numeric: true },
        { key: 'perks', label: 'Extra Perks (Ambulance & Waiver)' },
        { key: 'examples', label: 'Example Covered Surgeries' },
      ],
      filterKey: 'category',
      sourcePage: '26',
      rows: makeRows('jamsb', ['category', 'payoutPct', 'perks', 'examples'], [
        ['Category 1', '100', '₹1,000 Ambulance + 1-Yr Premium Waiver + 50% Quick Cash', 'CABG, Heart/Lung/Liver/Renal Transplant, Major Surgery of Aorta, Bone Marrow Transplant, Craniotomy (malignant)'],
        ['Category 2', '60', '₹1,000 Ambulance + 1-Yr Premium Waiver + 50% Quick Cash', 'Permanent Pacemaker, Valve Repair, Splenectomy, Lobectomy, Radical Mastectomy, Limb Replantation'],
        ['Category 3', '40', 'Standard MSB lump sum', 'Coronary Angioplasty (2+ arteries), Joint Prosthetic Replacement (accident), Cholecystectomy, Total Nephrectomy'],
        ['Category 4', '20', 'Standard MSB lump sum', 'Bur-hole Drainage, Corneal/Retinal Trauma Repair, Amputation of Hand/Foot, Simple Mastectomy, TIPS Procedure'],
      ]),
    },
    {
      id: 'ja-benefit-limits',
      name: 'Benefit Limits & Annual/Lifetime Caps',
      description: 'Per-insured annual and lifetime limits specified in Part C Condition 6 (Pages 11–13).',
      columns: [
        { key: 'benefit', label: 'Benefit Type' },
        { key: 'year1', label: 'Year 1 Limit' },
        { key: 'year2Plus', label: 'Year 2+ Annual Limit' },
        { key: 'lifetime', label: 'Lifetime Max Limit' },
      ],
      filterKey: 'benefit',
      sourcePage: '11',
      rows: makeRows('jalim', ['benefit', 'year1', 'year2Plus', 'lifetime'], [
        ['Hospital Cash (Total)', '30 days', '90 days', '720 days'],
        ['Hospital Cash (ICU sub-limit)', '15 days', '45 days', '360 days'],
        ['Major Surgical Benefit', '100% MSB SA', '100% MSB SA', '800% MSB SA'],
        ['Day Care Procedures (140 listed)', '3 procedures', '3 procedures', '24 procedures'],
        ['Other Surgical Benefit (2× ADB)', '15 days', '45 days', '360 days'],
      ]),
    },
    {
      id: 'ja-adb-growth',
      name: 'ADB Auto Step-Up & No-Claim Progression',
      description: 'Illustrative Applicable Daily Benefit multiplier on Initial Daily Benefit (assuming claim-free renewals every 3 years).',
      columns: [
        { key: 'year', label: 'Policy Year' },
        { key: 'autoStep', label: 'Auto Step-Up (% IDB)', numeric: true },
        { key: 'ncbBonus', label: 'Cumulative NCB (% IDB)', numeric: true },
        { key: 'totalAdb', label: 'Total ADB (% IDB)', numeric: true },
      ],
      filterKey: 'year',
      sourcePage: '5',
      rows: makeRows('jaadb', ['year', 'autoStep', 'ncbBonus', 'totalAdb'], [
        ['Year 1', '100', '0', '100'],
        ['Year 2', '105', '0', '105'],
        ['Year 3', '110', '0', '110'],
        ['Year 4 (Post 1st Renewal)', '115', '5', '120'],
        ['Year 7 (Post 2nd Renewal)', '130', '10', '140'],
        ['Year 10 (Post 3rd Renewal)', '145', '15', '160'],
        ['Year 11 (Step-Up Cap Reached)', '150', '15', '165'],
        ['Year 13 (Post 4th Renewal)', '150', '20', '170'],
      ]),
    },
  ],
}

const BIMA_JYOTI_CONFIG: ProductConfig = {
  basic: {
    insurer: 'Life Insurance Corporation of India',
    name: "LIC's Bima Jyoti",
    uin: '512N339V01',
    launchDate: '2021-02-22',
    approvedOn: '2021-01-18',
    type: 'Savings',
    lob: 'Individual',
    unitLinked: 'Non-ULIP',
    participation: 'Non-Participating',
  },
  benefits: [
    {
      id: 'bj-b1',
      name: 'Guaranteed Additions',
      description: 'Guaranteed Additions at the rate of ₹50 per ₹1,000 Basic Sum Assured added to the policy at the end of each in-force policy year (full year in year of death).',
      eligibility: 'All in-force policies with due premiums paid',
      conditions: 'Ceases to accrue if premiums are not duly paid; proportionate addition in year of last premium on paid-up/surrender.',
      events: 'Premium Payment, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '8',
    },
    {
      id: 'bj-b2',
      name: 'Maturity Benefit (with Settlement Option)',
      description: 'Sum Assured on Maturity (= Basic Sum Assured) plus all accrued Guaranteed Additions payable on surviving the stipulated Date of Maturity.',
      eligibility: 'In-force policy surviving to maturity date',
      conditions: 'Option to receive in 5, 10, or 15-year instalments (exercised ≥3 months before maturity at 4.71% p.a. effective; not applicable for POSP-LI).',
      events: 'Claim Settlement',
      sourceDoc: PD,
      sourcePage: '7',
    },
    {
      id: 'bj-b3',
      name: 'Death Benefit (Lump Sum or Instalments)',
      description: 'After risk commencement: Sum Assured on Death (higher of 125% Basic Sum Assured or 7× Annualized Premium) + accrued Guaranteed Additions (≥105% of total premiums paid).',
      eligibility: 'In-force policy; before risk commencement (minors < 8 yrs) returns premiums paid excl. taxes/riders',
      conditions: 'Option to receive Death Benefit in 5, 10, or 15-year instalments (min ₹5,000/mo, ₹15,000/qtr, ₹25,000/hy, ₹50,000/yr).',
      events: 'Claim Registration, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '7',
    },
    {
      id: 'bj-b4',
      name: 'Policy Loan Facility',
      description: 'Liquidity through policy loan against surrender value after paying at least 2 full years of premiums.',
      eligibility: 'Policies with ≥ 2 full years premiums paid',
      conditions: 'Up to 90% of Surrender Value for in-force policies and 80% for paid-up policies; interest 9.5% p.a. compounding half-yearly (10Y G-Sec + 300 bps).',
      events: 'Issue Policy, Surrender Policy',
      sourceDoc: PD,
      sourcePage: '9',
    },
    {
      id: 'bj-b5',
      name: 'Extended Non-Forfeiture Death Protection',
      description: 'Auto cover continuation on death post-lapse: full Sum Assured on Death + GA paid within 6 months of FUP (if ≥3 yrs paid) or 12 months of FUP (if ≥5 yrs paid), less unpaid premiums + interest.',
      eligibility: 'Policies with ≥ 3 or ≥ 5 full years premiums paid (excludes suicide)',
      conditions: 'Does not apply to Riders; unpaid base premiums with revival interest & balance year premiums deducted.',
      events: 'Claim Settlement',
      sourceDoc: PD,
      sourcePage: '9',
    },
  ],
  riders: [
    { id: 'bj-r1', name: "LIC's Accidental Death & Disability Benefit Rider (512B209V02)", description: 'Lump sum on accidental death + disability benefit instalments & premium waiver.', eligibility: 'Min 5 yrs outstanding PPT, before age 65; mutually exclusive with Accident Benefit Rider; not for POSP-LI', premiumType: 'Level', events: 'Create Proposal, Claim Settlement', sourceDoc: PD, sourcePage: '7' },
    { id: 'bj-r2', name: "LIC's Accident Benefit Rider (512B203V03)", description: 'Additional accidental death benefit cover during PPT.', eligibility: 'Min 5 yrs outstanding PPT, before age 65; available from age 18 for minors; not for POSP-LI', premiumType: 'Level', events: 'Create Proposal, Claim Settlement', sourceDoc: PD, sourcePage: '7' },
    { id: 'bj-r3', name: "LIC's New Term Assurance Rider (512B210V01)", description: 'Additional life cover payable on death during policy term.', eligibility: 'Available at policy inception only; not for POSP-LI', premiumType: 'Level', events: 'Create Proposal, Claim Settlement', sourceDoc: PD, sourcePage: '7' },
    { id: 'bj-r4', name: "LIC's New Critical Illness Benefit Rider (512A212V02)", description: 'Lump sum payout on first diagnosis of covered critical illnesses.', eligibility: 'Available at policy inception only; not for POSP-LI', premiumType: 'Reviewable every 5 years', events: 'Create Proposal, Claim Registration', sourceDoc: PD, sourcePage: '7' },
    { id: 'bj-r5', name: "LIC's Premium Waiver Benefit Rider (512B204V03)", description: 'Waives future base premiums on death of proposer when Life Assured is a minor.', eligibility: 'Minor Life Assured only; min 5 yrs outstanding PPT; term = min(PPT, 25 − minor age)', premiumType: 'Level', events: 'Premium Payment', sourceDoc: PD, sourcePage: '7' },
  ],
  attributes: [
    attr('bj', 'Create Proposal', 'basicSumAssured', 'Decimal', 'Mandatory', '500000', 'Basic Sum Assured opted at inception; drives ₹50/₹1,000 Guaranteed Additions.', PD, '5'),
    attr('bj', 'Create Proposal', 'policyTerm', 'Integer', 'Mandatory', '15', 'Policy Term in years (15 to 20 years per GSV Annexure-4).', PD, '17'),
    attr('bj', 'Create Proposal', 'entryAgeNearerBirthday', 'Integer', 'Mandatory', '30', 'Age nearer birthday (min 90 days completed for age 0).', PD, '5'),
    attr('bj', 'Create Proposal', 'isPospChannel', 'Boolean', 'Mandatory', 'false', 'If true: 90-day waiting period applies, no riders & no Settlement Option.', PD, '7'),
    attr('bj', 'Issue Policy', 'riskCommencementRule', 'String', 'Mandatory', 'Immediate', 'Age < 8: 2 yrs from start or anniversary after age 8 (earlier). Age ≥ 8: Immediate.', PD, '7'),
    attr('bj', 'Issue Policy', 'dateOfVesting', 'Date', 'Optional', '—', 'Policy anniversary coinciding with/following age 18 for minor lives.', PD, '8'),
    attr('bj', 'Cancel Policy', 'freeLookDays', 'Integer', 'Mandatory', '15', '15 days offline / 30 days online purchase.', PD, '10'),
    attr('bj', 'Premium Payment', 'paymentMode', 'Enum', 'Mandatory', 'Yearly', 'Yearly, Half-Yearly, Quarterly (30d grace) or Monthly (15d grace).', PD, '8'),
    attr('bj', 'Policy Renewal', 'revivalInterestRate', 'Decimal', 'Mandatory', '9.5', '9.5% p.a. compounding half-yearly (≤ 10Y G-Sec + 300 bps).', PD, '9'),
    attr('bj', 'Surrender Policy', 'paidFullYears', 'Integer', 'Mandatory', '2', 'Minimum 2 full years premiums required for Paid-Up, Surrender, or Policy Loan.', PD, '9'),
    attr('bj', 'Claim Settlement', 'instalmentPeriodYears', 'Enum', 'Optional', 'Lump Sum', 'Lump Sum or 5 / 10 / 15-year instalments at 4.71% p.a. effective.', PD, '10'),
    attr('bj', 'Claim Settlement', 'deathIntimationDays', 'Integer', 'Mandatory', '90', 'Written death intimation with death certificate within 90 days.', PD, '12'),
  ],
  validationRules: [
    { id: 'BJ-VR01', name: 'Minor Risk Deferment', description: 'For entry age below 8, risk starts earlier of 2 years or age 8 anniversary.', condition: 'entryAge < 8 => riskStart = MIN(start + 2yrs, age8Anniversary)', errorMessage: 'Death before risk commencement returns premiums paid only.', event: 'Issue Policy', sourceDoc: PD, sourcePage: '7' },
    { id: 'BJ-VR02', name: 'Paid-Up & Surrender Threshold', description: 'At least 2 full years premiums must be paid to acquire Paid-Up, Surrender, or Loan eligibility.', condition: 'fullYearsPaid >= 2', errorMessage: 'Less than 2 full years paid; policy forfeits after grace period.', event: 'Surrender Policy', sourceDoc: PD, sourcePage: '8' },
    { id: 'BJ-VR03', name: 'POSP-LI Restrictions', description: 'POSP-LI policies cannot attach riders or elect Maturity Settlement Option and carry a 90-day waiting period.', condition: 'isPospChannel => (riders.length == 0 AND settlementOption == false)', errorMessage: 'Riders and Settlement Option are not available under POSP-LI.', event: 'Create Proposal', sourceDoc: PD, sourcePage: '7' },
    { id: 'BJ-VR04', name: 'Mutually Exclusive Accident Riders', description: 'Policyholder may opt for either ADDB Rider or Accident Benefit Rider, not both.', condition: '!(hasADDB && hasAB)', errorMessage: 'Choose either ADDB Rider or Accident Benefit Rider, not both.', event: 'Create Proposal', sourceDoc: PD, sourcePage: '7' },
    { id: 'BJ-VR05', name: 'Loan LTV Limit', description: 'Loan capped at 90% of Surrender Value (in-force) or 80% (paid-up).', condition: 'loanAmount <= surrenderValue × (isInForce ? 0.90 : 0.80)', errorMessage: 'Requested loan exceeds permissible LTV of Surrender Value.', event: 'Surrender Policy', sourceDoc: PD, sourcePage: '9' },
    { id: 'BJ-VR06', name: 'Minimum Instalment Floor', description: 'Death/Maturity instalment option requires min ₹5k/mo, ₹15k/qtr, ₹25k/hy, or ₹50k/yr.', condition: 'instalmentAmt >= minFloor(mode)', errorMessage: 'Net claim amount below minimum instalment floor; payable as lump sum.', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '10' },
    { id: 'BJ-VR07', name: 'Suicide Exclusion (12 Months)', description: 'Suicide within 12 months of risk start or revival pays 80% of premiums paid (or SV on revival); exempt if age < 8.', condition: 'monthsSinceRiskOrRevival < 12 AND age >= 8 => payout = MAX(0.80 × TPP, SV)', errorMessage: 'Suicide exclusion applies within 12 months.', event: 'Claim Registration', sourceDoc: PD, sourcePage: '12' },
  ],
  calcRules: [
    { id: 'BJ-CR01', name: 'Annual Guaranteed Addition', formula: '(basicSumAssured / 1000) × 50 per completed in-force policy year', inputs: 'basicSumAssured, inForceYears', output: 'accruedGuaranteedAdditions', event: 'Premium Payment', sourceDoc: PD, sourcePage: '8' },
    { id: 'BJ-CR02', name: 'Sum Assured on Death', formula: 'MAX(1.25 × basicSumAssured, 7 × annualizedPremium) + accruedGA; Floor: 1.05 × totalPremiumsPaid', inputs: 'basicSumAssured, annualizedPremium, accruedGA, totalPremiumsPaid', output: 'deathBenefitPayable', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '7' },
    { id: 'BJ-CR03', name: 'Maturity Benefit', formula: 'basicSumAssured + (basicSumAssured / 1000 × 50 × policyTerm)', inputs: 'basicSumAssured, policyTerm', output: 'maturityBenefitPayable', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '7' },
    { id: 'BJ-CR04', name: 'Guaranteed Surrender Value (GSV)', formula: '(totalPremiumsPaid × gsvPremiumFactor(term, yr)) + (accruedGA × gsvGaFactor(term, yr))', inputs: 'totalPremiumsPaid, accruedGA, policyTerm, surrenderYear', output: 'guaranteedSurrenderValue', event: 'Surrender Policy', sourceDoc: PD, sourcePage: '9' },
    { id: 'BJ-CR05', name: 'Paid-Up Sum Assured', formula: 'sumAssured × (premiumsPaidPeriod / maxPremiumPayablePeriod) + accruedGA', inputs: 'sumAssured, premiumsPaidPeriod, maxPremiumPayablePeriod, accruedGA', output: 'paidUpBenefit', event: 'Surrender Policy', sourceDoc: PD, sourcePage: '9' },
    { id: 'BJ-CR06', name: 'Duplicate Policy Fee', formula: '₹75 preparation charge + ₹0.20 per ₹1,000 Sum Assured stamp charge', inputs: 'basicSumAssured', output: 'duplicatePolicyFee', event: 'Modify Proposal', sourceDoc: PD, sourcePage: '12' },
  ],
  terms: [
    { id: 'bj-t1', name: 'Free-Look Period', description: '15 days from receipt of Policy Document (30 days in case of online sale); proportionate risk, medical & stamp charges deducted.', event: 'Cancel Policy', sourceDoc: PD, sourcePage: '10' },
    { id: 'bj-t2', name: 'Grace Period', description: '30 days for Yearly, Half-Yearly, and Quarterly modes; 15 days for Monthly mode.', event: 'Premium Payment', sourceDoc: PD, sourcePage: '8' },
    { id: 'bj-t3', name: 'Revival Period & Rate', description: 'Within 5 consecutive years from first unpaid premium at 9.5% p.a. compounding half-yearly (10Y G-Sec + 300 bps).', event: 'Policy Renewal', sourceDoc: PD, sourcePage: '9' },
    { id: 'bj-t4', name: 'Settlement Commutation', description: 'Maturity instalment option can be commuted later for higher of discounted future instalments (≤6.71% p.a.) or original amount minus paid instalments.', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '11' },
    { id: 'bj-t5', name: 'Assignment & Nomination', description: 'Allowed as per Section 38 (Assignment) and Section 39 (Nomination) of the Insurance Act, 1938.', event: 'Create Proposal', sourceDoc: PD, sourcePage: '11' },
    { id: 'bj-t6', name: 'Section 45 Incontestability', description: 'No policy called in question after 3 years from issuance, risk commencement, revival, or rider date.', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '16' },
  ],
  rateTables: [
    {
      id: 'bj-gsv-premium',
      name: 'GSV Factors on Total Premiums Paid (Annexure-4)',
      description: 'Exact Guaranteed Surrender Value percentages on Total Premiums Paid by Policy Term (15–20 yrs) from Page 17.',
      columns: [
        { key: 'year', label: 'Policy Year' },
        { key: 't15', label: 'Term 15 (%)', numeric: true },
        { key: 't16', label: 'Term 16 (%)', numeric: true },
        { key: 't17', label: 'Term 17 (%)', numeric: true },
        { key: 't18', label: 'Term 18 (%)', numeric: true },
        { key: 't19', label: 'Term 19 (%)', numeric: true },
        { key: 't20', label: 'Term 20 (%)', numeric: true },
      ],
      filterKey: 'year',
      sourcePage: '17',
      rows: makeRows('bjgsvp', ['year', 't15', 't16', 't17', 't18', 't19', 't20'], [
        ['Year 1', '0.00', '0.00', '0.00', '0.00', '0.00', '0.00'],
        ['Year 2', '30.00', '30.00', '30.00', '30.00', '30.00', '30.00'],
        ['Year 3', '35.00', '35.00', '35.00', '35.00', '35.00', '35.00'],
        ['Year 4–7', '50.00', '50.00', '50.00', '50.00', '50.00', '50.00'],
        ['Year 8', '54.29', '53.75', '53.33', '53.00', '52.73', '52.50'],
        ['Year 10', '62.86', '61.25', '60.00', '59.00', '58.18', '57.50'],
        ['Year 12', '71.43', '68.75', '66.67', '65.00', '63.64', '62.50'],
        ['Year 14', '90.00', '76.25', '73.33', '71.00', '69.09', '67.50'],
        ['Year 15', '90.00', '90.00', '76.67', '74.00', '71.82', '70.00'],
        ['Year 18', '—', '—', '—', '90.00', '90.00', '77.50'],
        ['Year 20', '—', '—', '—', '—', '—', '90.00'],
      ]),
    },
    {
      id: 'bj-gsv-ga',
      name: 'GSV Factors on Accrued Guaranteed Additions (Annexure-4)',
      description: 'Exact GSV factors applied to accrued Guaranteed Additions from Page 17.',
      columns: [
        { key: 'year', label: 'Policy Year' },
        { key: 't15', label: 'Term 15 (%)', numeric: true },
        { key: 't16', label: 'Term 16 (%)', numeric: true },
        { key: 't18', label: 'Term 18 (%)', numeric: true },
        { key: 't20', label: 'Term 20 (%)', numeric: true },
      ],
      filterKey: 'year',
      sourcePage: '17',
      rows: makeRows('bjgsvga', ['year', 't15', 't16', 't18', 't20'], [
        ['Year 1–2', '0.00', '0.00', '0.00', '0.00'],
        ['Year 3', '17.66', '17.58', '17.03', '16.22'],
        ['Year 5', '18.16', '17.85', '17.58', '17.03'],
        ['Year 8', '19.93', '19.18', '18.16', '17.66'],
        ['Year 10', '21.99', '20.85', '19.18', '18.16'],
        ['Year 12', '25.05', '23.38', '20.85', '19.18'],
        ['Year 14', '30.00', '27.06', '23.38', '20.85'],
        ['Year 15', '35.00', '30.00', '25.05', '21.99'],
        ['Year 18', '—', '—', '35.00', '27.06'],
        ['Year 20', '—', '—', '—', '35.00'],
      ]),
    },
    {
      id: 'bj-instalments',
      name: 'Death & Maturity Instalment Minimums',
      description: 'Minimum instalment amounts and effective interest rates for 5/10/15-year settlement options (Pages 10–11).',
      columns: [
        { key: 'mode', label: 'Mode of Payment' },
        { key: 'minAmt', label: 'Minimum Instalment (₹)', numeric: true },
        { key: 'rate', label: 'Effective Interest Rate (% p.a.)', numeric: true },
      ],
      filterKey: 'mode',
      sourcePage: '10',
      rows: makeRows('bjinst', ['mode', 'minAmt', 'rate'], [
        ['Monthly', '5000', '4.71'],
        ['Quarterly', '15000', '4.71'],
        ['Half-Yearly', '25000', '4.71'],
        ['Yearly', '50000', '4.71'],
      ]),
    },
  ],
}

const AVIVA_SHIELD_CONFIG: ProductConfig = {
  basic: {
    insurer: 'Aviva Life Insurance Company India Ltd.',
    name: 'Aviva Life Shield Premium',
    uin: '122N136V01',
    launchDate: '2020-09-15',
    approvedOn: '2020-08-20',
    type: 'Protection',
    lob: 'Individual',
    unitLinked: 'Non-ULIP',
    participation: 'Non-Participating',
  },
  benefits: [
    {
      id: 'as-b1',
      name: 'Protect Lump-Sum + Terminal Illness Benefit',
      description: 'Pays 100% of Sum Assured on death. On Terminal Illness diagnosis (≤6 months life expectancy confirmed by 2 specialists), advances 50% of SA up to ₹1 Cr immediately + waives all future premiums + pays remaining SA on death.',
      eligibility: 'Protect Lump-Sum Plan Option; in-force policy',
      conditions: 'Terminal Illness excludes attempted suicide in Year 1 from inception or revival.',
      events: 'Claim Registration, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '8',
    },
    {
      id: 'as-b2',
      name: 'Protect Income Plan Option',
      description: 'Pays 1% of Sum Assured every month for 10 years (120 monthly instalments = 120% of Sum Assured) starting from the date of death.',
      eligibility: 'Protect Income Plan Option chosen at inception',
      conditions: 'First instalment paid on claim admission; remaining instalments on monthly death anniversaries.',
      events: 'Claim Registration, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '8',
    },
    {
      id: 'as-b3',
      name: 'Protect 50:50 Plan Option',
      description: 'Hybrid protection: pays 50% of Sum Assured as an immediate lump sum plus 1% of the remaining 50% SA every month for 10 years (total 110% SA).',
      eligibility: 'Protect 50:50 Plan Option chosen at inception',
      conditions: 'Immediate lump sum + first monthly instalment paid at claim admission; subsequent instalments monthly for 10 yrs.',
      events: 'Claim Registration, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '8',
    },
    {
      id: 'as-b4',
      name: 'Sum Assured Trajectory Options (Flat / Increasing / Decreasing)',
      description: 'Choose Flat SA, Increasing SA (+10% every 5th anniversary up to 150% max), or Decreasing SA (uniform annual reduction matching loan amortization).',
      eligibility: 'Selected at policy inception; locked for Policy Term',
      conditions: 'Option cannot be altered during the Policy Term once chosen.',
      events: 'Create Proposal, Issue Policy',
      sourceDoc: PD,
      sourcePage: '12',
    },
    {
      id: 'as-b5',
      name: 'Early Exit Benefit (Single & Limited Pay)',
      description: 'Allows voluntary early exit after all due premiums for the entire Premium Payment Term are paid: F × (Total Premiums Paid × Outstanding Months) / Original Policy Term Months.',
      eligibility: 'Single Premium (F = 80%) and Limited Premium (F = 60%) policies only',
      conditions: 'Not available for Regular Premium; policy terminates upon Early Exit Value payment.',
      events: 'Surrender Policy',
      sourceDoc: PD,
      sourcePage: '11',
    },
  ],
  riders: [
    {
      id: 'as-r1',
      name: 'Accidental Death Benefit Add-On Cover',
      description: 'Pays additional Accidental Death Benefit Sum Assured if death occurs solely and directly due to an accident within 180 days of occurrence.',
      eligibility: 'Opted at inception; capped at ₹50 Lakhs across all in-force ADB covers on the life',
      premiumType: 'Level',
      events: 'Create Proposal, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '9',
    },
    {
      id: 'as-r2',
      name: 'Waiver of Premium Benefit Add-On Cover (PTD)',
      description: 'Waives all future base & add-on premiums if the insured becomes Permanently Totally Disabled (loss of 2 limbs / sight in both eyes / 1 limb + 1 eye) due to an accident.',
      eligibility: 'Max cover ₹1 Crore per life; ceases at Age 75 or earlier death',
      premiumType: 'Level',
      events: 'Premium Payment, Claim Registration',
      sourceDoc: PD,
      sourcePage: '9',
    },
  ],
  attributes: [
    attr('as', 'Create Proposal', 'planOption', 'Enum', 'Mandatory', 'Protect Lump-Sum', 'Protect Lump-Sum, Protect Income, or Protect 50:50.', PD, '2'),
    attr('as', 'Create Proposal', 'sumAssuredType', 'Enum', 'Mandatory', 'Flat', 'Flat, Increasing (+10%/5yr up to 150%), or Decreasing Sum Assured.', PD, '3'),
    attr('as', 'Create Proposal', 'premiumPaymentType', 'Enum', 'Mandatory', 'Regular', 'Single Premium, Limited Premium, or Regular Premium.', PD, '2'),
    attr('as', 'Create Proposal', 'sumAssuredAtInception', 'Decimal', 'Mandatory', '10000000', 'Sum Assured at inception in INR.', PD, '3'),
    attr('as', 'Create Proposal', 'adbAddOnSumAssured', 'Decimal', 'Optional', '0', 'Accidental Death Benefit Add-On SA (capped at ₹50 Lakhs).', PD, '9'),
    attr('as', 'Issue Policy', 'mwpaTrustees', 'String', 'Optional', '—', 'Up to 3 Trustees configurable under Married Women’s Property Act, 1874.', PD, '4'),
    attr('as', 'Cancel Policy', 'freeLookDays', 'Integer', 'Mandatory', '15', '15 days standard; 30 days Distance Marketing / Electronic Policies.', PD, '11'),
    attr('as', 'Premium Payment', 'frequencyChangeFee', 'Decimal', 'Optional', '100', '₹100 + taxes with 30 days written notice before Policy Anniversary.', PD, '9'),
    attr('as', 'Policy Renewal', 'revivalInterestLimitedPay', 'Decimal', 'Mandatory', '9.0', '0% interest for Regular Pay; 9% p.a. compounded monthly for Limited Pay + ₹250 fee.', PD, '11'),
    attr('as', 'Surrender Policy', 'earlyExitFactorF', 'Decimal', 'Optional', '0.60', '60% for Limited Pay; 80% for Single Pay; 0% for Regular Pay.', PD, '11'),
    attr('as', 'Claim Registration', 'ptdPersistenceDays', 'Integer', 'Optional', '180', 'Permanent Total Disability must persist continuously for ≥180 days.', PD, '9'),
    attr('as', 'Claim Settlement', 'terminalIllnessCap', 'Decimal', 'Optional', '10000000', '50% of SA capped at ₹1 Crore under Protect Lump-Sum option.', PD, '8'),
  ],
  validationRules: [
    { id: 'AS-VR01', name: 'Sum Assured Option Immutability', description: 'Flat, Increasing, or Decreasing Sum Assured option cannot be changed after inception.', condition: 'policyStatus == "Issued" => sumAssuredTypeLocked == true', errorMessage: 'Sum Assured option cannot be changed during the Policy Term.', event: 'Modify Proposal', sourceDoc: PD, sourcePage: '12' },
    { id: 'AS-VR02', name: 'Accidental Death Add-On Cap', description: 'Total Accidental Death Benefit across all in-force covers is capped at ₹50 Lakhs.', condition: 'totalAdbCoverOnLife <= 5000000', errorMessage: 'Maximum Accidental Death Benefit is capped at ₹50 Lakhs.', event: 'Create Proposal', sourceDoc: PD, sourcePage: '9' },
    { id: 'AS-VR03', name: 'PTD Waiver Age & Cover Cap', description: 'Waiver of Premium Add-On is capped at ₹1 Crore per life and ceases at Age 75.', condition: 'ptdCover <= 10000000 AND insuredAge < 75', errorMessage: 'PTD Waiver cover max ₹1 Crore and ceases at Age 75.', event: 'Create Proposal', sourceDoc: PD, sourcePage: '9' },
    { id: 'AS-VR04', name: 'Early Exit Benefit Prerequisite', description: 'Early Exit Value applies only to Single/Limited Pay after all due PPT premiums are paid in full.', condition: 'paymentType IN ["Single","Limited"] AND allPptPremiumsPaid == true', errorMessage: 'Early Exit Benefit requires Single/Limited Pay with full PPT paid.', event: 'Surrender Policy', sourceDoc: PD, sourcePage: '11' },
    { id: 'AS-VR05', name: 'No Maturity, Surrender, or Loan', description: 'Pure risk term plan pays no maturity benefit, surrender value, or policy loan.', condition: 'maturityBenefit == 0 AND surrenderValue == 0 AND loanAllowed == false', errorMessage: 'Maturity benefit, surrender value, and loans are not applicable.', event: 'Surrender Policy', sourceDoc: PD, sourcePage: '12' },
    { id: 'AS-VR06', name: '180-Day Accident & PTD Rule', description: 'Accidental death must occur within 180 days of accident; PTD must persist ≥180 days.', condition: 'adbDays <= 180 AND ptdPersistenceDays >= 180', errorMessage: '180-day accidental death / PTD persistence requirement not met.', event: 'Claim Registration', sourceDoc: PD, sourcePage: '9' },
    { id: 'AS-VR07', name: 'Suicide Exclusion (12 Months)', description: 'Suicide within 12 months of RCD or revival returns 80% of Total Premiums Paid.', condition: 'cause == "Suicide" AND monthsSinceRcdOrRevival < 12 => payout = 0.80 × TPP', errorMessage: 'Suicide exclusion applies within 12 months.', event: 'Claim Registration', sourceDoc: PD, sourcePage: '15' },
  ],
  calcRules: [
    { id: 'AS-CR01', name: 'Increasing Sum Assured Schedule', formula: 'originalSA × MIN(1.50, 1 + 0.10 × FLOOR((policyYear − 1) / 5))', inputs: 'originalSA, policyYear', output: 'effectiveSumAssured', event: 'Issue Policy', sourceDoc: PD, sourcePage: '12' },
    { id: 'AS-CR02', name: 'Decreasing Sum Assured Formula', formula: 'originalSA − (originalSA × anniversariesElapsed / policyTerm)', inputs: 'originalSA, anniversariesElapsed, policyTerm', output: 'effectiveSumAssured', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '12' },
    { id: 'AS-CR03', name: 'Protect Income Monthly Payout', formula: '0.01 × effectiveSumAssured per month × 120 months (= 120% total)', inputs: 'effectiveSumAssured', output: 'monthlyDeathInstalment', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '8' },
    { id: 'AS-CR04', name: 'Protect 50:50 Hybrid Payout', formula: '0.50 × effectiveSA (Lump Sum) + 0.01 × (0.50 × effectiveSA) × 120 months', inputs: 'effectiveSumAssured', output: 'hybridDeathBenefit', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '8' },
    { id: 'AS-CR05', name: 'Terminal Illness Accelerated Payout', formula: 'MIN(0.50 × effectiveSumAssured, 10000000) + Future Premium Waiver', inputs: 'effectiveSumAssured', output: 'terminalIllnessAdvance', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '8' },
    { id: 'AS-CR06', name: 'Early Exit Value', formula: 'F(0.60 Limited | 0.80 Single) × (totalPremiumsPaid × outstandingMonths) / originalTermMonths', inputs: 'paymentType, totalPremiumsPaid, outstandingMonths, originalTermMonths', output: 'earlyExitValue', event: 'Surrender Policy', sourceDoc: PD, sourcePage: '11' },
  ],
  terms: [
    { id: 'as-t1', name: 'Free-Look Period', description: '15 days from receipt (30 days for Distance Marketing or Electronic Policies); proportionate risk, medical & stamp duty deducted.', event: 'Cancel Policy', sourceDoc: PD, sourcePage: '11' },
    { id: 'as-t2', name: 'Grace Period', description: '15 days for Monthly premium frequency; 30 days for all other frequencies.', event: 'Premium Payment', sourceDoc: PD, sourcePage: '9' },
    { id: 'as-t3', name: 'Revival Terms & Fee', description: '5-year revival period; 0% interest for Regular Pay, 9% p.a. compounded monthly for Limited Pay + ₹250 revival fee plus taxes.', event: 'Policy Renewal', sourceDoc: PD, sourcePage: '11' },
    { id: 'as-t4', name: 'Loss of Policy & Frequency Change', description: 'Duplicate policy fee ₹250 + taxes; frequency change fee ₹100 + taxes with 30 days notice before Policy Anniversary.', event: 'Modify Proposal', sourceDoc: PD, sourcePage: '15' },
    { id: 'as-t5', name: 'Add-On Exclusions (8 Standard Causes)', description: 'ADB and PTD exclude self-inflicted injury, intoxication, war, military/police duty, non-commercial flying, criminal acts, hazardous sports, and nuclear contamination.', event: 'Claim Registration', sourceDoc: PD, sourcePage: '16' },
    { id: 'as-t6', name: 'Claim Intimation & Territorial Scope', description: 'Written notice within 90 days; all premiums and benefits payable strictly within India in INR.', event: 'Claim Registration', sourceDoc: PD, sourcePage: '17' },
  ],
  rateTables: [
    {
      id: 'as-increasing-grid',
      name: 'Increasing Sum Assured Grid (Part D Cl. 4.2)',
      description: 'Automatic +10% Sum Assured step-up every 5th Policy Anniversary capped at 150% (Page 12).',
      columns: [
        { key: 'years', label: 'Policy Year Band' },
        { key: 'pct', label: '% of Original Sum Assured', numeric: true },
        { key: 'example1Cr', label: 'Cover on ₹1 Cr Base (₹ L)' , numeric: true },
      ],
      filterKey: 'years',
      sourcePage: '12',
      rows: makeRows('asinc', ['years', 'pct', 'example1Cr'], [
        ['1st to 5th Year', '100', '100'],
        ['6th to 10th Year', '110', '110'],
        ['11th to 15th Year', '120', '120'],
        ['16th to 20th Year', '130', '130'],
        ['21st to 25th Year', '140', '140'],
        ['26th Year onwards', '150', '150'],
      ]),
    },
    {
      id: 'as-plan-options',
      name: 'Plan Option Payout Matrix',
      description: 'Death & Terminal Illness payout structures across the 3 plan options (Page 8).',
      columns: [
        { key: 'option', label: 'Plan Option' },
        { key: 'lumpPct', label: 'Immediate Lump Sum (%)', numeric: true },
        { key: 'monthlyPct', label: 'Monthly % for 10 Yrs', numeric: true },
        { key: 'totalPct', label: 'Total Payout (% SA)', numeric: true },
      ],
      filterKey: 'option',
      sourcePage: '8',
      rows: makeRows('asopt', ['option', 'lumpPct', 'monthlyPct', 'totalPct'], [
        ['Protect Lump-Sum (+50% TI Advance)', '100', '0.0', '100'],
        ['Protect Income', '0', '1.0', '120'],
        ['Protect 50:50', '50', '0.5', '110'],
      ]),
    },
    {
      id: 'as-early-exit',
      name: 'Early Exit Factor (F) & Revival Schedule',
      description: 'Early Exit Value factor F and Revival interest rates by Premium Payment Type (Page 11).',
      columns: [
        { key: 'payType', label: 'Premium Payment Type' },
        { key: 'factorF', label: 'Early Exit Factor F (%)', numeric: true },
        { key: 'revivalRate', label: 'Revival Interest (% p.a.)', numeric: true },
      ],
      filterKey: 'payType',
      sourcePage: '11',
      rows: makeRows('asexit', ['payType', 'factorF', 'revivalRate'], [
        ['Regular Premium', '0', '0.0'],
        ['Limited Premium', '60', '9.0'],
        ['Single Premium', '80', '0.0'],
      ]),
    },
  ],
}

const POS_DHAN_SURAKSHA_CONFIG: ProductConfig = {
  basic: {
    insurer: 'Aviva Life Insurance Company India Ltd.',
    name: 'POS-Aviva Dhan Suraksha',
    uin: 'POS-AVIVA-DS-01',
    launchDate: '2020-10-01',
    approvedOn: '2020-09-10',
    type: 'Savings',
    lob: 'Individual',
    unitLinked: 'Non-ULIP',
    participation: 'Non-Participating',
  },
  benefits: [
    {
      id: 'ds-b1',
      name: 'Maturity Benefit (5-Year Guaranteed Payout)',
      description: 'Five annual regular instalments of 1.5× Annual Premium (first at Policy Term end, remaining 4 annually) PLUS a lump sum of 7× Annual Premium at the end of the 5-year Payout Period.',
      eligibility: 'In-force policy with all due Regular Premiums paid',
      conditions: 'Total guaranteed payout before Terminal Benefit = 14.5× Annual Premium. Remaining payouts continue to nominee on death during Payout Period.',
      events: 'Claim Settlement',
      sourceDoc: PD,
      sourcePage: '7',
    },
    {
      id: 'ds-b2',
      name: 'Guaranteed Terminal Benefit (Age-Linked)',
      description: 'Additional guaranteed bonus paid along with the final payout of Maturity Benefit or Death Benefit, ranging from 30% of Annual Premium (age 18–25) to 6% (age 46–50).',
      eligibility: 'In-force or Paid-Up (proportionate N/T) policies; Entry age 18–50 years',
      conditions: 'Paid alongside the 5th instalment / 7× AP lump sum at end of Payout Period.',
      events: 'Claim Settlement',
      sourceDoc: PD,
      sourcePage: '7',
    },
    {
      id: 'ds-b3',
      name: 'Death Benefit (10× AP Floor)',
      description: 'Highest of 10× Annual Premium, 105% of Regular Premiums received, Maturity Sum Assured, or absolute Sum Assured — paid as 5 annual instalments of 1.5× AP + 7× AP lump sum + GTB on 4th death anniversary.',
      eligibility: 'In-force policy post 90-day POS waiting period (or accidental death during waiting period)',
      conditions: 'Non-accidental death during 90-day waiting period refunds 100% of premiums received.',
      events: 'Claim Registration, Claim Settlement',
      sourceDoc: PD,
      sourcePage: '7',
    },
    {
      id: 'ds-b4',
      name: 'Lapsed Policy Early Return Safety Net',
      description: 'If fewer than 3 premiums are paid and policy is not revived within 2 years: 30% of Regular Premium returned (1 paid) or 60% returned (2 paid). Death during lapse returns 100% of premiums received.',
      eligibility: 'Policies lapsing with 1 or 2 Regular Premiums paid',
      conditions: 'Policy automatically terminates upon expiry of 2-year Revival Period.',
      events: 'Surrender Policy, Policy Renewal',
      sourceDoc: PD,
      sourcePage: '6',
    },
    {
      id: 'ds-b5',
      name: 'Paid-Up & Guaranteed Surrender Value (Year 3+)',
      description: 'After 3 full Regular Premiums, policy acquires Paid-Up value (N/T proportionate payouts) and Surrender Value (higher of GSV scaling 30%→100% or SSV).',
      eligibility: 'At least first 3 full Policy Years premiums paid',
      conditions: 'GSV reaches 90% in Year 10 and 100% of Annual Premiums Paid in Year 11.',
      events: 'Surrender Policy',
      sourceDoc: PD,
      sourcePage: '8',
    },
  ],
  riders: [],
  attributes: [
    attr('ds', 'Create Proposal', 'annualPremium', 'Decimal', 'Mandatory', '50000', 'Annual Limited Premium payable on every Policy Anniversary (no part payment).', PD, '3'),
    attr('ds', 'Create Proposal', 'entryAge', 'Integer', 'Mandatory', '30', 'Age at last birthday (18–50 years); determines Guaranteed Terminal Benefit %.', PD, '7'),
    attr('ds', 'Create Proposal', 'pospAadhaarPan', 'String', 'Mandatory', '—', 'Point of Sales Person Aadhaar and PAN details recorded in Schedule.', PD, '4'),
    attr('ds', 'Issue Policy', 'waitingPeriodDays', 'Integer', 'Mandatory', '90', '90-day POS waiting period from Risk Commencement Date (waived for accident & revival).', PD, '5'),
    attr('ds', 'Issue Policy', 'payoutPeriodYears', 'Integer', 'Mandatory', '5', 'Fixed 5-year Payout Period from Policy Term completion or Insured Event.', PD, '5'),
    attr('ds', 'Cancel Policy', 'freeLookDays', 'Integer', 'Mandatory', '15', '15 days standard; 30 days if solicited through Distance Marketing.', PD, '8'),
    attr('ds', 'Premium Payment', 'premiumFrequency', 'Enum', 'Mandatory', 'Annual', 'Annual frequency only; 30-day Grace Period.', PD, '3'),
    attr('ds', 'Policy Renewal', 'revivalWindowYears', 'Integer', 'Mandatory', '2', '2-year Revival Period; 9% p.a. compounded monthly + ₹250 revival fee.', PD, '8'),
    attr('ds', 'Surrender Policy', 'premiumsReceivedCount', 'Integer', 'Mandatory', '3', 'Min 3 annual premiums for Paid-Up & Surrender; 1–2 paid gets 30%/60% lapse return.', PD, '6'),
    attr('ds', 'Claim Registration', 'claimIntimationDays', 'Integer', 'Mandatory', '90', 'Written notice within 90 days of Insured Event or death during Payout Period.', PD, '10'),
  ],
  validationRules: [
    { id: 'DS-VR01', name: 'POS Entry Age Band', description: 'Entry age must fall within 18 to 50 years per Guaranteed Terminal Benefit schedule.', condition: 'entryAge >= 18 AND entryAge <= 50', errorMessage: 'Entry age must be between 18 and 50 years.', event: 'Create Proposal', sourceDoc: PD, sourcePage: '7' },
    { id: 'DS-VR02', name: 'Annual Mode Only & No Part Payment', description: 'Only Annual Limited Premium mode is accepted; part payments are rejected.', condition: 'premiumFrequency == "Annual" AND amountReceived == annualPremium', errorMessage: 'Only full Annual Premium payment is accepted.', event: 'Premium Payment', sourceDoc: PD, sourcePage: '6' },
    { id: 'DS-VR03', name: '90-Day POS Waiting Period', description: 'Non-accidental death within 90 days of RCD refunds 100% premiums only (not applicable on revival).', condition: 'daysSinceRCD < 90 AND cause != "Accident" => payout = 1.00 × premiumsPaid', errorMessage: '90-day POS waiting period applies for non-accidental death.', event: 'Claim Registration', sourceDoc: PD, sourcePage: '7' },
    { id: 'DS-VR04', name: '3-Year Paid-Up & Surrender Gate', description: 'Policy acquires Paid-Up and Surrender Value only after receiving at least 3 Regular Premiums.', condition: 'premiumsPaidCount >= 3', errorMessage: 'Minimum 3 annual premiums required for Surrender or Paid-Up status.', event: 'Surrender Policy', sourceDoc: PD, sourcePage: '8' },
    { id: 'DS-VR05', name: '2-Year Revival Window', description: 'Lapsed policy must be revived within 2 years from first unpaid Regular Premium due date.', condition: 'yearsSinceFirstUnpaid <= 2', errorMessage: '2-year Revival Period has expired; lapse refund table applies.', event: 'Policy Renewal', sourceDoc: PD, sourcePage: '8' },
    { id: 'DS-VR06', name: 'Suicide Exclusion (12 Months)', description: 'Suicide within 12 months of inception returns 80% premiums paid (or higher of 80% / SV on revival).', condition: 'monthsSinceInceptionOrRevival < 12 AND cause == "Suicide" => payout = MAX(0.80×TPP, SV)', errorMessage: 'Suicide exclusion applies within 12 months.', event: 'Claim Registration', sourceDoc: PD, sourcePage: '11' },
  ],
  calcRules: [
    { id: 'DS-CR01', name: 'Maturity & Death Payout Stream', formula: '(5 × 1.5 × annualPremium) + (7 × annualPremium) + guaranteedTerminalBenefit(entryAge)', inputs: 'annualPremium, entryAge', output: 'totalGuaranteedPayout', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '7' },
    { id: 'DS-CR02', name: 'Death Sum Assured Floor', formula: 'MAX(10 × annualPremium, 1.05 × totalRegularPremiumsPaid, maturitySumAssured, sumAssured)', inputs: 'annualPremium, totalRegularPremiumsPaid, maturitySumAssured', output: 'deathSumAssured', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '7' },
    { id: 'DS-CR03', name: 'Paid-Up Payout Formula', formula: '5 × (1.5 × (N/T) × AP) + 7 × (N/T) × AP + (N/T) × GTB(entryAge)', inputs: 'premiumsPaid (N), totalPremiumsPayable (T), annualPremium (AP), entryAge', output: 'paidUpTotalBenefit', event: 'Surrender Policy', sourceDoc: PD, sourcePage: '6' },
    { id: 'DS-CR04', name: 'Guaranteed Surrender Value (GSV)', formula: 'annualPremiumsPaidTotal × gsvFactor(policyYear: 30% in Yr3 → 100% in Yr11)', inputs: 'annualPremiumsPaidTotal, policyYear', output: 'guaranteedSurrenderValue', event: 'Surrender Policy', sourceDoc: PD, sourcePage: '8' },
    { id: 'DS-CR05', name: 'Special Surrender Value (SSV)', formula: 'ssvFactor × (paidUpSumAssured + (N/T) × ageRelatedGTB)', inputs: 'ssvFactor, paidUpSumAssured, N, T, ageRelatedGTB', output: 'specialSurrenderValue', event: 'Surrender Policy', sourceDoc: PD, sourcePage: '8' },
  ],
  terms: [
    { id: 'ds-t1', name: 'Free-Look Option', description: '15 days from receipt (30 days if solicited through Distance Marketing); pro-rata risk, stamp duty & medical costs deducted.', event: 'Cancel Policy', sourceDoc: PD, sourcePage: '8' },
    { id: 'ds-t2', name: 'Grace Period', description: '30 days from due date of Regular Premium; full Death Benefit paid if death occurs during Grace Period less unpaid due premium.', event: 'Premium Payment', sourceDoc: PD, sourcePage: '11' },
    { id: 'ds-t3', name: 'Revival Terms', description: 'Within 2 years with 9% p.a. interest compounded monthly + ₹250 revival fee plus taxes; 90-day waiting period not re-applied.', event: 'Policy Renewal', sourceDoc: PD, sourcePage: '8' },
    { id: 'ds-t4', name: 'Death During 5-Year Payout Period', description: 'Remaining regular instalments and final lump sum continue seamlessly to the Nominee/Claimant.', event: 'Claim Settlement', sourceDoc: PD, sourcePage: '10' },
    { id: 'ds-t5', name: 'Section 38, 39 & 45 Compliance', description: 'Assignment (Sec 38), Nomination (Sec 39), and 3-Year Incontestability (Sec 45) apply as per Insurance Laws (Amendment) Act, 2015.', event: 'Create Proposal', sourceDoc: PD, sourcePage: '15' },
  ],
  rateTables: [
    {
      id: 'ds-gtb-age',
      name: 'Guaranteed Terminal Benefit by Entry Age (Part C Cl. 9)',
      description: 'Additional age-linked Guaranteed Terminal Benefit paid with the final payout (Page 7).',
      columns: [
        { key: 'ageBand', label: 'Entry Age Band' },
        { key: 'gtbPct', label: 'Guaranteed Terminal Benefit (% of 1 AP)', numeric: true },
      ],
      filterKey: 'ageBand',
      sourcePage: '7',
      rows: makeRows('dsgtb', ['ageBand', 'gtbPct'], [
        ['18 years – 25 years', '30'],
        ['26 years – 30 years', '25'],
        ['31 years – 35 years', '20'],
        ['36 years – 40 years', '15'],
        ['41 years – 45 years', '10'],
        ['46 years – 50 years', '6'],
      ]),
    },
    {
      id: 'ds-gsv-table',
      name: 'Guaranteed Surrender Value Table (Part D Cl. 3.1.1)',
      description: 'Exact GSV as a percentage of Annual Premiums Paid for Policy Years 3 through 11 (Page 8).',
      columns: [
        { key: 'year', label: 'Policy Year of Surrender' },
        { key: 'gsvPct', label: 'GSV (% of Annual Premiums Paid)', numeric: true },
      ],
      filterKey: 'year',
      sourcePage: '8',
      rows: makeRows('dsgsv', ['year', 'gsvPct'], [
        ['3rd Year', '30.0'],
        ['4th Year', '50.0'],
        ['5th Year', '55.0'],
        ['6th Year', '57.5'],
        ['7th Year', '60.0'],
        ['8th Year', '65.0'],
        ['9th Year', '70.0'],
        ['10th Year', '90.0'],
        ['11th Year', '100.0'],
      ]),
    },
    {
      id: 'ds-lapse-return',
      name: 'Lapsed Policy Return Table (< 3 Premiums Paid)',
      description: 'Payout on auto-termination after 2-year Revival Period if fewer than 3 premiums were paid (Page 6).',
      columns: [
        { key: 'paid', label: 'Regular Premiums Paid' },
        { key: 'returnPct', label: 'Refund (% of Regular Premiums Received)', numeric: true },
      ],
      filterKey: 'paid',
      sourcePage: '6',
      rows: makeRows('dslapse', ['paid', 'returnPct'], [
        ['1 Regular Premium Paid', '30'],
        ['2 Regular Premiums Paid', '60'],
      ]),
    },
  ],
}

export const FLAGSHIP_CONFIGS: Record<string, ProductConfig> = {
  'lic-jeevan-arogya': JEEVAN_AROGYA_CONFIG,
  'lic-bima-jyoti': BIMA_JYOTI_CONFIG,
  'aviva-life-shield-premium': AVIVA_SHIELD_CONFIG,
  'pos-aviva-dhan-suraksha': POS_DHAN_SURAKSHA_CONFIG,
}

/* ============================================================================
 * 3. PRODUCT-SPECIFIC VALIDATION CHECKLISTS & DOCUMENT SUMMARIES
 * ========================================================================== */

const vf = (
  prefix: string,
  field: string,
  value: string,
  sourceDoc: string,
  page: string,
  status: ValidationField['status'],
  allVerified: boolean,
  note?: string,
): ValidationField => ({
  id: `${prefix}-vf-${field}`.replace(/\s+/g, '-').toLowerCase(),
  field,
  value,
  sourceDoc,
  page,
  status: allVerified ? 'Verified' : status,
  note: allVerified ? undefined : note,
})

export function getFlagshipValidation(productId: string, allVerified = false): ValidationField[] | null {
  switch (productId) {
    case 'lic-jeevan-arogya':
      return [
        vf('ja', 'Product Name', "LIC's Jeevan Arogya", PD, '1', 'Verified', allVerified),
        vf('ja', 'UIN', '512N266V03', PD, '1', 'Verified', allVerified),
        vf('ja', 'Plan Classification', 'Non-linked, Non-Participating, Individual Health Insurance Plan', PD, '1', 'Verified', allVerified),
        vf('ja', 'Free-Look Period', '15 days from receipt of Policy Document', PD, '1', 'Verified', allVerified),
        vf('ja', 'Hospital Cash (Ward / ICU)', '1× ADB (Ward) · 2× ADB (ICU); Day 1 paid if stay ≥ 7 days', PD, '9', 'Verified', allVerified),
        vf('ja', 'Major Surgical Benefit SA', '100× Applicable Daily Benefit (140 surgeries, Cat 1–4)', PD, '7', 'Verified', allVerified),
        vf('ja', 'Day Care Procedure Benefit', '5× ADB (140 surgeries; max 3/yr, 24 lifetime)', PD, '9', 'Verified', allVerified),
        vf('ja', 'Auto Step-Up & No Claim Benefit', '+5%/yr up to 1.5× IDB + 5% NCB every 3 yrs (uncapped)', PD, '5', 'Verified', allVerified),
        vf('ja', 'General & Specific Waiting Period', '90 days sickness · 2 years (17 ailments) · 0 days accident', PD, '13', 'Verified', allVerified),
        vf('ja', 'Automatic Renewal Cycle', 'Every 3rd policy anniversary (90-day notice on rate change)', PD, '11', 'Verified', allVerified),
        vf('ja', 'Optional Riders', 'New Term Assurance (512B210V01) & Accident Benefit (512B203V03)', PD, '10', 'Verified', allVerified),
        vf('ja', 'Surrender / Loan / Assignment', 'Not allowed under Base Policy', PD, '16', 'Verified', allVerified),
      ]
    case 'lic-bima-jyoti':
      return [
        vf('bj', 'Product Name', "LIC's Bima Jyoti", PD, '1', 'Verified', allVerified),
        vf('bj', 'UIN', '512N339V01', PD, '1', 'Verified', allVerified),
        vf('bj', 'Guaranteed Additions Rate', '₹50 per ₹1,000 Basic Sum Assured per policy year', PD, '8', 'Verified', allVerified),
        vf('bj', 'Sum Assured on Death', 'Higher of 125% BSA or 7× Annualized Premium (+ accrued GA)', PD, '7', 'Verified', allVerified),
        vf('bj', 'Free-Look Period', '15 days offline / 30 days online sale', PD, '10', 'Verified', allVerified),
        vf('bj', 'Policy Terms Supported', '15 to 20 years (Annexure-4 GSV Table)', PD, '17', 'Verified', allVerified),
        vf('bj', 'Paid-Up & Surrender Eligibility', 'After 2 full years premiums paid (Higher of GSV / SSV)', PD, '9', 'Verified', allVerified),
        vf('bj', 'Policy Loan Limit & Rate', '90% SV (in-force) / 80% SV (paid-up) @ 9.5% p.a. comp. HY', PD, '9', 'Verified', allVerified),
        vf('bj', 'Instalment Settlement Rate', '4.71% p.a. effective (10Y G-Sec − 200 bps) over 5/10/15 yrs', PD, '10', 'Verified', allVerified),
        vf('bj', 'Optional Riders (5)', 'ADDB, AB, Term, Critical Illness, PWB (not for POSP-LI)', PD, '7', 'Verified', allVerified),
        vf('bj', 'POSP-LI Waiting Period', '90 days non-accidental death refund (exempt age < 8)', PD, '12', 'Verified', allVerified),
        vf('bj', 'Grace Period', '30 days (Y/HY/Q) · 15 days (Monthly)', PD, '8', 'Verified', allVerified),
      ]
    case 'aviva-life-shield-premium':
      return [
        vf('as', 'Product Name', 'Aviva Life Shield Premium', PD, '1', 'Verified', allVerified),
        vf('as', 'UIN', '122N136V01', PD, '1', 'Verified', allVerified),
        vf('as', 'Plan Options (3)', 'Protect Lump-Sum, Protect Income (1%/mo×10yr), Protect 50:50', PD, '8', 'Verified', allVerified),
        vf('as', 'Sum Assured Types (3)', 'Flat, Increasing (+10%/5yr up to 150%), Decreasing', PD, '12', 'Verified', allVerified),
        vf('as', 'Terminal Illness Advance', '50% SA up to ₹1 Cr + Premium Waiver (Protect Lump-Sum)', PD, '8', 'Verified', allVerified),
        vf('as', 'Accidental Death Add-On Cap', 'Max ₹50 Lakhs across all in-force ADB covers', PD, '9', 'Verified', allVerified),
        vf('as', 'Waiver of Premium (PTD) Cap', 'Max ₹1 Crore per life; ceases at Age 75; 180-day persistence', PD, '9', 'Verified', allVerified),
        vf('as', 'Early Exit Value Factor (F)', '60% Limited Pay · 80% Single Pay (after full PPT paid)', PD, '11', 'Verified', allVerified),
        vf('as', 'Free-Look Period', '15 days (30 days Distance Marketing / Electronic)', PD, '11', 'Verified', allVerified),
        vf('as', 'Revival Interest & Fee', '0% Regular Pay · 9% p.a. comp. monthly Limited Pay + ₹250 fee', PD, '11', 'Verified', allVerified),
        vf('as', 'Maturity / Surrender / Loan', 'None (Pure Risk Life Insurance Plan)', PD, '12', 'Verified', allVerified),
      ]
    case 'pos-aviva-dhan-suraksha':
      return [
        vf('ds', 'Product Name', 'POS-Aviva Dhan Suraksha', PD, '1', 'Verified', allVerified),
        vf('ds', 'UIN', 'POS-AVIVA-DS-01', PD, '1', 'Needs Review', allVerified, 'Draft policy PDF leaves UIN blank ("UIN:"); confirm final IRDAI-allotted UIN before publishing.'),
        vf('ds', 'Filing & Approval Dates', 'Pending final stamp', PD, '1', 'Missing', allVerified, 'Footer shows "Date of Filing:[x]" and "Final Policy documents Date:[x]".'),
        vf('ds', 'Maturity Payout Stream', '5 × (1.5× AP) annually + 7× AP lump sum + GTB', PD, '7', 'Verified', allVerified),
        vf('ds', 'Death Benefit Floor', 'Highest of 10× AP, 105% premiums paid, Maturity SA, or SA', PD, '7', 'Verified', allVerified),
        vf('ds', 'Guaranteed Terminal Benefit', '30% (18–25) down to 6% (46–50) of one Annual Premium', PD, '7', 'Verified', allVerified),
        vf('ds', 'POS Waiting Period', '90 days from RCD (non-accidental refunds 100% premiums)', PD, '7', 'Verified', allVerified),
        vf('ds', 'Surrender GSV Schedule', 'Yr 3: 30% → Yr 10: 90% → Yr 11: 100% of Annual Premiums Paid', PD, '8', 'Verified', allVerified),
        vf('ds', 'Lapse Return (< 3 Premiums)', '1 paid → 30% refund · 2 paid → 60% refund after 2-yr revival', PD, '6', 'Verified', allVerified),
        vf('ds', 'Revival Window & Rate', '2 years · 9% p.a. compounded monthly + ₹250 fee', PD, '8', 'Needs Review', allVerified, 'Verify whether 2-year revival period needs alignment with updated 5-year IRDAI norms.'),
        vf('ds', 'Free-Look Period', '15 days (30 days Distance Marketing)', PD, '8', 'Verified', allVerified),
      ]
    default:
      return null
  }
}

export function getFlagshipSummary(productId: string, category: DocCategory): DocSummary | null {
  const summaries: Record<string, DocSummary> = {
    'lic-jeevan-arogya': {
      pages: 31,
      description:
        "Complete specimen Policy Document for LIC's Jeevan Arogya (UIN: 512N266V03) covering Parts A–G, 140 Day Care Procedures, 140 Major Surgeries across 4 categories, and Sections 39 & 45 Annexures.",
      keyInfo: [
        'Fixed-benefit non-linked, non-participating individual health plan covering PI, Spouse, Children, Parents & Parents-in-law.',
        'Hospital Cash Benefit (1× ADB ward, 2× ADB ICU), Major Surgical Benefit (100× ADB), Day Care (5× ADB), and Other Surgical Benefit (2× ADB).',
        'Auto-increasing ADB (+5%/yr up to 1.5× IDB) plus uncapped +5% No Claim Benefit on every 3-year Automatic Renewal.',
        'Quick Cash Facility advances 50% of eligible Category 1 & 2 MSB during hospitalization at network hospitals.',
      ],
      clauses: [
        { ref: 'Part C Cl. 1.I', title: 'Hospital Cash Benefit', text: '1× ADB in general/special ward and 2× ADB in ICU per 24 hrs; Day 1 paid only if hospitalization lasts ≥ 7 continuous days.', page: 8 },
        { ref: 'Part C Cl. 1.II', title: 'Major Surgical Benefit', text: '100%/60%/40%/20% of MSB SA (=100× ADB) across 140 surgeries; Cat 1 & 2 include ₹1,000 ambulance + 1-yr premium waiver.', page: 9 },
        { ref: 'Part C Cl. 6', title: 'Benefit Limits & Caps', text: 'HCB max 30d Yr 1 / 90d Yr 2+ / 720d lifetime; MSB max 100%/yr & 800% lifetime; Day Care max 3/yr & 24 lifetime.', page: 11 },
        { ref: 'Part C Cl. 8', title: 'Waiting Periods', text: '0 days accident; 90 days general sickness; 2 years specific waiting period for 17 listed treatments.', page: 13 },
        { ref: 'Part D Cl. 7.V', title: 'Quick Cash Facility', text: '50% of eligible Cat 1 or Cat 2 MSB paid directly to PI bank account during hospitalization at network hospitals.', page: 17 },
      ],
      extracted: [
        { label: 'Product Name', value: "LIC's Jeevan Arogya", page: 1 },
        { label: 'UIN', value: '512N266V03', page: 1 },
        { label: 'Free-Look Period', value: '15 days', page: 1 },
        { label: 'Auto Step-Up & NCB', value: '+5%/yr (cap 1.5×) + 5% NCB / 3 yrs (uncapped)', page: 5 },
        { label: 'MSB Sum Assured', value: '100× Applicable Daily Benefit', page: 7 },
        { label: 'Day Care Procedures', value: '140 procedures · 5× ADB', page: 22 },
        { label: 'Major Surgeries', value: '140 surgeries · Cat 1 (100%) to Cat 4 (20%)', page: 26 },
      ],
    },
    'lic-bima-jyoti': {
      pages: 17,
      description:
        "Complete specimen Policy Document for LIC's Bima Jyoti (UIN: 512N339V01) containing Parts A–G, 5 optional riders, settlement options, loan rules, and Annexure-4 GSV factor tables.",
      keyInfo: [
        'Non-linked, non-participating individual savings plan adding ₹50 per ₹1,000 Basic Sum Assured every in-force year.',
        'Death Benefit: Higher of 125% BSA or 7× Annualized Premium + accrued Guaranteed Additions (floor 105% premiums paid).',
        'Supports 5 optional riders (ADDB/AB, Term, Critical Illness, PWB) and 5/10/15-year instalment settlement at 4.71% p.a.',
        'Policy Loan up to 90% of Surrender Value (in-force) and full Annexure-4 GSV tables for Terms 15–20.',
      ],
      clauses: [
        { ref: 'Part C Cl. 1.A', title: 'Death Benefit', text: 'Higher of 125% Basic Sum Assured or 7× annualized premium plus accrued Guaranteed Additions (≥105% total premiums paid).', page: 7 },
        { ref: 'Part C Cl. 5', title: 'Guaranteed Additions', text: '₹50 per thousand Basic Sum Assured added at the end of each in-force policy year.', page: 8 },
        { ref: 'Part D Cl. 4–5', title: 'Surrender & Policy Loan', text: 'Available after 2 full years premiums; loan up to 90% SV (in-force) or 80% SV (paid-up) at 9.5% p.a. compounding half-yearly.', page: 9 },
        { ref: 'Part D Cl. 8–9', title: 'Instalment & Settlement Options', text: 'Receive Death or Maturity Benefit over 5, 10, or 15 years (min ₹5k/mo to ₹50k/yr) at 4.71% p.a. effective.', page: 10 },
        { ref: 'Annexure-4', title: 'GSV Factor Tables', text: 'Premium GSV rises from 30% (Yr 2) to 90% (last 2 yrs); GA GSV rises from 16.22%–17.66% (Yr 3) to 35%.', page: 17 },
      ],
      extracted: [
        { label: 'Product Name', value: "LIC's Bima Jyoti", page: 1 },
        { label: 'UIN', value: '512N339V01', page: 1 },
        { label: 'Guaranteed Additions', value: '₹50 per ₹1,000 Basic Sum Assured / yr', page: 8 },
        { label: 'Free-Look Period', value: '15 days (30 days online)', page: 10 },
        { label: 'Policy Loan LTV', value: '90% SV (in-force) · 80% SV (paid-up)', page: 9 },
        { label: 'Revival & Loan Interest', value: '9.5% p.a. compounding half-yearly', page: 9 },
        { label: 'GSV Factors', value: 'Terms 15–20 (Premiums: 30%→90%, GA: 16.2%→35%)', page: 17 },
      ],
    },
    'aviva-life-shield-premium': {
      pages: 27,
      description:
        'Complete specimen Policy Document for Aviva Life Shield Premium (UIN: 122N136V01) detailing 3 death payout options, 3 sum assured trajectories, 2 add-on covers, Early Exit Benefit, and Ombudsman offices.',
      keyInfo: [
        'Pure risk term life plan with Protect Lump-Sum (with 50% Terminal Illness advance ≤₹1 Cr), Protect Income (1%/mo×10 yrs), and Protect 50:50.',
        'Sum Assured options: Flat, Increasing (+10% every 5th anniversary up to 150%), or Decreasing (uniform mortgage amortization).',
        'Add-on covers: Accidental Death Benefit (capped at ₹50 Lakhs) and PTD Waiver of Premium (capped at ₹1 Crore, ceases age 75).',
        'Early Exit Benefit available on Single Pay (F=80%) and Limited Pay (F=60%) once all PPT premiums are paid.',
      ],
      clauses: [
        { ref: 'Part C Cl. 1.1', title: 'Death & Terminal Illness Options', text: 'Protect Lump-Sum pays 100% SA (+50% TI advance ≤₹1 Cr & waiver); Income pays 1% SA/mo × 10 yrs; 50:50 pays 50% lump + monthly.', page: 8 },
        { ref: 'Part C Cl. 1.2', title: 'ADB & PTD Add-On Covers', text: 'Accidental Death Benefit capped at ₹50L; Waiver of Premium on PTD (≥180 days) capped at ₹1 Cr until Age 75.', page: 9 },
        { ref: 'Part D Cl. 3', title: 'Early Exit Benefit', text: 'F × (Total Premiums Paid × Outstanding Months) / Original Policy Term Months; F = 60% Limited Pay, 80% Single Pay.', page: 11 },
        { ref: 'Part D Cl. 4', title: 'Increasing & Decreasing SA', text: 'Increasing SA steps up +10% every 5 years to 150% max; Decreasing SA drops uniformly each anniversary.', page: 12 },
        { ref: 'Part F Cl. 10', title: 'Exclusions', text: '12-month suicide exclusion (80% TPP) plus 8 standard exclusions for ADB & PTD add-on covers.', page: 15 },
      ],
      extracted: [
        { label: 'Product Name', value: 'Aviva Life Shield Premium', page: 1 },
        { label: 'UIN', value: '122N136V01', page: 1 },
        { label: 'Plan Options', value: 'Protect Lump-Sum · Protect Income · Protect 50:50', page: 2 },
        { label: 'Terminal Illness Cap', value: '50% of SA up to ₹1 Crore + Premium Waiver', page: 8 },
        { label: 'Early Exit Factor F', value: '60% (Limited Pay) · 80% (Single Pay)', page: 11 },
        { label: 'Increasing SA Cap', value: '150% from Policy Year 26 onwards', page: 12 },
        { label: 'Free-Look Period', value: '15 days (30 days Distance / Electronic)', page: 11 },
      ],
    },
    'pos-aviva-dhan-suraksha': {
      pages: 17,
      description:
        'Specimen Policy Document for POS-Aviva Dhan Suraksha covering Annual Limited-Pay structure, 5-year Guaranteed Payout Period, Age-Based Guaranteed Terminal Benefit, and Year 3–11 GSV Table.',
      keyInfo: [
        'Simple Point-of-Sales (POS) non-linked, non-participating savings plan with Annual Limited Premiums.',
        'Maturity Benefit: 5 annual instalments of 1.5× AP + 7× AP lump sum + Guaranteed Terminal Benefit (6%–30% by entry age).',
        'Death Benefit ≥ 10× Annual Premium (90-day POS waiting period for non-accidental death; waived on accident & revival).',
        'Strong surrender schedule scaling from 30% in Year 3 to 90% in Year 10 and 100% of premiums paid in Year 11.',
      ],
      clauses: [
        { ref: 'Part C Cl. 4.2', title: 'Lapse Return & Paid-Up Rules', text: '<3 premiums paid returns 30% (1 paid) or 60% (2 paid) post 2-yr revival; ≥3 paid converts automatically to Paid-Up (N/T).', page: 6 },
        { ref: 'Part C Cl. 7–8', title: 'Maturity & Death Benefits', text: '5 annual instalments of 1.5× AP + 7× AP final lump sum + GTB; Death SA floor is highest of 10× AP or 105% premiums.', page: 7 },
        { ref: 'Part C Cl. 9', title: 'Guaranteed Terminal Benefit', text: 'Entry age 18–25: 30% AP, 26–30: 25%, 31–35: 20%, 36–40: 15%, 41–45: 10%, 46–50: 6%.', page: 7 },
        { ref: 'Part D Cl. 3.1', title: 'Guaranteed Surrender Value', text: 'Available from Year 3 (30%) rising to 55% (Yr 5), 70% (Yr 9), 90% (Yr 10), and 100% (Yr 11).', page: 8 },
      ],
      extracted: [
        { label: 'Product Name', value: 'POS-Aviva Dhan Suraksha', page: 1 },
        { label: 'UIN', value: 'Pending final IRDAI stamp (blank in draft)', page: 1 },
        { label: 'Payout Stream', value: '5 × 1.5× AP + 7× AP + 6%–30% GTB', page: 7 },
        { label: 'POS Waiting Period', value: '90 days (non-accidental)', page: 7 },
        { label: 'Revival Window', value: '2 years @ 9% p.a. comp. monthly + ₹250', page: 8 },
        { label: 'Surrender Value (Yr 3–11)', value: '30% → 100% of Annual Premiums Paid', page: 8 },
      ],
    },
  }
  const base = summaries[productId]
  if (!base) return null
  if (category === 'Policy Document' || category === 'Product Filing Document') return base
  return {
    ...base,
    description: `${category} aligned with ${base.extracted[0]?.value ?? productId} policy terms.`,
  }
}

export function getFlagshipDocs(product: Product): WorkflowDoc[] | null {
  const meta = FLAGSHIP_META[product.id]
  if (!meta) return null
  const slug = product.name.replace(/[^a-zA-Z0-9]+/g, '_')
  return [
    {
      id: `doc-${product.id}-policy`,
      name: meta.sourcePdf,
      category: 'Policy Document',
      size: meta.pdfSizeBytes,
      status: 'Uploaded',
      progress: 100,
    },
    {
      id: `doc-${product.id}-filing`,
      name: `${slug}_Product_Filing_Summary.pdf`,
      category: 'Product Filing Document',
      size: Math.round(meta.pdfSizeBytes * 0.72),
      status: 'Uploaded',
      progress: 100,
    },
    {
      id: `doc-${product.id}-claims`,
      name: `${slug}_Claims_Checklist.pdf`,
      category: 'Claim Document',
      size: 640_000,
      status: 'Uploaded',
      progress: 100,
    },
  ]
}
