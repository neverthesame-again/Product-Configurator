import { getCalculationEndpointBase } from '@/api/calculationApi'
import type { AgentProfile } from '@/agents/onboardingTypes'
import type { Product, ProductConfig, ValidationField, WorkflowDoc } from '@/data/mock'

export interface PersistedProductRecord {
  product: Product
  docs: WorkflowDoc[]
  config: ProductConfig
  validation: ValidationField[]
  agentProfile?: AgentProfile | null
}

const endpoint = () => `${getCalculationEndpointBase()}/products`

export const productRegistryApi = {
  async list(): Promise<PersistedProductRecord[]> {
    const res = await fetch(endpoint(), { method: 'GET' })
    if (!res.ok) throw new Error(`Failed to fetch products from local DB (${res.status})`)
    return (await res.json()) as PersistedProductRecord[]
  },

  async save(record: PersistedProductRecord): Promise<PersistedProductRecord> {
    const res = await fetch(endpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    })
    if (!res.ok) throw new Error(`Failed to save product to local DB (${res.status})`)
    return (await res.json()) as PersistedProductRecord
  },

  async update(id: string, record: PersistedProductRecord): Promise<PersistedProductRecord> {
    const res = await fetch(`${endpoint()}/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    })
    if (!res.ok) throw new Error(`Failed to update product in local DB (${res.status})`)
    return (await res.json()) as PersistedProductRecord
  },

  async remove(id: string): Promise<void> {
    const res = await fetch(`${endpoint()}/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!res.ok && res.status !== 404) {
      throw new Error(`Failed to delete product from local DB (${res.status})`)
    }
  },
}
