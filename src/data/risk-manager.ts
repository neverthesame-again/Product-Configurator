/* Risk Manager — Risk-as-a-Service (RaaS) product catalog, economics, risk-insuring layers & simulation model.
   Configured exclusively under the Risk Manager menu. All insurers, customers & numbers are illustrative. */

export type RiskLine = 'Cyber and business' | 'Life' | 'General'

export type SettlementKind = 'idem' | 'param' | 'events'

export interface FlowStep {
  icon: string
  title: string
  desc: string
  actor: string
}

export interface LifeInsuredEvent {
  name: string
  pct: number
  note: string
}

export interface RiskProduct {
  id: string
  line: RiskLine
  name: string
  tag: string
  color: string
  /** Annual fee per unit in Rs Lakh */
  fee: number
  /** Share of annual fee allocated to risk-cover pool (0..1), remainder is prevention service fee */
  gs: number
  /** Maximum cover limit per unit in Rs Lakh */
  limit: number
  /** Expected annual loss per unit WITHOUT Risk Manager in Rs Lakh */
  baseline: number
  /** Assumed fractional loss reduction from active prevention (0..1) */
  red: number
  /** Annual cost to deliver active prevention/monitoring service per unit in Rs Lakh */
  svc: number
  /** Reinsurance / carrier cession cost as share of risk-cover fee (0..1) */
  reins: number
  /** Customer first-loss deductible per unit in Rs Lakh */
  ded: number
  /** Risk Manager retained layer cap per unit in Rs Lakh (reinsurer covers ret -> limit) */
  ret: number
  desc: string
  /** 'Condition' (cover requires control baseline) or 'Rewards' (cover never reduced; earns rebates/discounts) */
  controlLabel: 'Control baseline' | 'Condition' | 'Rewards'
  controls: string
  note?: string
  /** Historical monthly ramp (Jan..Dec) of units sold */
  ramp: number[]
  sampleCustomers: string[]
  /** Operational & claim settlement mechanism */
  kind: SettlementKind
  incidentLabel?: string
  severityLabel?: string
  triggerSummary: string
  carrierStructure: string
  settlementSla: string
  steps: FlowStep[]
  events?: LifeInsuredEvent[]
}

export interface SaleRecord {
  id: number
  pid: string
  cust: string
  /** Month index 0..11 (11 = Dec) */
  m: number
  qty: number
}

export interface IssuedPolicyCertificate {
  policyNumber: string
  issuedAt: string
  customerName: string
  segmentNote: string
  product: RiskProduct
  units: number
  annualFeeLakh: number
  serviceFeeLakh: number
  riskCoverFeeLakh: number
  totalCoverLimitLakh: number
  deductibleLakh: number
  retainedCapLakh: number
  reinsuredLayerLakh: number
  baselineLossLakh: number
  expectedResidualLossLakh: number
  riskAvertedLakh: number
}

export interface RiskFeedEvent {
  id: string
  color: string
  text: string
  when: string
  kind: 'sale' | 'prevented' | 'payout'
}

export interface LineFitRow {
  line: string
  preventionLever: number
  dataAvailable: number
  settlementSpeedup: number
  regulatoryComplexity: number
  capitalIntensity: number
  paperHolder: string
  designRule: string
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
export const CURRENT_MONTH = 11 // Dec
export const ADMIN_SHARE = 0.08
export const REBATE_SHARE = 0.04

export const RISK_LINES: { id: 'all' | RiskLine; label: string }[] = [
  { id: 'all', label: 'All Lines' },
  { id: 'Cyber and business', label: 'Cyber & Business' },
  { id: 'Life', label: 'Life Protection' },
  { id: 'General', label: 'General & Health' },
]

export const INITIAL_RISK_PRODUCTS: RiskProduct[] = [
  {
    id: 'cs',
    line: 'Cyber and business',
    name: 'CyberShield SME',
    tag: 'Cyber',
    color: '#ff5a3c',
    fee: 4.8,
    gs: 0.5,
    limit: 100,
    baseline: 2.0,
    red: 0.35,
    svc: 1.5,
    reins: 0.45,
    ded: 2,
    ret: 10,
    desc: '24x7 monitoring, MFA and backup checks bundled with a capped breach financial guarantee for small and mid-size enterprises.',
    controlLabel: 'Control baseline',
    controls: 'MFA enforced, tested offline backups, 14-day critical patch SLA',
    ramp: [0, 3, 4, 5, 7, 8, 10, 11, 13, 15, 17, 19],
    sampleCustomers: ['Orion Textiles Pvt Ltd', 'Kaveri Foods', 'Bluepeak Logistics', 'Meridian Clinics', 'Sahyadri Auto', 'Lotus Retail'],
    kind: 'idem',
    incidentLabel: 'Verified cyber breach loss',
    triggerSummary: 'Verified breach event; financial loss assessed above deductible while controls hold',
    carrierStructure: 'MGA / Commercial Cyber Carrier + Quota-Share & Excess Reinsurer',
    settlementSla: 'Containment in < 15 mins · Verified loss settled within 7 business days',
    steps: [
      { icon: '🔍', title: 'Assess', desc: 'Connect email, identity and endpoints. Baseline control score established in ~7 days.', actor: 'Customer + Risk Manager' },
      { icon: '🛡️', title: 'Prevent', desc: 'Enforce MFA, 14-day patch SLA and phishing drills. Higher posture score unlocks lower renewal pricing.', actor: 'Prevention Platform' },
      { icon: '📡', title: 'Detect', desc: '24x7 SOC telemetry flags phishing, credential abuse and lateral malware early.', actor: '24x7 Risk SOC' },
      { icon: '⚡', title: 'Respond', desc: 'Automated containment playbook isolates compromised accounts in minutes to cap loss severity.', actor: 'SOC + Customer IT' },
      { icon: '💸', title: 'Insure & Reward', desc: 'Verified loss above deductible is paid up to ₹1 Cr/unit if controls held. Clean year earns a 4% fee rebate.', actor: 'Risk Pool + Reinsurer' },
    ],
  },
  {
    id: 'rr',
    line: 'Cyber and business',
    name: 'RansomReady Guarantee',
    tag: 'Cyber',
    color: '#f59e0b',
    fee: 12,
    gs: 0.5,
    limit: 200,
    baseline: 3.0,
    red: 0.35,
    svc: 3.5,
    reins: 0.455,
    ded: 5,
    ret: 25,
    desc: 'Ransomware readiness, quarterly recovery drills and a ₹2 Cr/unit financial guarantee active while immutable controls hold.',
    controlLabel: 'Control baseline',
    controls: 'Immutable air-gapped backups, EDR on 100% endpoints, quarterly restore drill',
    ramp: [0, 0, 0, 2, 3, 3, 4, 5, 5, 6, 7, 8],
    sampleCustomers: ['Zenith Steel Ltd', 'Aurora Hospitals', 'Capital Mutual', 'Gangotri Energy', 'Pioneer Freight', 'Helix Labs'],
    kind: 'idem',
    incidentLabel: 'Ransomware extortion & recovery loss',
    triggerSummary: 'Verified ransomware encryption or extortion loss assessed against ₹5L deductible',
    carrierStructure: 'Specialty Cyber Carrier Paper + Excess-of-Loss Reinsurance Treaty',
    settlementSla: 'Host isolation in < 5 mins · Clean restore + indemnity settlement in 5–10 days',
    steps: [
      { icon: '🔍', title: 'Assess', desc: 'Audit backup immutability, restore speed and map crown-jewel production systems.', actor: 'Customer + Risk Manager' },
      { icon: '🛡️', title: 'Prevent', desc: 'Deploy immutable backups, endpoint detection (EDR) and run quarterly live restore drills.', actor: 'Prevention Platform' },
      { icon: '📡', title: 'Detect', desc: '24x7 canary files, mass-encryption traps and lateral-movement sensors.', actor: '24x7 Risk SOC' },
      { icon: '⚡', title: 'Respond', desc: 'Auto-isolate hosts, restore from clean backup, with forensics and crisis response on retainer.', actor: 'Incident Response Team' },
      { icon: '💸', title: 'Insure & Reward', desc: 'Pays verified business interruption & recovery loss above ₹5L up to ₹2 Cr while controls hold.', actor: 'Risk Pool + Reinsurer' },
    ],
  },
  {
    id: 'cg',
    line: 'Cyber and business',
    name: 'CloudGuard Posture',
    tag: 'Cloud',
    color: '#10b981',
    fee: 7.5,
    gs: 0.5,
    limit: 150,
    baseline: 2.4,
    red: 0.3,
    svc: 2.4,
    reins: 0.45,
    ded: 3,
    ret: 15,
    desc: 'Continuous multi-cloud posture scoring with automated drift remediation and a ₹1.5 Cr data-exposure guarantee.',
    controlLabel: 'Control baseline',
    controls: 'Zero public storage buckets, automated key rotation, IAM least privilege',
    ramp: [0, 0, 2, 3, 3, 4, 5, 6, 7, 7, 9, 10],
    sampleCustomers: ['Trinetra Fintech', 'Aqua Edtech', 'Skyline Games', 'Prism Analytics', 'Delta InsureTech', 'Cobalt SaaS'],
    kind: 'idem',
    incidentLabel: 'Cloud data-exposure / misconfiguration loss',
    triggerSummary: 'Verified cloud data exposure or misconfiguration loss above deductible',
    carrierStructure: 'Tech E&O / Cyber Carrier Partner + Reinsurance',
    settlementSla: 'Auto-remediation in seconds · Regulatory & breach costs covered in 7 days',
    steps: [
      { icon: '🔍', title: 'Connect', desc: 'Read-only API link to AWS, Azure or GCP accounts. Live posture score ready on day one.', actor: 'Customer + CloudGuard' },
      { icon: '🛡️', title: 'Prevent', desc: 'Close public buckets, rotate IAM keys and strip excess permissions automatically.', actor: 'CSPM Engine' },
      { icon: '📡', title: 'Detect', desc: 'Continuous configuration-drift and shadow-exposure telemetry across cloud regions.', actor: 'CloudGuard Platform' },
      { icon: '⚡', title: 'Respond', desc: 'Instant auto-rollback of risky IaC deployments and guided remediation for dev teams.', actor: 'Platform + DevSecOps' },
      { icon: '💸', title: 'Insure & Reward', desc: 'Data-exposure guarantee pays verified liability & response costs above ₹3L up to ₹1.5 Cr.', actor: 'Risk Pool + Reinsurer' },
    ],
  },
  {
    id: 'up',
    line: 'Cyber and business',
    name: 'UptimeShield',
    tag: 'Parametric',
    color: '#3b82f6',
    fee: 3.6,
    gs: 0.5,
    limit: 50,
    baseline: 1.5,
    red: 0.25,
    svc: 0.9,
    reins: 0.45,
    ded: 0,
    ret: 8,
    desc: 'Parametric cloud & payment outage cover: pays pre-agreed tiered amounts automatically when verified downtime crosses threshold.',
    controlLabel: 'Control baseline',
    controls: 'Multi-AZ / redundant failover region configured and semi-annual chaos test',
    ramp: [0, 0, 0, 0, 4, 5, 6, 8, 9, 10, 11, 13],
    sampleCustomers: ['QuickCart Commerce', 'PayNest', 'Lumen Ticketing', 'Grid Telecom', 'Cartwheel Mobility', 'ShopBay'],
    kind: 'param',
    severityLabel: 'Verified outage duration vs SLA threshold',
    triggerSummary: 'Parametric: external synthetic probes verify downtime crossing agreed minute threshold',
    carrierStructure: 'Parametric General Insurer + Global Parametric Reinsurer',
    settlementSla: 'Zero claim forms · Automatic tiered payout credited within 48 hours of outage',
    steps: [
      { icon: '🗺️', title: 'Declare', desc: 'Customer declares critical API endpoints, cloud regions and failover architecture.', actor: 'Customer + Risk Manager' },
      { icon: '🛡️', title: 'Prevent', desc: 'Redundancy audits and scheduled failover drills build resilience and lower outage odds.', actor: 'Resilience Engine' },
      { icon: '📡', title: 'Measure', desc: 'Independent multi-region synthetic probes record objective uptime every 30 seconds.', actor: 'Oracle Uptime Probes' },
      { icon: '🎯', title: 'Trigger', desc: 'Verified outage crosses agreed threshold. Smart contract / rule triggers with zero loss survey.', actor: 'Automatic Trigger' },
      { icon: '💸', title: 'Instant Settle', desc: 'Pre-agreed tiered payout (40% / 70% / 100% of limit) wired automatically — no deductible.', actor: 'Risk Pool + Reinsurer' },
    ],
  },
  {
    id: 'sw',
    line: 'Cyber and business',
    name: 'SupplyWatch',
    tag: 'Supply chain',
    color: '#ec4899',
    fee: 9,
    gs: 0.5,
    limit: 100,
    baseline: 2.8,
    red: 0.28,
    svc: 2.8,
    reins: 0.45,
    ded: 3,
    ret: 15,
    desc: 'Tier-1/2 supplier health scoring, port/weather early alerts and a named-supplier business-interruption guarantee.',
    controlLabel: 'Control baseline',
    controls: 'Qualified dual-sourcing playbook maintained for critical BOM components',
    ramp: [0, 0, 0, 0, 0, 2, 3, 4, 5, 6, 7, 9],
    sampleCustomers: ['Falcon Electronics', 'Indus Apparel', 'Mahati Components', 'Greenline Packaging', 'Rasa Beverages'],
    kind: 'idem',
    incidentLabel: 'Supplier business-interruption loss',
    triggerSummary: 'Verified halt at named critical supplier causing margin/expedite loss above ₹3L',
    carrierStructure: 'Commercial Property / Contingent BI Insurer + Reinsurer',
    settlementSla: 'Early re-routing alert in real time · Contingent BI claim settled in 10 days',
    steps: [
      { icon: '🗺️', title: 'Map', desc: 'Map named Tier-1/2 suppliers, critical SKUs, lead times and single points of failure.', actor: 'Customer + SupplyWatch' },
      { icon: '🛡️', title: 'Prevent', desc: 'Continuous supplier credit/ops scoring and pre-qualified backup vendor onboarding.', actor: 'SupplyWatch Intelligence' },
      { icon: '📡', title: 'Detect', desc: 'Real-time alerts on factory fires, insolvency filings, port congestion and extreme weather.', actor: 'Global Risk Feeds' },
      { icon: '⚡', title: 'Respond', desc: 'Activate pre-agreed alternate shipment routing or backup supplier switchover playbooks.', actor: 'Procurement + Risk Team' },
      { icon: '💸', title: 'Insure & Reward', desc: 'Contingent business-interruption cover pays verified margin loss above ₹3L up to ₹1 Cr.', actor: 'Risk Pool + Reinsurer' },
    ],
  },
  {
    id: 'lf',
    line: 'Life',
    name: 'LifeShield Term+',
    tag: 'Life',
    color: '#06b6d4',
    fee: 0.2,
    gs: 0.85,
    limit: 100,
    baseline: 0.09,
    red: 0.15,
    svc: 0.03,
    reins: 0.3,
    ded: 0,
    ret: 25,
    desc: '₹1 Cr pure term life protection bundled with annual preventive diagnostics, health coaching and wellness premium rebates. Cover is never reduced.',
    controlLabel: 'Rewards',
    controls: 'Annual preventive blood/cardio screening & coaching earn up to 10% renewal rebate',
    note: 'Guaranteed protection rule: Cover is NEVER suspended or reduced for lifestyle or non-participation. Healthy habits strictly earn positive premium rebates.',
    ramp: [0, 0, 0, 0, 0, 20, 35, 50, 70, 90, 110, 130],
    sampleCustomers: ['Mehta Household', 'Iyer Household', 'Khan Household', 'Deshmukh Household', 'Reddy Household', 'Banerjee Household'],
    kind: 'events',
    triggerSummary: 'Fixed-benefit insured event (death, terminal illness or rider diagnosis) with verified documents',
    carrierStructure: 'Licensed Life Insurer Partner Paper + Surplus Treaty Reinsurer',
    settlementSla: '100% fixed benefit · Zero deductible · Paid to nominee within 3 days of documents',
    events: [
      { name: 'Healthy year — no claim event', pct: 0, note: 'No claim benefit triggered. Customer receives annual preventive health screening, doctor consults and earned wellness premium rebate.' },
      { name: 'Death benefit (100% Sum Assured)', pct: 1, note: 'Full ₹1 Cr per unit paid lump-sum to the nominee with zero deductible. Retained layer absorbs ₹25L and Surplus Reinsurer pays ₹75L.' },
      { name: 'Terminal illness (Accelerated 100%)', pct: 1, note: '100% Sum Assured paid early directly to policyholder upon certified terminal diagnosis to fund care & family security.' },
      { name: 'Critical illness rider diagnosis (50%)', pct: 0.5, note: 'Fixed lump sum of 50% cover paid immediately on first diagnosis of listed critical illness — no hospital bill vouchers needed.' },
      { name: 'Permanent disability rider (60%)', pct: 0.6, note: '60% lump sum paid on certified permanent total disability, while base life cover continues with future premiums waived.' },
    ],
    steps: [
      { icon: '📝', title: 'Onboard', desc: 'Digital proposal with consented health records and transparent, filed underwriting rules.', actor: 'Customer + Licensed Carrier' },
      { icon: '🩺', title: 'Screen', desc: 'Annual home sample preventive screening (lipid, HbA1c, BP) flags silent risks early.', actor: 'Partner Diagnostic Labs' },
      { icon: '🏃', title: 'Coach', desc: 'Personalised doctor & nutritionist nudges on sleep, cardio fitness and tobacco cessation.', actor: 'Wellness App + Coaches' },
      { icon: '🎁', title: 'Reward', desc: 'Hitting annual health milestones earns filed renewal rebates. Cover is never penalised.', actor: 'Rewards Engine' },
      { icon: '💸', title: 'Guaranteed Payout', desc: '100% fixed sum assured paid fast to nominee on verified event — zero deductible.', actor: 'Life Carrier + Reinsurer' },
    ],
  },
  {
    id: 'hl',
    line: 'General',
    name: 'HealthGuard Family',
    tag: 'Health',
    color: '#84cc16',
    fee: 0.3,
    gs: 0.8,
    limit: 10,
    baseline: 0.18,
    red: 0.2,
    svc: 0.035,
    reins: 0.25,
    ded: 0.25,
    ret: 3,
    desc: '₹10L family floater with 24x7 doctor tele-consults, chronic-care management and cashless care navigation that cuts avoidable admissions.',
    controlLabel: 'Rewards',
    controls: 'Annual check-up and chronic-care adherence earn filed renewal discounts & deductible waiver',
    note: 'Hospitalisation cover never depends on wellness participation. Preventive adherence earns filed renewal discounts.',
    ramp: [0, 0, 0, 0, 25, 35, 45, 55, 60, 70, 80, 90],
    sampleCustomers: ['Sharma Family', 'Pillai Family', 'Gupta Family', 'Fernandes Family', 'Chopra Family', 'Joshi Family'],
    kind: 'idem',
    incidentLabel: 'In-patient hospitalisation bill',
    triggerSummary: 'Cashless hospital admission or covered daycare treatment settled directly with network hospital',
    carrierStructure: 'Licensed Standalone Health / General Insurer + Quota-Share Reinsurer',
    settlementSla: 'Cashless pre-auth in ~12 minutes · Direct hospital settlement at discharge',
    steps: [
      { icon: '📝', title: 'Enrol', desc: 'Instant family floater setup with optional ABHA health-ID record linking.', actor: 'Family + Health Carrier' },
      { icon: '🩺', title: 'Prevent', desc: 'Unlimited GP tele-consults, diabetes/hypertension care plans and annual check-ups.', actor: 'Care Clinics + App' },
      { icon: '🧭', title: 'Navigate', desc: 'Care concierge recommends high-outcome network hospitals & second opinions.', actor: 'Clinical Care Team' },
      { icon: '⚡', title: 'Cashless Admit', desc: 'Green-channel cashless pre-authorisation in ~12 minutes with zero upfront deposit.', actor: 'TPA / Carrier + Hospital' },
      { icon: '💸', title: 'Settle & Reward', desc: 'Hospital bill above co-pay/deductible settled directly. Wellness points cut next year fee.', actor: 'Health Pool + Reinsurer' },
    ],
  },
  {
    id: 'mt',
    line: 'General',
    name: 'DriveSafe Motor',
    tag: 'Motor',
    color: '#64748b',
    fee: 0.22,
    gs: 0.85,
    limit: 8,
    baseline: 0.11,
    red: 0.22,
    svc: 0.02,
    reins: 0.25,
    ded: 0.05,
    ret: 1.5,
    desc: 'Telematics-assisted Own-Damage motor cover with crash auto-detection, instant roadside tow dispatch and safe-driver renewal cashback.',
    controlLabel: 'Rewards',
    controls: 'Safe-driving telematics score earns up to 25% Own-Damage renewal cashback',
    note: 'Applies to Own-Damage (OD) cover. Statutory Third-Party Liability remains at tariff with the licensed general insurer.',
    ramp: [0, 0, 0, 15, 30, 45, 60, 75, 90, 100, 110, 120],
    sampleCustomers: ['Kapoor Household', 'Rao Household', 'Singh Household', 'Menon Household', 'DSouza Household', 'Verma Household'],
    kind: 'idem',
    incidentLabel: 'Accident Own-Damage repair bill',
    triggerSummary: 'Vehicle collision, theft or natural calamity damage assessed at network garage',
    carrierStructure: 'Licensed General Insurer (OD + Statutory TP) + Motor Reinsurer',
    settlementSla: 'Crash alert & tow in 20 mins · Cashless garage approval within 4 hours',
    steps: [
      { icon: '📱', title: 'Connect', desc: 'Pair mobile telematics SDK or plug-in OBD tag with consent. Driving score starts in 5 trips.', actor: 'Driver + App' },
      { icon: '🎯', title: 'Coach', desc: 'Gentle trip feedback on harsh braking, distraction and overspeeding lowers crash probability.', actor: 'DriveSafe Coach' },
      { icon: '📡', title: 'Auto-Detect', desc: 'Accelerometer G-force crash detection alerts emergency support and initiates FNOL automatically.', actor: 'Telematics Platform' },
      { icon: '🔧', title: 'Cashless Repair', desc: 'Flatbed tow dispatched and priority repair slot booked at certified network garage.', actor: 'Roadside + Garage Network' },
      { icon: '💸', title: 'Settle & Cashback', desc: 'Garage bill above ₹5K deductible paid cashless. High driving score earns renewal cashback.', actor: 'General Insurer + Reinsurer' },
    ],
  },
  {
    id: 'hm',
    line: 'General',
    name: 'HomeSense Property',
    tag: 'Home IoT',
    color: '#b45309',
    fee: 0.12,
    gs: 0.85,
    limit: 50,
    baseline: 0.06,
    red: 0.3,
    svc: 0.015,
    reins: 0.3,
    ded: 0.1,
    ret: 5,
    desc: 'Smart home & contents protection bundled with IoT water-leak, smoke and electrical arc sensors plus automated valve shut-off.',
    controlLabel: 'Condition',
    controls: 'IoT leak/smoke sensors installed by Risk Manager and kept online on home Wi-Fi',
    note: 'Sensors are supplied and maintained by Risk Manager. Deductible steps down by 50% while sensors remain online.',
    ramp: [0, 0, 0, 0, 0, 15, 25, 35, 45, 55, 60, 70],
    sampleCustomers: ['Bhatt Household', 'Agarwal Household', 'Thomas Household', 'Saxena Household', 'Kulkarni Household'],
    kind: 'idem',
    incidentLabel: 'Home fire, water or electrical damage',
    triggerSummary: 'Fire, burst pipe, escape of water or electrical surge damage at insured dwelling',
    carrierStructure: 'Licensed General Insurer Home Package + Catastrophe Excess Reinsurer',
    settlementSla: 'Auto valve shut-off in seconds · Emergency plumber/electrician in 60 mins · Claim in 5 days',
    steps: [
      { icon: '🏠', title: 'Survey', desc: '15-minute video survey establishes rebuild/contents value and optimal IoT sensor spots.', actor: 'Homeowner + Assessor' },
      { icon: '🛡️', title: 'Install IoT', desc: 'Technicians fit smart water-leak pucks, smoke detectors and motorized main shut-off valve.', actor: 'HomeSense Technicians' },
      { icon: '📡', title: 'Detect 24x7', desc: 'Instant mobile + command-centre alert the second moisture, smoke or voltage spike is sensed.', actor: 'IoT Cloud Hub' },
      { icon: '⚡', title: 'Stop Loss', desc: 'Shut-off valve closes automatically and on-call plumber/electrician is dispatched.', actor: 'Auto-Valve + Emergency Crew' },
      { icon: '💸', title: 'Insure & Step-Down', desc: 'Residual property damage above ₹10K paid up to ₹50L. Online sensors halve deductible.', actor: 'General Insurer + Reinsurer' },
    ],
  },
  {
    id: 'rs',
    line: 'General',
    name: 'RainSafe Farm',
    tag: 'Agri parametric',
    color: '#8b5cf6',
    fee: 0.2,
    gs: 0.5,
    limit: 5,
    baseline: 0.09,
    red: 0.2,
    svc: 0.05,
    reins: 0.45,
    ded: 0,
    ret: 1.5,
    desc: 'Satellite & weather-station rainfall-index protection with localized sowing/irrigation advisories for farmer collectives. Automatic DBT payout.',
    controlLabel: 'Control baseline',
    controls: 'Geo-tagged plot enrolment before sowing window and crop-calendar registration',
    ramp: [0, 0, 0, 0, 0, 60, 120, 180, 150, 90, 70, 60],
    sampleCustomers: ['Nashik Grape Growers', 'Vidarbha Cotton Co-op', 'Marathwada Soy Co-op', 'Satara Sugar Growers', 'Khandesh Banana Co-op'],
    kind: 'param',
    severityLabel: 'Rainfall deficit / excess index vs crop trigger',
    triggerSummary: 'Parametric: verified IMD / satellite rainfall index crosses trigger for geo-fenced block',
    carrierStructure: 'Licensed Agriculture / General Insurer + Global Agri Reinsurer',
    settlementSla: 'Zero field survey · Direct bank transfer (DBT) within 72 hours of index trigger',
    steps: [
      { icon: '🌱', title: 'Geo-Enrol', desc: 'Farmer or FPO registers plot boundary, crop variety and sowing date via vernacular mobile app.', actor: 'Farmer / FPO + App' },
      { icon: '🛡️', title: 'Advise', desc: 'Hyper-local weather alerts guide sowing window, micro-irrigation and pest protection.', actor: 'Agri Advisory Engine' },
      { icon: '📡', title: 'Monitor Index', desc: 'Daily satellite + automated weather station rainfall index tracked transparently per taluka.', actor: 'Satellite + Weather Grid' },
      { icon: '🎯', title: 'Index Trigger', desc: 'Deficit or unseasonal excess crosses pre-agreed index strike — no manual crop-cutting survey.', actor: 'Automatic Index Rule' },
      { icon: '💸', title: 'Direct Payout', desc: 'Tiered payout transferred straight to farmer bank account with zero deductible.', actor: 'Carrier + Agri Reinsurer' },
    ],
  },
]

export const LINE_FIT_MATRIX: LineFitRow[] = [
  {
    line: 'Cyber & Business',
    preventionLever: 5,
    dataAvailable: 5,
    settlementSpeedup: 3,
    regulatoryComplexity: 3,
    capitalIntensity: 3,
    paperHolder: 'General insurer or MGA, backed by cyber reinsurance',
    designRule: 'Financial guarantee is active while agreed technical controls hold',
  },
  {
    line: 'Life Protection',
    preventionLever: 2,
    dataAvailable: 3,
    settlementSpeedup: 3,
    regulatoryComplexity: 4,
    capitalIntensity: 5,
    paperHolder: 'Licensed life insurer partner + surplus reinsurer',
    designRule: 'Never suspend or reduce cover — reward healthy habits via rebates',
  },
  {
    line: 'Health & Wellness',
    preventionLever: 4,
    dataAvailable: 4,
    settlementSpeedup: 4,
    regulatoryComplexity: 4,
    capitalIntensity: 3,
    paperHolder: 'Licensed health or general insurer partner',
    designRule: 'Care navigation & wellness earn filed renewal rewards, never claim conditions',
  },
  {
    line: 'Motor Telematics',
    preventionLever: 4,
    dataAvailable: 5,
    settlementSpeedup: 5,
    regulatoryComplexity: 3,
    capitalIntensity: 2,
    paperHolder: 'General insurer (statutory TP stays at regulated tariff)',
    designRule: 'Price & reward Own-Damage on driving score; crash sensors speed up FNOL',
  },
  {
    line: 'Home & IoT Property',
    preventionLever: 4,
    dataAvailable: 3,
    settlementSpeedup: 4,
    regulatoryComplexity: 2,
    capitalIntensity: 2,
    paperHolder: 'General insurer + property catastrophe excess treaty',
    designRule: 'Risk Manager installs IoT shut-off sensors; deductible steps down while online',
  },
  {
    line: 'Agri Parametric',
    preventionLever: 2,
    dataAvailable: 4,
    settlementSpeedup: 5,
    regulatoryComplexity: 3,
    capitalIntensity: 3,
    paperHolder: 'General insurer + global parametric reinsurer',
    designRule: 'Objective weather/satellite index trigger with instant DBT payout',
  },
]

export const INITIAL_FEED: RiskFeedEvent[] = [
  {
    id: 'ev-1',
    color: '#10b981',
    text: 'Ransomware encryption halted in 4 min at Zenith Steel Ltd. Restored from immutable backup — ₹0 claim loss.',
    when: '2h ago',
    kind: 'prevented',
  },
  {
    id: 'ev-2',
    color: '#3b82f6',
    text: 'Parametric payout released: rainfall index below trigger in Nashik. 38 grape growers paid automatically via DBT.',
    when: '5h ago',
    kind: 'payout',
  },
  {
    id: 'ev-3',
    color: '#10b981',
    text: 'IoT water-leak sensor shut motorized main valve at Bhatt Household. Timber floor damage averted.',
    when: 'Yesterday',
    kind: 'prevented',
  },
  {
    id: 'ev-4',
    color: '#f59e0b',
    text: 'Customer insured: HealthGuard Family issued to Pillai Family (₹10L floater + chronic-care concierge).',
    when: 'Yesterday',
    kind: 'sale',
  },
  {
    id: 'ev-5',
    color: '#10b981',
    text: 'Credential-stuffing wave blocked at Kaveri Foods. Mandatory MFA baseline prevented mailbox takeover.',
    when: '2 days ago',
    kind: 'prevented',
  },
]

export const INCIDENT_TEMPLATES: Record<string, { prevented: string; payout: string }> = {
  cs: {
    prevented: 'Phishing & credential-stuffing attack blocked at {c}. MFA baseline protected 22 mailboxes.',
    payout: 'Verified vendor email compromise at {c}. Forensics completed and loss above ₹2L settled in 6 days.',
  },
  rr: {
    prevented: 'Mass-encryption canary tripped at {c}. Host isolated in 3 mins and restored from immutable backup.',
    payout: 'Ransomware downtime claim at {c} verified with controls intact; indemnity layer paid from Risk Pool.',
  },
  cg: {
    prevented: 'Public S3 bucket drift auto-remediated in 18 seconds at {c} before external exposure.',
    payout: 'Cloud API misconfiguration incident at {c} settled under CloudGuard exposure guarantee.',
  },
  up: {
    prevented: 'Multi-region failover drill succeeded at {c}. Payment gateway stayed 99.99% available.',
    payout: 'Parametric trigger: upstream cloud outage > threshold at {c}. Automatic payout credited with zero claim form.',
  },
  sw: {
    prevented: 'Supplier port-delay warning issued to {c}; critical SKU air-freighted ahead of assembly halt.',
    payout: 'Named Tier-1 supplier fire verified for {c}; contingent business-interruption payout released.',
  },
  lf: {
    prevented: 'Annual LifeShield screening flagged silent hypertension in {c}; cardiologist plan initiated & rebate earned.',
    payout: 'Critical illness rider diagnosis verified for {c}; 50% fixed lump-sum benefit paid in 48 hours.',
  },
  hl: {
    prevented: 'Chronic-care tele-consult stabilised blood sugar for {c}, avoiding emergency admission.',
    payout: 'Cashless hospital pre-authorisation approved in 11 mins for {c}; bill settled directly with hospital.',
  },
  mt: {
    prevented: 'Safe-driving coach improved night-braking score by +8 pts for {c}; 15% OD renewal cashback unlocked.',
    payout: 'Collision G-force detected for {c}; flatbed tow dispatched and cashless garage repair approved.',
  },
  hm: {
    prevented: 'Under-sink moisture puck triggered auto shut-off valve at {c} home; major flood averted.',
    payout: 'Electrical surge damage at {c} home settled in 4 days with 50% online-sensor deductible step-down.',
  },
  rs: {
    prevented: 'Delayed-monsoon sowing advisory sent to {c}; members shifted sowing window and saved seed outlay.',
    payout: 'Taluka rainfall index crossed deficit strike; automatic DBT payout wired to {c} members.',
  },
}

/* ---------- Deterministic PRNG + Seeded Sales & Monthly Noise ---------- */

function createRng(seed: number) {
  let s = seed | 0
  return function next() {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function buildDeterministicNoise(products: RiskProduct[]): Record<string, number[]> {
  const rand = createRng(2026)
  const out: Record<string, number[]> = {}
  for (const p of products) {
    out[p.id] = []
    for (let m = 0; m < 12; m++) {
      out[p.id].push(0.65 + rand() * 0.6)
    }
  }
  return out
}

export function buildInitialSales(products: RiskProduct[]): SaleRecord[] {
  const rand = createRng(202612)
  const out: SaleRecord[] = []
  let id = 1
  for (const p of products) {
    p.ramp.forEach((n, m) => {
      if (n <= 0) return
      const parts = n >= 3 ? (n >= 20 ? 3 : 2) : 1
      let left = n
      for (let k = 0; k < parts; k++) {
        let q = k === parts - 1 ? left : Math.max(1, Math.round(n / parts))
        if (q > left) q = left
        if (q <= 0) continue
        left -= q
        const cust = p.sampleCustomers[Math.floor(rand() * p.sampleCustomers.length)] ?? 'Enterprise Client'
        out.push({ id: id++, pid: p.id, cust, m, qty: q })
      }
    })
  }
  return out
}

/* ---------- Formatting & Calculation Helpers ---------- */

/** Formats an amount denominated in Rs Lakh into idiomatic INR (₹K / ₹L / ₹Cr) */
export function formatInrLakh(lakh: number): string {
  const sign = lakh < 0 ? '-' : ''
  const rupees = Math.abs(lakh) * 1e5
  if (rupees >= 1e7) return `${sign}₹${(rupees / 1e7).toFixed(rupees >= 1e9 ? 1 : 2)} Cr`
  if (rupees >= 1e5) return `${sign}₹${(rupees / 1e5).toFixed(rupees >= 1e6 ? 1 : 2)} L`
  if (rupees >= 1e3) return `${sign}₹${Math.round(rupees / 1e3)}K`
  return `${sign}₹${Math.round(rupees)}`
}

export function formatPct(ratio: number): string {
  return `${Number.isFinite(ratio) ? Math.round(ratio * 100) : 0}%`
}

export function getParametricTier(severityPct: number): number {
  if (severityPct < 30) return 0
  if (severityPct < 60) return 0.4
  if (severityPct < 85) return 0.7
  return 1
}

export interface UnitEconomicsBreakdown {
  annualFee: number
  serviceFee: number
  riskCoverFee: number
  serviceCost: number
  reinsuranceCost: number
  expectedClaims: number
  adminAndRebate: number
  netContribution: number
  marginPct: number
  baselineLoss: number
  residualLoss: number
  riskAverted: number
}

export function computeUnitEconomics(p: RiskProduct, units = 1): UnitEconomicsBreakdown {
  const q = Math.max(1, units)
  const annualFee = p.fee * q
  const riskCoverFee = annualFee * p.gs
  const serviceFee = annualFee - riskCoverFee
  const serviceCost = p.svc * q
  const reinsuranceCost = riskCoverFee * p.reins
  const baselineLoss = p.baseline * q
  const residualLoss = baselineLoss * (1 - p.red)
  const riskAverted = baselineLoss * p.red
  const adminAndRebate = riskCoverFee * ADMIN_SHARE + annualFee * REBATE_SHARE
  const netContribution = annualFee - serviceCost - reinsuranceCost - residualLoss - adminAndRebate
  return {
    annualFee,
    serviceFee,
    riskCoverFee,
    serviceCost,
    reinsuranceCost,
    expectedClaims: residualLoss,
    adminAndRebate,
    netContribution,
    marginPct: annualFee > 0 ? netContribution / annualFee : 0,
    baselineLoss,
    residualLoss,
    riskAverted,
  }
}

export interface PayoutSimulationResult {
  headline: string
  customerPays: number
  riskManagerPays: number
  reinsurerPays: number
  totalLossOrPayout: number
  explanation: string
  customerOutcomeBadge: string
}

export function simulatePayoutSplit(p: RiskProduct, sliderValue: number, units = 1): PayoutSimulationResult {
  const q = Math.max(1, units)
  const limit = p.limit * q
  const ded = p.ded * q
  const ret = p.ret * q

  if (p.kind === 'param') {
    const tier = getParametricTier(sliderValue)
    const payout = limit * tier
    const riskManagerPays = Math.min(payout, ret)
    const reinsurerPays = Math.max(payout - ret, 0)
    return {
      headline: `${p.severityLabel ?? 'Index severity'}: ${Math.round(sliderValue)}% · ${
        tier === 0 ? 'Below trigger threshold' : `Tier ${formatPct(tier)} automatic payout`
      }`,
      customerPays: 0,
      riskManagerPays,
      reinsurerPays,
      totalLossOrPayout: payout,
      customerOutcomeBadge:
        tier === 0 ? 'Preventive monitoring active · Below index strike' : `Auto-settled ${formatInrLakh(payout)} · ₹0 deductible`,
      explanation:
        tier === 0
          ? 'Measured index has not crossed the strike threshold, so no parametric payout triggers yet — while preventive alerts & monitoring continue protecting the customer.'
          : `Objective index crossed strike! Customer receives ${formatInrLakh(payout)} automatically with zero claim forms, zero field survey, and ₹0 deductible (${formatInrLakh(riskManagerPays)} from Risk Pool + ${formatInrLakh(reinsurerPays)} from Reinsurer).`,
    }
  }

  if (p.kind === 'events' && p.events && p.events.length > 0) {
    const idx = Math.max(0, Math.min(p.events.length - 1, Math.round(sliderValue)))
    const ev = p.events[idx]
    const payout = limit * ev.pct
    const riskManagerPays = Math.min(payout, ret)
    const reinsurerPays = Math.max(payout - ret, 0)
    return {
      headline: `${ev.name}${payout > 0 ? ` · Pays ${formatInrLakh(payout)}` : ''}`,
      customerPays: 0,
      riskManagerPays,
      reinsurerPays,
      totalLossOrPayout: payout,
      customerOutcomeBadge:
        payout === 0 ? 'Preventive screening + wellness rebate earned' : `100% Guaranteed Benefit: ${formatInrLakh(payout)}`,
      explanation: ev.note,
    }
  }

  // Indemnity ('idem')
  const loss = Math.max(0, sliderValue)
  const customerFirstLoss = Math.min(loss, ded)
  const customerExcessAboveLimit = Math.max(loss - limit, 0)
  const customerPays = customerFirstLoss + customerExcessAboveLimit
  const riskManagerPays = Math.min(Math.max(loss - ded, 0), Math.max(ret - ded, 0))
  const reinsurerPays = Math.min(Math.max(loss - ret, 0), Math.max(limit - ret, 0))
  const insuredPayout = riskManagerPays + reinsurerPays

  let explanation = ''
  if (loss <= ded) {
    explanation = `Incident loss (${formatInrLakh(loss)}) is within the ${formatInrLakh(ded)} first-loss deductible, so the risk pool is untouched — while 24x7 prevention & rapid response kept the incident small.`
  } else if (loss > limit) {
    explanation = `Customer is insured for ${formatInrLakh(insuredPayout)} (${formatInrLakh(riskManagerPays)} Risk Pool + ${formatInrLakh(reinsurerPays)} Reinsurer) up to the ${formatInrLakh(limit)} cap. Excess above the cap (${formatInrLakh(customerExcessAboveLimit)}) reverts to the customer as disclosed at quote.`
  } else {
    explanation =
      p.note ??
      `Customer pays only the ${formatInrLakh(ded)} deductible; ${formatInrLakh(insuredPayout)} is settled via Risk Manager & Reinsurer while baseline controls (${p.controls}) hold.`
  }

  return {
    headline: `${p.incidentLabel ?? 'Verified incident loss'}: ${formatInrLakh(loss)}`,
    customerPays,
    riskManagerPays,
    reinsurerPays,
    totalLossOrPayout: loss,
    customerOutcomeBadge:
      insuredPayout > 0
        ? `${formatInrLakh(insuredPayout)} Insured (${formatPct(loss > 0 ? insuredPayout / loss : 0)} of loss covered)`
        : 'Within deductible · Contained by active response',
    explanation,
  }
}

export interface MonthlyStat {
  active: number
  rev: number
  guar: number
  base: number
  averted: number
  claims: number
  reins: number
  svc: number
  admin: number
  rebate: number
  contrib: number
}

export function activeUnitsAtMonth(sales: SaleRecord[], pid: string, m: number): number {
  let total = 0
  for (const s of sales) {
    if (s.pid === pid && s.m <= m) total += s.qty
  }
  return total
}

export function computeMonthlyProductStat(
  p: RiskProduct,
  m: number,
  sales: SaleRecord[],
  noiseMap: Record<string, number[]>,
): MonthlyStat {
  if (m < 0) {
    return { active: 0, rev: 0, guar: 0, base: 0, averted: 0, claims: 0, reins: 0, svc: 0, admin: 0, rebate: 0, contrib: 0 }
  }
  const active = activeUnitsAtMonth(sales, p.id, m)
  const rev = (active * p.fee) / 12
  const guar = rev * p.gs
  const base = (active * p.baseline) / 12
  const averted = (active * p.baseline * p.red) / 12
  const noise = noiseMap[p.id]?.[m] ?? 0.9
  const claims = ((active * p.baseline * (1 - p.red)) / 12) * noise
  const reins = guar * p.reins
  const svc = (active * p.svc) / 12
  const admin = guar * ADMIN_SHARE
  const rebate = rev * REBATE_SHARE
  const contrib = rev - svc - claims - reins - admin - rebate
  return { active, rev, guar, base, averted, claims, reins, svc, admin, rebate, contrib }
}

export interface RangeRollup {
  rev: number
  guar: number
  averted: number
  base: number
  claims: number
  contrib: number
  sold: number
  active: number
  expo: number
}

export function rollupProductRange(
  fromMonth: number,
  toMonth: number,
  products: RiskProduct[],
  sales: SaleRecord[],
  noiseMap: Record<string, number[]>,
): RangeRollup {
  const t: RangeRollup = { rev: 0, guar: 0, averted: 0, base: 0, claims: 0, contrib: 0, sold: 0, active: 0, expo: 0 }
  for (const p of products) {
    for (let m = fromMonth; m <= toMonth; m++) {
      const s = computeMonthlyProductStat(p, m, sales, noiseMap)
      t.rev += s.rev
      t.guar += s.guar
      t.averted += s.averted
      t.base += s.base
      t.claims += s.claims
      t.contrib += s.contrib
    }
    for (const x of sales) {
      if (x.pid === p.id && x.m >= fromMonth && x.m <= toMonth) t.sold += x.qty
    }
    const act = activeUnitsAtMonth(sales, p.id, toMonth)
    t.active += act
    t.expo += act * p.limit
  }
  return t
}
