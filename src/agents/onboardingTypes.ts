/* Shared types for the Product Onboarding Agent (browser side). */
import type { Product } from '@/data/mock'

/** BaNCS calculation-engine rating basis a newly onboarded product is priced on. */
export type RatingBasis = 'LIC-JA' | 'LIC-BJ' | 'AVIVA-LSP' | 'AVIVA-DS' | 'LIC-894'

export type AgentProductCategory = 'TERM' | 'HEALTH' | 'SAVINGS' | 'PENSION'

export interface AgentHighlight {
  label: string
  value: string
  detail: string
}

export interface AgentHowItWorksStep {
  title: string
  detail: string
}

export interface AgentEligibility {
  entryAgeMin: number
  entryAgeMax: number
  maturityAgeMin: number | null
  maturityAgeMax: number | null
  policyTermMin: number
  policyTermMax: number
  sumAssuredMin: number | null
  sumAssuredMax: number | null
  /** YEARLY | HALF_YEARLY | QUARTERLY | MONTHLY | SINGLE */
  premiumModes: string[]
  /** REGULAR | LIMITED_n | LIMITED_TERM_MINUS_5 | SINGLE */
  pptOptions: string[]
  minInstalmentPremium: number | null
}

export interface AgentComparison {
  coverType: string
  payoutStyle: string
  riders: string
  surrenderLoan: string
  freeLook: string
  gracePeriod: string
  waitingPeriod: string
}

/** Signals used by the Guided Buyer Advisor to match the product to a buyer profile. */
export interface AgentAdvisorFit {
  plainCategory: string
  oneLinePlain: string
  whatYouGetIfOutlive: string
  whatFamilyGets: string
  goals: Array<'protection' | 'savings'>
  whoFor: string[]
  ageBrackets: string[]
  protectionScales: string[]
  payoutPreferences: string[]
  paymentPreferences: string[]
  flexibilityPriorities: string[]
}

export interface AgentBenefit {
  name: string
  description: string
  eligibility: string
  conditions: string
  events: string
  page: string
}

export interface AgentRider {
  name: string
  description: string
  eligibility: string
  premiumType: string
  events: string
  page: string
}

export interface AgentTerm {
  name: string
  description: string
  event: string
  page: string
}

export interface AgentCalcRule {
  name: string
  formula: string
  inputs: string
  output: string
  event: string
  page: string
}

export interface AgentKeyFact {
  field: string
  value: string
  page: string
}

export interface AgentDocumentSummary {
  name: string
  category: string
  pages: number | null
  summary: string
  readable: boolean
}

export interface AgentSamplePremium {
  ratingBasis: RatingBasis
  age: number
  gender: 'M' | 'F'
  sumAssured: number
  policyTerm: number
  ppt: string
  mode: string
  annualPremiumWithGst: number
  instalment: number
  gstPct: number
  modes: Array<{ mode: string; instalments: number; instalment: number; annual: number }>
}

/** The complete structured product profile produced by the agent and persisted with the product. */
export interface AgentProfile {
  version: 1
  name: string
  insurer: string
  uin: string
  planNumber: string
  type: Product['type']
  lob: Product['lob']
  category: AgentProductCategory
  linkage: 'Non-Linked' | 'Unit-Linked'
  participation: 'Participating' | 'Non-Participating'
  tagline: string
  summary: string
  perks: string[]
  badge: string
  keyMetricLabel: string
  keyMetricValue: string
  bestFor: string[]
  highlights: AgentHighlight[]
  howItWorks: AgentHowItWorksStep[]
  eligibility: AgentEligibility
  comparison: AgentComparison
  advisor: AgentAdvisorFit
  benefits: AgentBenefit[]
  riders: AgentRider[]
  terms: AgentTerm[]
  calcRules: AgentCalcRule[]
  exclusions: string[]
  keyFacts: AgentKeyFact[]
  documents: AgentDocumentSummary[]
  ratingBasis: RatingBasis
  samplePremium: AgentSamplePremium | null
  /** Groovy premium script drafted by Vertex AI (Gemini). */
  premiumScript?: string | null
  /** Independent Groovy premium script drafted by Claude Haiku for deviation analysis. */
  haikuPremiumScript?: string | null
  /** 0..1 */
  confidence: number
  /** document = read from file content; title = derived from document titles; fallback = rule-based template */
  source: 'document' | 'title' | 'fallback'
  warnings: string[]
  extractedAt: string
  elapsedMs: number
  pagesRead: number
}

export type AgentStepId = 'ingest' | 'profile' | 'structure' | 'validate' | 'rating' | 'recommend' | 'publish'

export type AgentStepStatus = 'pending' | 'running' | 'done' | 'warning' | 'error'

export interface AgentStepState {
  id: AgentStepId
  title: string
  description: string
  status: AgentStepStatus
  detail: string
  metric?: string
  startedAt?: number
  finishedAt?: number
}

export interface AgentLogEntry {
  id: string
  ts: number
  step: AgentStepId
  tone: 'info' | 'success' | 'warning' | 'error'
  message: string
}

export interface AgentRunState {
  status: 'idle' | 'running' | 'done' | 'error'
  steps: AgentStepState[]
  log: AgentLogEntry[]
  /** Partial results surfaced live while the agent works. */
  preview: Partial<AgentProfile>
  profile: AgentProfile | null
  productId: string | null
  startedAt: number | null
  finishedAt: number | null
  error: string | null
}
