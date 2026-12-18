/* Friendly, Concise Insurance Advisory Agent Engine (ported from sumswar + upgraded
   with live context for recently uploaded / registered products from CoverNova's local SQL DB).
   - Every response is warm, friendly, and capped at 1–3 short plain-English sentences
   - Relates and recommends recently uploaded products alongside the 4 flagship plans
   - Uses server-side Vertex AI credentials (/api/agent) with instant offline fallback
*/

import {
  POLICY_CATALOG,
  computeRecommendation,
  type AgeBracket,
  type BuyerMotiveProfile,
  type PolicyProductSpec,
} from '@/data/insurance-advisor'

export type AdvisorMode = 'live' | 'offline'

export interface AgentToolTrace {
  tool: string
  detail: string
}

export interface AgentMessage {
  id: string
  role: 'assistant' | 'user'
  content: string
  timestamp: string
  traces?: AgentToolTrace[]
  citations?: string[]
}

export interface AgentTurnResponse {
  reply: string
  updatedProfile: BuyerMotiveProfile
  traces: AgentToolTrace[]
  citations: string[]
  suggestedReplies: string[]
  readyToRecommend: boolean
  shouldFinalize: boolean
  switchedProductId?: string
}

/* ---------- Crisp 1-to-2 Sentence Knowledge Base (Offline Fallback) ---------- */

interface CrispTopic {
  id: string
  title: string
  patterns: RegExp[]
  answer: string
}

const CRISP_TOPICS: CrispTopic[] = [
  {
    id: 'greeting',
    title: 'Welcome',
    patterns: [/^(hi|hello|hey|good morning|good afternoon|namaste)\b/i, /\b(who are you|how does this work)\b/i],
    answer:
      'Hi there! I help you find and customize the best insurance plan in plain English—including any newly uploaded products—with zero IDs or medical forms needed right now.',
  },
  {
    id: 'why-insurance',
    title: 'Insurance Basics',
    patterns: [/\b(why .* insurance|what is life insurance|new to insurance|know nothing)\b/i],
    answer:
      'Insurance does two simple jobs: **Pure Protection** gives your family a large payout if you are not around, while **Guaranteed Savings & Pension** builds fixed, market-safe money or lifetime income.',
  },
  {
    id: 'how-much-cover',
    title: 'Cover Rule of Thumb',
    patterns: [/\b(how much (cover|insurance|amount)|right cover|enough cover)\b/i],
    answer:
      'A simple rule of thumb is **10–15× your yearly income** plus any active home or personal loan.',
  },
  {
    id: 'vs-fd-mf',
    title: 'Insurance vs FD / Mutual Funds',
    patterns: [/\b(mutual fund|sip|stock|fd|fixed deposit|ppf|gold|why not invest)\b/i],
    answer:
      'FDs and Mutual Funds only pay what you saved so far (and carry tax or market swings), whereas insurance protects your family for the **full target amount from Day 1** with tax-free family payouts.',
  },
  {
    id: 'tax',
    title: 'Tax Rules',
    patterns: [/\b(tax|80c|10\(10d\)|gst|tax free)\b/i],
    answer:
      'Payments generally qualify under **Section 80C**, and family claim payouts are **100% tax-free** under **Section 10(10D)**.',
  },
  {
    id: 'protection-vs-savings',
    title: 'Protection vs Savings',
    patterns: [/\b(protection vs saving|term vs saving|difference between|which type)\b/i],
    answer:
      '**Pure Protection** gives maximum family cover at low cost (₹0 back if you outlive it); **Guaranteed Savings & Pension** pays back a locked-in lump sum, periodic payouts, or lifetime annuity.',
  },
  {
    id: 'missed-payment',
    title: 'Missed Payments',
    patterns: [/\b(stop paying|miss|can't pay|cannot pay|lose job|lapse|grace|paid-up|paid up)\b/i],
    answer:
      'You get a **15–30 day grace period**; in savings plans, after 2–3 years your money is never lost—benefits simply stay active in proportion to what you paid.',
  },
  {
    id: 'loan-exit',
    title: 'Loans & Early Exit',
    patterns: [/\b(borrow|policy loan|emergency cash|liquidity|withdraw|surrender|early exit|lock-in)\b/i],
    answer:
      "**LIC's Bima Jyoti** lets you borrow up to **90% cash after 2 years**, and Single/Limited-pay protection plans refund unused cover if you exit early.",
  },
  {
    id: 'exclusions-claims',
    title: 'Exclusions & Claims',
    patterns: [/\b(exclusion|not covered|reject|suicide|claim|section 45|ombudsman|irdai)\b/i],
    answer:
      'All natural and accidental causes are covered (only first-year suicide is excluded, which still refunds 80%), and under **Section 45**, no policy can be questioned on any ground after 3 years.',
  },
  {
    id: 'free-look',
    title: 'Free-Look Return',
    patterns: [/\b(free look|return|cancel|change my mind|refund)\b/i],
    answer:
      'Every plan includes a **15 to 30-day Free-Look return window** to cancel for a refund if you are not satisfied.',
  },
  {
    id: 'no-proofs',
    title: 'Zero Proofs Now',
    patterns: [/\b(medical|test|kyc|proof|document|evidence|id|aadhaar|smoker|price|quote)\b/i],
    answer:
      'No IDs, income slips, or medical tests are needed now—those only apply in the next step when calculating your exact rupee quote.',
  },
]

/* ---------- Natural-Language Multi-Slot Extractor ---------- */

export function extractProfileFromText(
  input: string,
  current: BuyerMotiveProfile,
): { extracted: Partial<BuyerMotiveProfile>; fieldsCaptured: string[] } {
  const q = input.toLowerCase()
  const extracted: Partial<BuyerMotiveProfile> = {}
  const fieldsCaptured: string[] = []

  const bracketMatch = q.match(/\b(18-30|31-45|46-50|51\+)\b/)
  if (bracketMatch) {
    extracted.ageBracket = bracketMatch[1] as AgeBracket
    fieldsCaptured.push(extracted.ageBracket)
  } else {
    const selfAgeMatch =
      q.match(/\b(?:i am|i'm|im|my age is|aged?)\s*(\d{2})\b/) ||
      (!/\b(child|kid|son|daughter|baby)\b/.test(q) ? q.match(/\b(\d{2})\s*(?:years?\s*old|yrs?\s*old|yo)\b/) : null)
    if (selfAgeMatch) {
      const n = parseInt(selfAgeMatch[1], 10)
      if (n >= 18 && n <= 30) extracted.ageBracket = '18-30'
      else if (n >= 31 && n <= 45) extracted.ageBracket = '31-45'
      else if (n >= 46 && n <= 50) extracted.ageBracket = '46-50'
      else if (n >= 51 && n <= 85) extracted.ageBracket = '51+'
      if (extracted.ageBracket) fieldsCaptured.push(extracted.ageBracket)
    }
  }

  if (/\b(retire|retirement|pension|annuity|lifetime income|after retirement|senior)\b/.test(q)) {
    extracted.category = 'savings'
    extracted.whoFor = 'self-milestone'
    extracted.payoutPreference = 'monthly-income'
    extracted.paymentPreference = 'single-pay'
    fieldsCaptured.push('retirement-pension')
  } else if (/\b(home loan|housing loan|mortgage|emi|clear debt|pay off loan)\b/.test(q)) {
    extracted.category = 'protection'
    extracted.whoFor = 'loan-shield'
    extracted.protectionScale = 'loan-linked'
    fieldsCaptured.push('loan-shield')
  } else if (
    /\b(child'?s?|kid|son|daughter|baby|college|university|tuition|school)\b/.test(q) &&
    !/\bcan i\b/.test(q)
  ) {
    extracted.category = 'savings'
    extracted.whoFor = 'child-future'
    fieldsCaptured.push('child-goal')
  } else if (
    /\b(guaranteed|maturity|money back|wealth|save|saving|savings|future goal)\b/.test(q) &&
    !/\bno maturity|pure protection\b/.test(q)
  ) {
    extracted.category = 'savings'
    if (!current.whoFor && !extracted.whoFor) extracted.whoFor = 'self-milestone'
    fieldsCaptured.push('savings')
  } else if (
    /\b(protect|protection|term|safety net|family safe|replace income|if i die|if something happens|health|hospital)\b/.test(q)
  ) {
    extracted.category = 'protection'
    if (!current.whoFor && !extracted.whoFor) extracted.whoFor = 'spouse-kids'
    fieldsCaptured.push('protection')
  }

  const crMatch = q.match(/(\d+(?:\.\d+)?)\s*(?:cr|crore)/)
  const lakhMatch = q.match(/(\d+)\s*(?:lakh|lac|\bl\b)/)
  if (crMatch || /\b(high cover|25l|50l|full income|large cover)\b/.test(q)) {
    extracted.protectionScale = 'high-replacement'
    fieldsCaptured.push('25L+ cover')
  } else if (lakhMatch) {
    const l = parseInt(lakhMatch[1], 10)
    extracted.protectionScale = l >= 25 ? 'high-replacement' : 'budget-essential'
    fieldsCaptured.push(`${l}L cover`)
  } else if (/\b(budget|affordable|low cost|starter|5l|under 24)\b/.test(q)) {
    extracted.protectionScale = 'budget-essential'
    fieldsCaptured.push('budget cover')
  }

  if (/\b(50:50|50-50|half upfront)\b/.test(q)) {
    extracted.payoutPreference = 'split-50-50'
    fieldsCaptured.push('50:50 payout')
  } else if (/\b(5 year|five year|5 annual|yearly stream)\b/.test(q)) {
    extracted.payoutPreference = 'five-year-stream'
    fieldsCaptured.push('5-yr payouts')
  } else if (/\b(monthly|salary|paycheck|instalment|regular income|pension|annuity)\b/.test(q)) {
    extracted.payoutPreference = 'monthly-income'
    fieldsCaptured.push('monthly income')
  } else if (/\b(lump sum|all at once|one big)\b/.test(q)) {
    extracted.payoutPreference = 'lump-sum'
    fieldsCaptured.push('lump sum')
  }

  if (/\b(single pay|one time|pay once|lump sum investment)\b/.test(q)) extracted.paymentPreference = 'single-pay'
  else if (/\b(limited pay|finish early|10-15)\b/.test(q)) extracted.paymentPreference = 'limited-pay'
  else if (/\b(regular pay|pay throughout)\b/.test(q)) extracted.paymentPreference = 'regular-pay'

  return { extracted, fieldsCaptured }
}

/* ---------- Fast 3-Step Readiness Check ---------- */

export function evaluateMotiveReadiness(
  p: BuyerMotiveProfile,
  extraSpecs: PolicyProductSpec[] = [],
): {
  filledCount: number
  totalNeeded: number
  isReady: boolean
  nextQuestion: string
  suggestedReplies: string[]
} {
  const hasGoal = Boolean(p.category && p.category !== 'unsure')
  const hasAge = Boolean(p.ageBracket)
  const hasPref = Boolean(
    p.protectionScale || p.payoutPreference || p.whoFor === 'loan-shield' || p.whoFor === 'child-future',
  )

  const filledCount = [hasGoal, hasAge, hasPref].filter(Boolean).length

  if (!hasGoal) {
    return {
      filledCount,
      totalNeeded: 3,
      isReady: false,
      nextQuestion: 'Are you looking mainly for **family protection**, **guaranteed savings**, or **retirement income**?',
      suggestedReplies: ['Protect my family', 'Guaranteed savings', 'Retirement income', 'Cover a home loan'],
    }
  }

  if (!hasAge) {
    return {
      filledCount,
      totalNeeded: 3,
      isReady: false,
      nextQuestion: 'Which **age group** are you in? *(Just a rough range so I can check plan eligibility.)*',
      suggestedReplies: ['18–30 yrs', '31–45 yrs', '46–50 yrs', '51+ yrs'],
    }
  }

  if (!hasPref) {
    if (p.category === 'protection') {
      return {
        filledCount,
        totalNeeded: 3,
        isReady: false,
        nextQuestion: 'What cover size fits you best—**budget starter (₹5L–₹24L)**, **full cover (₹25L+)**, or **home loan cover**?',
        suggestedReplies: ['Budget starter (₹5L–₹24L)', 'Full cover (₹25L+)', 'Home loan cover'],
      }
    }
    return {
      filledCount,
      totalNeeded: 3,
      isReady: false,
      nextQuestion: 'How would you like payouts—**one guaranteed lump sum**, **5 yearly payouts**, or **regular pension income**?',
      suggestedReplies: ['One big lump sum', '5 yearly payouts', 'Regular pension income'],
    }
  }

  const rec = computeRecommendation(p, extraSpecs)
  return {
    filledCount: 3,
    totalNeeded: 3,
    isReady: true,
    nextQuestion: `**${rec.primary.name}** is your top match (${rec.matchScore}%). Feel free to tweak options below or tap **Finalize Plan**.`,
    suggestedReplies: ['Finalize this plan', `Compare with ${rec.runnerUp.name}`, 'Any exclusions?', 'Tax benefits?'],
  }
}

/* ---------- Built-In Crisp Turn Processor (Offline Fallback) ---------- */

function findMentionedProduct(lower: string, allSpecs: PolicyProductSpec[]): PolicyProductSpec | undefined {
  for (const spec of allSpecs) {
    const nameTokens = spec.name
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !['life', 'plan', 'insurance', 'india', 'aviva'].includes(w))
    if (spec.uin && lower.includes(spec.uin.toLowerCase())) return spec
    if (nameTokens.length >= 2 && nameTokens.filter((t) => lower.includes(t)).length >= 2) return spec
    if (nameTokens.length === 1 && lower.includes(nameTokens[0])) return spec
  }
  return undefined
}

export function runBuiltInAgentTurn(
  userInput: string,
  currentProfile: BuyerMotiveProfile,
  alreadyRecommended: boolean,
  extraSpecs: PolicyProductSpec[] = [],
): AgentTurnResponse {
  const q = userInput.trim()
  const lower = q.toLowerCase()
  const allSpecs: PolicyProductSpec[] = [...Object.values(POLICY_CATALOG), ...extraSpecs]
  const catalogById: Record<string, PolicyProductSpec> = Object.fromEntries(allSpecs.map((s) => [s.id, s]))

  const { extracted, fieldsCaptured } = extractProfileFromText(q, currentProfile)
  const updatedProfile: BuyerMotiveProfile = { ...currentProfile, ...extracted }

  let switchedProductId: string | undefined
  const mentioned = findMentionedProduct(lower, allSpecs)
  if (mentioned && /\b(switch|compare|select|show|about|tell me|details|newly uploaded|recent|uploaded)\b/i.test(lower)) {
    switchedProductId = mentioned.id
  } else if (/\b(recent|newly uploaded|uploaded|new product|new plan|latest plan)\b/i.test(lower) && extraSpecs.length > 0) {
    switchedProductId = extraSpecs[0].id
  }

  const explicitRecommend = /\b(recommend|show my plan|best plan|which plan)\b/i.test(lower)
  const shouldFinalize = /\b(finalize|lock in|confirm this plan)\b/i.test(lower)

  const readiness = evaluateMotiveReadiness(updatedProfile, extraSpecs)
  const readyToRecommend = Boolean(switchedProductId || shouldFinalize || explicitRecommend || readiness.isReady || alreadyRecommended)
  const rec = computeRecommendation(updatedProfile, extraSpecs)

  if (shouldFinalize) {
    const chosenName = (switchedProductId && catalogById[switchedProductId]?.name) || rec.primary.name
    return {
      reply: `All set—**${chosenName}** is finalized! Your summary and quote checklist are ready below.`,
      updatedProfile,
      traces: [],
      citations: [],
      suggestedReplies: ['What happens at quote stage?', '30-day return rule?'],
      readyToRecommend: true,
      shouldFinalize: true,
      switchedProductId,
    }
  }

  if (switchedProductId && catalogById[switchedProductId]) {
    const chosen = catalogById[switchedProductId]
    return {
      reply: `Here’s **${chosen.name}** (*${chosen.insurer}*, UIN ${chosen.uin})—${chosen.oneLinePlain} You can review or customize it right below.`,
      updatedProfile,
      traces: [],
      citations: [],
      suggestedReplies: ['Finalize this plan', `Compare with ${rec.primary.id === chosen.id ? rec.runnerUp.name : rec.primary.name}`, 'Any exclusions?'],
      readyToRecommend: true,
      shouldFinalize: false,
      switchedProductId,
    }
  }

  if (/\b(all \d+|four plans|what plans|compare all|list of plans|available plans)\b/i.test(lower)) {
    const names = allSpecs.map((s) => `**${s.name}** (${s.plainCategory})`).join(', ')
    return {
      reply: `We currently have ${allSpecs.length} plans available: ${names}. Tell me your goal and age group and I’ll match the best fit!`,
      updatedProfile,
      traces: [],
      citations: [],
      suggestedReplies: readiness.suggestedReplies,
      readyToRecommend: alreadyRecommended,
      shouldFinalize: false,
    }
  }

  if (/\b(compare with|why .* over|runner-up)\b/i.test(lower)) {
    return {
      reply: `**${rec.primary.name}** fits best because: ${rec.whyItFits[0]} ${rec.runnerUpContrast}`,
      updatedProfile,
      traces: [],
      citations: [],
      suggestedReplies: readiness.suggestedReplies,
      readyToRecommend: true,
      shouldFinalize: false,
      switchedProductId,
    }
  }

  const topic = CRISP_TOPICS.find((t) => t.patterns.some((rx) => rx.test(q)))
  const parts: string[] = []

  if (topic) {
    parts.push(topic.answer)
  } else if (fieldsCaptured.length > 0 && !readiness.isReady) {
    parts.push('Got it, thanks!')
  }

  if (explicitRecommend || (readiness.isReady && !alreadyRecommended)) {
    parts.push(
      `I recommend **${rec.primary.name}** (${rec.matchScore}% match)—${rec.whyItFits[0]} Review or tweak your setup below.`,
    )
  } else if (!readiness.isReady) {
    parts.push(readiness.nextQuestion)
  } else if (parts.length === 0) {
    parts.push(readiness.nextQuestion)
  }

  return {
    reply: parts.join(' '),
    updatedProfile,
    traces: [],
    citations: [],
    suggestedReplies: readiness.suggestedReplies,
    readyToRecommend,
    shouldFinalize: false,
    switchedProductId,
  }
}

/* ---------- Live Server Advisor Connector (/api/agent) ---------- */

export async function runFormalAgentTurn(
  userInput: string,
  history: AgentMessage[],
  currentProfile: BuyerMotiveProfile,
  alreadyRecommended: boolean,
  mode: AdvisorMode,
  extraSpecs: PolicyProductSpec[] = [],
): Promise<AgentTurnResponse> {
  const localResult = runBuiltInAgentTurn(userInput, currentProfile, alreadyRecommended, extraSpecs)

  if (mode === 'offline') {
    return localResult
  }

  const allIds = new Set([...Object.keys(POLICY_CATALOG), ...extraSpecs.map((s) => s.id)])

  try {
    const res = await fetch('/api/agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userInput,
        history: history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        currentProfile: localResult.updatedProfile,
        alreadyRecommended,
        extraProducts: extraSpecs.map((s) => ({
          id: s.id,
          name: s.name,
          insurer: s.insurer,
          uin: s.uin,
          category: s.category,
          plainCategory: s.plainCategory,
          tagline: s.tagline,
          oneLinePlain: s.oneLinePlain,
          entryAgeSummary: s.entryAgeSummary,
          coverRangeSummary: s.coverRangeSummary,
          whatYouGetIfOutlive: s.whatYouGetIfOutlive,
          whatFamilyGets: s.whatFamilyGets,
          bestForBullets: s.bestForBullets,
        })),
      }),
    })

    if (!res.ok) throw new Error(`HTTP ${res.status}`)

    const data = (await res.json()) as {
      reply?: string
      extractedProfile?: Partial<BuyerMotiveProfile>
      recommendedProductId?: string
      suggestedReplies?: string[]
      readyToRecommend?: boolean
      shouldFinalize?: boolean
    }

    const mergedProfile: BuyerMotiveProfile = {
      ...localResult.updatedProfile,
      ...(data.extractedProfile ?? {}),
      selectedBoosters:
        data.extractedProfile?.selectedBoosters ?? localResult.updatedProfile.selectedBoosters ?? [],
    }
    const readiness = evaluateMotiveReadiness(mergedProfile, extraSpecs)
    const llmSwitchedId =
      typeof data.recommendedProductId === 'string' && allIds.has(data.recommendedProductId)
        ? data.recommendedProductId
        : localResult.switchedProductId

    return {
      reply: data.reply || localResult.reply,
      updatedProfile: mergedProfile,
      traces: [],
      citations: [],
      suggestedReplies: data.suggestedReplies?.slice(0, 4).length
        ? data.suggestedReplies.slice(0, 4)
        : readiness.suggestedReplies,
      readyToRecommend: Boolean(data.readyToRecommend || llmSwitchedId || readiness.isReady || localResult.readyToRecommend),
      shouldFinalize: Boolean(data.shouldFinalize || localResult.shouldFinalize),
      switchedProductId: llmSwitchedId,
    }
  } catch {
    return localResult
  }
}
