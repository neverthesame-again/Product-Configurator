/* Product catalogue & extracted policy configurations. Flagship LIC & Aviva products are sourced from their official Policy Document PDFs. */
import { FLAGSHIP_CONFIGS, FLAGSHIP_PRODUCTS, getFlagshipSummary, getFlagshipValidation } from './flagshipProducts'

export type Row = Record<string, string>

export type ProductStatus = 'Draft' | 'In Review' | 'Approved' | 'Rejected' | 'Active' | 'Withdrawn'

export interface Product {
  id: string
  name: string
  insurer: string
  uin: string
  type: 'Protection' | 'Health' | 'Retirement' | 'Savings'
  lob: 'Individual' | 'Group'
  updated: string
  status: ProductStatus
  featured?: boolean
  custom?: boolean
  sourceFiles?: string[]
}

export const DOC_CATEGORIES = [
  'Product Filing Document',
  'Proposal Form',
  'Policy Document',
  'Claim Document',
  'Other Supporting Documents',
] as const

export type DocCategory = (typeof DOC_CATEGORIES)[number]

export interface WorkflowDoc {
  id: string
  name: string
  category: DocCategory
  size: number
  status: 'Queued' | 'Uploading' | 'Uploaded' | 'Failed'
  progress: number
  error?: string
}

const PF = 'Product Filing Document'
const PR = 'Proposal Form'
const CL = 'Claim Document'

export const PRODUCTS: Product[] = [
  ...FLAGSHIP_PRODUCTS,
  { id: 'p-lic-raksha', name: "LIC's Jeevan Raksha (Plan 894)", insurer: 'Life Insurance Corporation of India', uin: '512N368V01', type: 'Protection', lob: 'Individual', updated: '2026-12-17', status: 'Active' },
  { id: 'p-101', name: 'Meridian Secure Term Plus', insurer: 'Meridian Life Insurance Co. Ltd.', uin: '142N087V02', type: 'Protection', lob: 'Individual', updated: '2026-12-11', status: 'Active' },
  { id: 'p-102', name: 'Meridian Group Term Shield', insurer: 'Meridian Life Insurance Co. Ltd.', uin: '142N091V01', type: 'Protection', lob: 'Group', updated: '2026-12-09', status: 'In Review' },
  { id: 'p-103', name: 'Northstar Guaranteed Pension Plan', insurer: 'Northstar Life Assurance Ltd.', uin: '167N054V03', type: 'Retirement', lob: 'Individual', updated: '2026-12-08', status: 'Active' },
  { id: 'p-104', name: 'Northstar Wealth Builder ULIP', insurer: 'Northstar Life Assurance Ltd.', uin: '167L062V01', type: 'Savings', lob: 'Individual', updated: '2026-12-04', status: 'Draft' },
  { id: 'p-105', name: 'Suraksha Smart Income Plan', insurer: 'Suraksha Mutual Life Insurance', uin: '119N133V02', type: 'Savings', lob: 'Individual', updated: '2026-12-02', status: 'Approved' },
  { id: 'p-106', name: 'Suraksha Group Superannuation', insurer: 'Suraksha Mutual Life Insurance', uin: '119N140V01', type: 'Retirement', lob: 'Group', updated: '2026-11-28', status: 'In Review' },
  { id: 'p-107', name: 'Harbourline Critical Care Protect', insurer: 'Harbourline Life & Pensions', uin: '153N029V04', type: 'Protection', lob: 'Individual', updated: '2026-11-25', status: 'Active' },
  { id: 'p-108', name: 'Harbourline Deferred Annuity Advantage', insurer: 'Harbourline Life & Pensions', uin: '153N035V02', type: 'Retirement', lob: 'Individual', updated: '2026-11-21', status: 'Rejected' },
  { id: 'p-109', name: 'Aravali Child Future Saver', insurer: 'Aravali Life Insurance Ltd.', uin: '171N018V01', type: 'Savings', lob: 'Individual', updated: '2026-11-19', status: 'Draft' },
  { id: 'p-110', name: 'Aravali Group Credit Life', insurer: 'Aravali Life Insurance Ltd.', uin: '171N022V02', type: 'Protection', lob: 'Group', updated: '2026-11-14', status: 'Active' },
  { id: 'p-111', name: 'Meridian Endowment Assure', insurer: 'Meridian Life Insurance Co. Ltd.', uin: '142N064V03', type: 'Savings', lob: 'Individual', updated: '2026-11-07', status: 'Withdrawn' },
  { id: 'p-112', name: 'Northstar Immediate Annuity', insurer: 'Northstar Life Assurance Ltd.', uin: '167N048V05', type: 'Retirement', lob: 'Individual', updated: '2026-10-30', status: 'Active' },
  { id: 'p-113', name: 'Suraksha Saral Jeevan Term', insurer: 'Suraksha Mutual Life Insurance', uin: '119N127V01', type: 'Protection', lob: 'Individual', updated: '2026-10-22', status: 'Approved' },
  { id: 'p-114', name: 'Harbourline Group Gratuity Plan', insurer: 'Harbourline Life & Pensions', uin: '153N041V01', type: 'Retirement', lob: 'Group', updated: '2026-10-15', status: 'Active' },
]

/* ---------- Extracted configuration for the product created in the demo ---------- */

export const NEW_PRODUCT: Product = {
  id: 'p-200',
  name: 'Meridian iProtect Term Advantage',
  insurer: 'Meridian Life Insurance Co. Ltd.',
  uin: '142N096V01',
  type: 'Protection',
  lob: 'Individual',
  updated: '2026-12-16',
  status: 'Draft',
}

export interface BasicField {
  key: string
  label: string
  kind: 'text' | 'date' | 'select'
  options?: string[]
  doc: string
  page: string
}

export const BASIC_FIELDS: BasicField[] = [
  { key: 'insurer', label: 'Insurer Name', kind: 'text', doc: PF, page: '1' },
  { key: 'name', label: 'Product Name', kind: 'text', doc: PF, page: '1' },
  { key: 'uin', label: 'UIN', kind: 'text', doc: PF, page: '1' },
  { key: 'launchDate', label: 'Launch Date', kind: 'date', doc: PF, page: '2' },
  { key: 'approvedOn', label: 'Approved On', kind: 'date', doc: PF, page: '2' },
  { key: 'type', label: 'Product Type', kind: 'select', options: ['Protection', 'Health', 'Retirement', 'Savings'], doc: PF, page: '3' },
  { key: 'lob', label: 'Line of Business', kind: 'select', options: ['Individual', 'Group'], doc: PF, page: '3' },
  { key: 'unitLinked', label: 'Unit Linked', kind: 'select', options: ['ULIP', 'Non-ULIP'], doc: PF, page: '3' },
  { key: 'participation', label: 'Participation Type', kind: 'select', options: ['Participating', 'Non-Participating'], doc: PF, page: '3' },
]

export interface PolicyEvent {
  id: string
  name: string
  stage: 'New Business' | 'Servicing' | 'Claims' | 'Exit'
  description: string
}

export const EVENTS: PolicyEvent[] = [
  { id: 'create-proposal', name: 'Create Proposal', stage: 'New Business', description: 'Capture proposer, life assured and coverage details from the proposal form.' },
  { id: 'modify-proposal', name: 'Modify Proposal', stage: 'New Business', description: 'Amend proposal details before underwriting decision is issued.' },
  { id: 'issue-policy', name: 'Issue Policy', stage: 'New Business', description: 'Convert an accepted proposal into an in-force policy contract.' },
  { id: 'cancel-policy', name: 'Cancel Policy', stage: 'Exit', description: 'Free-look or insurer-initiated cancellation with refund computation.' },
  { id: 'premium-payment', name: 'Premium Payment', stage: 'Servicing', description: 'Record renewal premium receipts, grace period and late fee handling.' },
  { id: 'policy-renewal', name: 'Policy Renewal', stage: 'Servicing', description: 'Revive a lapsed policy or renew cover at the end of the policy year.' },
  { id: 'surrender-policy', name: 'Surrender Policy', stage: 'Exit', description: 'Voluntary termination with surrender value payable where applicable.' },
  { id: 'claim-registration', name: 'Claim Registration', stage: 'Claims', description: 'Intimation and registration of death, terminal illness or rider claims.' },
  { id: 'claim-settlement', name: 'Claim Settlement', stage: 'Claims', description: 'Assessment, approval and payout of an admitted claim.' },
]

const attr = (event: string, name: string, dataType: string, mandatory: string, defaultValue: string, description: string, sourceDoc: string, sourcePage: string): Row => ({
  id: `at-${event}-${name}`.replace(/\s+/g, '-').toLowerCase(),
  event, name, dataType, mandatory, defaultValue, description, sourceDoc, sourcePage,
})

export const ATTRIBUTES: Row[] = [
  attr('Create Proposal', 'proposalNumber', 'String', 'Mandatory', 'Auto-generated', 'Unique proposal reference assigned at login.', PR, '1'),
  attr('Create Proposal', 'lifeAssuredDob', 'Date', 'Mandatory', '—', 'Date of birth of the life assured; drives entry age.', PR, '2'),
  attr('Create Proposal', 'gender', 'Enum', 'Mandatory', '—', 'Male, Female or Transgender as declared.', PR, '2'),
  attr('Create Proposal', 'tobaccoUser', 'Boolean', 'Mandatory', 'false', 'Tobacco consumption in the last 12 months.', PR, '4'),
  attr('Create Proposal', 'sumAssured', 'Decimal', 'Mandatory', '5000000', 'Base sum assured chosen by the proposer.', PR, '3'),
  attr('Create Proposal', 'policyTerm', 'Integer', 'Mandatory', '20', 'Policy term in years (10 to 40).', PR, '3'),
  attr('Create Proposal', 'premiumPaymentTerm', 'Integer', 'Mandatory', '20', 'Premium payment term in years.', PR, '3'),
  attr('Create Proposal', 'annualIncome', 'Decimal', 'Optional', '—', 'Declared annual income used for financial underwriting.', PR, '5'),
  attr('Modify Proposal', 'modificationReason', 'Enum', 'Mandatory', '—', 'Reason code for change to the proposal.', PR, '9'),
  attr('Modify Proposal', 'revisedSumAssured', 'Decimal', 'Optional', '—', 'Revised sum assured after counter-offer.', PR, '9'),
  attr('Modify Proposal', 'counterOfferAccepted', 'Boolean', 'Optional', 'false', 'Proposer consent to revised terms.', PR, '10'),
  attr('Issue Policy', 'policyNumber', 'String', 'Mandatory', 'Auto-generated', 'Policy number allotted on issuance.', PF, '14'),
  attr('Issue Policy', 'riskCommencementDate', 'Date', 'Mandatory', 'Issue date', 'Date from which risk cover commences.', PF, '14'),
  attr('Issue Policy', 'underwritingClass', 'Enum', 'Mandatory', 'Standard', 'Standard, Sub-standard or Preferred.', PF, '18'),
  attr('Issue Policy', 'extraMortalityRating', 'Decimal', 'Optional', '0', 'Extra mortality loading percentage.', PF, '19'),
  attr('Cancel Policy', 'cancellationType', 'Enum', 'Mandatory', 'Free-look', 'Free-look, non-disclosure or customer request.', PF, '22'),
  attr('Cancel Policy', 'cancellationRequestDate', 'Date', 'Mandatory', '—', 'Date the cancellation request was received.', PF, '22'),
  attr('Cancel Policy', 'medicalCostDeduction', 'Decimal', 'Optional', '0', 'Medical examination cost recovered on free-look.', PF, '23'),
  attr('Premium Payment', 'premiumDueDate', 'Date', 'Mandatory', '—', 'Due date of the instalment premium.', PF, '26'),
  attr('Premium Payment', 'paymentFrequency', 'Enum', 'Mandatory', 'Annual', 'Annual, Half-yearly, Quarterly or Monthly.', PR, '3'),
  attr('Premium Payment', 'amountReceived', 'Decimal', 'Mandatory', '—', 'Premium amount received including taxes.', PF, '26'),
  attr('Premium Payment', 'paymentMode', 'Enum', 'Mandatory', 'NACH', 'NACH, card, net banking, UPI or cheque.', PR, '6'),
  attr('Premium Payment', 'gracePeriodDays', 'Integer', 'Mandatory', '30', '30 days; 15 days for monthly mode.', PF, '27'),
  attr('Policy Renewal', 'revivalDate', 'Date', 'Mandatory', '—', 'Date on which revival is effected.', PF, '29'),
  attr('Policy Renewal', 'revivalInterestRate', 'Decimal', 'Mandatory', '9.0', 'Simple interest rate on unpaid premiums.', PF, '29'),
  attr('Policy Renewal', 'healthDeclarationReceived', 'Boolean', 'Mandatory', 'false', 'Declaration of good health on revival.', PF, '30'),
  attr('Surrender Policy', 'surrenderRequestDate', 'Date', 'Mandatory', '—', 'Date of surrender request.', PF, '32'),
  attr('Surrender Policy', 'premiumsPaidTotal', 'Decimal', 'Mandatory', '—', 'Total premiums paid excluding taxes and rider premium.', PF, '32'),
  attr('Surrender Policy', 'unexpiredTermMonths', 'Integer', 'Mandatory', '—', 'Unexpired policy term in complete months.', PF, '33'),
  attr('Claim Registration', 'claimNumber', 'String', 'Mandatory', 'Auto-generated', 'Claim reference generated on intimation.', CL, '1'),
  attr('Claim Registration', 'claimType', 'Enum', 'Mandatory', 'Death', 'Death, terminal illness, accidental death or critical illness.', CL, '1'),
  attr('Claim Registration', 'dateOfEvent', 'Date', 'Mandatory', '—', 'Date of death or diagnosis.', CL, '2'),
  attr('Claim Registration', 'causeOfEvent', 'String', 'Mandatory', '—', 'Primary cause as per medical certificate.', CL, '2'),
  attr('Claim Registration', 'claimantRelationship', 'Enum', 'Mandatory', 'Nominee', 'Nominee, assignee or legal heir.', CL, '3'),
  attr('Claim Registration', 'intimationDate', 'Date', 'Mandatory', 'Today', 'Date the claim was intimated to the insurer.', CL, '1'),
  attr('Claim Settlement', 'admittedAmount', 'Decimal', 'Mandatory', '—', 'Claim amount admitted after assessment.', CL, '6'),
  attr('Claim Settlement', 'settlementOption', 'Enum', 'Mandatory', 'Lump sum', 'Lump sum, monthly income or combination.', PF, '11'),
  attr('Claim Settlement', 'investigationRequired', 'Boolean', 'Mandatory', 'false', 'True for claims within 3 years of issuance.', CL, '5'),
  attr('Claim Settlement', 'payeeBankAccountVerified', 'Boolean', 'Mandatory', 'false', 'Bank account validated by penny-drop.', CL, '7'),
]

export const BENEFITS: Row[] = [
  { id: 'b-1', name: 'Death Benefit', description: 'Sum Assured on Death payable to the nominee on death of the life assured during the policy term.', eligibility: 'Entry age 18–65 years; policy in force', conditions: 'Higher of 10× annualised premium, 105% of premiums paid, or absolute amount assured.', events: 'Claim Registration, Claim Settlement', sourceDoc: PF, sourcePage: '8' },
  { id: 'b-2', name: 'Terminal Illness Benefit', description: 'Accelerated payout of the death benefit on diagnosis of a terminal illness.', eligibility: 'All in-force policies', conditions: 'Diagnosis confirmed by two independent medical practitioners; life expectancy under 6 months.', events: 'Claim Registration, Claim Settlement', sourceDoc: PF, sourcePage: '9' },
  { id: 'b-3', name: 'Life Stage Increase Option', description: 'Option to increase sum assured on marriage or childbirth without fresh underwriting.', eligibility: 'Entry age up to 45; standard lives only', conditions: 'Increase of 50% on marriage, 25% per child (max two); exercised within 6 months of the event.', events: 'Modify Proposal, Premium Payment', sourceDoc: PF, sourcePage: '10' },
  { id: 'b-4', name: 'Return of Premium at Maturity', description: 'Return of 100% of total premiums paid on survival to maturity under the ROP plan option.', eligibility: 'ROP plan option only', conditions: 'All due premiums paid; excludes taxes, rider premium and underwriting extras.', events: 'Surrender Policy, Claim Settlement', sourceDoc: PF, sourcePage: '11' },
  { id: 'b-5', name: 'Premium Waiver on Disability', description: 'Future premiums waived on accidental total permanent disability.', eligibility: 'Entry age 18–55 years', conditions: 'Disability persists for at least 180 consecutive days.', events: 'Premium Payment, Claim Registration', sourceDoc: PF, sourcePage: '12' },
]

export const RIDERS: Row[] = [
  { id: 'r-1', name: 'Accidental Death Benefit Rider', description: 'Additional sum assured payable on death due to accident within 180 days of the accident.', eligibility: 'Entry age 18–65; max cover ₹2 Cr', premiumType: 'Level', events: 'Create Proposal, Claim Settlement', sourceDoc: PF, sourcePage: '36' },
  { id: 'r-2', name: 'Critical Illness Plus Rider', description: 'Lump sum on first diagnosis of any of 40 covered critical illnesses.', eligibility: 'Entry age 18–60; 90-day waiting period', premiumType: 'Reviewable every 5 years', events: 'Create Proposal, Claim Registration', sourceDoc: PF, sourcePage: '38' },
  { id: 'r-3', name: 'Waiver of Premium Rider', description: 'Waives future base premiums on critical illness or disability of the life assured.', eligibility: 'Entry age 18–55; regular pay only', premiumType: 'Level', events: 'Premium Payment', sourceDoc: PF, sourcePage: '41' },
  { id: 'r-4', name: 'Hospital Cash Rider', description: 'Daily cash benefit for each day of hospitalisation beyond 24 hours.', eligibility: 'Entry age 18–55; max 30 days per year', premiumType: 'Age-banded', events: 'Claim Registration', sourceDoc: PF, sourcePage: '43' },
]

export const VALIDATION_RULES: Row[] = [
  { id: 'VR-001', name: 'Entry Age Limit', description: 'Life assured age must be within the product entry age limits.', condition: 'ageLastBirthday(lifeAssuredDob) >= 18 AND <= 65', errorMessage: 'Entry age must be between 18 and 65 years.', event: 'Create Proposal', sourceDoc: PF, sourcePage: '5' },
  { id: 'VR-002', name: 'Minimum Sum Assured', description: 'Base sum assured cannot be below the product minimum.', condition: 'sumAssured >= 2500000', errorMessage: 'Minimum sum assured is ₹25,00,000.', event: 'Create Proposal', sourceDoc: PF, sourcePage: '5' },
  { id: 'VR-003', name: 'Maturity Age Cap', description: 'Entry age plus policy term must not exceed maximum maturity age.', condition: 'entryAge + policyTerm <= 85', errorMessage: 'Maximum maturity age is 85 years.', event: 'Create Proposal', sourceDoc: PF, sourcePage: '6' },
  { id: 'VR-004', name: 'PPT Not Greater Than Term', description: 'Premium payment term cannot exceed the policy term.', condition: 'premiumPaymentTerm <= policyTerm', errorMessage: 'Premium payment term cannot exceed policy term.', event: 'Create Proposal', sourceDoc: PF, sourcePage: '6' },
  { id: 'VR-005', name: 'Income Multiple Check', description: 'Sum assured limited to an age-based multiple of annual income.', condition: 'sumAssured <= annualIncome * incomeMultiple(entryAge)', errorMessage: 'Sum assured exceeds eligible income multiple.', event: 'Modify Proposal', sourceDoc: PF, sourcePage: '18' },
  { id: 'VR-006', name: 'First Premium Received', description: 'Policy cannot be issued before the first premium is realised.', condition: 'firstPremiumStatus == "REALISED"', errorMessage: 'First premium has not been realised.', event: 'Issue Policy', sourceDoc: PF, sourcePage: '14' },
  { id: 'VR-007', name: 'Free-look Window', description: 'Free-look cancellation is allowed within 30 days of policy receipt.', condition: 'cancellationRequestDate - policyReceiptDate <= 30', errorMessage: 'Free-look period of 30 days has expired.', event: 'Cancel Policy', sourceDoc: PF, sourcePage: '22' },
  { id: 'VR-008', name: 'Grace Period Lapse', description: 'Premium received after grace period requires revival.', condition: 'paymentDate <= premiumDueDate + gracePeriodDays', errorMessage: 'Policy has lapsed. Revival is required.', event: 'Premium Payment', sourceDoc: PF, sourcePage: '27' },
  { id: 'VR-009', name: 'Revival Window', description: 'Revival permitted within five years from first unpaid premium.', condition: 'revivalDate - firstUnpaidPremiumDate <= 5 years', errorMessage: 'Revival period of 5 years has elapsed.', event: 'Policy Renewal', sourceDoc: PF, sourcePage: '29' },
  { id: 'VR-010', name: 'Surrender Eligibility', description: 'Surrender value accrues only under ROP or limited pay options.', condition: 'planOption == "ROP" OR premiumPaymentTerm < policyTerm', errorMessage: 'No surrender value is payable under this option.', event: 'Surrender Policy', sourceDoc: PF, sourcePage: '32' },
  { id: 'VR-011', name: 'Suicide Exclusion', description: 'Death by suicide within 12 months limits payout to premiums paid.', condition: 'claimType == "Death" AND cause == "Suicide" AND monthsSinceRCD < 12', errorMessage: 'Suicide exclusion applies. Payable: 80% of premiums paid.', event: 'Claim Registration', sourceDoc: CL, sourcePage: '4' },
  { id: 'VR-012', name: 'Early Claim Investigation', description: 'Claims within three years of issuance must be investigated.', condition: 'dateOfEvent - riskCommencementDate < 3 years', errorMessage: 'Early claim. Investigation report is mandatory.', event: 'Claim Settlement', sourceDoc: CL, sourcePage: '5' },
]

export const CALC_RULES: Row[] = [
  { id: 'CR-001', name: 'Premium Calculation', formula: '(sumAssured / 1000) × baseRate(age, term, gender, tobacco) × modalFactor × (1 + loading%) × (1 − discount%)', inputs: 'sumAssured, entryAge, policyTerm, gender, tobaccoUser, paymentFrequency', output: 'instalmentPremium', event: 'Create Proposal', sourceDoc: PF, sourcePage: '46' },
  { id: 'CR-002', name: 'Sum Assured Calculation', formula: 'MAX(10 × annualisedPremium, 1.05 × totalPremiumsPaid, absoluteAmountAssured)', inputs: 'annualisedPremium, totalPremiumsPaid, absoluteAmountAssured', output: 'sumAssuredOnDeath', event: 'Issue Policy', sourceDoc: PF, sourcePage: '8' },
  { id: 'CR-003', name: 'Surrender Value Calculation', formula: 'MAX(GSV, SSV) where GSV = gsvFactor(policyYear) × totalPremiumsPaid; SSV = ssvFactor × paidUpValue', inputs: 'premiumsPaidTotal, policyYear, unexpiredTermMonths', output: 'surrenderValue', event: 'Surrender Policy', sourceDoc: PF, sourcePage: '33' },
  { id: 'CR-004', name: 'Maturity Benefit Calculation', formula: 'IF planOption = "ROP" THEN 1.00 × totalPremiumsPaid ELSE 0', inputs: 'planOption, totalPremiumsPaid', output: 'maturityBenefit', event: 'Claim Settlement', sourceDoc: PF, sourcePage: '11' },
  { id: 'CR-005', name: 'Death Benefit Calculation', formula: 'sumAssuredOnDeath + riderSumAssured − outstandingPremiums − terminalIllnessPaid', inputs: 'sumAssuredOnDeath, riderSumAssured, outstandingPremiums', output: 'deathBenefitPayable', event: 'Claim Settlement', sourceDoc: CL, sourcePage: '6' },
  { id: 'CR-006', name: 'Free-look Refund Calculation', formula: 'premiumPaid − proportionateRiskPremium − stampDuty − medicalCostDeduction', inputs: 'premiumPaid, daysOnRisk, stampDuty, medicalCostDeduction', output: 'freeLookRefund', event: 'Cancel Policy', sourceDoc: PF, sourcePage: '23' },
  { id: 'CR-007', name: 'Revival Amount Calculation', formula: 'unpaidPremiums × (1 + revivalInterestRate × monthsLapsed / 12)', inputs: 'unpaidPremiums, revivalInterestRate, monthsLapsed', output: 'revivalAmountDue', event: 'Policy Renewal', sourceDoc: PF, sourcePage: '29' },
]

export const TERMS: Row[] = [
  { id: 't-1', name: 'Free-look Period', description: 'Policyholder may return the policy within 30 days of receipt stating reasons for objection.', event: 'Cancel Policy', sourceDoc: PF, sourcePage: '22' },
  { id: 't-2', name: 'Grace Period', description: '30 days for annual, half-yearly and quarterly modes; 15 days for monthly mode.', event: 'Premium Payment', sourceDoc: PF, sourcePage: '27' },
  { id: 't-3', name: 'Suicide Exclusion', description: 'On suicide within 12 months of risk commencement or revival, 80% of premiums paid is payable.', event: 'Claim Registration', sourceDoc: PF, sourcePage: '34' },
  { id: 't-4', name: 'Revival', description: 'A lapsed policy may be revived within five years of the first unpaid premium with interest and evidence of health.', event: 'Policy Renewal', sourceDoc: PF, sourcePage: '29' },
  { id: 't-5', name: 'Nomination', description: 'Nomination is governed by Section 39 of the Insurance Act, 1938 as amended.', event: 'Create Proposal', sourceDoc: PR, sourcePage: '7' },
  { id: 't-6', name: 'Non-disclosure', description: 'Policy may be called in question within three years on grounds of misstatement or fraud (Section 45).', event: 'Claim Settlement', sourceDoc: PF, sourcePage: '35' },
  { id: 't-7', name: 'Claim Intimation Timeline', description: 'Claims should be intimated within 90 days of the event; delays may be condoned for genuine reasons.', event: 'Claim Registration', sourceDoc: CL, sourcePage: '1' },
  { id: 't-8', name: 'Claim Settlement Turnaround', description: 'Claims not requiring investigation are settled within 15 days of receipt of all documents.', event: 'Claim Settlement', sourceDoc: CL, sourcePage: '6' },
  { id: 't-9', name: 'Policy Loan', description: 'No policy loan facility is available under this product.', event: 'Issue Policy', sourceDoc: PF, sourcePage: '31' },
  { id: 't-10', name: 'Surrender', description: 'Surrender value is acquired after payment of two full years of premium under ROP and limited pay options.', event: 'Surrender Policy', sourceDoc: PF, sourcePage: '32' },
]

export interface RateTable {
  id: string
  name: string
  description: string
  columns: { key: string; label: string; numeric?: boolean }[]
  filterKey: string
  sourcePage: string
  rows: Row[]
}

const rows = (prefix: string, keys: string[], data: string[][]): Row[] =>
  data.map((r, i) => ({ id: `${prefix}-${i + 1}`, ...Object.fromEntries(keys.map((k, j) => [k, r[j]])) }))

export const RATE_TABLES: RateTable[] = [
  {
    id: 'basic', name: 'Basic Premium Rates', description: 'Tabular premium per ₹1,000 sum assured by plan option and sum assured band.',
    columns: [{ key: 'plan', label: 'Plan Option' }, { key: 'band', label: 'Sum Assured Band' }, { key: 'rate', label: 'Rate per ₹1,000 SA', numeric: true }],
    filterKey: 'plan', sourcePage: '47',
    rows: rows('basic', ['plan', 'band', 'rate'], [
      ['Life Cover', '₹25 L – ₹49 L', '1.42'], ['Life Cover', '₹50 L – ₹99 L', '1.18'], ['Life Cover', '₹1 Cr – ₹1.99 Cr', '0.96'], ['Life Cover', '₹2 Cr and above', '0.84'],
      ['Return of Premium', '₹25 L – ₹49 L', '3.65'], ['Return of Premium', '₹50 L – ₹99 L', '3.22'], ['Return of Premium', '₹1 Cr – ₹1.99 Cr', '2.94'], ['Return of Premium', '₹2 Cr and above', '2.71'],
    ]),
  },
  {
    id: 'age', name: 'Age-Based Premium Rates', description: 'Base rate per ₹1,000 sum assured by entry age band and tobacco status.',
    columns: [{ key: 'age', label: 'Entry Age Band' }, { key: 'tobacco', label: 'Tobacco Status' }, { key: 'rate', label: 'Rate per ₹1,000 SA', numeric: true }],
    filterKey: 'tobacco', sourcePage: '48',
    rows: rows('age', ['age', 'tobacco', 'rate'], [
      ['18 – 25', 'Non-tobacco', '0.62'], ['26 – 30', 'Non-tobacco', '0.71'], ['31 – 35', 'Non-tobacco', '0.89'], ['36 – 40', 'Non-tobacco', '1.24'], ['41 – 45', 'Non-tobacco', '1.87'], ['46 – 50', 'Non-tobacco', '2.93'], ['51 – 55', 'Non-tobacco', '4.61'], ['56 – 65', 'Non-tobacco', '7.38'],
      ['18 – 25', 'Tobacco', '0.98'], ['26 – 30', 'Tobacco', '1.16'], ['31 – 35', 'Tobacco', '1.52'], ['36 – 40', 'Tobacco', '2.18'], ['41 – 45', 'Tobacco', '3.34'], ['46 – 50', 'Tobacco', '5.21'], ['51 – 55', 'Tobacco', '8.07'], ['56 – 65', 'Tobacco', '12.64'],
    ]),
  },
  {
    id: 'gender', name: 'Gender-Based Premium Rates', description: 'Multiplicative factor applied to the base rate by gender and age band.',
    columns: [{ key: 'gender', label: 'Gender' }, { key: 'age', label: 'Entry Age Band' }, { key: 'factor', label: 'Rate Factor', numeric: true }],
    filterKey: 'gender', sourcePage: '49',
    rows: rows('gender', ['gender', 'age', 'factor'], [
      ['Male', '18 – 35', '1.00'], ['Male', '36 – 50', '1.00'], ['Male', '51 – 65', '1.00'],
      ['Female', '18 – 35', '0.86'], ['Female', '36 – 50', '0.83'], ['Female', '51 – 65', '0.80'],
      ['Transgender', '18 – 35', '1.00'], ['Transgender', '36 – 50', '1.00'], ['Transgender', '51 – 65', '1.00'],
    ]),
  },
  {
    id: 'term', name: 'Policy Term-Based Rates', description: 'Term factor by policy term and premium payment option.',
    columns: [{ key: 'term', label: 'Policy Term' }, { key: 'option', label: 'Premium Payment Option' }, { key: 'factor', label: 'Term Factor', numeric: true }],
    filterKey: 'option', sourcePage: '50',
    rows: rows('term', ['term', 'option', 'factor'], [
      ['10 years', 'Regular Pay', '0.82'], ['15 years', 'Regular Pay', '0.91'], ['20 years', 'Regular Pay', '1.00'], ['25 years', 'Regular Pay', '1.12'], ['30 years', 'Regular Pay', '1.27'], ['40 years', 'Regular Pay', '1.58'],
      ['20 years', 'Limited Pay (10)', '1.74'], ['30 years', 'Limited Pay (10)', '2.21'], ['20 years', 'Single Pay', '11.60'], ['30 years', 'Single Pay', '14.85'],
    ]),
  },
  {
    id: 'frequency', name: 'Premium Payment Frequency', description: 'Modal factors applied to the annualised premium.',
    columns: [{ key: 'frequency', label: 'Frequency' }, { key: 'instalments', label: 'Instalments per Year', numeric: true }, { key: 'factor', label: 'Modal Factor', numeric: true }],
    filterKey: 'frequency', sourcePage: '51',
    rows: rows('freq', ['frequency', 'instalments', 'factor'], [
      ['Annual', '1', '1.0000'], ['Half-yearly', '2', '0.5120'], ['Quarterly', '4', '0.2600'], ['Monthly', '12', '0.0875'],
    ]),
  },
  {
    id: 'loading', name: 'Loading Factors', description: 'Extra premium loadings applied after base rate computation.',
    columns: [{ key: 'type', label: 'Loading Type' }, { key: 'category', label: 'Category' }, { key: 'loading', label: 'Loading %', numeric: true }],
    filterKey: 'type', sourcePage: '52',
    rows: rows('load', ['type', 'category', 'loading'], [
      ['Occupation', 'Class 2 – Light manual', '10'], ['Occupation', 'Class 3 – Heavy manual', '25'], ['Occupation', 'Class 4 – Hazardous', '50'],
      ['Medical', 'EMR 50', '50'], ['Medical', 'EMR 100', '100'], ['Medical', 'EMR 150', '150'],
      ['Residence', 'NRI – Category B countries', '15'], ['Avocation', 'Adventure sports', '20'],
    ]),
  },
  {
    id: 'discount', name: 'Discounts', description: 'Discounts on the tabular premium for eligible customer segments.',
    columns: [{ key: 'type', label: 'Discount Type' }, { key: 'criteria', label: 'Criteria' }, { key: 'discount', label: 'Discount %', numeric: true }],
    filterKey: 'type', sourcePage: '53',
    rows: rows('disc', ['type', 'criteria', 'discount'], [
      ['High Sum Assured', '₹1 Cr – ₹1.99 Cr', '4'], ['High Sum Assured', '₹2 Cr and above', '7'],
      ['Channel', 'Online direct purchase', '6'], ['Channel', 'Existing customer', '3'],
      ['Segment', 'Salaried – first year only', '5'], ['Segment', 'Female lives', '2'],
    ]),
  },
]

export interface ProductConfig {
  basic: Record<string, string>
  benefits: Row[]
  riders: Row[]
  attributes: Row[]
  validationRules: Row[]
  calcRules: Row[]
  terms: Row[]
  rateTables: RateTable[]
}

export function createConfig(product: Product): ProductConfig {
  const flagship = FLAGSHIP_CONFIGS[product.id]
  if (flagship) return structuredClone(flagship)
  return structuredClone({
    basic: {
      insurer: product.insurer,
      name: product.name,
      uin: product.uin,
      launchDate: '2027-01-15',
      approvedOn: '2026-11-28',
      type: product.type,
      lob: product.lob,
      unitLinked: product.uin.includes('L') ? 'ULIP' : 'Non-ULIP',
      participation: 'Non-Participating',
    },
    benefits: BENEFITS,
    riders: RIDERS,
    attributes: ATTRIBUTES,
    validationRules: VALIDATION_RULES,
    calcRules: CALC_RULES,
    terms: TERMS,
    rateTables: RATE_TABLES,
  })
}

/* ---------- Validation ---------- */

export type FieldStatus = 'Verified' | 'Needs Review' | 'Missing' | 'Conflict' | 'Error'

export interface ValidationField {
  id: string
  field: string
  value: string
  sourceDoc: string
  page: string
  status: FieldStatus
  note?: string
  comment?: string
}

export function createValidation(product: Product, allVerified = false): ValidationField[] {
  const flagship = getFlagshipValidation(product.id, allVerified)
  if (flagship) return flagship
  const v = (field: string, value: string, sourceDoc: string, page: string, status: FieldStatus, note?: string): ValidationField => ({
    id: `vf-${field}`.replace(/\s+/g, '-').toLowerCase(), field, value, sourceDoc, page, status: allVerified ? 'Verified' : status, note: allVerified ? undefined : note,
  })
  return [
    v('Insurer Name', product.insurer, PF, '1', 'Verified'),
    v('Product Name', product.name, PF, '1', 'Verified'),
    v('UIN', product.uin, PF, '1', 'Verified'),
    v('Launch Date', '15 Jan 2027', PF, '2', 'Needs Review', 'Date inferred from covering letter; not stated in the filing form.'),
    v('Approved On', '28 Nov 2026', PF, '2', 'Verified'),
    v('Product Type', product.type, PF, '3', 'Verified'),
    v('Line of Business', product.lob, PF, '3', 'Verified'),
    v('Participation Type', 'Non-Participating', PF, '3', 'Verified'),
    v('Minimum Entry Age', '18 years', PF, '5', 'Verified'),
    v('Maximum Entry Age', '65 years', PF, '5', 'Conflict', 'Proposal Form (p.2) states maximum entry age as 60 years.'),
    v('Maximum Maturity Age', '85 years', PF, '6', 'Verified'),
    v('Minimum Sum Assured', '₹25,00,000', PF, '5', 'Verified'),
    v('Maximum Sum Assured', '', PF, '5', 'Missing', 'Filing states "subject to board approved underwriting policy"; no value found.'),
    v('Policy Term Range', '10 – 40 years', PF, '6', 'Verified'),
    v('Grace Period (Monthly)', '15 days', PF, '27', 'Verified'),
    v('Grace Period (Other Modes)', '30 days', PF, '27', 'Verified'),
    v('Free-look Period', '30 days', PF, '22', 'Conflict', 'Proposal Form (p.8) declaration mentions 15 days.'),
    v('Revival Interest Rate', '9.0% p.a.', PF, '29', 'Needs Review', 'Extraction confidence 71%. Rate appears in a footnote.'),
    v('Suicide Exclusion Payout', '80% of premiums paid', PF, '34', 'Verified'),
    v('Claim Intimation Timeline', '90 days', CL, '1', 'Verified'),
    v('Claim Settlement TAT', '15 days', CL, '6', 'Needs Review', 'Claim Document lists 15 days; regulation allows up to 30 days.'),
    v('Modal Factor – Monthly', '0.0875', PF, '51', 'Error', 'Monthly factor × 12 = 1.05; exceeds filed annualised cap of 1.04.'),
    v('Critical Illness Waiting Period', '90 days', PF, '38', 'Verified'),
    v('Nominee Relationship Codes', '', PR, '7', 'Missing', 'Code list referenced as Annexure C, which was not uploaded.'),
  ]
}

/* ---------- Document summaries (generated per uploaded document category) ---------- */

export interface DocSummary {
  pages: number
  description: string
  keyInfo: string[]
  clauses: { ref: string; title: string; text: string; page: number }[]
  extracted: { label: string; value: string; page: number }[]
}

export const DOC_SUMMARIES: Record<DocCategory, DocSummary> = {
  'Product Filing Document': {
    pages: 54,
    description: 'File & Use application with product features, eligibility limits, benefit structure, policy conditions and premium rate annexures.',
    keyInfo: [
      'Non-linked, non-participating individual pure risk term product with two plan options.',
      'Entry age 18–65 years, maturity age up to 85 years, policy term 10–40 years.',
      'Five base benefits and four optional riders identified.',
      'Seven premium rate annexures covering age, gender, term, frequency, loadings and discounts.',
    ],
    clauses: [
      { ref: 'Cl. 4.1', title: 'Death Benefit', text: 'Sum Assured on Death is the highest of 10 times annualised premium, 105% of total premiums paid, or the absolute amount assured.', page: 8 },
      { ref: 'Cl. 9.2', title: 'Free-look Cancellation', text: 'The policyholder may return the policy within 30 days of receipt, stating the reasons for objection.', page: 22 },
      { ref: 'Cl. 11.1', title: 'Grace Period', text: 'A grace period of 30 days (15 days for monthly mode) is allowed for payment of renewal premium.', page: 27 },
      { ref: 'Cl. 12.3', title: 'Revival', text: 'A lapsed policy may be revived within five years from the due date of the first unpaid premium.', page: 29 },
      { ref: 'Cl. 15.1', title: 'Suicide Exclusion', text: 'In case of death by suicide within 12 months, 80% of total premiums paid shall be payable.', page: 34 },
    ],
    extracted: [
      { label: 'Product Name', value: 'Meridian iProtect Term Advantage', page: 1 },
      { label: 'UIN', value: '142N096V01', page: 1 },
      { label: 'Approved On', value: '28 Nov 2026', page: 2 },
      { label: 'Product Type', value: 'Protection · Non-ULIP · Non-Participating', page: 3 },
      { label: 'Entry Age', value: '18 – 65 years', page: 5 },
      { label: 'Minimum Sum Assured', value: '₹25,00,000', page: 5 },
      { label: 'Policy Term', value: '10 – 40 years', page: 6 },
      { label: 'Death Benefit', value: 'Highest of 10× AP, 105% TPP, absolute amount', page: 8 },
      { label: 'Free-look Period', value: '30 days', page: 22 },
      { label: 'Grace Period', value: '30 days / 15 days (monthly)', page: 27 },
    ],
  },
  'Proposal Form': {
    pages: 12,
    description: 'Customer application capturing proposer and life assured details, coverage selection, medical and lifestyle declarations.',
    keyInfo: [
      'Eight mandatory proposer and coverage attributes mapped to the Create Proposal event.',
      'Tobacco and medical questionnaire drives underwriting class.',
      'Nomination and payment mandate sections identified.',
      'Declaration text references a 15-day free-look period — conflicts with the product filing.',
    ],
    clauses: [
      { ref: 'Sec. B', title: 'Life Assured Details', text: 'Date of birth, gender and age proof must be provided for the life to be assured.', page: 2 },
      { ref: 'Sec. C', title: 'Coverage Details', text: 'Sum assured, policy term, premium payment term and frequency selected by the proposer.', page: 3 },
      { ref: 'Sec. G', title: 'Nomination', text: 'Nomination under Section 39 of the Insurance Act, 1938.', page: 7 },
      { ref: 'Sec. H', title: 'Declaration', text: 'I understand that I may return the policy within 15 days of receipt if I disagree with its terms.', page: 8 },
    ],
    extracted: [
      { label: 'Maximum Entry Age', value: '60 years', page: 2 },
      { label: 'Coverage Attributes', value: 'Sum assured, term, PPT, frequency', page: 3 },
      { label: 'Tobacco Declaration', value: 'Yes / No — last 12 months', page: 4 },
      { label: 'Payment Modes', value: 'NACH, card, net banking, UPI, cheque', page: 6 },
      { label: 'Free-look Period', value: '15 days', page: 8 },
    ],
  },
  'Policy Document': {
    pages: 28,
    description: 'Specimen policy contract with schedule, definitions, benefits payable, exclusions and servicing conditions.',
    keyInfo: [
      'Policy schedule layout and definitions section identified.',
      'Benefit wording consistent with the product filing.',
      'Grievance redressal and ombudsman details captured.',
    ],
    clauses: [
      { ref: 'Part C', title: 'Benefits Payable', text: 'Benefits are payable subject to the policy being in force on the date of the insured event.', page: 9 },
      { ref: 'Part D', title: 'Servicing Conditions', text: 'Conditions relating to premium payment, lapse, revival and alterations.', page: 14 },
      { ref: 'Part F', title: 'General Terms', text: 'Fraud and misstatement are dealt with under Section 45 of the Insurance Act, 1938.', page: 21 },
    ],
    extracted: [
      { label: 'Policy Schedule Fields', value: '22 fields', page: 2 },
      { label: 'Definitions', value: '31 defined terms', page: 5 },
      { label: 'Exclusions', value: 'Suicide; rider-specific exclusions', page: 17 },
    ],
  },
  'Claim Document': {
    pages: 9,
    description: 'Claims manual describing intimation, required documents, assessment rules, investigation triggers and settlement timelines.',
    keyInfo: [
      'Six claim registration attributes and four settlement attributes extracted.',
      'Early claim investigation trigger: events within three years of risk commencement.',
      'Settlement turnaround of 15 days where no investigation is required.',
      'Payee bank account must be verified before payout.',
    ],
    clauses: [
      { ref: 'Sec. 1', title: 'Claim Intimation', text: 'A claim should be intimated within 90 days from the date of the insured event.', page: 1 },
      { ref: 'Sec. 4', title: 'Suicide Claims', text: 'Suicide within 12 months of risk commencement limits liability to 80% of premiums paid.', page: 4 },
      { ref: 'Sec. 5', title: 'Early Claims', text: 'All claims arising within three years of issuance shall be referred for investigation.', page: 5 },
      { ref: 'Sec. 6', title: 'Settlement', text: 'Admitted claims shall be settled within 15 days of receipt of the last necessary document.', page: 6 },
    ],
    extracted: [
      { label: 'Claim Types', value: 'Death, terminal illness, accidental death, critical illness', page: 1 },
      { label: 'Intimation Timeline', value: '90 days', page: 1 },
      { label: 'Mandatory Documents', value: 'Death certificate, claimant ID, bank proof, policy bond', page: 3 },
      { label: 'Investigation Trigger', value: 'Within 3 years of issuance', page: 5 },
      { label: 'Settlement TAT', value: '15 days', page: 6 },
    ],
  },
  'Other Supporting Documents': {
    pages: 6,
    description: 'Supporting material referenced by the filing, such as actuarial certificates, annexures or sales literature.',
    keyInfo: ['Document classified as supporting material.', 'No product configuration values extracted; retained for reference.'],
    clauses: [{ ref: '—', title: 'Reference Material', text: 'Content is referenced by the product filing but does not define product rules.', page: 1 }],
    extracted: [{ label: 'Classification', value: 'Supporting document', page: 1 }],
  },
}

export const SAMPLE_DOCS: Omit<WorkflowDoc, 'id'>[] = [
  { name: "Sample Policy Document_LIC's Jeevan Arogya_UIN_512N266V03_2020-21.pdf", category: 'Policy Document', size: 2_840_000, status: 'Queued', progress: 0 },
  { name: "LIC's Bima Jyoti_UIN_512N339V01_Policy_Document.pdf", category: 'Policy Document', size: 1_920_000, status: 'Queued', progress: 0 },
  { name: 'Aviva_Life_Shield_Premium_UIN_122N136V01_Policy_Document.pdf', category: 'Policy Document', size: 2_380_000, status: 'Queued', progress: 0 },
  { name: 'POS_Aviva_Dhan_Suraksha_Policy_Document.pdf', category: 'Policy Document', size: 1_640_000, status: 'Queued', progress: 0 },
]

export const ACCEPTED_EXTENSIONS = ['pdf', 'docx', 'doc', 'xlsx', 'png', 'jpg', 'jpeg', 'tif', 'tiff']
export const MAX_FILE_BYTES = 25 * 1024 * 1024

export function guessCategory(fileName: string): DocCategory {
  const n = fileName.toLowerCase()
  if (/(filing|file.?and.?use|f&u|product)/.test(n)) return 'Product Filing Document'
  if (/proposal/.test(n)) return 'Proposal Form'
  if (/claim/.test(n)) return 'Claim Document'
  if (/(policy|bond|contract)/.test(n)) return 'Policy Document'
  return 'Other Supporting Documents'
}

/* ---------- Repository (documents across products) ---------- */

export const REPOSITORY: Row[] = [
  { id: 'd-f1', name: "Sample Policy Document_LIC's Jeevan Arogya_UIN_512N266V03_2020-21.pdf", category: 'Policy Document', product: "LIC's Jeevan Arogya", size: '2.8 MB', pages: '31', uploaded: '2026-12-17', by: 'Vishnu Kosuru', status: 'Processed' },
  { id: 'd-f2', name: "LIC's Bima Jyoti_UIN_512N339V01_Policy_Document.pdf", category: 'Policy Document', product: "LIC's Bima Jyoti", size: '1.9 MB', pages: '17', uploaded: '2026-12-17', by: 'Vishnu Kosuru', status: 'Processed' },
  { id: 'd-f3', name: 'Aviva_Life_Shield_Premium_UIN_122N136V01_Policy_Document.pdf', category: 'Policy Document', product: 'Aviva Life Shield Premium', size: '2.4 MB', pages: '27', uploaded: '2026-12-17', by: 'Vishnu Kosuru', status: 'Processed' },
  { id: 'd-f4', name: 'POS_Aviva_Dhan_Suraksha_Policy_Document.pdf', category: 'Policy Document', product: 'POS-Aviva Dhan Suraksha', size: '1.6 MB', pages: '17', uploaded: '2026-12-17', by: 'Vishnu Kosuru', status: 'Needs Review' },
  { id: 'd-1', name: 'Secure_Term_Plus_File_and_Use.pdf', category: 'Product Filing Document', product: 'Meridian Secure Term Plus', size: '5.1 MB', pages: '58', uploaded: '2026-12-11', by: 'Vishnu Kosuru', status: 'Processed' },
  { id: 'd-2', name: 'Secure_Term_Plus_Proposal.pdf', category: 'Proposal Form', product: 'Meridian Secure Term Plus', size: '1.3 MB', pages: '12', uploaded: '2026-12-11', by: 'Vishnu Kosuru', status: 'Processed' },
  { id: 'd-3', name: 'Group_Term_Shield_Filing.pdf', category: 'Product Filing Document', product: 'Meridian Group Term Shield', size: '3.8 MB', pages: '41', uploaded: '2026-12-09', by: 'Ananya Rao', status: 'Processed' },
  { id: 'd-4', name: 'Group_Term_Master_Policy.docx', category: 'Policy Document', product: 'Meridian Group Term Shield', size: '940 KB', pages: '26', uploaded: '2026-12-09', by: 'Ananya Rao', status: 'Needs Review' },
  { id: 'd-5', name: 'Guaranteed_Pension_Filing.pdf', category: 'Product Filing Document', product: 'Northstar Guaranteed Pension Plan', size: '6.4 MB', pages: '72', uploaded: '2026-12-08', by: 'Rahul Menon', status: 'Processed' },
  { id: 'd-6', name: 'Annuity_Rate_Tables.xlsx', category: 'Other Supporting Documents', product: 'Northstar Guaranteed Pension Plan', size: '310 KB', pages: '8', uploaded: '2026-12-08', by: 'Rahul Menon', status: 'Processed' },
  { id: 'd-7', name: 'Wealth_Builder_ULIP_Filing.pdf', category: 'Product Filing Document', product: 'Northstar Wealth Builder ULIP', size: '7.9 MB', pages: '88', uploaded: '2026-12-04', by: 'Vishnu Kosuru', status: 'Processing' },
  { id: 'd-8', name: 'Smart_Income_Claim_Manual.pdf', category: 'Claim Document', product: 'Suraksha Smart Income Plan', size: '1.1 MB', pages: '14', uploaded: '2026-12-02', by: 'Ananya Rao', status: 'Processed' },
  { id: 'd-9', name: 'Superannuation_Scheme_Rules.pdf', category: 'Policy Document', product: 'Suraksha Group Superannuation', size: '2.2 MB', pages: '33', uploaded: '2026-11-28', by: 'Rahul Menon', status: 'Processed' },
  { id: 'd-10', name: 'Critical_Care_Proposal_Scan.tif', category: 'Proposal Form', product: 'Harbourline Critical Care Protect', size: '9.6 MB', pages: '10', uploaded: '2026-11-25', by: 'Vishnu Kosuru', status: 'Failed' },
  { id: 'd-11', name: 'Deferred_Annuity_Filing.pdf', category: 'Product Filing Document', product: 'Harbourline Deferred Annuity Advantage', size: '4.4 MB', pages: '49', uploaded: '2026-11-21', by: 'Ananya Rao', status: 'Processed' },
  { id: 'd-12', name: 'Child_Future_Saver_Brochure.pdf', category: 'Other Supporting Documents', product: 'Aravali Child Future Saver', size: '2.7 MB', pages: '6', uploaded: '2026-11-19', by: 'Rahul Menon', status: 'Processed' },
]

/** Summary for a document, with product identity values taken from the open product. */
export function getSummary(category: DocCategory, product: Product | null): DocSummary {
  if (product) {
    const flagship = getFlagshipSummary(product.id, category)
    if (flagship) return flagship
  }
  const base = DOC_SUMMARIES[category]
  if (!product) return base
  return {
    ...base,
    extracted: base.extracted.map((e) =>
      e.label === 'Product Name' ? { ...e, value: product.name } : e.label === 'UIN' ? { ...e, value: product.uin } : e,
    ),
  }
}
