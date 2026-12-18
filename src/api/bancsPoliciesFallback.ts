import type { AssociatedPolicy, BancsCustomerInfo, PolicyMultiplicitySummary } from '@/types/illustration'

export function summarizePolicyMultiplicity(policies: AssociatedPolicy[]): PolicyMultiplicitySummary {
  const total = policies.length
  const active = policies.filter((p) => p.is_active).length
  const inactive = total - active
  const lapsedOrTerm = policies.filter(
    (p) =>
      ['RLSP', 'LAP', 'LAPSED', 'TERM', 'TERMINATED', 'CAN'].includes((p.status_code || '').toUpperCase()) ||
      /lapse|terminat/i.test(p.status || ''),
  ).length
  const lifeAssuredActive = policies.filter(
    (p) => p.is_active && (p.roles ?? []).some((r) => r.toLowerCase().includes('life assured')),
  ).length

  let basePoints = 0
  let ruleStatus: 'PASS' | 'WARN' | 'FAIL' = 'PASS'
  if (active >= 4) {
    basePoints = 32
    ruleStatus = 'FAIL'
  } else if (active === 3) {
    basePoints = 22
    ruleStatus = 'WARN'
  } else if (active === 2) {
    basePoints = 12
    ruleStatus = 'WARN'
  } else if (active === 1) {
    basePoints = 4
    ruleStatus = 'PASS'
  }

  const persistencyPoints = lapsedOrTerm >= 3 ? 8 : lapsedOrTerm >= 1 ? 4 : 0
  const impactPoints = basePoints + persistencyPoints
  if (ruleStatus === 'PASS' && lapsedOrTerm >= 2) ruleStatus = 'WARN'

  const riskLevel: PolicyMultiplicitySummary['risk_level'] =
    impactPoints >= 30
      ? 'HIGH'
      : impactPoints >= 18
        ? 'ELEVATED'
        : impactPoints >= 10
          ? 'MODERATE'
          : impactPoints > 0
            ? 'LOW'
            : 'NONE'

  const lapseNote = lapsedOrTerm > 0 ? `, plus ${lapsedOrTerm} lapsed/terminated` : ''
  const summary =
    total === 0
      ? 'No active existing policies found in TCS BaNCS (0 risk points).'
      : active >= 2 || lapsedOrTerm >= 2
        ? `${total} associated BaNCS policies (${active} Inforce${lapseNote}) — multiple-policy & persistency exposure increases underwriting risk (+${impactPoints} pts).`
        : `${active} active BaNCS policy (${total} total${lapseNote}) — within standard exposure (+${impactPoints} pts).`

  return {
    total_policies: total,
    active_policies: active,
    inactive_policies: inactive,
    life_assured_active_count: lifeAssuredActive,
    risk_level: riskLevel,
    risk_impact_points: impactPoints,
    rule_status: ruleStatus,
    summary,
  }
}

export function buildFallbackBancsPolicies(fullName: string): {
  bancs_customer: BancsCustomerInfo
  associated_policies: AssociatedPolicy[]
  policy_multiplicity: PolicyMultiplicitySummary
} {
  const key = fullName.trim().toLowerCase().replace(/\s+/g, ' ')
  const makeCust = (custNo: string): BancsCustomerInfo => ({
    party_id: Number(custNo.slice(1)) || 180706886,
    party_cust_no: custNo,
    party_bancs_cust_no: `${custNo[0]}/${custNo.slice(1)}`,
    party_name: fullName,
    investor_status: 'Active',
    sanctioned_entity: 'N',
    vulnerability_flag: 'False',
    source: 'BANCS_DEMO_FALLBACK',
  })

  const basePolicies: AssociatedPolicy[] = [
    {
      bancs_policy_no: 'S10/251749114',
      legacy_policy_no: 'F75299/47',
      policy_id: 0,
      product_code: 'PU_IBMGPP2_EM',
      product_name: 'New Generation Group Personal Pension Plan',
      legal_entity: 'TCS BaNCS Limited',
      commencement_date: '2017-10-28',
      status_code: 'INF',
      status: 'Inforce',
      is_active: true,
      line_of_business: 'Pension',
      product_type: 'Group Personal Pension',
      roles: ['Life Assured', 'Member', 'Policy Owner'],
      estimated_death_benefit: 2_500_000,
      sum_of_premium_paid: 360_000,
      currency: 'INR',
      source: 'BANCS_DEMO_FALLBACK',
    },
    {
      bancs_policy_no: 'S10/251932408',
      legacy_policy_no: 'L78201/15',
      policy_id: 0,
      product_code: 'LIFE_TERM_SHIELD',
      product_name: 'BaNCS Term Protection Shield',
      legal_entity: 'TCS BaNCS Limited',
      commencement_date: '2020-06-16',
      status_code: 'INF',
      status: 'Inforce',
      is_active: true,
      line_of_business: 'Life',
      product_type: 'Individual Term Assurance',
      roles: ['Life Assured', 'Policy Owner'],
      estimated_death_benefit: 5_000_000,
      sum_of_premium_paid: 140_000,
      currency: 'INR',
      source: 'BANCS_DEMO_FALLBACK',
    },
    {
      bancs_policy_no: 'S10/252198731',
      legacy_policy_no: 'E50912/29',
      policy_id: 0,
      product_code: 'SAV_ENDOW_PLUS',
      product_name: 'BaNCS Guaranteed Endowment Plus',
      legal_entity: 'TCS BaNCS Limited',
      commencement_date: '2022-11-02',
      status_code: 'INF',
      status: 'Inforce',
      is_active: true,
      line_of_business: 'Life',
      product_type: 'Endowment Assurance',
      roles: ['Life Assured', 'Policy Owner'],
      estimated_death_benefit: 3_000_000,
      sum_of_premium_paid: 185_000,
      currency: 'INR',
      source: 'BANCS_DEMO_FALLBACK',
    },
    {
      bancs_policy_no: 'S10/252301775',
      legacy_policy_no: 'H19822/03',
      policy_id: 0,
      product_code: 'HLTH_CRIT_SHIELD',
      product_name: 'BaNCS Critical Illness Protection',
      legal_entity: 'TCS BaNCS Limited',
      commencement_date: '2023-09-09',
      status_code: 'INF',
      status: 'Inforce',
      is_active: true,
      line_of_business: 'Health',
      product_type: 'Critical Illness Rider Plan',
      roles: ['Life Assured', 'Policy Owner'],
      estimated_death_benefit: 2_000_000,
      sum_of_premium_paid: 96_000,
      currency: 'INR',
      source: 'BANCS_DEMO_FALLBACK',
    },
  ]

  if (key === 'robin brown') {
    const robinPolicies: AssociatedPolicy[] = [
      {
        bancs_policy_no: 'S10/251748550', legacy_policy_no: '33878669', policy_id: 0,
        product_code: 'LC_PER_AP', product_name: 'Personal Protection Account',
        legal_entity: 'TCS BaNCS Limited', commencement_date: '2017-10-25',
        status_code: 'INF', status: 'Inforce', is_active: true,
        line_of_business: 'Life', product_type: 'Term Assurance',
        roles: ['Life Assured'], source: 'BANCS_DEMO_FALLBACK',
      },
      {
        bancs_policy_no: 'S10/251748579', legacy_policy_no: '33878681', policy_id: 0,
        product_code: 'LC_PER_AP', product_name: 'Personal Protection Account',
        legal_entity: 'TCS BaNCS Limited', commencement_date: '2017-10-25',
        status_code: 'INF', status: 'Inforce', is_active: true,
        line_of_business: 'Life', product_type: 'Term Assurance',
        roles: ['Life Assured'], source: 'BANCS_DEMO_FALLBACK',
      },
      {
        bancs_policy_no: 'S03/OPS/233600996', legacy_policy_no: '14332430', policy_id: 0,
        product_code: 'PU_PRPM_GL', product_name: 'Premier Retirement Plan',
        legal_entity: 'TCS BaNCS Limited', commencement_date: '2006-03-28',
        status_code: 'PUP', status: 'Paid up', is_active: false,
        line_of_business: 'Pension', product_type: 'Individual Occupational Pension Scheme',
        roles: ['Nominee'], source: 'BANCS_DEMO_FALLBACK',
      },
      {
        bancs_policy_no: 'S10/251748573', legacy_policy_no: '33878675', policy_id: 0,
        product_code: 'LC_PER_AP', product_name: 'Personal Protection Account',
        legal_entity: 'TCS BaNCS Limited', commencement_date: '2017-10-25',
        status_code: 'RLSP', status: 'Revivable Lapse', is_active: false,
        line_of_business: 'Life', product_type: 'Term Assurance',
        roles: ['Life Assured'], source: 'BANCS_DEMO_FALLBACK',
      },
      {
        bancs_policy_no: 'S10/251748498', legacy_policy_no: '33878664', policy_id: 0,
        product_code: 'LC_PER_AP', product_name: 'Personal Protection Account',
        legal_entity: 'TCS BaNCS Limited', commencement_date: '2017-10-25',
        status_code: 'RLSP', status: 'Revivable Lapse', is_active: false,
        line_of_business: 'Life', product_type: 'Term Assurance',
        roles: ['Life Assured', 'Policy Owner'], source: 'BANCS_DEMO_FALLBACK',
      },
      {
        bancs_policy_no: 'S10/251748315', legacy_policy_no: 'F75555/1', policy_id: 0,
        product_code: 'PU_WLUKGPP2_EM', product_name: 'New Generation Group Personal Pension Plan',
        legal_entity: 'TCS BaNCS Limited', commencement_date: '2017-10-25',
        status_code: 'DFT', status: 'Draft', is_active: false,
        line_of_business: 'Pension', product_type: 'Group Personal Pension',
        roles: ['Member', 'Policy Owner'], source: 'BANCS_DEMO_FALLBACK',
      },
      {
        bancs_policy_no: 'S10/251748499', legacy_policy_no: '33878665', policy_id: 0,
        product_code: 'LC_PER_AP', product_name: 'Personal Protection Account',
        legal_entity: 'TCS BaNCS Limited', commencement_date: '2017-10-25',
        status_code: 'TERM', status: 'Terminated', is_active: false,
        line_of_business: 'Life', product_type: 'Term Assurance',
        roles: ['Life Assured', 'Policy Owner'], source: 'BANCS_DEMO_FALLBACK',
      },
    ]
    return {
      bancs_customer: makeCust('T180706190'),
      associated_policies: robinPolicies,
      policy_multiplicity: summarizePolicyMultiplicity(robinPolicies),
    }
  }

  let count = 2
  let custNo = 'T180706886'
  if (key === 'arjun mehta') {
    count = 1
    custNo = 'T180706886'
  } else if (key === 'ananya bose' || key === 'meera nair') {
    count = 2
    custNo = key === 'ananya bose' ? 'T180912440' : 'T181209551'
  } else if (key === 'karthik subramanian' || key === 'aarav mehta' || key === 'manish kumar') {
    count = 3
    custNo = key === 'manish kumar' ? 'T181247681' : key === 'karthik subramanian' ? 'T181044312' : 'T180706886'
  } else if (key === 'sandeep verma') {
    count = 4
    custNo = 'T181182009'
  }

  const associated_policies = basePolicies.slice(0, count)
  return {
    bancs_customer: makeCust(custNo),
    associated_policies,
    policy_multiplicity: summarizePolicyMultiplicity(associated_policies),
  }
}
