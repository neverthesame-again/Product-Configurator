import * as React from 'react'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { UnderwritingJourneyStepper } from '../components/UnderwritingJourneyStepper'
import { UnderwritingIndicators } from '../components/UnderwritingIndicators'
import { FinancialSummaryTable } from '../components/FinancialSummaryTable'
import { HumanReviewPanel } from '../components/HumanReviewPanel'
import UnderwritingWorkspacePage from '../pages/UnderwritingWorkspacePage'
import type { FinancialIndicatorsPayload, JourneyStep, UnderwritingApplicationSnapshot } from '../types/underwriting'

const DEMO_STEPS: JourneyStep[] = [
  { id: '1', step_key: 'basic_details_consents', step_order: 1, title: 'Basic Details & Consents', status: 'COMPLETED', progress_percentage: 100, started_at: null, completed_at: null, summary: {}, error_message: null },
  { id: '2', step_key: 'abha_medical_records', step_order: 2, title: 'ABHA Medical Records', status: 'COMPLETED', progress_percentage: 100, started_at: null, completed_at: null, summary: {}, error_message: null },
  { id: '3', step_key: 'income_tax_records', step_order: 3, title: 'Income Tax Records', status: 'IN_PROGRESS', progress_percentage: 50, started_at: null, completed_at: null, summary: {}, error_message: null },
  { id: '4', step_key: 'detailed_questionnaire', step_order: 4, title: 'Detailed Questionnaire', status: 'NOT_STARTED', progress_percentage: 0, started_at: null, completed_at: null, summary: {}, error_message: null },
  { id: '5', step_key: 'risk_assessment', step_order: 5, title: 'Risk Assessment (Agentic)', status: 'NOT_STARTED', progress_percentage: 0, started_at: null, completed_at: null, summary: {}, error_message: null },
  { id: '6', step_key: 'underwriting_outcome', step_order: 6, title: 'Underwriting Outcome', status: 'NOT_STARTED', progress_percentage: 0, started_at: null, completed_at: null, summary: {}, error_message: null },
]

const SAMPLE_INDICATORS: FinancialIndicatorsPayload = {
  rule_version: 'uw-fin-v1.0.0',
  calculation_date: '2026-12-17',
  flags: [],
  summary: {
    verified_annual_income: 1800000,
    income_cagr_pct: 6.74,
    indicative_hlv: 45000000,
    requested_sum_assured: 20000000,
    hlv_utilisation_pct: 44.44,
    pir_pct: 2.33,
  },
  metrics: [
    {
      key: 'income_cagr',
      label: 'Income Trend (3-Year CAGR)',
      value: 6.74,
      formatted_value: '+6.74%',
      unit: '% p.a.',
      formula: '((Latest Income / Oldest Income) ^ (1 / Elapsed Annual Intervals)) - 1',
      inputs: { latest_income: 1800000, oldest_income: 1580000, elapsed_annual_intervals: 2 },
      calculation_date: '2026-12-17',
      rule_version: 'uw-fin-v1.0.0',
      status: 'OPTIMAL',
      indicative_notice: 'Indicative only',
    },
    {
      key: 'indicative_hlv',
      label: 'Indicative Human Life Value (HLV)',
      value: 45000000,
      formatted_value: '₹4,50,00,000',
      unit: 'INR',
      formula: 'Verified Annual Income × HLV Multiplier',
      inputs: { annual_income: 1800000, hlv_multiplier: 25 },
      calculation_date: '2026-12-17',
      rule_version: 'uw-fin-v1.0.0',
      status: 'OPTIMAL',
      indicative_notice: 'Indicative only',
    },
  ],
}

describe('Underwriting UI Component Tests', () => {
  it('renders all 6 journey steps and blocks bypassing when consents are invalid', () => {
    const onSelect = vi.fn()
    render(
      <UnderwritingJourneyStepper
        steps={DEMO_STEPS}
        activeStep="income_tax_records"
        consentsValid={false}
        onSelectStep={onSelect}
      />,
    )
    expect(screen.getByText(/1\. Basic Details & Consents/)).toBeInTheDocument()
    expect(screen.getByText(/3\. Income Tax Records/)).toBeInTheDocument()
    expect(screen.getByText(/6\. Underwriting Outcome/)).toBeInTheDocument()

    // Clicking step 3 while consents are invalid must be disabled
    const itrButton = screen.getByRole('button', { name: /3\. Income Tax Records/ })
    expect(itrButton).toBeDisabled()
  })

  it('displays derived underwriting metrics and expands formula, inputs, and rule version', () => {
    render(<UnderwritingIndicators indicators={SAMPLE_INDICATORS} />)
    expect(screen.getByText('+6.74%')).toBeInTheDocument()
    expect(screen.getByText('₹4,50,00,000')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Income Trend \(3-Year CAGR\)/ }))
    expect(screen.getByText(/Elapsed Annual Intervals/)).toBeInTheDocument()
    expect(screen.getByText(/Rule Version: uw-fin-v1\.0\.0/)).toBeInTheDocument()
  })

  it('renders 3-year extracted financial summary and 6 extraction fields', () => {
    render(
      <FinancialSummaryTable
        completedSteps={3}
        totalSteps={6}
        overallPercentage={50}
        itrProgressPercentage={100}
        years={[
          {
            id: 'y1',
            document_id: 'd1',
            assessment_year: 'AY 2025–26',
            gross_total_income: 1800000,
            taxable_income: 1620000,
            total_deductions: 180000,
            filing_status: 'Filed',
            extraction_confidence: 0.98,
            income_sources: {},
            deductions_breakdown: {},
            financial_disclosures: [],
            source_reference: 'doc:1',
            anomalies: [],
          },
          {
            id: 'y2',
            document_id: 'd2',
            assessment_year: 'AY 2024–25',
            gross_total_income: 1650000,
            taxable_income: 1480000,
            total_deductions: 170000,
            filing_status: 'Filed',
            extraction_confidence: 0.98,
            income_sources: {},
            deductions_breakdown: {},
            financial_disclosures: [],
            source_reference: 'doc:2',
            anomalies: [],
          },
          {
            id: 'y3',
            document_id: 'd3',
            assessment_year: 'AY 2023–24',
            gross_total_income: 1580000,
            taxable_income: 1420000,
            total_deductions: 160000,
            filing_status: 'Filed',
            extraction_confidence: 0.98,
            income_sources: {},
            deductions_breakdown: {},
            financial_disclosures: [],
            source_reference: 'doc:3',
            anomalies: [],
          },
        ]}
      />,
    )
    expect(screen.getByText('AY 2025–26')).toBeInTheDocument()
    expect(screen.getByText('AY 2024–25')).toBeInTheDocument()
    expect(screen.getByText('AY 2023–24')).toBeInTheDocument()
    expect(screen.getByText('6 / 6 Extracted')).toBeInTheDocument()
  })

  it('enforces RBAC on HumanReviewPanel: blocks customer and enables underwriter submission', () => {
    const onSwitch = vi.fn()
    const onSubmit = vi.fn()
    const { rerender } = render(
      <HumanReviewPanel
        activeRole="customer"
        reviews={[]}
        busy={false}
        onSwitchToUnderwriter={onSwitch}
        onSubmitReview={onSubmit}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Switch to Underwriter Role/ }))
    expect(onSwitch).toHaveBeenCalledOnce()

    rerender(
      <HumanReviewPanel
        activeRole="underwriter"
        reviews={[]}
        busy={false}
        onSwitchToUnderwriter={onSwitch}
        onSubmitReview={onSubmit}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Record Authorized Human Decision/ }))
    expect(onSubmit).toHaveBeenCalledOnce()
  })

  it('mounts UnderwritingWorkspacePage, fetches demo snapshot, and triggers Start Demo', async () => {
    const demoSnapshot: UnderwritingApplicationSnapshot = {
      environment: 'DEMO',
      synthetic_data_notice: 'DEMO Environment',
      id: 'app-demo-1',
      application_number: 'UW-20261217-DEMO01',
      quote_id: 'DEMO-UW-001',
      workflow_id: 'wf-1',
      correlation_id: 'corr-1',
      status: 'IN_PROGRESS',
      is_paused: false,
      is_running: false,
      is_demo: true,
      simulation_speed: 1.5,
      fault_mode: 'none',
      current_step: 'income_tax_records',
      product_name: 'Meridian Term Shield Plus',
      requested_sum_assured: 20000000,
      annual_premium: 42000,
      declared_annual_income: 1800000,
      hlv_multiplier: 25,
      completed_steps: 2,
      total_steps: 6,
      overall_progress_percentage: 33,
      customer: {
        id: 'c1',
        full_name: 'Aarav Mehta',
        age: 40,
        gender: 'M',
        masked_pan: 'XXXXX4821K',
        masked_aadhaar: 'XXXX XXXX 9012',
        abha_address: 'aarav.mehta.demo@abdm',
        status: 'VERIFIED',
      },
      steps: DEMO_STEPS,
      consents: [
        { id: 'cn1', application_id: 'app-demo-1', consent_type: 'ITR_ACCESS', scope: 'ITR', purpose: 'UW', status: 'GRANTED', is_active: true, granted_at: null, expires_at: null, revoked_at: null, revocation_reason: null, artifact_hash: 'abc' },
        { id: 'cn2', application_id: 'app-demo-1', consent_type: 'ABHA_MEDICAL', scope: 'ABHA', purpose: 'UW', status: 'GRANTED', is_active: true, granted_at: null, expires_at: null, revoked_at: null, revocation_reason: null, artifact_hash: 'def' },
        { id: 'cn3', application_id: 'app-demo-1', consent_type: 'UNDERWRITING_PROCESSING', scope: 'UW', purpose: 'UW', status: 'GRANTED', is_active: true, granted_at: null, expires_at: null, revoked_at: null, revocation_reason: null, artifact_hash: 'ghi' },
      ],
      documents: [],
      financial_summary: { years: [], indicators: null },
      medical_summary: null,
      questionnaire: null,
      risk_assessment: null,
      recommendation: null,
      human_reviews: [],
      executions: [],
      events: [],
    }

    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/auth/demo-token')) {
        return new Response(
          JSON.stringify({ access_token: 'tok-123', subject: 'demo-customer-001', name: 'Aarav Mehta', role: 'customer', environment: 'DEMO' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url.includes('/start')) {
        return new Response(JSON.stringify({ application_id: 'app-demo-1', started: true }), { status: 202 })
      }
      return new Response(JSON.stringify(demoSnapshot), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetchMock)

    class MockEventSource {
      onopen: (() => void) | null = null
      onmessage: ((e: MessageEvent) => void) | null = null
      onerror: (() => void) | null = null
      addEventListener() {}
      close() {}
    }
    vi.stubGlobal('EventSource', MockEventSource)

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/illustrations/demo/proposal']}>
          <UnderwritingWorkspacePage />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('ABHA / ABDM Health Exchange')).toBeInTheDocument()
    expect(screen.getByText('ABHA Consent Active')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Start Underwriting/ }))
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/start'), expect.any(Object))

    vi.unstubAllGlobals()
  })
})
