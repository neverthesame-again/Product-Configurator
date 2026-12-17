import * as React from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  CircleCheck,
  Compass,
  Info,
  MessageCircleQuestion,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react'
import {
  JARGON_DICTIONARY,
  POLICY_CATALOG,
  answerFreeTextQuery,
  computeRecommendation,
  type AgeBracket,
  type BuyerMotiveProfile,
  type FlexibilityPriority,
  type JargonEntry,
  type MotiveCategory,
  type PaymentPreference,
  type PayoutPreference,
  type PolicyProductSpec,
  type ProtectionScale,
  type WhoFor,
} from '@/data/insurance-advisor'
import { cn, uid } from '@/lib/utils'
import { generateWithVertexLlm } from '@/api/llmClient'
import { Button } from '@/components/ui/button'
import { CoverNovaLogo } from '@/components/Visual3D'

interface QuickChoice {
  id: string
  title: string
  subtitle: string
  badge?: string
  onPick: () => void
}

interface ChatTurn {
  id: string
  sender: 'agent' | 'user'
  text: string
  hint?: string
}

type Stage =
  | 'motive'
  | 'diagnostic'
  | 'who-and-age'
  | 'scale-or-goal'
  | 'payout-style'
  | 'flexibility'
  | 'payment-style'
  | 'recommendation'
  | 'finalized'

interface Snapshot {
  stage: Stage
  profile: BuyerMotiveProfile
  turns: ChatTurn[]
}

const STAGE_PROGRESS: Record<Stage, { step: number; label: string }> = {
  motive: { step: 1, label: 'Step 1 of 5 · Goal' },
  diagnostic: { step: 1, label: 'Step 1 of 5 · Quick Check' },
  'who-and-age': { step: 2, label: 'Step 2 of 5 · Who & Age' },
  'scale-or-goal': { step: 3, label: 'Step 3 of 5 · Cover Style' },
  'payout-style': { step: 3, label: 'Step 3 of 5 · Payout Style' },
  flexibility: { step: 4, label: 'Step 4 of 5 · Flexibility' },
  'payment-style': { step: 5, label: 'Step 5 of 5 · Payment Comfort' },
  recommendation: { step: 5, label: 'Matched · Customize Plan' },
  finalized: { step: 5, label: 'Complete · Plan Finalized' },
}

const PRODUCT_SIMULATOR_ROUTE: Record<PolicyProductSpec['id'], string> = {
  'aviva-shield-premium': '/plans/aviva-life-shield-premium',
  'lic-bima-jyoti': '/plans/lic-bima-jyoti',
  'pos-aviva-dhan-suraksha': '/plans/pos-aviva-dhan-suraksha',
  'lic-jeevan-raksha': '/explore',
}

type JargonFilter = 'all' | 'plans' | 'payouts' | 'payments' | 'safety'

function classifyJargon(j: JargonEntry): JargonFilter {
  const s = `${j.term} ${j.plainTitle}`.toLowerCase()
  if (/term|non-linked|participating|pos/.test(s)) return 'plans'
  if (/sum assured|guaranteed|maturity|settlement|payout|instalment/.test(s)) return 'payouts'
  if (/premium|paid-up|grace|revival|surrender|loan/.test(s)) return 'payments'
  return 'safety'
}

const INITIAL_TURNS: ChatTurn[] = [
  {
    id: 'welcome-1',
    sender: 'agent',
    text: "Hi! I'm **Nova**, your jargon-free insurance guide. No IDs, salary slips, or medical forms needed here—just 5 quick taps to find your best LIC or Aviva plan.",
  },
  {
    id: 'welcome-2',
    sender: 'agent',
    text: 'To start: **what brings you here today?** Pick an option below, or type in your own words.',
  },
]

export default function InsuranceAdvisor() {
  const [profile, setProfile] = React.useState<BuyerMotiveProfile>({ selectedBoosters: [] })
  const [stage, setStage] = React.useState<Stage>('motive')
  const [turns, setTurns] = React.useState<ChatTurn[]>(INITIAL_TURNS)
  const [history, setHistory] = React.useState<Snapshot[]>([])
  const [isTyping, setIsTyping] = React.useState(false)
  const [freeText, setFreeText] = React.useState('')

  // Right companion panel state
  const [sideTab, setSideTab] = React.useState<'blueprint' | 'jargon'>('blueprint')
  const [showAllPlans, setShowAllPlans] = React.useState(false)
  const [jargonSearch, setJargonSearch] = React.useState('')
  const [jargonCat, setJargonCat] = React.useState<JargonFilter>('all')
  const [expandedTerm, setExpandedTerm] = React.useState<string>(JARGON_DICTIONARY[0]?.term ?? '')

  // Recommendation customization state
  const rec = React.useMemo(() => computeRecommendation(profile), [profile])
  const [selectedProductId, setSelectedProductId] = React.useState<PolicyProductSpec['id']>(rec.primary.id)
  const [chosenPayout, setChosenPayout] = React.useState<string>(rec.recommendedPayoutId)
  const [chosenShape, setChosenShape] = React.useState<string>(rec.recommendedCoverShapeId)
  const [chosenPayment, setChosenPayment] = React.useState<string>(rec.recommendedPaymentId)
  const [chosenHorizon, setChosenHorizon] = React.useState<string>(rec.recommendedHorizon)
  const [chosenBoosters, setChosenBoosters] = React.useState<string[]>(rec.recommendedBoosters)

  React.useEffect(() => {
    setSelectedProductId(rec.primary.id)
    setChosenPayout(rec.recommendedPayoutId)
    setChosenShape(rec.recommendedCoverShapeId)
    setChosenPayment(rec.recommendedPaymentId)
    setChosenHorizon(rec.recommendedHorizon)
    setChosenBoosters(rec.recommendedBoosters)
  }, [rec])

  const activeProduct = POLICY_CATALOG[selectedProductId]
  const typingTimerRef = React.useRef<number | null>(null)
  const scrollEndRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [turns, stage, isTyping])

  React.useEffect(() => {
    return () => {
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current)
    }
  }, [])

  const switchProduct = (id: PolicyProductSpec['id']) => {
    const p = POLICY_CATALOG[id]
    setSelectedProductId(id)
    setChosenPayout(p.payoutOptions[0]?.id ?? '')
    setChosenShape(p.coverShapes[0]?.id ?? '')
    setChosenPayment(p.paymentOptions[0]?.id ?? '')
    setChosenHorizon(p.horizonOptions[0] ?? '20 Years')
    setChosenBoosters(p.boosters[0] ? [p.boosters[0].id] : [])
  }

  /** Pushes user turn immediately, animates a realistic short typing beat, then delivers Nova's reply. */
  const sendTurn = (
    userText: string,
    agentText: string,
    options?: { hint?: string; nextStage?: Stage; nextProfile?: BuyerMotiveProfile; saveUndo?: boolean },
  ) => {
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current)
    if (options?.saveUndo !== false) {
      setHistory((h) => [...h.slice(-8), { stage, profile, turns }])
    }
    const userTurn: ChatTurn = { id: uid('u'), sender: 'user', text: userText }
    setTurns((prev) => [...prev, userTurn])
    if (options?.nextProfile) setProfile(options.nextProfile)
    setIsTyping(true)

    typingTimerRef.current = window.setTimeout(() => {
      setIsTyping(false)
      setTurns((prev) => [...prev, { id: uid('a'), sender: 'agent', text: agentText, hint: options?.hint }])
      if (options?.nextStage) setStage(options.nextStage)
    }, 320)
  }

  const handleUndo = () => {
    if (history.length === 0) return
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current)
    setIsTyping(false)
    const prev = history[history.length - 1]
    setHistory((h) => h.slice(0, -1))
    setStage(prev.stage)
    setProfile(prev.profile)
    setTurns(prev.turns)
  }

  const resetJourney = () => {
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current)
    setIsTyping(false)
    setHistory([])
    setProfile({ selectedBoosters: [] })
    setStage('motive')
    setTurns([
      {
        id: uid('w1'),
        sender: 'agent',
        text: "Fresh start! Let's find your ideal plan in 5 easy taps—plain English, zero paperwork.",
      },
      {
        id: uid('w2'),
        sender: 'agent',
        text: 'What is the main reason you are exploring insurance today?',
      },
    ])
  }

  // Stage transition handlers
  const handlePickMotive = (cat: MotiveCategory, label: string) => {
    const nextProfile: BuyerMotiveProfile = { ...profile, category: cat }
    if (cat === 'unsure') {
      sendTurn(
        label,
        'Totally fine—most buyers start here! One quick question: **if you outlive the next 20 years healthy, are you okay getting ₹0 back in exchange for a much larger, cheaper family shield—or do you want guaranteed money paid back to you?**',
        { hint: 'Think: "Low-cost seatbelt" vs "Guaranteed savings + family shield".', nextStage: 'diagnostic', nextProfile },
      )
    } else {
      sendTurn(
        label,
        cat === 'protection'
          ? 'Great clarity—a **Pure Family Safety Net** puts every rupee toward maximum family cover. **Who are you protecting, and roughly which age group are you in?**'
          : 'Great choice—**Guaranteed Savings + Cover** builds 100% market-safe money for your goal while protecting your family. **Who is this goal for, and which age group are you in?**',
        { nextStage: 'who-and-age', nextProfile },
      )
    }
  }

  const handleDiagnosticChoice = (resolved: 'protection' | 'savings', label: string) => {
    const nextProfile: BuyerMotiveProfile = { ...profile, category: resolved }
    sendTurn(
      label,
      resolved === 'protection'
        ? 'Crystal clear: a **Pure Family Safety Net** fits best so you never overpay for features you don’t need. **Who are you protecting, and which age group are you in?**'
        : 'Got it! **Guaranteed Savings + Protection** ensures your money comes back safely with zero market risk. **Who is this goal for, and which age group are you in?**',
      { nextStage: 'who-and-age', nextProfile },
    )
  }

  const handleWhoAndAge = (who: WhoFor, age: AgeBracket, label: string) => {
    const nextProfile: BuyerMotiveProfile = { ...profile, whoFor: who, ageBracket: age }
    const isSavings = profile.category === 'savings' || who === 'child-future' || who === 'self-milestone'
    sendTurn(
      label,
      !isSavings
        ? 'Got it! Now, **what kind of financial cushion would help you sleep peacefully at night?**'
        : 'Wonderful. When your goal date arrives, **how would you love that guaranteed money delivered?**',
      {
        hint:
          !isSavings && (age === '46-50' || age === '51+')
            ? 'We automatically filter out plans that cap entry age at 45.'
            : isSavings && who === 'child-future'
              ? "Tip: We'll also check Parent Payment Waiver so your child's goal stays 100% funded."
              : undefined,
        nextStage: 'scale-or-goal',
        nextProfile,
      },
    )
  }

  const handleProtectionScale = (scale: ProtectionScale, label: string) => {
    sendTurn(
      label,
      'Makes complete sense. If your family ever needed to claim, **how should the money reach them?**',
      {
        hint: 'Clearing loans favors Lump Sum; running household bills smoothly favors Monthly Income or 50:50.',
        nextStage: 'payout-style',
        nextProfile: { ...profile, protectionScale: scale },
      },
    )
  }

  const handleSavingsPayout = (pref: PayoutPreference, label: string) => {
    sendTurn(
      label,
      'Almost there! Which **peace-of-mind feature** matters most to you?',
      { nextStage: 'flexibility', nextProfile: { ...profile, payoutPreference: pref } },
    )
  }

  const handleProtectionPayout = (pref: PayoutPreference, label: string) => {
    sendTurn(
      label,
      'Smart choice. Over the next 15–25 years, **how should your cover amount behave?**',
      { nextStage: 'flexibility', nextProfile: { ...profile, payoutPreference: pref } },
    )
  }

  const handleFlexibility = (flex: FlexibilityPriority, label: string) => {
    sendTurn(
      label,
      'Last quick tap before I match your plan: **how would you prefer to pay into it?**',
      { nextStage: 'payment-style', nextProfile: { ...profile, flexibilityPriority: flex } },
    )
  }

  const handlePayment = (pay: PaymentPreference, label: string) => {
    const nextProfile: BuyerMotiveProfile = { ...profile, paymentPreference: pay }
    const computed = computeRecommendation(nextProfile)
    sendTurn(
      label,
      `Done! Your top match (**${computed.matchScore}% fit**) is **${computed.primary.name}** by *${computed.primary.insurer}*. Tweak any pill below and tap **Lock In Plan** whenever you're ready!`,
      { nextStage: 'recommendation', nextProfile },
    )
  }

  const askNovaText = async (query: string) => {
    const trimmed = query.trim()
    if (!trimmed || isTyping) return
    const { reply: fallbackReply, detectedUpdates } = answerFreeTextQuery(trimmed, profile)
    const nextProfile = detectedUpdates ? { ...profile, ...detectedUpdates } : undefined
    const nextStage = stage === 'motive' && detectedUpdates?.category ? 'who-and-age' : undefined

    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current)
    setHistory((h) => [...h.slice(-8), { stage, profile, turns }])
    setTurns((prev) => [...prev, { id: uid('u'), sender: 'user', text: trimmed }])
    if (nextProfile) setProfile(nextProfile)
    setIsTyping(true)

    const catalogBrief = Object.values(POLICY_CATALOG).map((p) => ({
      name: p.name,
      insurer: p.insurer,
      uin: p.uin,
      category: p.category,
      tagline: p.tagline,
      summary: p.oneLinePlain,
      ifYouOutlive: p.whatYouGetIfOutlive,
      familyBenefit: p.whatFamilyGets,
    }))

    const llm = await generateWithVertexLlm({
      systemInstruction:
        'You are Nova, CoverNova’s friendly, jargon-free Indian life insurance guide. Answer the user’s question in 2–3 short, plain-English sentences using the CoverNova product catalog (LIC & Aviva plans). Use **bold** sparingly for plan names or key takeaways. Never request Aadhaar/PAN or invent policy features.',
      prompt: JSON.stringify({
        user_question: trimmed,
        buyer_profile: nextProfile ?? profile,
        available_plans: catalogBrief,
      }),
      maxOutputTokens: 240,
      temperature: 0.3,
      timeoutMs: 10000,
    })

    setIsTyping(false)
    setTurns((prev) => [
      ...prev,
      {
        id: uid('a'),
        sender: 'agent',
        text: llm?.text || fallbackReply,
      },
    ])
    if (nextStage) setStage(nextStage)
  }

  const handleFreeTextSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const q = freeText.trim()
    if (!q) return
    setFreeText('')
    void askNovaText(q)
  }

  const renderStageChoices = () => {
    if (isTyping) return null

    if (stage === 'motive') {
      return (
        <ChoiceGrid
          items={[
            {
              id: 'm-protect',
              title: 'Protect my family financially',
              subtitle: 'Maximum safety net to replace income or cover loans',
              badge: 'Protection',
              onPick: () => handlePickMotive('protection', 'Protect my family financially'),
            },
            {
              id: 'm-save',
              title: 'Guaranteed savings + family cover',
              subtitle: '100% market-safe payout for kids, home, or milestones',
              badge: 'Savings',
              onPick: () => handlePickMotive('savings', 'Build guaranteed savings + family cover'),
            },
            {
              id: 'm-unsure',
              title: "I'm new—help me decide",
              subtitle: 'Answer 1 simple question to pick the right direction',
              badge: 'Guided',
              onPick: () => handlePickMotive('unsure', "I'm new to insurance—help me decide"),
            },
          ]}
        />
      )
    }

    if (stage === 'diagnostic') {
      return (
        <ChoiceGrid
          items={[
            {
              id: 'd-prot',
              title: 'Big, affordable family shield (₹0 back if I outlive)',
              subtitle: 'Pure protection like a seatbelt—lowest cost for highest cover',
              badge: 'Pure Safety Net',
              onPick: () => handleDiagnosticChoice('protection', 'Big, affordable family shield (pure protection)'),
            },
            {
              id: 'd-save',
              title: 'Guaranteed money paid back to me at maturity',
              subtitle: 'Disciplined market-safe savings plus life protection',
              badge: 'Money-Back Goal',
              onPick: () => handleDiagnosticChoice('savings', 'Guaranteed money paid back to me at maturity'),
            },
          ]}
        />
      )
    }

    if (stage === 'who-and-age') {
      return <WhoAndAgePicker isSavings={profile.category === 'savings'} onConfirm={handleWhoAndAge} />
    }

    if (stage === 'scale-or-goal') {
      const isSavings =
        profile.category === 'savings' || profile.whoFor === 'child-future' || profile.whoFor === 'self-milestone'
      if (!isSavings) {
        return (
          <ChoiceGrid
            items={[
              {
                id: 'sc-budget',
                title: 'Budget-friendly cushion (₹5L – ₹24L)',
                subtitle: 'Light payments with trusted LIC protection',
                badge: 'Essential',
                onPick: () => handleProtectionScale('budget-essential', 'Budget-friendly cushion (₹5L – ₹24L)'),
              },
              {
                id: 'sc-high',
                title: 'Full income replacement (₹25L – ₹1 Cr+)',
                subtitle: "Covers 10+ years of family expenses & kids' schooling",
                badge: 'High Cover',
                onPick: () => handleProtectionScale('high-replacement', 'Full income replacement (₹25L – ₹1 Cr+)'),
              },
              {
                id: 'sc-loan',
                title: 'Shield my family from a Home Loan',
                subtitle: 'Clears big EMIs so the house stays debt-free',
                badge: 'Loan Shield',
                onPick: () => handleProtectionScale('loan-linked', 'Shield my family from a Home Loan'),
              },
            ]}
          />
        )
      }
      return (
        <ChoiceGrid
          items={[
            {
              id: 'sv-lump',
              title: 'One big Lump Sum at maturity',
              subtitle: 'Ideal for weddings, home purchase, or retirement (+₹50/₹1K yearly)',
              badge: 'Lump Sum',
              onPick: () => handleSavingsPayout('lump-sum', 'One big guaranteed lump sum at maturity'),
            },
            {
              id: 'sv-stream',
              title: '5 steady yearly payouts + final Lump Sum',
              subtitle: 'Great for college tuition years (14.5× AP + Terminal Bonus)',
              badge: '5-Yr Stream',
              onPick: () => handleSavingsPayout('five-year-stream', '5 steady yearly payouts + final lump sum'),
            },
            {
              id: 'sv-monthly',
              title: 'Flexible instalments over 5–15 years',
              subtitle: 'Choose lump sum or spread income closer to maturity',
              badge: 'Flexible',
              onPick: () => handleSavingsPayout('monthly-income', 'Flexible instalments over 5–15 years'),
            },
          ]}
        />
      )
    }

    if (stage === 'payout-style') {
      return (
        <ChoiceGrid
          items={[
            {
              id: 'po-lump',
              title: '100% paid all at once',
              subtitle: 'Clears big liabilities fast (+50% Terminal Illness advance on Aviva)',
              badge: 'Lump Sum',
              onPick: () => handleProtectionPayout('lump-sum', '100% paid all at once'),
            },
            {
              id: 'po-inc',
              title: 'Monthly paycheck for 10 years',
              subtitle: 'Replaces salary smoothly every month (120% total payout)',
              badge: 'Monthly Income',
              onPick: () => handleProtectionPayout('monthly-income', 'Monthly paycheck for 10 years'),
            },
            {
              id: 'po-5050',
              title: 'Half upfront + 10-year monthly income',
              subtitle: '50% immediately for urgent needs + steady monthly cashflow',
              badge: '50:50 Split',
              onPick: () => handleProtectionPayout('split-50-50', 'Half upfront + 10-year monthly income'),
            },
          ]}
        />
      )
    }

    if (stage === 'flexibility') {
      const isSavings =
        profile.category === 'savings' || profile.whoFor === 'child-future' || profile.whoFor === 'self-milestone'
      if (isSavings) {
        return (
          <ChoiceGrid
            items={[
              {
                id: 'fl-loan',
                title: 'Emergency loan access + 125% life cover',
                subtitle: 'Borrow up to 90% of cash value after 2 years without cancelling',
                badge: 'Liquidity',
                onPick: () => handleFlexibility('loan-liquidity', 'Emergency loan access + 125% life cover'),
              },
              {
                id: 'fl-child',
                title: "Parent Waiver to lock my child's goal",
                subtitle: 'Remaining premiums waived if parent passes away',
                badge: 'Child Lock',
                onPick: () => handleFlexibility('child-waiver', "Parent Waiver to lock my child's goal"),
              },
              {
                id: 'fl-pos',
                title: 'Simple POS signup (no medical hurdles)',
                subtitle: 'Fast, straightforward annual plan with guaranteed 5-yr stream',
                badge: 'Simple POS',
                onPick: () => handleFlexibility('zero-hassle-pos', 'Simple POS signup without medical hurdles'),
              },
            ]}
          />
        )
      }
      return (
        <ChoiceGrid
          items={[
            {
              id: 'fl-inf',
              title: 'Grow cover automatically (+10% every 5 yrs)',
              subtitle: 'Rises up to 150% to stay ahead of inflation',
              badge: 'Beat Inflation',
              onPick: () => handleFlexibility('inflation-growth', 'Grow cover automatically to beat inflation'),
            },
            {
              id: 'fl-loan2',
              title: 'Step down along with my Home Loan',
              subtitle: 'Matches shrinking mortgage balance cleanly',
              badge: 'Loan Linked',
              onPick: () => handleFlexibility('simplicity', 'Step down cover with my home loan'),
            },
            {
              id: 'fl-simp',
              title: 'Keep cover fixed, simple & low-cost',
              subtitle: 'Level cover throughout with zero complexity',
              badge: 'Fixed & Simple',
              onPick: () => handleFlexibility('simplicity', 'Keep cover fixed, simple & low-cost'),
            },
          ]}
        />
      )
    }

    if (stage === 'payment-style') {
      return (
        <ChoiceGrid
          items={[
            {
              id: 'py-lim',
              title: 'Finish paying early (10–15 years)',
              subtitle: 'Done during peak earning years + unlocks Early Exit safety',
              badge: 'Popular',
              onPick: () => handlePayment('limited-pay', 'Finish paying early in 10–15 years'),
            },
            {
              id: 'py-reg',
              title: 'Pay smaller amounts throughout',
              subtitle: 'Lowest regular commitment spread across full term',
              badge: 'Lowest Outgo',
              onPick: () => handlePayment('regular-pay', 'Pay smaller amounts steadily throughout'),
            },
            {
              id: 'py-sin',
              title: 'One-time payment & done',
              subtitle: 'Zero renewal dates to track ever again',
              badge: 'Single Pay',
              onPick: () => handlePayment('single-pay', 'One-time payment and done'),
            },
          ]}
        />
      )
    }

    return null
  }

  const filteredJargon = JARGON_DICTIONARY.filter((j) => {
    if (jargonCat !== 'all' && classifyJargon(j) !== jargonCat) return false
    const q = jargonSearch.trim().toLowerCase()
    if (!q) return true
    return (
      j.term.toLowerCase().includes(q) ||
      j.plainTitle.toLowerCase().includes(q) ||
      j.simpleMeaning.toLowerCase().includes(q)
    )
  })

  const selectedPayoutObj = activeProduct.payoutOptions.find((o) => o.id === chosenPayout) ?? activeProduct.payoutOptions[0]
  const selectedShapeObj = activeProduct.coverShapes.find((o) => o.id === chosenShape) ?? activeProduct.coverShapes[0]
  const selectedPayObj = activeProduct.paymentOptions.find((o) => o.id === chosenPayment) ?? activeProduct.paymentOptions[0]
  const progressMeta = STAGE_PROGRESS[stage]
  const hasStarted = Boolean(profile.category || profile.whoFor)

  return (
    <div className="flex flex-col gap-4">
      {/* ---------- Sleek, Minimal Header Strip ---------- */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 px-4 py-3">
        <div className="flex items-center gap-3">
          <CoverNovaLogo size={32} />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-[15px] font-bold text-navy-900">Nova · Personal Plan Advisor</h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                <span className="size-1.5 rounded-full bg-emerald-500" /> Online
              </span>
            </div>
            <p className="text-xs text-slate-500">Jargon-free guidance · Zero documents required</p>
          </div>
        </div>

        {/* Clean Progress Pill + Undo / Reset */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="hidden items-center gap-2.5 sm:flex">
            <span className="text-xs font-medium text-slate-600">{progressMeta.label}</span>
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-600 transition-all duration-300"
                style={{ width: `${(progressMeta.step / 5) * 100}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" disabled={history.length === 0 || isTyping} onClick={handleUndo}>
              <Undo2 className="size-3.5" /> Undo
            </Button>
            <Button variant="ghost" size="sm" onClick={resetJourney}>
              <RotateCcw className="size-3.5" /> Reset
            </Button>
          </div>
        </div>
      </div>

      {/* ---------- Split Full-Height Workspace (Chat 7 cols + Companion 5 cols) ---------- */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        {/* LEFT: Fluid Conversational Chatbot */}
        <section className="glass-panel flex h-[calc(100vh-11.5rem)] min-h-[560px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 xl:col-span-7">
          {/* Scrollable Messages + Active Cards */}
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
            {turns.map((t) => (
              <div
                key={t.id}
                className={cn(
                  'animate-fade-in flex items-end gap-2.5',
                  t.sender === 'user' ? 'justify-end' : 'justify-start',
                )}
              >
                {t.sender === 'agent' && (
                  <div className="mb-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-navy-900 shadow-xs">
                    <Sparkles className="size-3.5 text-sky-300" />
                  </div>
                )}
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl px-4 py-3 text-[13.5px] leading-relaxed shadow-2xs',
                    t.sender === 'user'
                      ? 'rounded-br-sm bg-navy-900 text-white'
                      : 'rounded-bl-sm border border-slate-200/80 bg-white text-slate-800',
                  )}
                >
                  <FormattedText text={t.text} />
                  {t.hint && (
                    <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-sky-50/90 px-3 py-2 text-xs text-sky-900">
                      <Info className="mt-0.5 size-3.5 shrink-0 text-sky-600" />
                      <span>{t.hint}</span>
                    </p>
                  )}
                </div>
              </div>
            ))}

            {/* Animated Typing Indicator */}
            {isTyping && (
              <div className="animate-fade-in flex items-end gap-2.5">
                <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-navy-900">
                  <Sparkles className="size-3.5 text-sky-300" />
                </div>
                <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-4 py-3">
                  <span className="size-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:0ms]" />
                  <span className="size-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:150ms]" />
                  <span className="size-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:300ms]" />
                </div>
              </div>
            )}

            {/* Guided Quick-Reply Cards */}
            {stage !== 'recommendation' && stage !== 'finalized' && !isTyping && (
              <div className="pl-9 pt-1">{renderStageChoices()}</div>
            )}

            {/* Compact, Clean Recommendation Customizer */}
            {stage === 'recommendation' && !isTyping && (
              <div className="animate-slide-up ml-9 space-y-4 rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3.5">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      <CircleCheck className="size-3.5" /> {rec.matchScore}% Match
                    </span>
                    <h3 className="mt-1 text-lg font-bold text-navy-900">{activeProduct.name}</h3>
                    <p className="text-xs text-slate-500">
                      {activeProduct.insurer} · <span className="font-mono">{activeProduct.uin}</span>
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      switchProduct(selectedProductId !== rec.runnerUp.id ? rec.runnerUp.id : rec.primary.id)
                    }
                  >
                    {selectedProductId !== rec.runnerUp.id
                      ? `Compare: ${rec.runnerUp.name}`
                      : `Top Match: ${rec.primary.name}`}
                  </Button>
                </div>

                {/* Concise Why-It-Fits */}
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {rec.whyItFits.slice(0, 3).map((w, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>

                {/* Compact Pill Selectors (instead of giant vertical boxes!) */}
                <div className="space-y-3 rounded-xl bg-slate-50/80 p-3.5">
                  <PillGroup
                    label="Payout Style"
                    options={activeProduct.payoutOptions.map((o) => ({ id: o.id, label: o.plainLabel }))}
                    value={chosenPayout}
                    onChange={setChosenPayout}
                  />
                  <PillGroup
                    label="Cover / Growth Shape"
                    options={activeProduct.coverShapes.map((o) => ({ id: o.id, label: o.plainLabel }))}
                    value={chosenShape}
                    onChange={setChosenShape}
                  />
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <PillGroup
                      label="Payment Style"
                      options={activeProduct.paymentOptions.map((o) => ({ id: o.id, label: o.plainLabel }))}
                      value={chosenPayment}
                      onChange={setChosenPayment}
                    />
                    <PillGroup
                      label="Duration"
                      options={activeProduct.horizonOptions.map((h) => ({ id: h, label: h }))}
                      value={chosenHorizon}
                      onChange={setChosenHorizon}
                    />
                  </div>
                  {activeProduct.boosters.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Optional Safety Boosters (Tap to Toggle)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {activeProduct.boosters.map((b) => {
                          const on = chosenBoosters.includes(b.id)
                          return (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() =>
                                setChosenBoosters((list) =>
                                  on ? list.filter((x) => x !== b.id) : [...list, b.id],
                                )
                              }
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition',
                                on
                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300',
                              )}
                            >
                              {on && <Check className="size-3" />}
                              {b.plainLabel}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <Button
                    variant="success"
                    className="btn-shine rounded-xl"
                    onClick={() => {
                      sendTurn(
                        `Lock in ${activeProduct.name}`,
                        `Awesome! Your **${activeProduct.name}** blueprint is ready (${selectedPayoutObj?.plainLabel} · ${selectedPayObj?.plainLabel} · ${chosenHorizon}). You can now jump directly into **Instant Quote** or explore the **Live Simulator**.`,
                        { nextStage: 'finalized' },
                      )
                    }}
                  >
                    <CircleCheck className="size-4" /> Lock In My Plan
                  </Button>
                </div>
              </div>
            )}

            {/* Finalized Summary Card */}
            {stage === 'finalized' && !isTyping && (
              <div className="animate-slide-up ml-9 space-y-4 rounded-2xl border border-emerald-300 bg-emerald-50/40 p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                      <CircleCheck className="size-3.5" /> Plan Blueprint Ready
                    </span>
                    <h3 className="mt-1.5 text-lg font-bold text-navy-900">{activeProduct.name}</h3>
                    <p className="text-xs text-slate-600">
                      {selectedPayoutObj?.plainLabel} · {selectedShapeObj?.plainLabel} · {chosenHorizon}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setStage('recommendation')}>
                    Edit Choices
                  </Button>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <Button asChild className="btn-shine rounded-xl">
                    <Link to="/illustrations">
                      Proceed to Instant Quote <ArrowRight className="size-4" />
                    </Link>
                  </Button>
                  <Button variant="outline" asChild className="rounded-xl bg-white">
                    <Link to={PRODUCT_SIMULATOR_ROUTE[activeProduct.id]}>
                      Simulate Live Payouts
                    </Link>
                  </Button>
                </div>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Clean Bottom Composer */}
          <div className="border-t border-slate-200/80 bg-white/95 px-4 py-3">
            <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-0.5">
              {[
                'What if I stop paying midway?',
                'Can I take a loan?',
                'Protection vs Savings?',
                'Medical tests needed?',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isTyping}
                  onClick={() => askNovaText(q)}
                  className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 transition hover:border-navy-300 hover:bg-navy-50 hover:text-navy-900 disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
            <form onSubmit={handleFreeTextSubmit} className="flex items-center gap-2">
              <input
                value={freeText}
                onChange={(e) => setFreeText(e.target.value)}
                placeholder="Ask Nova anything in plain English..."
                aria-label="Message Nova advisor"
                className="h-10 flex-1 rounded-full border border-slate-200 bg-slate-50/80 px-4 text-[13.5px] text-slate-800 placeholder:text-slate-400 transition focus:border-navy-500 focus:bg-white focus:outline-none"
              />
              <Button type="submit" disabled={!freeText.trim() || isTyping} className="h-10 rounded-full px-4">
                <Send className="size-4" />
              </Button>
            </form>
          </div>
        </section>

        {/* RIGHT: Interactive Companion (Live Blueprint & Redesigned Jargon Translator) */}
        <aside className="glass-panel flex h-[calc(100vh-11.5rem)] min-h-[560px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 xl:col-span-5">
          {/* Clean 2-Tab Segmented Switch */}
          <div className="border-b border-slate-200/80 bg-slate-50/60 p-2.5">
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => setSideTab('blueprint')}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition-all',
                  sideTab === 'blueprint' ? 'bg-white text-navy-900 shadow-xs' : 'text-slate-600 hover:text-navy-900',
                )}
              >
                <Compass className="size-3.5" />
                Live Blueprint
              </button>
              <button
                type="button"
                onClick={() => setSideTab('jargon')}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition-all',
                  sideTab === 'jargon' ? 'bg-white text-navy-900 shadow-xs' : 'text-slate-600 hover:text-navy-900',
                )}
              >
                <BookOpen className="size-3.5" />
                Jargon Translator ({JARGON_DICTIONARY.length})
              </button>
            </div>
          </div>

          {/* TAB 1: Clean Live Blueprint */}
          {sideTab === 'blueprint' && (
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {/* 2x2 Motive Summary */}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Your Answers</p>
                <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                  <BlueprintChip
                    label="Goal"
                    done={!!profile.category && profile.category !== 'unsure'}
                    value={
                      profile.category === 'protection'
                        ? 'Family Safety Net'
                        : profile.category === 'savings'
                          ? 'Guaranteed Savings'
                          : 'Not picked yet'
                    }
                  />
                  <BlueprintChip
                    label="Who & Age"
                    done={!!profile.whoFor}
                    value={profile.whoFor ? `${formatWho(profile.whoFor)} (${profile.ageBracket ?? '—'})` : 'Not picked yet'}
                  />
                  <BlueprintChip
                    label="Payout"
                    done={!!profile.payoutPreference}
                    value={profile.payoutPreference ? formatPayout(profile.payoutPreference) : 'Not picked yet'}
                  />
                  <BlueprintChip
                    label="Payment"
                    done={!!profile.paymentPreference}
                    value={profile.paymentPreference ? formatPay(profile.paymentPreference) : 'Not picked yet'}
                  />
                </dl>
              </div>

              {!hasStarted ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center">
                  <p className="text-sm font-semibold text-navy-900">Your plan match builds live here</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Answer the first question on the left—or tap <strong>Jargon Translator</strong> above anytime to decode insurance terms.
                  </p>
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => setSideTab('jargon')}>
                    <BookOpen className="size-3.5" /> Open Jargon Translator
                  </Button>
                </div>
              ) : (
                <div className="animate-fade-in space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Current Best Fit
                    </span>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                      {activeProduct.category}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-navy-900">{activeProduct.name}</h3>
                    <p className="mt-0.5 text-xs text-slate-600">{activeProduct.oneLinePlain}</p>
                  </div>

                  <div className="grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                    <div>
                      <span className="font-semibold text-navy-900">If you outlive: </span>
                      <span className="text-slate-600">{activeProduct.whatYouGetIfOutlive}</span>
                    </div>
                    <div className="border-t border-slate-200/70 pt-2">
                      <span className="font-semibold text-navy-900">If family claims: </span>
                      <span className="text-slate-600">{activeProduct.whatFamilyGets}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowAllPlans((v) => !v)}
                    className="flex w-full items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs font-semibold text-navy-800 hover:bg-slate-100"
                  >
                    <span>Switch or preview all 4 plans</span>
                    <ChevronDown className={cn('size-4 transition-transform', showAllPlans && 'rotate-180')} />
                  </button>

                  {showAllPlans && (
                    <div className="animate-fade-in space-y-1.5 pt-1">
                      {Object.values(POLICY_CATALOG).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            switchProduct(p.id)
                            if (stage !== 'recommendation' && stage !== 'finalized') setStage('recommendation')
                          }}
                          className={cn(
                            'flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition',
                            selectedProductId === p.id
                              ? 'border-navy-800 bg-navy-50/70 font-semibold text-navy-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                          )}
                        >
                          <span className="truncate">{p.name}</span>
                          <span className="shrink-0 text-[11px] text-slate-500">{p.category}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Redesigned, Interactive Accordion Jargon Translator */}
          {sideTab === 'jargon' && (
            <div className="flex flex-1 flex-col overflow-hidden p-4">
              {/* Search + Topic Filter Chips */}
              <div className="space-y-2.5 pb-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={jargonSearch}
                    onChange={(e) => setJargonSearch(e.target.value)}
                    placeholder="Search any scary term (e.g. Paid-Up, Rider, UIN)..."
                    aria-label="Search insurance terms"
                    className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-navy-500 focus:bg-white focus:outline-none"
                  />
                  {jargonSearch && (
                    <button
                      type="button"
                      onClick={() => setJargonSearch('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['all', 'All'],
                      ['plans', 'Plans'],
                      ['payouts', 'Payouts'],
                      ['payments', 'Payments'],
                      ['safety', 'Riders & Rules'],
                    ] as [JargonFilter, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setJargonCat(id)}
                      className={cn(
                        'rounded-full px-2.5 py-1 text-[11px] font-semibold transition',
                        jargonCat === id
                          ? 'bg-navy-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clean Accordion Term Cards */}
              <div className="flex-1 space-y-2 overflow-y-auto pr-0.5">
                {filteredJargon.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-500">
                    No matching terms. Try searching &ldquo;Sum Assured&rdquo; or &ldquo;Paid-Up&rdquo;.
                  </p>
                ) : (
                  filteredJargon.map((j) => {
                    const isOpen = expandedTerm === j.term || jargonSearch.trim().length > 0
                    return (
                      <div
                        key={j.term}
                        className={cn(
                          'rounded-xl border transition-all',
                          isOpen ? 'border-sky-200 bg-white shadow-2xs' : 'border-slate-200/80 bg-slate-50/50 hover:bg-white',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedTerm(isOpen ? '' : j.term)}
                          aria-expanded={isOpen}
                          className="flex w-full items-center justify-between gap-2.5 px-3.5 py-3 text-left"
                        >
                          <div className="min-w-0">
                            <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                              {j.term}
                            </span>
                            <p className="mt-1 text-[13px] font-bold text-navy-900">{j.plainTitle}</p>
                          </div>
                          <ChevronDown
                            className={cn(
                              'size-4 shrink-0 text-slate-400 transition-transform duration-200',
                              isOpen && 'rotate-180 text-navy-700',
                            )}
                          />
                        </button>

                        {isOpen && (
                          <div className="animate-fade-in space-y-2.5 border-t border-slate-100 px-3.5 pb-3.5 pt-2.5 text-xs">
                            <p className="leading-relaxed text-slate-700">{j.simpleMeaning}</p>
                            <div className="rounded-lg bg-emerald-50/70 px-3 py-2 text-emerald-950">
                              <span className="font-semibold">Real-life example: </span>
                              {j.example}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                              <span className="text-[11px] text-slate-400">Used in: {j.foundIn.join(', ')}</span>
                              <button
                                type="button"
                                onClick={() => askNovaText(`Explain "${j.term}" simply for my plan`)}
                                className="inline-flex items-center gap-1 rounded-full bg-navy-50 px-2.5 py-1 text-[11px] font-semibold text-navy-800 transition hover:bg-navy-100"
                              >
                                <MessageCircleQuestion className="size-3" /> Ask Nova
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

/* ---------- Helper Subcomponents ---------- */

function ChoiceGrid({ items }: { items: QuickChoice[] }) {
  return (
    <div className="grid grid-cols-1 gap-2">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={item.onPick}
          className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left shadow-2xs transition-all hover:border-navy-600 hover:bg-navy-50/40"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[13.5px] font-semibold text-navy-900">{item.title}</p>
              {item.badge && (
                <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                  {item.badge}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{item.subtitle}</p>
          </div>
          <ArrowRight className="size-4 shrink-0 text-slate-300 transition-all group-hover:translate-x-0.5 group-hover:text-navy-800" />
        </button>
      ))}
    </div>
  )
}

function PillGroup({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { id: string; label: string }[]
  value: string
  onChange: (id: string) => void
}) {
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs font-medium transition',
              value === opt.id
                ? 'border-navy-900 bg-navy-900 text-white shadow-2xs'
                : 'border-slate-200 bg-white text-slate-700 hover:border-navy-300',
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function WhoAndAgePicker({
  isSavings,
  onConfirm,
}: {
  isSavings: boolean
  onConfirm: (who: WhoFor, age: AgeBracket, label: string) => void
}) {
  const [who, setWho] = React.useState<WhoFor>(isSavings ? 'child-future' : 'spouse-kids')
  const [age, setAge] = React.useState<AgeBracket>('31-45')

  const whoOptions: { id: WhoFor; label: string }[] = isSavings
    ? [
        { id: 'child-future', label: "Child's education" },
        { id: 'self-milestone', label: 'My own future goal' },
        { id: 'spouse-kids', label: 'Family + savings' },
      ]
    : [
        { id: 'spouse-kids', label: 'Spouse & kids' },
        { id: 'loan-shield', label: 'Family + Home Loan' },
        { id: 'parents', label: 'Dependent parents' },
      ]

  const ageOptions: { id: AgeBracket; label: string }[] = [
    { id: '18-30', label: '18 – 30' },
    { id: '31-45', label: '31 – 45' },
    { id: '46-50', label: '46 – 50' },
    { id: '51+', label: '51+' },
  ]

  return (
    <div className="space-y-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
      <PillGroup label="Who is this plan for?" options={whoOptions} value={who} onChange={(v) => setWho(v as WhoFor)} />
      <PillGroup label="Your age group (years)" options={ageOptions} value={age} onChange={(v) => setAge(v as AgeBracket)} />
      <div className="flex justify-end">
        <Button
          size="sm"
          className="rounded-xl"
          onClick={() => {
            const whoText = whoOptions.find((x) => x.id === who)?.label ?? who
            onConfirm(who, age, `${whoText} · Age ${age} yrs`)
          }}
        >
          Continue <ArrowRight className="size-3.5" />
        </Button>
      </div>
    </div>
  )
}

function BlueprintChip({ label, value, done }: { label: string; value: string; done: boolean }) {
  return (
    <div
      className={cn(
        'rounded-xl border px-3 py-2 transition-colors',
        done ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-200/80 bg-slate-50/60',
      )}
    >
      <dt className="flex items-center justify-between text-[11px] text-slate-500">
        <span>{label}</span>
        {done && <Check className="size-3 text-emerald-600" />}
      </dt>
      <dd className={cn('mt-0.5 truncate font-semibold', done ? 'text-navy-900' : 'text-slate-400')} title={value}>
        {value}
      </dd>
    </div>
  )
}

function FormattedText({ text }: { text: string }) {
  const lines = text.split('\n')
  return (
    <div className="space-y-1">
      {lines.map((line, idx) => {
        const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
        return (
          <p key={idx}>
            {parts.map((part, pIdx) => {
              if (part.startsWith('**') && part.endsWith('**')) {
                return (
                  <strong key={pIdx} className="font-semibold">
                    {part.slice(2, -2)}
                  </strong>
                )
              }
              if (part.startsWith('*') && part.endsWith('*')) {
                return <em key={pIdx}>{part.slice(1, -1)}</em>
              }
              return <React.Fragment key={pIdx}>{part}</React.Fragment>
            })}
          </p>
        )
      })}
    </div>
  )
}

function formatWho(w: WhoFor): string {
  switch (w) {
    case 'spouse-kids':
      return 'Spouse & Kids'
    case 'child-future':
      return "Child's Goal"
    case 'parents':
      return 'Parents'
    case 'loan-shield':
      return 'Home Loan'
    case 'self-milestone':
      return 'Personal Goal'
  }
}

function formatPayout(p: PayoutPreference): string {
  switch (p) {
    case 'lump-sum':
      return 'Lump Sum'
    case 'monthly-income':
      return 'Monthly Income'
    case 'split-50-50':
      return '50:50 Split'
    case 'five-year-stream':
      return '5-Yr Stream'
  }
}

function formatPay(p: PaymentPreference): string {
  switch (p) {
    case 'limited-pay':
      return 'Limited Pay'
    case 'regular-pay':
      return 'Regular Pay'
    case 'single-pay':
      return 'Single Pay'
  }
}
