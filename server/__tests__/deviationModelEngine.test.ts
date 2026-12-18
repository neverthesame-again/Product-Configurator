import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  generateHaikuPremiumGroovyScript,
  generatePremiumGroovyScript,
} from '@/agents/premiumScriptGenerator'
import { runDeviationAnalysis } from '../deviationModelEngine'

const SCRIPTS_ROOT = path.resolve(process.cwd(), 'calculation-service', 'premium-scripts')

describe('Premium Calculator Deviation Model (Vertex AI vs Claude Haiku)', () => {
  it('detects DEV-02 under AS_GIVEN and resolves to 100% priced under LIMITED_MAPPED', () => {
    const eligibility = {
      entryAgeMin: 18,
      entryAgeMax: 60,
      maturityAgeMin: 28,
      maturityAgeMax: 75,
      policyTermMin: 10,
      policyTermMax: 25,
      sumAssuredMin: 500_000,
      sumAssuredMax: 5_000_000,
      premiumModes: ['YEARLY', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY'],
      pptOptions: ['REGULAR', 'LIMITED_10', 'LIMITED_15'],
      minInstalmentPremium: null,
    }
    const draft = {
      code: 'custom-term-dev-test',
      name: 'CoverNova Term Shield',
      uin: '512N888V01',
      insurer: 'CoverNova Life',
      type: 'Protection' as const,
      ratingBasis: 'AVIVA-LSP' as const,
      eligibility,
    }
    const vertexScript = generatePremiumGroovyScript(draft)
    const haikuScript = generateHaikuPremiumGroovyScript(draft, vertexScript)

    const productMeta = {
      code: draft.code,
      name: draft.name,
      uin: draft.uin,
      entry_age: { min: 18, max: 60 },
      sum_assured: { min: 500_000, max: 5_000_000 },
      policy_term: { min: 10, max: 25 },
      ppt_options: eligibility.pptOptions,
      premium_modes: eligibility.premiumModes,
    }

    // 1. AS_GIVEN: Haiku catches DEV-02 (REGULAR with PPT < policy term)
    const asGiven = runDeviationAnalysis({
      productCode: draft.code,
      product: productMeta,
      vertexScript,
      haikuScript,
      inputMapping: 'AS_GIVEN',
    })

    expect(asGiven.totalCases).toBe(24)
    expect(asGiven.vertexScorecard.pricedCount).toBe(24)
    expect(asGiven.haikuScorecard.blockedKnownCount).toBeGreaterThan(0)
    expect(asGiven.register.some((r) => r.deviationId === 'DEV-02' && r.severity === 'S1')).toBe(true)

    // 2. LIMITED_MAPPED: DEV-02 disappears and all 24 cases price cleanly within TOL-02 (<= ₹0.02)
    const mapped = runDeviationAnalysis({
      productCode: draft.code,
      product: productMeta,
      vertexScript,
      haikuScript,
      inputMapping: 'LIMITED_MAPPED',
    })

    expect(mapped.haikuScorecard.pricedCount).toBe(24)
    expect(mapped.haikuScorecard.blockedKnownCount).toBe(0)
    expect(mapped.haikuScorecard.failCount).toBe(0)
    expect(mapped.vertexScorecard.failCount).toBe(0)
    expect(mapped.register.some((r) => r.deviationId === 'DEV-02')).toBe(false)
    expect(mapped.maxCrossModelDelta).toBeLessThanOrEqual(0.02)
    expect(mapped.withinTolerancePct).toBe(100)
    expect(mapped.byFrequency.length).toBeGreaterThan(0)

    // Section 8 Deviation Record Schema fields present on every record
    for (const rec of mapped.records) {
      expect(rec.deviationId).toMatch(/^DEV-0[1-6]$/)
      expect(rec.testCaseId).toMatch(/^TEST-\d{5}$/)
      expect(['VERTEX_AI', 'CLAUDE_HAIKU']).toContain(rec.calculator)
      expect(rec.product).toBe(draft.code)
      expect(rec.frequency).toBeTruthy()
      expect(rec.rootCause).toBeTruthy()
    }
  })

  it('runs cleanly against built-in LIC-894 Groovy script', () => {
    const licScript = fs.readFileSync(path.join(SCRIPTS_ROOT, 'LIC-894', 'premium.groovy'), 'utf8')
    const report = runDeviationAnalysis({
      productCode: 'LIC-894',
      product: {
        code: 'LIC-894',
        name: "LIC's Jeevan Raksha",
        uin: '512N368V01',
        entry_age: { min: 18, max: 45 },
        sum_assured: { min: 500_000, max: 2_400_000 },
        policy_term: { min: 10, max: 30 },
        ppt_options: ['REGULAR', 'LIMITED_10', 'LIMITED_15'],
        premium_modes: ['YEARLY', 'HALF_YEARLY'],
      },
      vertexScript: licScript,
      inputMapping: 'LIMITED_MAPPED',
    })

    expect(report.totalCases).toBe(24)
    expect(report.vertexScorecard.pricedCount).toBe(24)
    expect(report.haikuScorecard.pricedCount).toBe(24)
    expect(report.maxCrossModelDelta).toBeLessThanOrEqual(0.02)
  })
})
