/* Product-Aware LLM Customer Risk Assessor for Risk Manager
   - Guides the buyer through 3 simple, plain-English questions tailored to any Risk Manager product
   - Synthesizes a bespoke Risk Definition, Active Prevention Plan & 3-Layer Insurance Blueprint
   - Powered by Vertex AI Gemini / Gemini / OpenAI / Anthropic via /api/risk-agent with instant built-in fallback
*/

import type { AgentConfig } from '@/data/agent-engine'
import { computeUnitEconomics, formatInrLakh, formatPct, type RiskProduct } from '@/data/risk-manager'

export interface RiskChatMessage {
  id: string
  role: 'assistant' | 'user'
  content: string
}

export interface CustomerRiskIntake {
  customerName?: string
  units?: number
  exposureSummary?: string
  currentSafeguards?: string
}

export interface CustomerRiskBlueprint {
  riskTier: 'Moderate' | 'Elevated' | 'High'
  riskDefinition: string
  preventionActions: string[]
  coveragePlan: string
  businessModelSummary: string
}

export interface RiskAssessorTurnResult {
  reply: string
  intake: CustomerRiskIntake
  suggestedReplies: string[]
  filledCount: number
  assessmentComplete: boolean
  blueprint: CustomerRiskBlueprint
  modelUsed?: string
}

interface ProductQuestionPack {
  q1: string
  q1Chips: string[]
  q2: string
  q2Chips: string[]
  q3: string
  q3Chips: string[]
}

const QUESTION_PACKS: Record<string, ProductQuestionPack> = {
  cs: {
    q1: 'Who are we protecting with **CyberShield SME**, and roughly how many business units or offices need cover?',
    q1Chips: ['Orion Textiles · 2 units', 'Kaveri Foods · 1 unit', 'Meridian Clinics · 3 units'],
    q2: 'What is your biggest cyber worry right now—**phishing & email fraud**, **customer data leak**, or **system lockouts**?',
    q2Chips: ['Phishing & email fraud', 'Customer data leak', 'Cloud & endpoint breach'],
    q3: 'Which basic cyber safeguards are already active today?',
    q3Chips: ['Basic antivirus only', 'MFA on email, manual backups', 'Full MFA + weekly backups'],
  },
  rr: {
    q1: 'Which enterprise are we assessing for **RansomReady Guarantee**, and how many core sites/units should we cover?',
    q1Chips: ['Zenith Steel · 2 units', 'Aurora Hospitals · 3 units', 'Pioneer Freight · 1 unit'],
    q2: 'If ransomware hit tomorrow, what would hurt most—**production halt**, **ERP/patient data lockout**, or **extortion demand**?',
    q2Chips: ['Production halt', 'ERP / critical data lockout', 'Extortion & recovery cost'],
    q3: 'How are your backups and endpoint protections set up right now?',
    q3Chips: ['Cloud backups, not immutable', 'EDR on some PCs, no drills', 'Immutable backups + EDR'],
  },
  cg: {
    q1: 'Which company or SaaS team are we protecting under **CloudGuard Posture**, and how many cloud environments/units?',
    q1Chips: ['Trinetra Fintech · 2 units', 'Aqua Edtech · 1 unit', 'Cobalt SaaS · 3 units'],
    q2: 'Where does most of your cloud risk sit—**AWS/GCP customer storage**, **public APIs**, or **fast developer deployments**?',
    q2Chips: ['Customer data buckets', 'Public APIs & keys', 'Fast CI/CD deployments'],
    q3: 'Do you currently run automated cloud-posture checks or key rotation?',
    q3Chips: ['Manual checks only', 'Basic cloud alerts', 'Automated IAM & bucket rules'],
  },
  up: {
    q1: 'Which digital business are we covering with **UptimeShield**, and how many critical service units?',
    q1Chips: ['QuickCart · 2 units', 'PayNest · 3 units', 'Lumen Ticketing · 1 unit'],
    q2: 'Which outage causes immediate revenue loss—**payment gateway downtime**, **cloud region outage**, or **checkout API lag**?',
    q2Chips: ['Payment gateway downtime', 'Cloud region outage', 'Checkout / booking outage'],
    q3: 'Do you have multi-region failover tested today?',
    q3Chips: ['Single region today', 'Standby region, untested', 'Multi-region tested'],
  },
  sw: {
    q1: 'Which manufacturer or brand are we protecting with **SupplyWatch**, and how many product lines/units?',
    q1Chips: ['Falcon Electronics · 2 units', 'Indus Apparel · 1 unit', 'Mahati Components · 3 units'],
    q2: 'What is your sharpest supply-chain bottleneck—**single-source Tier-1 supplier**, **imported components**, or **port delays**?',
    q2Chips: ['Single-source Tier-1 vendor', 'Imported critical parts', 'Port & weather disruptions'],
    q3: 'Do you already have pre-qualified backup suppliers for critical parts?',
    q3Chips: ['Single vendor on key SKUs', 'Informal backup list', 'Dual-sourcing ready'],
  },
  lf: {
    q1: 'Whose family are we protecting with **LifeShield Term+**, and how many ₹1 Cr cover units fit your household?',
    q1Chips: ['Mehta Household · 1 unit (₹1 Cr)', 'Iyer Household · 2 units (₹2 Cr)', 'Khan Household · 1 unit (₹1 Cr)'],
    q2: 'What should this protection secure first—**family monthly income**, **active home loan**, or **children’s education**?',
    q2Chips: ['Family income replacement', 'Home loan + family security', 'Children’s future milestones'],
    q3: 'Do you currently do an annual preventive health check-up? *(Used only to unlock wellness rebates—never to reduce cover.)*',
    q3Chips: ['Not regularly yet', 'Once every few years', 'Yes, annual check-ups'],
  },
  hl: {
    q1: 'Which family are we covering under **HealthGuard Family**, and how many ₹10L floater units do you need?',
    q1Chips: ['Sharma Family · 1 unit (₹10L)', 'Pillai Family · 2 units (₹20L)', 'Gupta Family · 1 unit (₹10L)'],
    q2: 'What matters most for your household—**cashless hospital emergencies**, **chronic care (BP/sugar)**, or **parents + kids cover**?',
    q2Chips: ['Cashless hospital emergencies', 'Ongoing BP / diabetes care', 'Full family + kids protection'],
    q3: 'How do you manage routine doctor consults and annual screenings today?',
    q3Chips: ['Visit only when unwell', 'Occasional family doctor', 'Annual check-ups + tracking'],
  },
  mt: {
    q1: 'Whose vehicle(s) are we covering under **DriveSafe Motor**, and how many vehicles/units?',
    q1Chips: ['Kapoor Household · 1 car', 'Rao Household · 2 cars', 'Singh Household · 1 SUV'],
    q2: 'How is the vehicle mainly driven—**peak city traffic**, **frequent highway trips**, or **mixed family driving**?',
    q2Chips: ['Daily city traffic', 'Frequent highway driving', 'Mixed city & weekend trips'],
    q3: 'Are you comfortable using our consent-based driving score app to earn up to 25% renewal cashback?',
    q3Chips: ['Yes, pair mobile app', 'Yes, plug-in tag preferred', 'Want crash alert + cashback'],
  },
  hm: {
    q1: 'Which household are we protecting with **HomeSense Property**, and how many homes/units (₹50L cover each)?',
    q1Chips: ['Bhatt Household · 1 home', 'Agarwal Household · 1 villa', 'Thomas Household · 2 homes'],
    q2: 'Which home hazard worries you most—**hidden pipe/water leaks**, **electrical short-circuits**, or **fire & kitchen smoke**?',
    q2Chips: ['Water leaks & seepage', 'Electrical surge / wiring', 'Fire & smoke protection'],
    q3: 'Do you have any leak or smoke sensors installed right now?',
    q3Chips: ['None installed yet', 'Basic smoke alarm only', 'Ready for full IoT installation'],
  },
  rs: {
    q1: 'Which farmer group or grower household are we enrolling in **RainSafe Farm**, and how many plot units (₹5L cover each)?',
    q1Chips: ['Nashik Grape Growers · 15 units', 'Vidarbha Cotton Co-op · 25 units', 'Satara Growers · 10 units'],
    q2: 'Which weather risk hits your crop hardest—**delayed monsoon deficit**, **dry spell mid-season**, or **unseasonal heavy rain**?',
    q2Chips: ['Monsoon rainfall deficit', 'Mid-season dry spell', 'Unseasonal excess rain'],
    q3: 'How do members currently manage irrigation and sowing advisories?',
    q3Chips: ['Rain-fed plots only', 'Drip / borewell backup', 'Local co-op weather alerts'],
  },
}

export function getProductQuestionPack(p: RiskProduct): ProductQuestionPack {
  if (QUESTION_PACKS[p.id]) return QUESTION_PACKS[p.id]
  return {
    q1: `Who are we protecting under **${p.name}**, and how many units (${formatInrLakh(p.limit)} cover each) should we size for?`,
    q1Chips: [`${p.sampleCustomers[0] ?? 'Apex Client'} · 1 unit`, `${p.sampleCustomers[1] ?? 'Horizon Corp'} · 2 units`, '3 units'],
    q2: `What is the #1 day-to-day risk or disruption you want **${p.name}** to protect against?`,
    q2Chips: ['Operational downtime & loss', 'Sudden high-severity claim', 'Compliance & liability exposure'],
    q3: `Which baseline safeguards or habits are already in place today?`,
    q3Chips: ['Minimal safeguards today', 'Partial manual controls', 'Strong baseline controls'],
  }
}

export function getInitialAssessorGreeting(p: RiskProduct): {
  message: RiskChatMessage
  suggestedReplies: string[]
} {
  const pack = getProductQuestionPack(p)
  return {
    message: {
      id: `welcome-${p.id}`,
      role: 'assistant',
      content: `Let’s assess the risk for **${p.name}** in 3 quick questions so we can define the exact risk and show how we prevent and insure it. ${pack.q1}`,
    },
    suggestedReplies: pack.q1Chips,
  }
}

/* ---------- Deterministic Blueprint Builder (Instant Fallback & Grounded Numbers) ---------- */

export function buildGroundedBlueprint(p: RiskProduct, intake: CustomerRiskIntake): CustomerRiskBlueprint {
  const units = Math.max(1, intake.units ?? (p.id === 'rs' ? 10 : 1))
  const cust = intake.customerName || p.sampleCustomers[0] || 'Customer'
  const exposure = intake.exposureSummary || p.incidentLabel || p.severityLabel || 'unexpected operational and financial loss'
  const safeguards = intake.currentSafeguards || 'partial baseline safeguards'
  const econ = computeUnitEconomics(p, units)
  const totalLimit = p.limit * units
  const totalDed = p.ded * units
  const totalRet = p.ret * units

  const weakSafeguards = /\b(none|no |minimal|not |only|single|untested|manual|unwell|rain-fed)\b/i.test(safeguards)
  const riskTier: CustomerRiskBlueprint['riskTier'] =
    weakSafeguards && units >= 2 ? 'High' : weakSafeguards ? 'Elevated' : 'Moderate'

  const riskDefinition = `${cust} faces ${riskTier.toLowerCase()} exposure centered on ${exposure.toLowerCase()}, with current readiness described as "${safeguards}". Left uninsured across ${units} ${units === 1 ? 'unit' : 'units'}, expected baseline loss averages ${formatInrLakh(econ.baselineLoss)}/yr with catastrophic tail exposure up to ${formatInrLakh(totalLimit)}.`

  const preventionActions = [
    `${p.steps[0]?.title ?? 'Onboard'}: Establish baseline visibility across ${cust} (${p.steps[0]?.desc ?? 'digital risk onboarding'}).`,
    `${p.steps[1]?.title ?? 'Prevent'}: Actively address "${safeguards}" via ${p.controls}—cutting expected annual loss by ${formatPct(p.red)} (saving ~${formatInrLakh(econ.riskAverted)}/yr).`,
    `${p.steps[2]?.title ?? 'Detect'} & ${p.steps[3]?.title ?? 'Respond'}: ${p.steps[2]?.desc ?? 'Continuous monitoring'} paired with rapid containment (${p.settlementSla.split('·')[0]?.trim() ?? 'minutes'}).`,
  ]

  let coveragePlan = ''
  if (p.kind === 'param') {
    coveragePlan = `Triggered automatically via ${p.triggerSummary.toLowerCase()}—with ₹0 customer deductible, zero claim forms, and zero field surveys. Payouts up to ${formatInrLakh(totalLimit)} are funded by the Risk Manager Pool (first ${formatInrLakh(totalRet)}) and ${p.carrierStructure} (up to ${formatInrLakh(totalLimit)}).`
  } else if (p.kind === 'events') {
    coveragePlan = `Provides a 100% guaranteed fixed benefit up to ${formatInrLakh(totalLimit)} with ₹0 deductible (${p.settlementSla}). Cover is NEVER reduced or suspended—preventive screenings and healthy habits strictly earn renewal rebates, backed by ${p.carrierStructure}.`
  } else {
    coveragePlan = `Insures verified losses up to ${formatInrLakh(totalLimit)}: ${cust} bears only the ${formatInrLakh(totalDed)} first-loss deductible, Risk Manager Pool pays ${formatInrLakh(totalDed)} to ${formatInrLakh(totalRet)}, and ${p.carrierStructure} covers ${formatInrLakh(totalRet)} to ${formatInrLakh(totalLimit)} (${p.settlementSla}).`
  }

  const businessModelSummary = `Of the ${formatInrLakh(econ.annualFee)}/yr fee, ${formatPct(1 - p.gs)} (${formatInrLakh(econ.serviceFee)}) funds continuous prevention so fewer claims happen, while ${formatPct(p.gs)} (${formatInrLakh(econ.riskCoverFee)}) funds the risk pool, reinsurance, and clean-year customer rebates.`

  return {
    riskTier,
    riskDefinition,
    preventionActions,
    coveragePlan,
    businessModelSummary,
  }
}

/* ---------- Intake Slot Extractor for Built-in / Hybrid Mode ---------- */

function extractIntakeLocally(
  userInput: string,
  current: CustomerRiskIntake,
  stepIndex: number,
  p: RiskProduct,
): CustomerRiskIntake {
  const next: CustomerRiskIntake = { ...current }
  const text = userInput.trim()
  if (!text) return next

  // Extract units if a number is mentioned (e.g. "2 units", "15 plots", "3 cars")
  const unitMatch = text.match(/\b(\d{1,3})\s*(?:units?|sites?|offices?|cars?|vehicles?|homes?|villas?|plots?|acres?)\b/i)
  if (unitMatch) {
    next.units = Math.max(1, Math.min(500, parseInt(unitMatch[1], 10)))
  } else if (!next.units && /^\d{1,3}$/.test(text)) {
    next.units = Math.max(1, Math.min(500, parseInt(text, 10)))
  }

  if (stepIndex === 0 || !next.customerName) {
    const cleanedName = text
      .split(/[·,|—-]/)[0]
      ?.replace(/\b\d+\s*(?:units?|cars?|homes?|plots?)\b/gi, '')
      .trim()
    if (cleanedName && cleanedName.length >= 2 && !/^\d+$/.test(cleanedName)) {
      next.customerName = cleanedName
    } else if (!next.customerName) {
      next.customerName = p.sampleCustomers[0] ?? 'Insured Customer'
    }
    if (!next.units) next.units = p.id === 'rs' ? 10 : 1
    return next
  }

  if (stepIndex === 1 || !next.exposureSummary) {
    next.exposureSummary = text
    return next
  }

  next.currentSafeguards = text
  return next
}

export function countFilledIntake(intake: CustomerRiskIntake): number {
  return [Boolean(intake.customerName), Boolean(intake.exposureSummary), Boolean(intake.currentSafeguards)].filter(
    Boolean,
  ).length
}

/* ---------- Main Turn Runner (Calls /api/risk-agent LLM with Built-in Fallback) ---------- */

export async function runRiskAssessmentTurn(params: {
  product: RiskProduct
  userInput: string
  history: RiskChatMessage[]
  currentIntake: CustomerRiskIntake
  forceComplete?: boolean
  config: AgentConfig
}): Promise<RiskAssessorTurnResult> {
  const { product, userInput, history, currentIntake, forceComplete = false, config } = params
  const pack = getProductQuestionPack(product)
  const prevCount = countFilledIntake(currentIntake)
  const localIntake = forceComplete
    ? {
        customerName: currentIntake.customerName || product.sampleCustomers[0] || 'Enterprise Client',
        units: currentIntake.units || (product.id === 'rs' ? 10 : 1),
        exposureSummary:
          currentIntake.exposureSummary || product.incidentLabel || product.severityLabel || 'Core operational & financial risk',
        currentSafeguards: currentIntake.currentSafeguards || 'Standard baseline habits, seeking active protection',
      }
    : extractIntakeLocally(userInput, currentIntake, prevCount, product)

  const localFilled = countFilledIntake(localIntake)
  const localDone = forceComplete || localFilled >= 3
  const fallbackBlueprint = buildGroundedBlueprint(product, localIntake)

  const buildLocalReply = (): RiskAssessorTurnResult => {
    if (localDone) {
      return {
        reply: `Assessment complete for **${localIntake.customerName}**! I’ve prepared your tailored **Risk Definition**, **Active Prevention Plan**, and **3-Layer Insurance Cover**—review Step 3 to proceed.`,
        intake: localIntake,
        suggestedReplies: ['Proceed to Risk Definition & Cover →'],
        filledCount: 3,
        assessmentComplete: true,
        blueprint: fallbackBlueprint,
        modelUsed: 'built-in-assessor',
      }
    }
    if (!localIntake.exposureSummary) {
      return {
        reply: `Noted for **${localIntake.customerName}** (${localIntake.units ?? 1} ${(localIntake.units ?? 1) === 1 ? 'unit' : 'units'}). ${pack.q2}`,
        intake: localIntake,
        suggestedReplies: pack.q2Chips,
        filledCount: localFilled,
        assessmentComplete: false,
        blueprint: fallbackBlueprint,
        modelUsed: 'built-in-assessor',
      }
    }
    return {
      reply: `Understood. Last quick check: ${pack.q3}`,
      intake: localIntake,
      suggestedReplies: pack.q3Chips,
      filledCount: localFilled,
      assessmentComplete: false,
      blueprint: fallbackBlueprint,
      modelUsed: 'built-in-assessor',
    }
  }

  if (config.provider === 'builtin') {
    return buildLocalReply()
  }

  try {
    const res = await fetch('/api/risk-agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: config.provider,
        apiKey: config.apiKey,
        model: config.model,
        product: {
          id: product.id,
          name: product.name,
          line: product.line,
          tag: product.tag,
          feeLakhPerUnit: product.fee,
          coverLimitLakhPerUnit: product.limit,
          deductibleLakhPerUnit: product.ded,
          retainedCapLakhPerUnit: product.ret,
          riskCoverFeeShare: product.gs,
          assumedLossReductionPct: Math.round(product.red * 100),
          baselineExpectedLossLakh: product.baseline,
          settlementKind: product.kind,
          controlLabel: product.controlLabel,
          controls: product.controls,
          triggerSummary: product.triggerSummary,
          carrierStructure: product.carrierStructure,
          settlementSla: product.settlementSla,
          note: product.note,
        },
        intake: localIntake,
        forceComplete: localDone,
        history: history.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        userInput: forceComplete
          ? 'Please finalize the customer risk definition and coverage blueprint now using the current intake.'
          : userInput,
      }),
    })

    if (!res.ok) throw new Error(`HTTP ${res.status}`)

    const data = (await res.json()) as {
      reply?: string
      extractedIntake?: Partial<CustomerRiskIntake>
      suggestedReplies?: string[]
      assessmentComplete?: boolean
      blueprint?: Partial<CustomerRiskBlueprint>
      modelUsed?: string
    }

    const mergedIntake: CustomerRiskIntake = {
      customerName: data.extractedIntake?.customerName || localIntake.customerName,
      units:
        typeof data.extractedIntake?.units === 'number' && data.extractedIntake.units >= 1
          ? Math.min(500, Math.round(data.extractedIntake.units))
          : localIntake.units,
      exposureSummary: data.extractedIntake?.exposureSummary || localIntake.exposureSummary,
      currentSafeguards: data.extractedIntake?.currentSafeguards || localIntake.currentSafeguards,
    }

    const mergedCount = countFilledIntake(mergedIntake)
    const isComplete = Boolean(localDone || data.assessmentComplete || mergedCount >= 3)
    const grounded = buildGroundedBlueprint(product, mergedIntake)

    const finalBlueprint: CustomerRiskBlueprint = {
      riskTier:
        data.blueprint?.riskTier === 'High' ||
        data.blueprint?.riskTier === 'Elevated' ||
        data.blueprint?.riskTier === 'Moderate'
          ? data.blueprint.riskTier
          : grounded.riskTier,
      riskDefinition: data.blueprint?.riskDefinition?.trim() || grounded.riskDefinition,
      preventionActions:
        Array.isArray(data.blueprint?.preventionActions) && data.blueprint.preventionActions.length >= 2
          ? data.blueprint.preventionActions.slice(0, 4)
          : grounded.preventionActions,
      coveragePlan: data.blueprint?.coveragePlan?.trim() || grounded.coveragePlan,
      businessModelSummary: data.blueprint?.businessModelSummary?.trim() || grounded.businessModelSummary,
    }

    const fallbackLocal = buildLocalReply()

    return {
      reply: data.reply?.trim() || fallbackLocal.reply,
      intake: mergedIntake,
      suggestedReplies:
        Array.isArray(data.suggestedReplies) && data.suggestedReplies.length > 0
          ? data.suggestedReplies.slice(0, 4)
          : fallbackLocal.suggestedReplies,
      filledCount: isComplete ? 3 : mergedCount,
      assessmentComplete: isComplete,
      blueprint: finalBlueprint,
      modelUsed: data.modelUsed || config.model,
    }
  } catch {
    return buildLocalReply()
  }
}
