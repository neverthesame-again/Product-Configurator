import type {
  AgentExecutionRecord,
  AuthSession,
  ConsentRecord,
  ConsentType,
  FaultMode,
  HumanReviewRecord,
  UnderwritingApplicationSnapshot,
  UserRole,
} from '../types/underwriting'

export class UnderwritingApiError extends Error {
  status: number
  detail: unknown

  constructor(status: number, message: string, detail?: unknown) {
    super(message)
    this.status = status
    this.detail = detail
  }
}

let activeToken: string | null = null

export function setAuthToken(token: string | null) {
  activeToken = token
}

export function getAuthToken(): string | null {
  return activeToken
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  }
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`
  }
  const resp = await fetch(path, { ...init, headers })
  if (!resp.ok) {
    let detail: unknown = undefined
    let msg = `Request failed (${resp.status})`
    try {
      const body = await resp.json()
      detail = body.detail ?? body
      if (typeof detail === 'string') msg = detail
      else if (detail && typeof detail === 'object' && 'message' in detail) msg = String((detail as { message: unknown }).message)
    } catch {
      // ignore non-json error bodies
    }
    throw new UnderwritingApiError(resp.status, msg, detail)
  }
  return (await resp.json()) as T
}

export const underwritingApi = {
  async issueDemoToken(role: UserRole = 'customer'): Promise<AuthSession> {
    const profileByRole: Record<UserRole, { subject: string; name: string; email: string }> = {
      customer: {
        subject: 'demo-customer-001',
        name: 'Aarav Mehta (Applicant)',
        email: 'aarav.mehta@demo.meridianlife.local',
      },
      underwriter: {
        subject: 'demo-underwriter-001',
        name: 'Dr. Kavita Rao (Chief Underwriter)',
        email: 'kavita.rao@demo.meridianlife.local',
      },
      admin: {
        subject: 'demo-admin-001',
        name: 'Vishnu Kosuru (Admin)',
        email: 'vishnu.kosuru@demo.meridianlife.local',
      },
    }
    const p = profileByRole[role]
    const session = await request<AuthSession>('/api/v1/auth/demo-token', {
      method: 'POST',
      body: JSON.stringify({ ...p, role }),
    })
    setAuthToken(session.access_token)
    return session
  },

  createOrGetApplication(payload: {
    quote_id?: string | null
    demo_mode?: boolean
    customer_name?: string
    age?: number
    gender?: 'M' | 'F' | 'O'
    masked_aadhaar?: string
    product_name?: string
    requested_sum_assured?: number
    annual_premium?: number
    declared_annual_income?: number | null
    hlv_multiplier?: number | null
  }) {
    return request<UnderwritingApplicationSnapshot>('/api/v1/underwriting/applications', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },

  getApplication(applicationId: string) {
    return request<UnderwritingApplicationSnapshot>(`/api/v1/underwriting/applications/${applicationId}`)
  },

  startWorkflow(applicationId: string, opts: { simulation_speed?: number; fault_mode?: FaultMode } = {}) {
    return request<{ application_id: string; started: boolean }>(`/api/v1/underwriting/applications/${applicationId}/start`, {
      method: 'POST',
      body: JSON.stringify({
        simulation_speed: opts.simulation_speed ?? 1.0,
        fault_mode: opts.fault_mode ?? 'none',
      }),
    })
  },

  pauseWorkflow(applicationId: string) {
    return request<{ application_id: string; is_paused: boolean }>(`/api/v1/underwriting/applications/${applicationId}/pause`, {
      method: 'POST',
    })
  },

  resumeWorkflow(applicationId: string) {
    return request<{ application_id: string; is_paused: boolean }>(`/api/v1/underwriting/applications/${applicationId}/resume`, {
      method: 'POST',
    })
  },

  resetApplication(applicationId: string) {
    return request<UnderwritingApplicationSnapshot>(`/api/v1/underwriting/applications/${applicationId}/reset`, {
      method: 'POST',
    })
  },

  grantConsent(payload: { application_id: string; consent_type: ConsentType; scope: string; purpose: string; expires_in_days?: number }) {
    return request<ConsentRecord>('/api/v1/consents', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },

  revokeConsent(consentId: string, reason = 'Customer withdrew consent in Underwriting Portal') {
    return request<ConsentRecord>(`/api/v1/consents/${consentId}/revoke`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    })
  },

  retrieveIncomeTax(applicationId: string, opts: { simulation_speed?: number; fault_mode?: FaultMode } = {}) {
    return request<{ application_id: string; started: boolean }>(`/api/v1/income-tax/${applicationId}/retrieve`, {
      method: 'POST',
      body: JSON.stringify({
        simulation_speed: opts.simulation_speed ?? 1.0,
        fault_mode: opts.fault_mode ?? 'none',
      }),
    })
  },

  retrieveMedical(applicationId: string, opts: { simulation_speed?: number; fault_mode?: FaultMode } = {}) {
    return request<{ application_id: string; started: boolean }>(`/api/v1/medical/${applicationId}/retrieve`, {
      method: 'POST',
      body: JSON.stringify({
        simulation_speed: opts.simulation_speed ?? 1.0,
        fault_mode: opts.fault_mode ?? 'none',
      }),
    })
  },

  submitQuestionnaire(applicationId: string, answers: Record<string, unknown>) {
    return request<{ id: string; is_complete: boolean }>(`/api/v1/underwriting/${applicationId}/questionnaire`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    })
  },

  getExecution(executionId: string) {
    return request<AgentExecutionRecord>(`/api/v1/agents/executions/${executionId}`)
  },

  retryExecution(executionId: string) {
    return request<{ execution_id: string; retried: boolean }>(`/api/v1/agents/executions/${executionId}/retry`, {
      method: 'POST',
    })
  },

  submitHumanReview(
    applicationId: string,
    payload: {
      decision: 'APPROVE_FOR_ISSUE' | 'REQUEST_ADDITIONAL_INFO' | 'COUNTER_OFFER' | 'DECLINE'
      rationale: string
      conditions?: string[]
      counter_offer_sum_assured?: number | null
    },
  ) {
    return request<HumanReviewRecord>(`/api/v1/underwriting/${applicationId}/human-review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
}
