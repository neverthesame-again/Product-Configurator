import { create } from 'zustand'
import type { AuthSession, FaultMode, StepKey, UnderwritingEvent, UserRole } from '../types/underwriting'

interface UnderwritingUIState {
  activeStep: StepKey
  simulationSpeed: number
  faultMode: FaultMode
  authSession: AuthSession | null
  activeRole: UserRole
  selectedExecutionId: string | null
  liveEvents: UnderwritingEvent[]
  sseConnected: boolean
  lastError: string | null

  setActiveStep: (step: StepKey) => void
  setSimulationSpeed: (speed: number) => void
  setFaultMode: (mode: FaultMode) => void
  setAuthSession: (session: AuthSession | null) => void
  setActiveRole: (role: UserRole) => void
  setSelectedExecutionId: (id: string | null) => void
  setLiveEvents: (events: UnderwritingEvent[]) => void
  appendLiveEvent: (event: UnderwritingEvent) => void
  setSseConnected: (connected: boolean) => void
  setLastError: (error: string | null) => void
  resetTransient: () => void
}

export const useUnderwritingStore = create<UnderwritingUIState>((set) => ({
  activeStep: 'abha_medical_records',
  simulationSpeed: 1.0,
  faultMode: 'none',
  authSession: null,
  activeRole: 'customer',
  selectedExecutionId: null,
  liveEvents: [],
  sseConnected: false,
  lastError: null,

  setActiveStep: (activeStep) => set({ activeStep }),
  setSimulationSpeed: (simulationSpeed) => set({ simulationSpeed }),
  setFaultMode: (faultMode) => set({ faultMode }),
  setAuthSession: (authSession) => set({ authSession }),
  setActiveRole: (activeRole) => set({ activeRole }),
  setSelectedExecutionId: (selectedExecutionId) => set({ selectedExecutionId }),
  setLiveEvents: (liveEvents) => set({ liveEvents }),
  appendLiveEvent: (event) =>
    set((state) => {
      if (state.liveEvents.some((e) => e.sequence_no === event.sequence_no)) return state
      return { liveEvents: [...state.liveEvents, event].sort((a, b) => a.sequence_no - b.sequence_no) }
    }),
  setSseConnected: (sseConnected) => set({ sseConnected }),
  setLastError: (lastError) => set({ lastError }),
  resetTransient: () => set({ liveEvents: [], selectedExecutionId: null, lastError: null, activeStep: 'abha_medical_records' }),
}))
