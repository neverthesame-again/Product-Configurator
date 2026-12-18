import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { generatePremiumGroovyScript } from '@/agents/premiumScriptGenerator'
import {
  GroovyScriptError,
  assertSandboxSafe,
  calculateWithMode,
  runLaunchConfidenceSuite,
  smokeTestGroovyScript,
} from '../groovyPremiumEvaluator'

const SCRIPTS_ROOT = path.resolve(process.cwd(), 'calculation-service', 'premium-scripts')

describe('Groovy premium script generator & sandbox evaluator', () => {
  it.each(['LIC-894', 'LIC-BJ', 'AVIVA-LSP', 'AVIVA-DS'])(
    'evaluates built-in script %s accurately',
    (code) => {
      const source = fs.readFileSync(path.join(SCRIPTS_ROOT, code, 'premium.groovy'), 'utf8')
      const res = calculateWithMode(source, {
        gender: 'M',
        age: 32,
        smoker: false,
        sumAssured: 1_000_000,
        policyTerm: 20,
        ppt: code === 'AVIVA-DS' ? 'LIMITED_10' : 'REGULAR',
        mode: 'YEARLY',
        medicalLoadingPct: 0,
      })

      expect(Number(res.base_premium)).toBeGreaterThan(0)
      expect(Number(res.total_instalment)).toBeGreaterThan(0)
      expect(Number(res.annual_premium_with_gst)).toBeGreaterThan(0)
      expect(res.age_band).toBe('31-35')
    },
  )

  it.each(['Protection', 'Savings', 'Health', 'Retirement'] as const)(
    'generates a sandbox-safe Groovy script for %s products that passes all Launch Confidence Suite scenarios',
    (type) => {
      const script = generatePremiumGroovyScript({
        code: `custom-${type.toLowerCase()}-plan`,
        name: `CoverNova ${type} Plus`,
        uin: '512N999V01',
        insurer: 'CoverNova Life',
        type,
        ratingBasis: type === 'Savings' ? 'LIC-BJ' : 'AVIVA-LSP',
        eligibility: {
          entryAgeMin: 18,
          entryAgeMax: 60,
          maturityAgeMin: 28,
          maturityAgeMax: 75,
          policyTermMin: 10,
          policyTermMax: 25,
          sumAssuredMin: 500_000,
          sumAssuredMax: 5_000_000,
          premiumModes: ['YEARLY', 'HALF_YEARLY', 'MONTHLY'],
          pptOptions: ['REGULAR', 'LIMITED_10', 'SINGLE'],
          minInstalmentPremium: null,
        },
      })

      expect(() => assertSandboxSafe(script)).not.toThrow()

      const productMeta = {
        code: `custom-${type.toLowerCase()}-plan`,
        entry_age: { min: 18, max: 60 },
        sum_assured: { min: 500_000, max: 5_000_000 },
        policy_term: { min: 10, max: 25 },
        ppt_options: ['REGULAR', 'LIMITED_10', 'SINGLE'],
        premium_modes: ['YEARLY', 'HALF_YEARLY', 'MONTHLY'],
      }

      expect(() => smokeTestGroovyScript(script, productMeta)).not.toThrow()

      const suite = runLaunchConfidenceSuite(script, productMeta)
      expect(suite.total_count).toBe(6)
      expect(suite.passed_count).toBe(6)
      expect(suite.confidence_pct).toBe(100)
    },
  )

  it('rejects disallowed sandbox constructs', () => {
    expect(() => assertSandboxSafe('import java.io.File\nreturn [:]')).toThrow(GroovyScriptError)
    expect(() => assertSandboxSafe('@Grab("x")\nreturn [:]')).toThrow(GroovyScriptError)
    expect(() => assertSandboxSafe('def f = new File("a")\nreturn [:]')).toThrow(GroovyScriptError)
    expect(() => assertSandboxSafe('while (true) {}\nreturn [:]')).toThrow(GroovyScriptError)
  })
})
