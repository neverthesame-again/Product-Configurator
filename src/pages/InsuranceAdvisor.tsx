import * as React from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  FileText,
  Info,
  Layers,
  ListChecks,
  MessageSquare,
  Send,
  ShieldCheck,
  SlidersHorizontal,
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
  type MotiveCategory,
  type PaymentPreference,
  type PayoutPreference,
  type PolicyProductSpec,
  type ProtectionScale,
  type WhoFor,
} from '@/data/insurance-advisor'
import { cn, uid } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/form'
import { StatusBadge } from '@/components/page'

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

export default function InsuranceAdvisor() {
  const [profile, setProfile] = React.useState<BuyerMotiveProfile>({ selectedBoosters: [] })
  const [stage, setStage] = React.useState<Stage>('motive')
  const [turns, setTurns] = React.useState<ChatTurn[]>([
    {
      id: 'welcome-1',
      sender: 'agent',
      text: "Hi! Let's find the right life insurance plan for you in plain, everyday English—no confusing terms, and **zero paperwork, IDs, or medical proofs** needed right now.",
      hint: 'Proofs & exact pricing only come later during quote generation. Right now, we just understand why you are buying so you can finalize the right product.',
    },
    {
      id: 'welcome-2',
      sender: 'agent',
      text: 'To start: **what is the main thing on your mind today?** *(Pick a card below, or type in your own words—like "I have a home loan" or "saving for my daughter\'s college".)*',
    },
  ])
  const [freeText, setFreeText] = React.useState('')
  const [sideTab, setSideTab] = React.useState<'blueprint' | 'jargon' | 'compare'>('blueprint')
  const [jargonSearch, setJargonSearch] = React.useState('')

  // Customization state once recommended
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

  const switchProduct = (id: PolicyProductSpec['id']) => {
    const p = POLICY_CATALOG[id]
    setSelectedProductId(id)
    setChosenPayout(p.payoutOptions[0]?.id ?? '')
    setChosenShape(p.coverShapes[0]?.id ?? '')
    setChosenPayment(p.paymentOptions[0]?.id ?? '')
    setChosenHorizon(p.horizonOptions[0] ?? '20 Years')
    setChosenBoosters(p.boosters[0] ? [p.boosters[0].id] : [])
  }

  const scrollEndRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [turns, stage])

  const pushExchange = (userText: string, agentText: string, agentHint?: string) => {
    setTurns((prev) => [
      ...prev,
      { id: uid('u'), sender: 'user', text: userText },
      { id: uid('a'), sender: 'agent', text: agentText, hint: agentHint },
    ])
  }

  const resetJourney = () => {
    setProfile({ selectedBoosters: [] })
    setStage('motive')
    setTurns([
      {
        id: uid('w1'),
        sender: 'agent',
        text: "Fresh start! Let's find the right plan in plain English—no jargon and no documents required.",
      },
      {
        id: uid('w2'),
        sender: 'agent',
        text: 'What is the main reason you are exploring life insurance today?',
      },
    ])
  }

  // Stage transition handlers
  const handlePickMotive = (cat: MotiveCategory, label: string) => {
    setProfile((p) => ({ ...p, category: cat }))
    if (cat === 'unsure') {
      setStage('diagnostic')
      pushExchange(
        label,
        'Totally normal—almost nobody starts out knowing insurance categories! Let me ask one simple question instead: **If you outlive the next 20 years healthy and happy, would you feel okay getting ₹0 back because your payment kept your family protected cheap—or do you definitely want guaranteed money paid back to you?**',
        'Think: "Low-cost pure seatbelt" vs "Guaranteed piggy-bank + family shield".',
      )
    } else {
      setStage('who-and-age')
      pushExchange(
        label,
        cat === 'protection'
          ? 'Love that clarity—a **Pure Family Safety Net** puts 100% of every rupee toward protecting your loved ones. Next: **who are you protecting, and roughly which age group are you in?**'
          : 'Great choice—a **Guaranteed Goal + Safety Net** builds 100% market-safe money for your future milestone while keeping your family protected. Next: **what is this goal mainly for, and roughly which age group are you in?**',
        'No ID or birth date needed—just an age range so we match plan eligibility rules.',
      )
    }
  }

  const handleDiagnosticChoice = (resolved: 'protection' | 'savings', label: string) => {
    setProfile((p) => ({ ...p, category: resolved }))
    setStage('who-and-age')
    pushExchange(
      label,
      resolved === 'protection'
        ? "That makes it crystal clear: a **Pure Family Safety Net** fits you best so you don't overpay for savings features you don't need. **Who are you protecting, and which age group are you in?**"
        : 'Got it! You want **Guaranteed Goal Savings + Protection** so your money comes back to you safely with zero market risk. **Who is this milestone for, and which age group are you in?**',
    )
  }

  const handleWhoAndAge = (who: WhoFor, age: AgeBracket, label: string) => {
    setProfile((p) => ({ ...p, whoFor: who, ageBracket: age }))
    setStage('scale-or-goal')
    const isSavings = profile.category === 'savings' || who === 'child-future' || who === 'self-milestone'
    if (!isSavings) {
      pushExchange(
        label,
        'Helpful context! Now let’s understand the **scale and purpose** of your safety net: **what kind of financial cushion would make you sleep peacefully at night?**',
        age === '46-50' || age === '51+'
          ? 'Note: Since you are in the 46+ range, we will automatically filter out plans that cap entry at age 45.'
          : undefined,
      )
    } else {
      pushExchange(
        label,
        'Wonderful. When your goal date arrives, **how would you love that guaranteed money to show up in your bank account?**',
        who === 'child-future'
          ? "Tip: For a child's plan, we also check whether you want a Parent Protection Lock so the goal stays 100% funded even if you aren't around."
          : undefined,
      )
    }
  }

  const handleProtectionScale = (scale: ProtectionScale, label: string) => {
    setProfile((p) => ({ ...p, protectionScale: scale }))
    setStage('payout-style')
    pushExchange(
      label,
      'Makes complete sense. Next, imagine your family actually had to use this safety net one day: **how would receiving the money help them most?**',
      'Some families prefer clearing loans all at once; others prefer a stress-free monthly paycheck for 10 years.',
    )
  }

  const handleSavingsPayout = (pref: PayoutPreference, label: string) => {
    setProfile((p) => ({ ...p, payoutPreference: pref }))
    setStage('flexibility')
    pushExchange(
      label,
      'Almost there! Between **emergency cash access**, **zero-medical simplicity**, or **locking in a child’s goal**, **which of these peace-of-mind features matters most to you?**',
    )
  }

  const handleProtectionPayout = (pref: PayoutPreference, label: string) => {
    setProfile((p) => ({ ...p, payoutPreference: pref }))
    setStage('flexibility')
    pushExchange(
      label,
      'Smart choice. Over the next 15–25 years, **do you want your cover to grow to beat inflation, step down with a loan, or stay simple and low-cost?**',
    )
  }

  const handleFlexibility = (flex: FlexibilityPriority, label: string) => {
    setProfile((p) => ({ ...p, flexibilityPriority: flex }))
    setStage('payment-style')
    pushExchange(
      label,
      'Last quick question before I match your ideal plan: **how would you feel most comfortable paying into your plan?**',
      'No rupee commitment today—this just configures the right payment structure on your product.',
    )
  }

  const handlePayment = (pay: PaymentPreference, label: string) => {
    const nextProfile: BuyerMotiveProfile = { ...profile, paymentPreference: pay }
    setProfile(nextProfile)
    const computed = computeRecommendation(nextProfile)
    setStage('recommendation')
    pushExchange(
      label,
      `All set! Based on your motives, your strongest match (${computed.matchScore}% fit) is **${computed.primary.name}** by *${computed.primary.insurer}*. I've pre-configured it in plain English below—you can tweak any option, compare it against **${computed.runnerUp.name}**, and click **Finalize This Plan** when ready!`,
      'Remember: zero medical or ID evidence was needed to pick your product. Those only happen next when generating your exact quote.',
    )
  }

  const handleFreeTextSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = freeText.trim()
    if (!trimmed) return
    setFreeText('')
    const { reply, detectedUpdates } = answerFreeTextQuery(trimmed, profile)
    if (detectedUpdates) {
      setProfile((p) => ({ ...p, ...detectedUpdates }))
      if (stage === 'motive' && detectedUpdates.category) {
        setStage('who-and-age')
      }
    }
    pushExchange(trimmed, reply)
  }

  // Dynamic quick choices per stage
  const renderStageChoices = () => {
    if (stage === 'motive') {
      const cards: QuickChoice[] = [
        {
          id: 'm-protect',
          title: 'Protect my family financially if I am not around',
          subtitle: 'High cover to replace income or clear loans (Pure Safety Net)',
          badge: 'Protection',
          onPick: () => handlePickMotive('protection', 'Protect my family financially if I am not around'),
        },
        {
          id: 'm-save',
          title: 'Build guaranteed money for a future goal + family cover',
          subtitle: '100% market-safe payout for kids, home, or retirement',
          badge: 'Savings + Cover',
          onPick: () => handlePickMotive('savings', 'Build guaranteed money for a future goal + family cover'),
        },
        {
          id: 'm-unsure',
          title: "I'm new to insurance—help me figure out what I need",
          subtitle: 'Answer 1 plain-English question to see which path fits',
          badge: 'Guided Help',
          onPick: () => handlePickMotive('unsure', "I'm new to insurance—help me figure out what I need"),
        },
      ]
      return <ChoiceGrid items={cards} />
    }

    if (stage === 'diagnostic') {
      return (
        <ChoiceGrid
          items={[
            {
              id: 'd-prot',
              title: "I'm fine getting ₹0 back if it keeps my family's safety net big & affordable",
              subtitle: 'Points to Pure Protection (like a seatbelt for your family’s lifestyle)',
              badge: 'Pure Safety Net',
              onPick: () =>
                handleDiagnosticChoice(
                  'protection',
                  'Keep my payment focused on a big, affordable safety net for my family',
                ),
            },
            {
              id: 'd-save',
              title: 'I definitely want guaranteed money paid back to me at the end',
              subtitle: 'Points to Guaranteed Savings + Protection (disciplined wealth + cover)',
              badge: 'Money-Back Goal',
              onPick: () =>
                handleDiagnosticChoice('savings', 'I definitely want guaranteed money paid back to me for a goal'),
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
                title: 'Essential, budget-friendly cushion (₹5 Lakh – ₹24 Lakh)',
                subtitle: 'Keep payments super light (starts around ₹2,000) with trusted cover',
                badge: 'Budget Friendly',
                onPick: () =>
                  handleProtectionScale('budget-essential', 'Essential, budget-friendly cushion (₹5L – ₹24L)'),
              },
              {
                id: 'sc-high',
                title: 'Full lifestyle & income replacement (₹25 Lakh – ₹1 Crore+)',
                subtitle: "Cover 10+ years of my family's living expenses & kids' schooling",
                badge: 'High Cover',
                onPick: () =>
                  handleProtectionScale('high-replacement', 'Full lifestyle & income replacement (₹25L – ₹1 Cr+)'),
              },
              {
                id: 'sc-loan',
                title: 'Shield my family from a Home Loan / big EMI',
                subtitle: 'Make sure the house stays theirs without debt stress',
                badge: 'Loan Shield',
                onPick: () => handleProtectionScale('loan-linked', 'Shield my family from a Home Loan / big EMI'),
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
              title: 'One big guaranteed Lump Sum at my goal date',
              subtitle: 'Great for a wedding, house down-payment, or retirement pot (+5% yearly boost)',
              badge: 'Big Lump Sum',
              onPick: () => handleSavingsPayout('lump-sum', 'One big guaranteed lump sum at my goal date'),
            },
            {
              id: 'sv-stream',
              title: '5 steady yearly payouts + a final Lump Sum at the end',
              subtitle: 'Great for 4–5 years of college fees or a phased transition (14.5× + bonus)',
              badge: '5-Yr Stream + Jackpot',
              onPick: () =>
                handleSavingsPayout('five-year-stream', '5 steady yearly payouts + a final lump sum at the end'),
            },
            {
              id: 'sv-monthly',
              title: 'Flexible choice to take monthly/yearly income over 5–15 years',
              subtitle: 'Decide near maturity whether to take all at once or spread as income',
              badge: 'Flexible Income',
              onPick: () =>
                handleSavingsPayout('monthly-income', 'Flexible option to spread maturity over 5–15 years'),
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
              subtitle: 'Clears big debts immediately (also unlocks 50% early payout on terminal illness on Aviva)',
              badge: 'Lump Sum',
              onPick: () => handleProtectionPayout('lump-sum', '100% paid all at once'),
            },
            {
              id: 'po-inc',
              title: 'Like a 10-year monthly salary for my family',
              subtitle: 'Pays regular monthly income so household bills run on autopilot',
              badge: 'Monthly Paycheck',
              onPick: () => handleProtectionPayout('monthly-income', 'Like a 10-year monthly salary for my family'),
            },
            {
              id: 'po-5050',
              title: 'Half upfront + 10 years of monthly income (50:50)',
              subtitle: '50% immediately for urgent needs/loans, rest as a steady 10-year monthly income',
              badge: 'Best of Both',
              onPick: () => handleProtectionPayout('split-50-50', 'Half upfront + 10 years of monthly income'),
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
                title: 'Emergency cash loan access (after 2 years) + high 125% life cover',
                subtitle: 'Borrow up to 90% of cash value in an emergency without cancelling your plan',
                badge: 'Emergency Liquidity',
                onPick: () =>
                  handleFlexibility('loan-liquidity', 'Emergency cash loan access + extra-strong 125% life cover'),
              },
              {
                id: 'fl-child',
                title: "Lock in my child's goal even if something happens to me",
                subtitle: 'Waives remaining future payments if parent passes away—child still gets 100%',
                badge: 'Child-Goal Lock',
                onPick: () =>
                  handleFlexibility('child-waiver', "Lock in my child's goal with Parent Payment Waiver"),
              },
              {
                id: 'fl-pos',
                title: 'Super simple enrollment (no routine medical hurdles)',
                subtitle: 'Quick Point-of-Sale setup with fixed 5-year payout schedule',
                badge: 'Zero Hassle POS',
                onPick: () =>
                  handleFlexibility('zero-hassle-pos', 'Super simple enrollment without medical hurdles'),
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
              title: 'Grow my cover automatically (+10% every 5 years) to beat inflation',
              subtitle: 'Expands up to 150% as family responsibilities & prices rise',
              badge: 'Beat Inflation',
              onPick: () =>
                handleFlexibility('inflation-growth', 'Grow my cover automatically to keep up with inflation'),
            },
            {
              id: 'fl-loan2',
              title: 'Step down my cover as my loan balance shrinks',
              subtitle: 'Matches a home mortgage so you only pay for the protection you need',
              badge: 'Match Loan',
              onPick: () =>
                handleFlexibility('simplicity', 'Keep cover aligned with my loan / simple protection'),
            },
            {
              id: 'fl-simp',
              title: 'Keep cover steady, simple, and as low-cost as possible',
              subtitle: 'Straightforward fixed cover with zero complexity',
              badge: 'Simple & Steady',
              onPick: () => handleFlexibility('simplicity', 'Keep cover steady, simple, and budget-friendly'),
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
              title: 'Finish paying in 10–15 years, stay protected longer',
              subtitle: 'Done with bills during peak earning years; unlocks Early Exit safety on protection plans',
              badge: 'Most Popular',
              onPick: () => handlePayment('limited-pay', 'Finish paying early in 10–15 years'),
            },
            {
              id: 'py-reg',
              title: 'Pay smaller amounts steadily throughout the plan',
              subtitle: 'Lowest yearly/monthly commitment spread evenly',
              badge: 'Lowest Outgo',
              onPick: () => handlePayment('regular-pay', 'Pay smaller amounts steadily throughout'),
            },
            {
              id: 'py-sin',
              title: 'Pay once upfront and never worry about renewal dates',
              subtitle: 'Available on pure protection plans (or shortest limited-pay on savings)',
              badge: 'One & Done',
              onPick: () => handlePayment('single-pay', 'One-time payment and done'),
            },
          ]}
        />
      )
    }

    return null
  }

  const filteredJargon = JARGON_DICTIONARY.filter(
    (j) =>
      !jargonSearch.trim() ||
      j.term.toLowerCase().includes(jargonSearch.toLowerCase()) ||
      j.plainTitle.toLowerCase().includes(jargonSearch.toLowerCase()) ||
      j.simpleMeaning.toLowerCase().includes(jargonSearch.toLowerCase()),
  )

  const selectedPayoutObj = activeProduct.payoutOptions.find((o) => o.id === chosenPayout) ?? activeProduct.payoutOptions[0]
  const selectedShapeObj = activeProduct.coverShapes.find((o) => o.id === chosenShape) ?? activeProduct.coverShapes[0]
  const selectedPayObj = activeProduct.paymentOptions.find((o) => o.id === chosenPayment) ?? activeProduct.paymentOptions[0]

  return (
    <div className="space-y-5">
      {/* Friendly Top Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-gradient-to-r from-navy-900 via-navy-800 to-blue-900 px-5 py-4 text-white shadow-sm">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-300/30">
              <ShieldCheck className="size-3.5" /> Jargon-Free Insurance Guide
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-navy-100">
              No ID, Income, or Medical Proofs Needed Here
            </span>
          </div>
          <h1 className="text-lg font-semibold sm:text-xl">
            Find &amp; Finalize Your Ideal Life Insurance Plan in 2 Minutes
          </h1>
          <p className="text-xs text-navy-200 sm:text-[13px]">
            Grounded in 4 verified Aviva &amp; LIC policy wordings — translated into 100% plain human language.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="border-white/25 bg-white/10 text-white hover:bg-white/20"
            onClick={resetJourney}
          >
            Start Over
          </Button>
          <Button
            variant="outline"
            size="sm"
            asChild
            className="border-white/25 bg-white/10 text-white hover:bg-white/20"
          >
            <Link to="/products">
              <SlidersHorizontal /> Product Office
            </Link>
          </Button>
        </div>
      </div>

      {/* Main 2-Column Experience */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        {/* Left: Conversational Agentic Flow (7 cols) */}
        <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs xl:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-full bg-navy-800 text-white">
                <MessageSquare className="size-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-navy-900">Personal Plan Advisor</h2>
                <p className="text-xs text-slate-500">Ask anything in plain English or tap an option below</p>
              </div>
            </div>
            <StatusBadge
              status={
                stage === 'finalized'
                  ? 'Plan Finalized'
                  : stage === 'recommendation'
                    ? 'Ready to Customize'
                    : 'Understanding Motive'
              }
              tone={stage === 'finalized' ? 'success' : stage === 'recommendation' ? 'info' : 'neutral'}
            />
          </div>

          {/* Chat Transcript + Interactive Stage Area */}
          <div className="max-h-[640px] space-y-4 overflow-y-auto p-4 sm:p-5">
            {turns.map((t) => (
              <div
                key={t.id}
                className={cn('flex flex-col gap-1', t.sender === 'user' ? 'items-end' : 'items-start')}
              >
                <div
                  className={cn(
                    'max-w-[90%] rounded-2xl px-4 py-3 text-[13.5px] leading-relaxed',
                    t.sender === 'user'
                      ? 'rounded-br-sm bg-navy-800 text-white'
                      : 'rounded-bl-sm border border-slate-200 bg-slate-50 text-slate-800',
                  )}
                >
                  <FormattedText text={t.text} />
                  {t.hint && (
                    <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-blue-50/90 px-2.5 py-1.5 text-xs text-blue-900">
                      <Info className="mt-0.5 size-3.5 shrink-0 text-blue-600" />
                      <span>{t.hint}</span>
                    </p>
                  )}
                </div>
              </div>
            ))}

            {/* Guided Cards for Active Discovery Stage */}
            {stage !== 'recommendation' && stage !== 'finalized' && (
              <div className="pt-1">{renderStageChoices()}</div>
            )}

            {/* Interactive Recommendation & Product Customizer */}
            {stage === 'recommendation' && (
              <div className="animate-fade-in space-y-4 rounded-xl border-2 border-blue-200 bg-blue-50/30 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                      <CircleCheck className="size-3.5" /> {rec.matchScore}% Motive Match
                    </span>
                    <h3 className="mt-1.5 text-lg font-bold text-navy-900">{activeProduct.name}</h3>
                    <p className="text-xs text-slate-600">
                      {activeProduct.insurer} · Official ID: <span className="font-mono">{activeProduct.uin}</span>
                    </p>
                  </div>
                  {selectedProductId !== rec.runnerUp.id ? (
                    <Button variant="outline" size="sm" onClick={() => switchProduct(rec.runnerUp.id)}>
                      Switch to {rec.runnerUp.name}
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => switchProduct(rec.primary.id)}>
                      Back to Top Match ({rec.primary.name})
                    </Button>
                  )}
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Why This Plan Fits Your Motive
                  </p>
                  <ul className="mt-2 space-y-1.5 text-[13px] text-slate-700">
                    {rec.whyItFits.map((w, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                        <span>{w}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2.5 border-t border-slate-100 pt-2 text-xs text-slate-500">
                    <strong>Runner-up note:</strong> {rec.runnerUpContrast}
                  </p>
                </div>

                {/* Plain-English Product Customizer */}
                <div className="space-y-3.5 rounded-lg border border-slate-200 bg-white p-4">
                  <h4 className="text-sm font-semibold text-navy-900">
                    Customize Your Plan Setup (Plain English)
                  </h4>

                  {/* 1. Payout Option */}
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      1. How Payout Should Be Delivered
                    </label>
                    <div className="grid grid-cols-1 gap-2">
                      {activeProduct.payoutOptions.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setChosenPayout(opt.id)}
                          className={cn(
                            'flex flex-col rounded-lg border p-2.5 text-left transition',
                            chosenPayout === opt.id
                              ? 'border-navy-800 bg-navy-50/70 ring-1 ring-navy-800'
                              : 'border-slate-200 hover:bg-slate-50',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold text-navy-900">{opt.plainLabel}</span>
                            <span className="font-mono text-[11px] text-slate-500">{opt.officialTerm}</span>
                          </div>
                          <span className="mt-0.5 text-xs text-slate-600">{opt.summary}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 2. Cover / Growth Shape */}
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      2. How Your Protection / Goal Grows Over Time
                    </label>
                    <div className="grid grid-cols-1 gap-2">
                      {activeProduct.coverShapes.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setChosenShape(opt.id)}
                          className={cn(
                            'flex flex-col rounded-lg border p-2.5 text-left transition',
                            chosenShape === opt.id
                              ? 'border-navy-800 bg-navy-50/70 ring-1 ring-navy-800'
                              : 'border-slate-200 hover:bg-slate-50',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold text-navy-900">{opt.plainLabel}</span>
                            <span className="font-mono text-[11px] text-slate-500">{opt.officialTerm}</span>
                          </div>
                          <span className="mt-0.5 text-xs text-slate-600">{opt.summary}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3. Payment Style & Horizon */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        3. Payment Comfort Style
                      </label>
                      <div className="space-y-1.5">
                        {activeProduct.paymentOptions.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setChosenPayment(opt.id)}
                            className={cn(
                              'w-full rounded-lg border px-3 py-2 text-left text-xs transition',
                              chosenPayment === opt.id
                                ? 'border-navy-800 bg-navy-50 font-semibold text-navy-900'
                                : 'border-slate-200 text-slate-700 hover:bg-slate-50',
                            )}
                          >
                            {opt.plainLabel}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        4. Plan Duration Horizon
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {activeProduct.horizonOptions.map((h) => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => setChosenHorizon(h)}
                            className={cn(
                              'rounded-lg border px-3 py-2 text-xs font-medium transition',
                              chosenHorizon === h
                                ? 'border-navy-800 bg-navy-800 text-white'
                                : 'border-slate-200 text-slate-700 hover:bg-slate-50',
                            )}
                          >
                            {h}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* 5. Optional Safety Boosters */}
                  {activeProduct.boosters.length > 0 && (
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        5. Optional Safety Boosters (Tap to Toggle)
                      </label>
                      <div className="space-y-1.5">
                        {activeProduct.boosters.map((b) => {
                          const checked = chosenBoosters.includes(b.id)
                          return (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() =>
                                setChosenBoosters((list) =>
                                  checked ? list.filter((x) => x !== b.id) : [...list, b.id],
                                )
                              }
                              className={cn(
                                'flex w-full items-start gap-2.5 rounded-lg border p-2.5 text-left transition',
                                checked
                                  ? 'border-emerald-500 bg-emerald-50/50'
                                  : 'border-slate-200 hover:bg-slate-50',
                              )}
                            >
                              <span
                                className={cn(
                                  'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border',
                                  checked ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white',
                                )}
                              >
                                {checked && <Check className="size-3" />}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center justify-between gap-1">
                                  <span className="text-xs font-semibold text-slate-900">{b.plainLabel}</span>
                                  <span className="font-mono text-[11px] text-slate-500">{b.officialTerm}</span>
                                </div>
                                <p className="text-xs text-slate-600">{b.summary}</p>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => setSideTab('compare')}
                      className="text-xs font-medium text-blue-700 hover:underline"
                    >
                      Compare all 4 scanned policies side-by-side →
                    </button>
                    <Button
                      variant="success"
                      onClick={() => {
                        setStage('finalized')
                        pushExchange(
                          `Finalize ${activeProduct.name}`,
                          `Congratulations! Your **${activeProduct.name}** blueprint is locked in. You've selected **${selectedPayoutObj?.plainLabel}**, **${selectedShapeObj?.plainLabel}**, and **${selectedPayObj?.plainLabel}** over **${chosenHorizon}**. Whenever you're ready for an exact rupee quote, only the standard quote-stage verifications listed below will be collected.`,
                        )
                      }}
                    >
                      <CircleCheck /> Finalize This Plan
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Finalized Confirmation Card */}
            {stage === 'finalized' && (
              <div className="animate-fade-in space-y-4 rounded-xl border-2 border-emerald-300 bg-emerald-50/40 p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                      <CircleCheck className="size-3.5" /> Product Finalized — Ready for Quote Engine
                    </span>
                    <h3 className="mt-2 text-lg font-bold text-navy-900">{activeProduct.name}</h3>
                    <p className="text-xs text-slate-600">
                      {activeProduct.insurer} · UIN: <span className="font-mono">{activeProduct.uin}</span>
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setStage('recommendation')}>
                    Modify Choices
                  </Button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 rounded-lg border border-emerald-200 bg-white p-3.5 text-xs sm:grid-cols-2">
                  <div>
                    <span className="text-slate-500">Category</span>
                    <p className="font-semibold text-slate-900">{activeProduct.plainCategory}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Chosen Horizon</span>
                    <p className="font-semibold text-slate-900">{chosenHorizon}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Payout Structure</span>
                    <p className="font-semibold text-slate-900">
                      {selectedPayoutObj?.plainLabel}{' '}
                      <span className="font-normal text-slate-500">({selectedPayoutObj?.officialTerm})</span>
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Protection / Goal Shape</span>
                    <p className="font-semibold text-slate-900">
                      {selectedShapeObj?.plainLabel}{' '}
                      <span className="font-normal text-slate-500">({selectedShapeObj?.officialTerm})</span>
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Payment Comfort</span>
                    <p className="font-semibold text-slate-900">
                      {selectedPayObj?.plainLabel}{' '}
                      <span className="font-normal text-slate-500">({selectedPayObj?.officialTerm})</span>
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Selected Safety Boosters</span>
                    <p className="font-semibold text-slate-900">
                      {chosenBoosters.length > 0
                        ? activeProduct.boosters
                            .filter((b) => chosenBoosters.includes(b.id))
                            .map((b) => b.plainLabel)
                            .join(', ')
                        : 'Core Base Plan Only'}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
                  <p className="font-semibold">
                    Next Step: Premium Calculation &amp; Quote Generation (Where Evidences Happen)
                  </p>
                  <p className="mt-1 text-amber-900">
                    We intentionally skipped proofs during product selection. When proceeding to generate your binding
                    premium quote, the quote engine will request:
                  </p>
                  <ul className="mt-1.5 list-inside list-disc space-y-0.5 text-amber-900">
                    {activeProduct.evidenceDeferredNote.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Free-Text Input Bar + Quick Question Chips */}
          <div className="border-t border-slate-200 bg-slate-50 p-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {[
                'What if I stop paying midway?',
                'Can I borrow money in an emergency?',
                'Protection vs Savings in simple words?',
                'Do I need medical tests right now?',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    const { reply, detectedUpdates } = answerFreeTextQuery(q, profile)
                    if (detectedUpdates) setProfile((p) => ({ ...p, ...detectedUpdates }))
                    pushExchange(q, reply)
                  }}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 hover:border-blue-300 hover:text-navy-800"
                >
                  {q}
                </button>
              ))}
            </div>
            <form onSubmit={handleFreeTextSubmit} className="flex items-center gap-2">
              <Input
                value={freeText}
                onChange={(e) => setFreeText(e.target.value)}
                placeholder="Type your situation or ask any question in plain words..."
                aria-label="Ask the insurance advisor"
                className="bg-white"
              />
              <Button type="submit">
                <Send /> Ask
              </Button>
            </form>
          </div>
        </section>

        {/* Right: Live Plan Blueprint, Jargon Translator & 4-Plan Matrix (5 cols) */}
        <aside className="space-y-4 xl:col-span-5">
          <div className="flex rounded-lg border border-slate-200 bg-white p-1 shadow-xs">
            {[
              { id: 'blueprint' as const, label: 'Your Plan Blueprint', icon: ListChecks },
              { id: 'jargon' as const, label: 'Jargon Translator', icon: CircleHelp },
              { id: 'compare' as const, label: 'All 4 Plans', icon: Layers },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSideTab(t.id)}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition',
                  sideTab === t.id ? 'bg-navy-800 text-white' : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                <t.icon className="size-3.5" />
                {t.label}
              </button>
            ))}
          </div>

          {sideTab === 'blueprint' && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div>
                <h3 className="text-sm font-semibold text-navy-900">What We Know About Your Motive</h3>
                <p className="text-xs text-slate-500">Updates live as you answer—zero documents collected.</p>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <BlueprintChip
                    label="Core Goal"
                    value={
                      profile.category === 'protection'
                        ? 'Pure Family Safety Net'
                        : profile.category === 'savings'
                          ? 'Guaranteed Savings + Cover'
                          : 'Exploring...'
                    }
                  />
                  <BlueprintChip
                    label="Who & Age Range"
                    value={
                      profile.whoFor ? `${formatWho(profile.whoFor)} (${profile.ageBracket ?? '—'})` : 'Not picked yet'
                    }
                  />
                  <BlueprintChip
                    label="Payout Style"
                    value={profile.payoutPreference ? formatPayout(profile.payoutPreference) : 'Exploring...'}
                  />
                  <BlueprintChip
                    label="Payment Comfort"
                    value={profile.paymentPreference ? formatPay(profile.paymentPreference) : 'Exploring...'}
                  />
                </dl>
              </div>

              <div className="border-t border-slate-200 pt-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Leading Product Fit
                  </span>
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800">
                    {activeProduct.category}
                  </span>
                </div>
                <h4 className="mt-1 text-base font-bold text-navy-900">{activeProduct.name}</h4>
                <p className="mt-0.5 text-xs text-slate-600">{activeProduct.oneLinePlain}</p>

                <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3 text-xs">
                  <div>
                    <span className="font-semibold text-slate-700">If you outlive the plan: </span>
                    <span className="text-slate-600">{activeProduct.whatYouGetIfOutlive}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">If your family needs to claim: </span>
                    <span className="text-slate-600">{activeProduct.whatFamilyGets}</span>
                  </div>
                </div>

                <div className="mt-3">
                  <p className="text-xs font-semibold text-slate-700">"Life-Happens" Built-In Protections:</p>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                    {activeProduct.lifeHappensSafety.map((s, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <ChevronRight className="mt-0.5 size-3.5 shrink-0 text-navy-700" />
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {sideTab === 'jargon' && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div>
                <h3 className="text-sm font-semibold text-navy-900">Plain-English Policy Translator</h3>
                <p className="text-xs text-slate-500">
                  Every scary term from the 4 policy documents explained like a friend.
                </p>
              </div>
              <div className="relative">
                <Input
                  value={jargonSearch}
                  onChange={(e) => setJargonSearch(e.target.value)}
                  placeholder="Search a term (e.g. Sum Assured, Paid-up, Rider)..."
                />
                {jargonSearch && (
                  <button
                    type="button"
                    onClick={() => setJargonSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
              <div className="max-h-[480px] space-y-2.5 overflow-y-auto pr-1">
                {filteredJargon.map((j) => (
                  <div key={j.term} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-mono font-semibold text-red-700 line-through decoration-red-300">
                        {j.term}
                      </span>
                      <span className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-900">
                        → {j.plainTitle}
                      </span>
                    </div>
                    <p className="mt-1.5 text-slate-700">{j.simpleMeaning}</p>
                    <p className="mt-1 italic text-slate-500">Example: {j.example}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {sideTab === 'compare' && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div>
                <h3 className="text-sm font-semibold text-navy-900">4 Scanned Policy Documents Compared</h3>
                <p className="text-xs text-slate-500">Click any plan to inspect or select it directly.</p>
              </div>
              <div className="space-y-2.5">
                {Object.values(POLICY_CATALOG).map((p) => (
                  <div
                    key={p.id}
                    className={cn(
                      'rounded-lg border p-3 text-xs transition',
                      selectedProductId === p.id ? 'border-navy-800 bg-navy-50/50' : 'border-slate-200',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className={cn(
                            'inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold',
                            p.category === 'Protection'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-amber-100 text-amber-900',
                          )}
                        >
                          {p.plainCategory}
                        </span>
                        <h4 className="mt-1 text-sm font-bold text-navy-900">{p.name}</h4>
                        <p className="text-[11px] text-slate-500">
                          {p.insurer} · {p.entryAgeSummary}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant={selectedProductId === p.id ? 'default' : 'outline'}
                        onClick={() => {
                          switchProduct(p.id)
                          if (stage !== 'recommendation' && stage !== 'finalized') {
                            setStage('recommendation')
                          }
                        }}
                      >
                        {selectedProductId === p.id ? 'Selected' : 'Inspect'}
                      </Button>
                    </div>
                    <p className="mt-1.5 text-slate-700">{p.tagline}</p>
                    <div className="mt-2 flex flex-wrap gap-1 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5">
                        <FileText className="size-3" /> {p.coverRangeSummary}
                      </span>
                    </div>
                  </div>
                ))}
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
    <div className="grid grid-cols-1 gap-2.5">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={item.onPick}
          className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left shadow-2xs transition hover:border-navy-700 hover:bg-navy-50/40"
        >
          <div className="min-w-0 space-y-0.5">
            {item.badge && (
              <span className="inline-block rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                {item.badge}
              </span>
            )}
            <p className="text-[13.5px] font-semibold text-navy-900">{item.title}</p>
            <p className="text-xs text-slate-600">{item.subtitle}</p>
          </div>
          <ArrowRight className="size-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-navy-800" />
        </button>
      ))}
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
        { id: 'child-future', label: "My child's education / milestone" },
        { id: 'self-milestone', label: 'My own future wealth / retirement goal' },
        { id: 'spouse-kids', label: 'Family security + guaranteed savings' },
      ]
    : [
        { id: 'spouse-kids', label: 'My spouse / partner & kids' },
        { id: 'loan-shield', label: 'Family + paying off a Home Loan / EMI' },
        { id: 'parents', label: 'My dependent parents' },
      ]

  const ageOptions: { id: AgeBracket; label: string }[] = [
    { id: '18-30', label: '18 – 30 yrs' },
    { id: '31-45', label: '31 – 45 yrs' },
    { id: '46-50', label: '46 – 50 yrs' },
    { id: '51+', label: '51+ yrs' },
  ]

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div>
        <p className="text-xs font-semibold text-slate-700">1. Who is at the heart of this plan?</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {whoOptions.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setWho(o.id)}
              className={cn(
                'rounded-lg border px-3 py-2 text-xs font-medium transition',
                who === o.id
                  ? 'border-navy-800 bg-navy-800 text-white'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50',
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold text-slate-700">
          2. Your approximate age bracket <span className="font-normal text-slate-500">(no birth date needed)</span>
        </p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {ageOptions.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setAge(a.id)}
              className={cn(
                'rounded-lg border px-3 py-1.5 text-xs font-medium transition',
                age === a.id
                  ? 'border-navy-800 bg-navy-800 text-white'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50',
              )}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex justify-end pt-1">
        <Button
          size="sm"
          onClick={() => {
            const whoText = whoOptions.find((x) => x.id === who)?.label ?? who
            onConfirm(who, age, `For: ${whoText} · Age group: ${age} yrs`)
          }}
        >
          Continue <ArrowRight />
        </Button>
      </div>
    </div>
  )
}

function BlueprintChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2">
      <dt className="text-[11px] text-slate-500">{label}</dt>
      <dd className="mt-0.5 truncate font-semibold text-slate-800" title={value}>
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
      return "Child's Milestone"
    case 'parents':
      return 'Parents'
    case 'loan-shield':
      return 'Home Loan Shield'
    case 'self-milestone':
      return 'Personal Goal'
  }
}

function formatPayout(p: PayoutPreference): string {
  switch (p) {
    case 'lump-sum':
      return 'All at Once'
    case 'monthly-income':
      return 'Monthly Income'
    case 'split-50-50':
      return '50:50 Split'
    case 'five-year-stream':
      return '5-Yr Stream + Lump Sum'
  }
}

function formatPay(p: PaymentPreference): string {
  switch (p) {
    case 'limited-pay':
      return 'Finish Early (10–15 yrs)'
    case 'regular-pay':
      return 'Pay Throughout'
    case 'single-pay':
      return 'Single Payment'
  }
}
