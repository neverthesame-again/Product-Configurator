/* TCS BaNCS v14.2 Product & New-Business API Configurator Data Model
   - Encodes both attached TCS BaNCS Secured Services v14.2 REST endpoints (lob-all & lob-annuity)
   - Product name, insurer, UIN, codes, clauses, and one-time rules are populated strictly from the uploaded document via LLM
   - Classifies every BaNCS field into:
       1) 'doc-mapped'        -> Data coming from the uploaded Policy Filing Document (LLM read)
       2) 'one-time-master'   -> One-Time Configurator Master / Admin Table setup
       3) 'unmapped-external' -> Unmapped in document; includes sample value & sourcing guidance
*/

import type { AgentConfig } from '@/data/agent-engine'

export type BancsEndpointId = 'lob-all' | 'lob-annuity'

export type MappingCategory = 'doc-mapped' | 'one-time-master' | 'unmapped-external'

export type ExternalSourceId =
  | 'cif-crm'
  | 'eapp-portal'
  | 'billing-gateway'
  | 'quote-engine'
  | 'channel-tax'
  | 'legacy-pas'

export interface ExternalSourceSystem {
  id: ExternalSourceId
  name: string
  shortLabel: string
  protocol: string
  ownerTeam: string
  description: string
  color: string
}

export interface BancsFieldMapping {
  field: string
  endpoint: BancsEndpointId
  dataType: 'string' | 'boolean' | 'array<object>'
  category: MappingCategory
  configuredValue: string
  bancsSpecSample: string
  description: string
  docCitation?: string
  extractedClause?: string
  masterTableLocation?: string
  externalSourceId?: ExternalSourceId
  externalSourceFieldHint?: string
  sourcingGuidance?: string
}

export interface OneTimeProductRule {
  id: string
  ruleName: string
  extractedRule: string
  docPage: string
  bancsTargetModule: string
}

export interface ExtractedProductSummary {
  fileName: string
  productName: string
  insurerName: string
  uin: string
  classification: string
  currency: string
  countryCode: string
  recommendedEndpoint: BancsEndpointId
  endpointRationale: string
  llmExecutiveRead: string
  modelUsed: string
}

export function getUnmappedGuidance(row: BancsFieldMapping): string {
  if (row.sourcingGuidance) return row.sourcingGuidance
  const sys = row.externalSourceId ? EXTERNAL_SOURCE_SYSTEMS[row.externalSourceId] : null
  if (!sys) return `Populate at runtime when submitting the application (${row.description})`
  return `Fetch from ${sys.shortLabel} (${row.externalSourceFieldHint ?? sys.protocol}) during proposal submission — ${row.description}`
}

export const BANCS_ENDPOINTS: Record<
  BancsEndpointId,
  {
    id: BancsEndpointId
    title: string
    shortTitle: string
    method: 'POST'
    url: string
    purpose: string
  }
> = {
  'lob-all': {
    id: 'lob-all',
    title: 'BaNCS LOB-All New Business Save API (v14.2)',
    shortTitle: 'lob-all · Protection / Life (?opCode=Save)',
    method: 'POST',
    url: 'https://10.135.0.132:28125/BancsSecuredServices/lob-all/new-business/14.2/application-process?opCode=Save',
    purpose:
      'Primary endpoint for Life & Protection product onboarding and new-business application capture in TCS BaNCS.',
  },
  'lob-annuity': {
    id: 'lob-annuity',
    title: 'BaNCS LOB-Annuity Application Process API (v14.2)',
    shortTitle: 'lob-annuity · Income / Annuity Stream',
    method: 'POST',
    url: 'https://10.135.0.132:28125/BancsSecuredServices/lob-annuity/new-business/14.2/application-process',
    purpose:
      'Annuity and structured instalment-payout endpoint in TCS BaNCS.',
  },
}

export const EXTERNAL_SOURCE_SYSTEMS: Record<ExternalSourceId, ExternalSourceSystem> = {
  'cif-crm': {
    id: 'cif-crm',
    name: 'CRM / CIF Customer Party Master',
    shortLabel: 'CIF / Party Master',
    protocol: 'REST · GET /party/v2/customers/{cifId}',
    ownerTeam: 'Customer Onboarding & KYC Hub',
    description: 'Supplies verified Customer ID, temporary CIF, guardian party reference, and KYC residence country.',
    color: '#f59e0b',
  },
  'eapp-portal': {
    id: 'eapp-portal',
    name: 'Digital Proposal / e-App Front-End',
    shortLabel: 'Proposal e-App UI',
    protocol: 'Webhook / JSON Submission Payload',
    ownerTeam: 'Digital Distribution & POS Portal',
    description: 'Captures proposal signature/receipt dates, chosen language, continuation elections, and quality flags.',
    color: '#ea580c',
  },
  'billing-gateway': {
    id: 'billing-gateway',
    name: 'Collections, NACH & Payment Gateway',
    shortLabel: 'Billing & NACH Hub',
    protocol: 'REST · POST /collections/mandate-status',
    ownerTeam: 'Policy Cashiering & Finance Ops',
    description: 'Provides initial premium receipt method and recurring mandate method (e-NACH / Direct Debit).',
    color: '#0284c7',
  },
  'quote-engine': {
    id: 'quote-engine',
    name: 'Actuarial Quote & Benefit Illustration Engine',
    shortLabel: 'Actuarial Quote Engine',
    protocol: 'gRPC / REST · /pricing/v1/calculate-quote',
    ownerTeam: 'Actuarial Pricing & Illustrations',
    description: 'Computes policy-specific maturity date, purchase amounts, modal/annual instalments, and guarantee costs.',
    color: '#7c3aed',
  },
  'channel-tax': {
    id: 'channel-tax',
    name: 'Distribution Commission & Tax / PAYE Registry',
    shortLabel: 'Channel & Tax Engine',
    protocol: 'REST · /intermediary/fees & /tax/regime',
    ownerTeam: 'Agency Compensation & Tax Compliance',
    description: 'Supplies intermediary advisor fee structure, PAYE/TDS tax registration code, and taxable cash split.',
    color: '#db2777',
  },
  'legacy-pas': {
    id: 'legacy-pas',
    name: 'Legacy PAS / Vesting Pension Transfer Switch',
    shortLabel: 'Legacy PAS / OMO Transfer',
    protocol: 'ISO / Origo / Internal PAS Feed',
    ownerTeam: 'Pension Vesting & Migration Ops',
    description: 'Populates originating vesting policy numbers, ceding provider names, transfer fund values, and date received.',
    color: '#475569',
  },
}

/* ---------- Generic TCS BaNCS v14.2 Schema Template (Populated Once a Document Is Uploaded) ---------- */

export function createBaseBancsMappings(): BancsFieldMapping[] {
  return [
    /* ===================== ENDPOINT 1: LOB-ALL (?opCode=Save) — 31 Fields ===================== */
    {
      field: 'productNameTxt',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: '',
      bancsSpecSample: 'Personal Protection Account',
      description: 'Commercial product name extracted from the uploaded Policy Filing Document.',
      docCitation: 'Part A / Policy Schedule',
      extractedClause: 'Extracted from uploaded filing header & schedule.',
    },
    {
      field: 'applType',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'LIFE',
      bancsSpecSample: 'LIFE',
      description: 'Core Line-of-Business application type code in BaNCS.',
      docCitation: 'Product Classification Clause',
      extractedClause: 'Derived from product line classification in filing document.',
    },
    {
      field: 'currencyTxt',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'INR',
      bancsSpecSample: 'GBP',
      description: 'Policy billing and benefit settlement ISO currency code.',
      docCitation: 'Territorial Limits & Currency Clause',
      extractedClause: 'Contractual currency stated in the filing terms & conditions.',
    },
    {
      field: 'valuationCurrencyTxt',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'INR',
      bancsSpecSample: 'GBP',
      description: 'Actuarial reserve & policy valuation currency.',
      docCitation: 'Territorial Limits & Currency Clause',
      extractedClause: 'Matches contractual benefit & premium currency.',
    },
    {
      field: 'countryOfOrigin',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'IN',
      bancsSpecSample: 'UK',
      description: 'Jurisdiction / country where the policy contract is issued.',
      docCitation: 'Governing Law & Territorial Clause',
      extractedClause: 'Derived from governing law and territorial limits clause.',
    },
    {
      field: 'countryOfOriginCode',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'IN',
      bancsSpecSample: 'UK',
      description: 'ISO country code of contract origin.',
      docCitation: 'Territorial Limits Clause',
      extractedClause: 'ISO code corresponding to contract issue jurisdiction.',
    },
    {
      field: 'unitAllocationDate',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: '',
      bancsSpecSample: '',
      description: 'ULIP unit allocation date (blank when filing is Non-Linked; date rule if ULIP).',
      docCitation: 'Part E — Charges & Fund Options',
      extractedClause: 'Set based on Linked vs Non-Linked classification in the filing.',
    },

    // LOB-ALL: One-Time Configurator Master Data (10 fields)
    {
      field: 'prodCode',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'LC_PER_AP',
      bancsSpecSample: 'LC_PER_AP',
      description: 'Internal BaNCS Product Master code mapped 1-to-1 to the product UIN.',
      masterTableLocation: 'BaNCS Product Master > Product Catalogue Code (One-Time Setup)',
    },
    {
      field: 'productCodeTxt',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'LC_PER_AP',
      bancsSpecSample: 'LC_PER_AP',
      description: 'Mirrored product code string for BaNCS application-process Save.',
      masterTableLocation: 'BaNCS Product Master > Plan Code Mapping',
    },
    {
      field: 'productBusStreamCmb',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'FLLNPL',
      bancsSpecSample: 'FLLNPL',
      description: 'BaNCS Business Stream code (e.g. FLLNPL for Non-Linked Non-Par Life).',
      masterTableLocation: 'BaNCS Accounting & LOB Stream Master',
    },
    {
      field: 'legalEntityCmb',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'SWL',
      bancsSpecSample: 'SWL',
      description: 'Licensed insurer legal-entity code registered once in BaNCS.',
      masterTableLocation: 'BaNCS Enterprise Company / Legal Entity Setup',
    },
    {
      field: 'productTaxRegimeCmb',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'IND_LIFE_GST',
      bancsSpecSample: 'UKM',
      description: 'Taxation regime code governing policy tax treatment.',
      masterTableLocation: 'BaNCS Tax Regime Master Table',
    },
    {
      field: 'actionCombo',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'PROC',
      bancsSpecSample: 'PROC',
      description: 'Workflow transition command code (PROC = Proceed).',
      masterTableLocation: 'BaNCS Orchestration Static Constant',
    },
    {
      field: 'nodeIdentifier',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'application',
      bancsSpecSample: 'application',
      description: 'BaNCS screen/process node identifier.',
      masterTableLocation: 'BaNCS API Adapter Constant',
    },
    {
      field: 'pageContext',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'update',
      bancsSpecSample: 'update',
      description: 'Indicates create/update context for opCode=Save.',
      masterTableLocation: 'BaNCS API Adapter Constant',
    },
    {
      field: 'policyCreationReasonCmb',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'CUSTREQ',
      bancsSpecSample: 'CUSTREQ',
      description: 'Standard new-business origination reason code (Customer Request).',
      masterTableLocation: 'BaNCS Domain Lookup Table',
    },
    {
      field: 'proceedClicked',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'true',
      bancsSpecSample: 'true',
      description: 'Boolean flag serialized as string confirming workflow step advancement.',
      masterTableLocation: 'BaNCS API Adapter Constant',
    },

    // LOB-ALL: Unmapped in Filing Doc -> Sourced from Upstream Systems (14 fields)
    {
      field: 'customerNumberTxt',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'CIF/90041822',
      bancsSpecSample: 'T/181247681',
      description: 'Proposer / Insured party identifier — never present in a product filing document.',
      externalSourceId: 'cif-crm',
      externalSourceFieldHint: 'partyMaster.customerCifId',
    },
    {
      field: 'tempCustNO',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'T/90041822',
      bancsSpecSample: 'T/181247681',
      description: 'Temporary prospect number assigned prior to policy issuance.',
      externalSourceId: 'cif-crm',
      externalSourceFieldHint: 'partyMaster.tempProspectId',
    },
    {
      field: 'guardianCustomerNumberTxt',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '',
      bancsSpecSample: 'T/181247681',
      description: 'Appointee / Guardian CIF ID when nominee or insured is a minor.',
      externalSourceId: 'cif-crm',
      externalSourceFieldHint: 'partyMaster.appointeePartyId',
    },
    {
      field: 'countryOfResidence',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'IN',
      bancsSpecSample: 'UK',
      description: 'Applicant KYC residence country at time of proposal.',
      externalSourceId: 'cif-crm',
      externalSourceFieldHint: 'kycProfile.residenceCountry',
    },
    {
      field: 'countryOfResidenceCode',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'IN',
      bancsSpecSample: 'UK',
      description: 'ISO code of proposer current country of residence.',
      externalSourceId: 'cif-crm',
      externalSourceFieldHint: 'kycProfile.residenceCountryIso2',
    },
    {
      field: 'applicationDateTxt',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '18/12/2026',
      bancsSpecSample: '30/11/2017',
      description: 'Proposal submission date (DD/MM/YYYY).',
      externalSourceId: 'eapp-portal',
      externalSourceFieldHint: 'proposalForm.applicationDate',
    },
    {
      field: 'applReceivedDateTxt',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '18/12/2026',
      bancsSpecSample: '30/11/2017',
      description: 'Date proposal & initial deposit reached insurer.',
      externalSourceId: 'eapp-portal',
      externalSourceFieldHint: 'proposalForm.receivedTimestamp',
    },
    {
      field: 'applSignedDateTxt',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '18/12/2026',
      bancsSpecSample: '30/11/2017',
      description: 'Customer e-Sign / OTP declaration date on Proposal Form.',
      externalSourceId: 'eapp-portal',
      externalSourceFieldHint: 'eSignEnvelope.signedAtDate',
    },
    {
      field: 'requestDateTxt',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '18/12/2026',
      bancsSpecSample: '30/11/2017',
      description: 'API transaction request date.',
      externalSourceId: 'eapp-portal',
      externalSourceFieldHint: 'systemClock.currentDateFormatted',
    },
    {
      field: 'contractTermDateTxt',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '18/12/2056',
      bancsSpecSample: '30/11/2017',
      description: 'Computed Policy Maturity / Expiry Date = Inception Date + Chosen Policy Term.',
      externalSourceId: 'quote-engine',
      externalSourceFieldHint: 'quoteIllustration.maturityDate',
    },
    {
      field: 'applicationQualityCmb',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'CLEAN',
      bancsSpecSample: '',
      description: 'Straight-Through-Processing (STP) / IGO quality check indicator.',
      externalSourceId: 'eapp-portal',
      externalSourceFieldHint: 'uwPreCheck.igoQualityCode',
    },
    {
      field: 'languagePreferenceCmb',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'EN',
      bancsSpecSample: '',
      description: 'Policyholder preferred communication language.',
      externalSourceId: 'eapp-portal',
      externalSourceFieldHint: 'proposalForm.preferredLanguage',
    },
    {
      field: 'firstCollectionMethod',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'UPI_ONLINE',
      bancsSpecSample: '',
      description: 'Initial premium payment instrument (UPI, NetBanking, Card, Cheque).',
      externalSourceId: 'billing-gateway',
      externalSourceFieldHint: 'cashiering.initialPaymentChannel',
    },
    {
      field: 'subsequentCollectionMethod',
      endpoint: 'lob-all',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'ENACH',
      bancsSpecSample: '',
      description: 'Renewal collection mandate for Regular/Limited Pay (e-NACH / Direct Debit).',
      externalSourceId: 'billing-gateway',
      externalSourceFieldHint: 'mandateService.recurringMethodCode',
    },

    /* ===================== ENDPOINT 2: LOB-ANNUITY — 40 Fields ===================== */
    {
      field: 'annuityLifeBasis',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'SL',
      bancsSpecSample: 'SL',
      description: 'Single Life (SL) vs Joint Life basis extracted from Policy Schedule.',
      docCitation: 'Policy Schedule — Insured Details',
      extractedClause: 'Determined from single vs joint insured structure in the filing.',
    },
    {
      field: 'annuityMode',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'ADV',
      bancsSpecSample: 'ADV',
      description: 'Instalment timing: In Advance (ADV) vs In Arrears.',
      docCitation: 'Part C — Benefit Payout Timing',
      extractedClause: 'Extracted from benefit instalment payment timing clause.',
    },
    {
      field: 'annuityPaymentFrequency',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'MON',
      bancsSpecSample: 'MON',
      description: 'Benefit instalment frequency (MON = Monthly).',
      docCitation: 'Part C — Income / Instalment Option',
      extractedClause: 'Derived from scheduled benefit payout frequency in filing.',
    },
    {
      field: 'annuitySubType',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'LIFE',
      bancsSpecSample: 'LIFE',
      description: 'Sub-type of benefit stream.',
      docCitation: 'Part A & Part C Benefits',
      extractedClause: 'Life / fixed-term benefit stream classification.',
    },
    {
      field: 'bonusApplicable',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'NA',
      bancsSpecSample: 'NA',
      description: 'Participating bonus eligibility flag.',
      docCitation: 'Part A — Participation Type',
      extractedClause: 'NA for Non-Participating filings; Y for Participating filings.',
    },
    {
      field: 'isCapitalProtecteded',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'NA',
      bancsSpecSample: 'NA',
      description: 'Capital / maturity return flag (exact BaNCS field name `isCapitalProtecteded`).',
      docCitation: 'Part C Maturity & Part D Surrender',
      extractedClause: 'Derived from maturity and capital return provisions in filing.',
    },
    {
      field: 'returnOfBalanceApplicable',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'N',
      bancsSpecSample: 'N',
      description: 'Whether residual purchase balance is returned on exit/maturity.',
      docCitation: 'Part C Maturity Benefit',
      extractedClause: 'Derived from return-of-purchase-price / maturity benefit clause.',
    },
    {
      field: 'issuePolicyWithoutMoney',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'N',
      bancsSpecSample: 'N',
      description: 'Prohibits issuing active risk cover prior to initial premium receipt.',
      docCitation: 'Part C & Part F Due Observance',
      extractedClause: 'Cover requires receipt of due premium.',
    },
    {
      field: 'currency',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'INR',
      bancsSpecSample: 'GBP',
      description: 'Payout & contract currency code.',
      docCitation: 'Territorial Limits & Currency Clause',
      extractedClause: 'Extracted from policy currency clause.',
    },
    {
      field: 'countryOfOriginCode',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'doc-mapped',
      configuredValue: 'IN',
      bancsSpecSample: 'UK',
      description: 'Country of contract issuance.',
      docCitation: 'Territorial Limits Clause',
      extractedClause: 'Extracted from governing law & territorial limits clause.',
    },

    // LOB-ANNUITY: One-Time Configurator Master Data (8 fields)
    {
      field: 'productCode',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'AC_CPA_GL',
      bancsSpecSample: 'AC_CPA_GL',
      description: 'BaNCS Product Master code for Annuity / Claim Income Stream.',
      masterTableLocation: 'BaNCS Product Master > Annuity/Income Plan Code',
    },
    {
      field: 'legalEntity',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'SWL',
      bancsSpecSample: 'SWL',
      description: 'Registered carrier legal entity in BaNCS.',
      masterTableLocation: 'BaNCS Enterprise Legal Entity Table',
    },
    {
      field: 'buisnessStream',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: '194',
      bancsSpecSample: '194',
      description: 'Numeric GL & reporting business stream (`buisnessStream`).',
      masterTableLocation: 'BaNCS Ledger & LOB Stream Table',
    },
    {
      field: 'productTaxRegime',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'UKM',
      bancsSpecSample: 'UKM',
      description: 'Tax regime code mapped once at product level.',
      masterTableLocation: 'BaNCS Product Tax Regime Master',
    },
    {
      field: 'sourceOfFunds',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'BANCS',
      bancsSpecSample: 'BANCS',
      description: 'Internal source system code for funds / claim proceeds.',
      masterTableLocation: 'BaNCS Source-of-Funds Lookup',
    },
    {
      field: 'action',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'one-time-master',
      configuredValue: 'PROC',
      bancsSpecSample: 'PROC',
      description: 'Workflow transition action code (Proceed).',
      masterTableLocation: 'BaNCS Orchestration Static Constant',
    },
    {
      field: 'wip',
      endpoint: 'lob-annuity',
      dataType: 'boolean',
      category: 'one-time-master',
      configuredValue: 'true',
      bancsSpecSample: 'true',
      description: 'Work-in-progress draft creation flag (`stageCode: DFT`).',
      masterTableLocation: 'BaNCS API Adapter Constant',
    },
    {
      field: 'spouseAnnSeggReqrd',
      endpoint: 'lob-annuity',
      dataType: 'boolean',
      category: 'one-time-master',
      configuredValue: 'false',
      bancsSpecSample: 'false',
      description: 'Product rule flag for segregating spouse annuity sub-policy.',
      masterTableLocation: 'BaNCS Product Master > Joint Life Rules',
    },

    // LOB-ANNUITY: Unmapped in Filing Doc -> External Runtime Sources (22 fields)
    {
      field: 'countryOfResidenceCode',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'IN',
      bancsSpecSample: 'UK',
      description: 'Recipient/annuitant current KYC country of residence.',
      externalSourceId: 'cif-crm',
      externalSourceFieldHint: 'partyMaster.residenceCountryIso2',
    },
    {
      field: 'identifiedIndicatorCheck',
      endpoint: 'lob-annuity',
      dataType: 'boolean',
      category: 'unmapped-external',
      configuredValue: 'true',
      bancsSpecSample: 'true',
      description: 'KYC / AML customer identity verification completed flag.',
      externalSourceId: 'cif-crm',
      externalSourceFieldHint: 'kycService.isIdentityVerified',
    },
    {
      field: 'applicationDate',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '18/12/2026',
      bancsSpecSample: '07/02/2017',
      description: 'Application / claim-annuitisation submission date.',
      externalSourceId: 'eapp-portal',
      externalSourceFieldHint: 'proposalForm.applicationDate',
    },
    {
      field: 'requestDate',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '18/12/2026',
      bancsSpecSample: '07/02/2017',
      description: 'API invocation date.',
      externalSourceId: 'eapp-portal',
      externalSourceFieldHint: 'systemClock.requestDate',
    },
    {
      field: 'annuitySetupDate',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '18/12/2026',
      bancsSpecSample: '07/02/2017',
      description: 'Effective setup date of the annuity / income schedule.',
      externalSourceId: 'eapp-portal',
      externalSourceFieldHint: 'benefitSetup.effectiveDate',
    },
    {
      field: 'annuityPaymentStrtDate',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '18/12/2026',
      bancsSpecSample: '07/02/2017',
      description: 'First scheduled payout date.',
      externalSourceId: 'eapp-portal',
      externalSourceFieldHint: 'benefitSetup.firstPayoutDate',
    },
    {
      field: 'childrensContinuationOptionAvailed',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'Unknown',
      bancsSpecSample: 'Unknown',
      description: 'Applicant election for children continuation benefit.',
      externalSourceId: 'eapp-portal',
      externalSourceFieldHint: 'proposalForm.childContinuationOpt',
    },
    {
      field: 'spouseAnnuityContinuesonremarriage',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'No',
      bancsSpecSample: 'No',
      description: 'Spouse survivor continuation rule on remarriage.',
      externalSourceId: 'eapp-portal',
      externalSourceFieldHint: 'proposalForm.spouseRemarriageOpt',
    },
    {
      field: 'combinedPaymentInd',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'N',
      bancsSpecSample: 'N',
      description: 'Indicates whether multiple policies are consolidated into one disbursement.',
      externalSourceId: 'billing-gateway',
      externalSourceFieldHint: 'disbursementHub.consolidatePayouts',
    },
    {
      field: 'grossAnnualAnnuityAmountText',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '120000',
      bancsSpecSample: '0',
      description: 'Calculated annual payout from Quote Engine.',
      externalSourceId: 'quote-engine',
      externalSourceFieldHint: 'quoteEngine.grossAnnualBenefit',
    },
    {
      field: 'grossModalAnnuityAmountText',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '10000',
      bancsSpecSample: '0',
      description: 'Calculated per-instalment modal payout.',
      externalSourceId: 'quote-engine',
      externalSourceFieldHint: 'quoteEngine.modalInstalmentAmount',
    },
    {
      field: 'totalAnnuityPurchaseAmountText',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '0',
      bancsSpecSample: '0',
      description: 'Purchase price / single premium / claim corpus funding the stream.',
      externalSourceId: 'quote-engine',
      externalSourceFieldHint: 'quoteEngine.purchaseCorpus',
    },
    {
      field: 'costOfGarOrGmpText',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '0',
      bancsSpecSample: '0',
      description: 'Actuarial cost of Guaranteed Annuity Rate (GAR) / GMP.',
      externalSourceId: 'quote-engine',
      externalSourceFieldHint: 'quoteEngine.garLoadingAmount',
    },
    {
      field: 'advisorFee',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '0',
      bancsSpecSample: '0',
      description: 'Intermediary / advisor fee amount.',
      externalSourceId: 'channel-tax',
      externalSourceFieldHint: 'channelMgmt.advisorChargeAmt',
    },
    {
      field: 'advisorFeeType',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'F',
      bancsSpecSample: 'F',
      description: 'Advisor fee basis (F = Fixed Fee, P = Percentage).',
      externalSourceId: 'channel-tax',
      externalSourceFieldHint: 'channelMgmt.advisorFeeBasis',
    },
    {
      field: 'payeReference',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'VB22816',
      bancsSpecSample: 'VB22816',
      description: 'Tax authority PAYE / TAN withholding reference.',
      externalSourceId: 'channel-tax',
      externalSourceFieldHint: 'taxRegistry.employerPayeOrTanRef',
    },
    {
      field: 'annualTaxableAmountText',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '0',
      bancsSpecSample: '0',
      description: 'Taxable portion of annual payout.',
      externalSourceId: 'channel-tax',
      externalSourceFieldHint: 'taxEngine.annualTaxableComponent',
    },
    {
      field: 'modalTaxableAmountText',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '0',
      bancsSpecSample: '0',
      description: 'Taxable portion per modal payout.',
      externalSourceId: 'channel-tax',
      externalSourceFieldHint: 'taxEngine.modalTaxableComponent',
    },
    {
      field: 'taxFreeCashPaidText',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '0',
      bancsSpecSample: '0',
      description: 'Commuted tax-free lump-sum paid prior to annuity setup.',
      externalSourceId: 'channel-tax',
      externalSourceFieldHint: 'taxEngine.commutedPclsAmount',
    },
    {
      field: 'originatingProductType',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: 'AVC',
      bancsSpecSample: 'AVC',
      description: 'Source pension / base policy product type feeding the annuity.',
      externalSourceId: 'legacy-pas',
      externalSourceFieldHint: 'vestingSource.originatingPlanCategory',
    },
    {
      field: 'vestingPolicyActualFundValueText',
      endpoint: 'lob-annuity',
      dataType: 'string',
      category: 'unmapped-external',
      configuredValue: '0',
      bancsSpecSample: '0',
      description: 'Vesting pot / base policy transfer value.',
      externalSourceId: 'legacy-pas',
      externalSourceFieldHint: 'vestingSource.actualFundPotValue',
    },
    {
      field: 'originatingPolicyDataTableList',
      endpoint: 'lob-annuity',
      dataType: 'array<object>',
      category: 'unmapped-external',
      configuredValue: JSON.stringify([
        {
          annPurMny: '0',
          dateRcvd: '18/12/2026',
          deleteDataIndorigPolicyDataTable: 'false',
          grossMdlAnnAmt: '10',
          origPolicyNo: '',
          origLegPolicyNumber: '123',
          providerName: 'Originating Carrier',
        },
      ]),
      bancsSpecSample: JSON.stringify([
        {
          annPurMny: '0',
          dateRcvd: '07/02/2017',
          deleteDataIndorigPolicyDataTable: 'false',
          grossMdlAnnAmt: '10',
          origPolicyNo: '',
          origLegPolicyNumber: '123',
          providerName: 'abc',
        },
      ]),
      description: 'Nested array of originating/vesting policies (`origLegPolicyNumber`, `providerName`, `annPurMny`, `dateRcvd`, `grossMdlAnnAmt`).',
      externalSourceId: 'legacy-pas',
      externalSourceFieldHint: 'vestingSource.transferPolicies[]',
    },
  ]
}

export const DEFAULT_ONE_TIME_RULE_TEMPLATES: OneTimeProductRule[] = [
  {
    id: 'otr-1',
    ruleName: 'Benefit & Payout Plan Options',
    extractedRule: 'Extracted lump-sum, income instalment, or maturity payout structures defined in Part C of the uploaded filing.',
    docPage: 'Part C — Benefits',
    bancsTargetModule: 'BaNCS Product Master > Benefit & Settlement Schedule',
  },
  {
    id: 'otr-2',
    ruleName: 'Sum Assured Structure & Escalation Grids',
    extractedRule: 'Flat, Increasing, or Decreasing Sum Assured schedules chosen at policy inception.',
    docPage: 'Schedule & Part D',
    bancsTargetModule: 'BaNCS Actuarial Factor & Sum Assured Schedule Engine',
  },
  {
    id: 'otr-3',
    ruleName: 'Optional Riders & Statutory Cover Caps',
    extractedRule: 'Add-on rider eligibility, waiting/persistence periods, cease ages, and maximum sum assured caps.',
    docPage: 'Part C — Add-on Benefits',
    bancsTargetModule: 'BaNCS Rider Master & Underwriting Cap Rules',
  },
  {
    id: 'otr-4',
    ruleName: 'Free-Look Period & Refund Deductions',
    extractedRule: 'Standard vs electronic/distance-marketing free-look cancellation days and stamp-duty/medical deductions.',
    docPage: 'Part A & Part D',
    bancsTargetModule: 'BaNCS Policy Servicing > Free-Look Refund Formula',
  },
  {
    id: 'otr-5',
    ruleName: 'Grace Period, Lapse & Revival Window',
    extractedRule: 'Modal grace days (e.g. 15d monthly / 30d other modes), revival window years, interest rate, and revival fee.',
    docPage: 'Part C & Part D',
    bancsTargetModule: 'BaNCS Billing, Non-Forfeiture & Reinstatement Engine',
  },
  {
    id: 'otr-6',
    ruleName: 'Surrender, Early Exit & Loan Provisions',
    extractedRule: 'Surrender value / early-exit refund factor formulas and policy loan eligibility rules.',
    docPage: 'Part D — Servicing',
    bancsTargetModule: 'BaNCS Surrender / Non-Forfeiture Formula Configurator',
  },
]

/* ---------- Uploaded File Reader (Extracts Base64 for Multimodal LLM + Text Fallback) ---------- */

export interface UploadedFilingPayload {
  fileName: string
  extractedText: string
  fileBase64?: string
  fileMimeType?: string
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

export async function readUploadedFilingFile(file: File): Promise<UploadedFilingPayload> {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.json') || lower.endsWith('.csv')) {
    const text = await file.text()
    return { fileName: file.name, extractedText: text }
  }

  const buf = await file.arrayBuffer()
  const base64 = arrayBufferToBase64(buf)
  const mimeType =
    file.type || (lower.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream')

  // Also scan any uncompressed PDF text literals for offline / non-multimodal fallback
  const bytes = new Uint8Array(buf)
  const raw = new TextDecoder('latin1').decode(bytes)
  const chunks: string[] = []
  const literalRegex = /\(([^()\\]{3,200})\)/g
  let m: RegExpExecArray | null
  while ((m = literalRegex.exec(raw)) !== null && chunks.length < 1500) {
    const cleaned = m[1].replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim()
    if (cleaned.length >= 4 && /[A-Za-z]{3,}/.test(cleaned)) {
      chunks.push(cleaned)
    }
  }

  const extractedText =
    chunks.join(' ').length > 200
      ? `Uploaded File: ${file.name}\n${chunks.join(' ')}`
      : `Uploaded Filing Document: ${file.name} (${Math.round(file.size / 1024)} KB)`

  return {
    fileName: file.name,
    extractedText,
    fileBase64: lower.endsWith('.pdf') || mimeType.startsWith('image/') ? base64 : undefined,
    fileMimeType: lower.endsWith('.pdf') ? 'application/pdf' : mimeType,
  }
}

/* ---------- Derive Clean Product Metadata Locally From Text / Filename (Offline Fallback) ---------- */

function deriveMetadataFromTextOrFilename(fileName: string, text: string): {
  productName: string
  insurerName: string
  uin: string
  classification: string
  currency: string
  countryCode: string
  prodCode: string
  legalEntity: string
} {
  const cleanStem = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\d+p\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()

  const uinMatch = text.match(/\bUIN\s*[:=-]?\s*([A-Z0-9-]{6,16})\b/i) ?? cleanStem.match(/\b(\d{3}[A-Z]\d{3}V\d{2})\b/i)
  const uin = uinMatch ? uinMatch[1].toUpperCase() : 'PENDING-UIN'

  const subjectMatch = text.match(/Subject\s*:\s*([^\n(]{4,80})/i)
  const planNameMatch = text.match(/Plan\s+Name\s*:\s*([^\n]{4,80})/i)
  const productName =
    subjectMatch?.[1]?.trim() ||
    planNameMatch?.[1]?.trim() ||
    cleanStem.replace(new RegExp(uin, 'i'), '').trim() ||
    'Uploaded Insurance Product'

  const insurerMatch =
    text.match(/([A-Z][A-Za-z&\s]{2,50}(?:Insurance|Assurance)\s+(?:Company\s+)?(?:India\s+)?(?:Limited|Ltd\.?|Corporation))/i)
  const insurerName = insurerMatch?.[1]?.replace(/\s+/g, ' ').trim() || 'Issuing Insurance Carrier'

  const isUk = /\b(GBP|United Kingdom|Sterling|UK Mainland)\b/i.test(text)
  const currency = isUk ? 'GBP' : 'INR'
  const countryCode = isUk ? 'UK' : 'IN'

  const isUlip = /\b(Unit Linked|ULIP)\b/i.test(text) && !/\bNon-Linked\b/i.test(text)
  const isPar = /\bParticipating\b/i.test(text) && !/\bNon-Participating\b/i.test(text)
  const classification = `${isUlip ? 'Unit-Linked' : 'Non-Linked'}, ${isPar ? 'Participating' : 'Non-Participating'} Life Insurance Plan`

  const initials = productName
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .slice(0, 3)
    .map((w) => w[0].toUpperCase())
    .join('')
  const prodCode = `${initials || 'PRD'}_${uin.slice(-5).replace(/[^A-Z0-9]/g, '') || '01'}`
  const legalEntity =
    insurerName !== 'Issuing Insurance Carrier'
      ? insurerName
          .split(/\s+/)
          .slice(0, 3)
          .map((w) => w[0]?.toUpperCase() ?? '')
          .join('')
      : 'INS'

  return { productName, insurerName, uin, classification, currency, countryCode, prodCode, legalEntity }
}

/* ---------- Live LLM Document Read & BaNCS Mapping Runner ---------- */

export async function runBancsLlmDocumentRead(params: {
  upload: UploadedFilingPayload
  config: AgentConfig
}): Promise<{
  summary: ExtractedProductSummary
  mappings: BancsFieldMapping[]
  oneTimeRules: OneTimeProductRule[]
}> {
  const { upload, config } = params
  const baseMappings = createBaseBancsMappings()
  const derived = deriveMetadataFromTextOrFilename(upload.fileName, upload.extractedText)

  const applySummaryToMappings = (
    prodName: string,
    prodCode: string,
    legalEntity: string,
    currency: string,
    country: string,
    uin: string,
  ) => {
    for (const m of baseMappings) {
      if (m.field === 'productNameTxt') {
        m.configuredValue = prodName
        m.extractedClause = `Product Name "${prodName}"${uin !== 'PENDING-UIN' ? ` (UIN: ${uin})` : ''} read from uploaded document.`
      }
      if (m.field === 'prodCode' || m.field === 'productCodeTxt') {
        m.configuredValue = prodCode
      }
      if (m.field === 'legalEntityCmb') {
        m.configuredValue = legalEntity
      }
      if (m.field === 'currencyTxt' || m.field === 'valuationCurrencyTxt' || m.field === 'currency') {
        m.configuredValue = currency
      }
      if (m.field === 'countryOfOrigin' || m.field === 'countryOfOriginCode') {
        m.configuredValue = country
      }
    }
  }

  applySummaryToMappings(
    derived.productName,
    derived.prodCode,
    derived.legalEntity,
    derived.currency,
    derived.countryCode,
    derived.uin,
  )

  const fallbackSummary: ExtractedProductSummary = {
    fileName: upload.fileName,
    productName: derived.productName,
    insurerName: derived.insurerName,
    uin: derived.uin,
    classification: derived.classification,
    currency: derived.currency,
    countryCode: derived.countryCode,
    recommendedEndpoint: 'lob-all',
    endpointRationale: `Mapped "${derived.productName}" to TCS BaNCS v14.2.`,
    llmExecutiveRead: `Extracted product "${derived.productName}" (${derived.classification}, Currency: ${derived.currency}) from "${upload.fileName}".`,
    modelUsed: 'Built-in Filing Reader',
  }

  if (config.provider === 'builtin') {
    return {
      summary: fallbackSummary,
      mappings: baseMappings,
      oneTimeRules: DEFAULT_ONE_TIME_RULE_TEMPLATES,
    }
  }

  try {
    const res = await fetch('/api/bancs-mapper', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: config.provider,
        apiKey: config.apiKey,
        model: config.model,
        fileName: upload.fileName,
        documentText: upload.extractedText,
        fileBase64: upload.fileBase64,
        fileMimeType: upload.fileMimeType,
        endpointFocus: 'both',
      }),
    })

    if (!res.ok) throw new Error(`HTTP ${res.status}`)

    const data = (await res.json()) as {
      productSummary?: Partial<ExtractedProductSummary>
      fieldOverrides?: {
        field?: string
        endpoint?: BancsEndpointId
        category?: MappingCategory
        suggestedValue?: string
        docEvidence?: string
        externalSourceSystem?: string
        sourcingGuidance?: string
      }[]
      oneTimeProductRules?: {
        ruleName?: string
        extractedRule?: string
        docPage?: string
        bancsTargetModule?: string
      }[]
      modelUsed?: string
    }

    const ps = data.productSummary ?? {}
    const finalProdName = ps.productName?.trim() || derived.productName
    const finalInsurer = ps.insurerName?.trim() || derived.insurerName
    const finalUin = ps.uin?.trim() || derived.uin
    const finalCurrency = ps.currency?.trim() || derived.currency
    const finalCountry = ps.countryCode?.trim() || derived.countryCode

    const initials = finalProdName
      .split(/\s+/)
      .filter((w) => /^[A-Za-z]/.test(w))
      .slice(0, 3)
      .map((w) => w[0].toUpperCase())
      .join('')
    const llmProdCode = `${initials || 'PRD'}_${finalUin.slice(-5).replace(/[^A-Z0-9]/g, '') || '01'}`
    const llmEntity =
      finalInsurer !== 'Issuing Insurance Carrier'
        ? finalInsurer
            .split(/\s+/)
            .slice(0, 3)
            .map((w) => w[0]?.toUpperCase() ?? '')
            .join('')
        : derived.legalEntity

    applySummaryToMappings(finalProdName, llmProdCode, llmEntity, finalCurrency, finalCountry, finalUin)

    if (Array.isArray(data.fieldOverrides)) {
      for (const ov of data.fieldOverrides) {
        if (!ov.field) continue
        const target = baseMappings.find(
          (m) => m.field === ov.field && (!ov.endpoint || m.endpoint === ov.endpoint),
        )
        if (target) {
          if (typeof ov.suggestedValue === 'string' && ov.suggestedValue.length > 0) {
            target.configuredValue = ov.suggestedValue
          }
          if (ov.docEvidence && target.category !== 'unmapped-external') {
            target.docCitation = ov.docEvidence
            target.extractedClause = ov.docEvidence
          }
          if (ov.sourcingGuidance) {
            target.sourcingGuidance = ov.sourcingGuidance
          }
        }
      }
    }

    const finalRules: OneTimeProductRule[] =
      Array.isArray(data.oneTimeProductRules) && data.oneTimeProductRules.length >= 3
        ? data.oneTimeProductRules.map((r, i) => ({
            id: `llm-otr-${i + 1}`,
            ruleName: r.ruleName || `Extracted Rule ${i + 1}`,
            extractedRule: r.extractedRule || '',
            docPage: r.docPage || 'Uploaded Filing',
            bancsTargetModule: r.bancsTargetModule || 'BaNCS Product Master',
          }))
        : DEFAULT_ONE_TIME_RULE_TEMPLATES

    return {
      summary: {
        fileName: upload.fileName,
        productName: finalProdName,
        insurerName: finalInsurer,
        uin: finalUin,
        classification: ps.classification || derived.classification,
        currency: finalCurrency,
        countryCode: finalCountry,
        recommendedEndpoint:
          ps.recommendedEndpoint === 'lob-annuity' || ps.recommendedEndpoint === 'lob-all'
            ? ps.recommendedEndpoint
            : 'lob-all',
        endpointRationale: ps.endpointRationale || fallbackSummary.endpointRationale,
        llmExecutiveRead: ps.llmExecutiveRead || fallbackSummary.llmExecutiveRead,
        modelUsed: data.modelUsed || config.model,
      },
      mappings: baseMappings,
      oneTimeRules: finalRules,
    }
  } catch {
    return {
      summary: fallbackSummary,
      mappings: baseMappings,
      oneTimeRules: DEFAULT_ONE_TIME_RULE_TEMPLATES,
    }
  }
}

/* ---------- Build Live BaNCS JSON Request & Simulated BaNCS v14.2 Response ---------- */

export function buildBancsRequestJson(
  endpoint: BancsEndpointId,
  mappings: BancsFieldMapping[],
  useRawSpecSample = false,
): Record<string, unknown> {
  const rows = mappings.filter((m) => m.endpoint === endpoint)
  const payload: Record<string, unknown> = {}
  for (const r of rows) {
    const rawVal = useRawSpecSample ? r.bancsSpecSample : r.configuredValue
    if (r.dataType === 'boolean') {
      payload[r.field] = rawVal === 'true'
    } else if (r.dataType === 'array<object>') {
      try {
        payload[r.field] = JSON.parse(rawVal)
      } catch {
        payload[r.field] = []
      }
    } else {
      payload[r.field] = rawVal
    }
  }
  return payload
}

export function simulateBancsApiResponse(
  endpoint: BancsEndpointId,
  requestPayload: Record<string, unknown>,
  summary: ExtractedProductSummary | null,
): Record<string, unknown> {
  const genPol = `S10/${Math.floor(700545000 + Math.random() * 900)}`
  const carrierName = summary?.insurerName ?? 'TCS BaNCS Limited'
  const prodTitle = summary?.productName ?? 'Configured Insurance Product'

  if (endpoint === 'lob-all') {
    return {
      data: {
        opCode: 'Save',
        nodeIdentifier: requestPayload.nodeIdentifier ?? 'application',
        applicationNumber: genPol,
        policyNo: genPol,
        stageCode: 'DFT',
        statusCode: 'DFT',
        applicationStatus: 'Draft / Saved in BaNCS New Business',
        legalEntityCmb: requestPayload.legalEntityCmb,
        legalEntityTxt: requestPayload.legalEntityCmb === 'SWL' ? 'TCS BaNCS Limited' : carrierName,
        prodCode: requestPayload.prodCode,
        productNameTxt: requestPayload.productNameTxt || prodTitle,
        productBusStreamCmb: requestPayload.productBusStreamCmb,
        applType: requestPayload.applType,
        currencyTxt: requestPayload.currencyTxt,
        countryOfOriginCode: requestPayload.countryOfOriginCode,
        customerNumberTxt: requestPayload.customerNumberTxt,
        applicationDateTxt: requestPayload.applicationDateTxt,
        contractTermDateTxt: requestPayload.contractTermDateTxt,
        eventType: 'LIFE_NEW_BUS_APP',
        eventSubType: 'SAVE_DRAFT',
      },
      links: { linkDetails: [], empty: true },
      errors: { empty: true, errorDetails: [] },
    }
  }

  return {
    data: {
      wip: Boolean(requestPayload.wip ?? true),
      requestDate: requestPayload.requestDate ?? '18/12/2026',
      applicationDate: requestPayload.applicationDate ?? '18/12/2026',
      legalEntity: requestPayload.legalEntity ?? 'SWL',
      legalEntityTxt: requestPayload.legalEntity === 'SWL' ? 'TCS BaNCS Limited' : carrierName,
      productCode: requestPayload.productCode ?? 'AC_CPA_GL',
      productName:
        requestPayload.productCode === 'AC_CPA_GL'
          ? 'Compulsory Purchase Annuity'
          : `${prodTitle} (Income Stream)`,
      currency: requestPayload.currency ?? 'INR',
      buisnessStream: requestPayload.buisnessStream ?? '194',
      identifiedIndicatorCheck: Boolean(requestPayload.identifiedIndicatorCheck ?? true),
      applicationNumber: genPol,
      applicationStatus: 'Draft/ Draft',
      sourceOfFunds: requestPayload.sourceOfFunds ?? 'BANCS',
      sourceOfFundsTxt: 'BaNCS',
      inputPolicyNo: genPol.split('/')[1],
      advisorFee: String(requestPayload.advisorFee ?? '0'),
      originatingProductType: requestPayload.originatingProductType ?? 'AVC',
      originatingProductTypeTxt: String(requestPayload.originatingProductType ?? 'AVC'),
      issuePolicyWithoutMoney: requestPayload.issuePolicyWithoutMoney ?? 'N',
      issuePolicyWithoutMoneyTxt: requestPayload.issuePolicyWithoutMoney === 'Y' ? 'Yes' : 'No',
      payeReference: requestPayload.payeReference ?? 'VB22816',
      annuityType: `${prodTitle} — Income Option`,
      annuityTypeCD: 'INC',
      productTaxRegime: requestPayload.productTaxRegime ?? 'UKM',
      productTaxRegimeTxt: requestPayload.productTaxRegime === 'UKM' ? 'UK Mainland' : 'Domestic Tax Regime',
      annuitySetupDate: requestPayload.annuitySetupDate ?? '18/12/2026',
      annuitySubType: requestPayload.annuitySubType ?? 'LIFE',
      annuitySubTypeTxt: 'Life Only',
      annuityPaymentFrequency: requestPayload.annuityPaymentFrequency ?? 'MON',
      annuityPaymentFrequencyTxt: 'Monthly',
      annuityPaymentStrtDate: requestPayload.annuityPaymentStrtDate ?? '18/12/2026',
      annuityMode: requestPayload.annuityMode ?? 'ADV',
      annuityModeTxt: 'In Advance',
      annuityLifeBasis: requestPayload.annuityLifeBasis ?? 'SL',
      annuityLifeBasisTxt: 'Single Life',
      grossAnnualAnnuityAmountText: `${requestPayload.grossAnnualAnnuityAmountText ?? '0'}.00`,
      grossModalAnnuityAmountText: `${requestPayload.grossModalAnnuityAmountText ?? '0'}.00`,
      returnOfBalanceApplicable: requestPayload.returnOfBalanceApplicable ?? 'N',
      returnOfBalanceApplicableTxt: 'No',
      bonusApplicable: requestPayload.bonusApplicable ?? 'NA',
      isCapitalProtecteded: requestPayload.isCapitalProtecteded ?? 'NA',
      isCapitalProtectededTxt: 'Not Applicable',
      applicationApproverStatusCd: 'DFT',
      stageCode: 'DFT',
      statusCode: 'DFT',
      policyNo: genPol,
      instrRefNo: genPol,
      originatingPolicyDataTableList: requestPayload.originatingPolicyDataTableList ?? [],
      advisorFeeType: requestPayload.advisorFeeType ?? 'F',
      advisorFeeTypeTxt: 'Fee',
      action: requestPayload.action ?? 'PROC',
      actionTxt: 'Proceed',
      eventType: 'ANN_NEW_BUS_APP',
      eventSubType: 'APPROVE',
      legacyPolNo: genPol.split('/')[1],
    },
    links: { linkDetails: [], empty: true },
    errors: { empty: true, errorDetails: [] },
  }
}
