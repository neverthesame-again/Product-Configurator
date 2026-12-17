import * as React from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { FaultMode, UnderwritingApplicationSnapshot, UserRole } from '../types/underwriting'
import { formatINR } from '../utils/format'

interface Props {
  app: UnderwritingApplicationSnapshot
  sseConnected: boolean
  simulationSpeed: number
  faultMode: FaultMode
  activeRole: UserRole
  busy: boolean
  onStartDemo: () => void
  onPause: () => void
  onResume: () => void
  onReset: () => void
  onSpeedChange: (speed: number) => void
  onFaultModeChange: (mode: FaultMode) => void
  onRoleChange: (role: UserRole) => void
}

export function ApplicationHeader({
  app,
  sseConnected,
  simulationSpeed,
  faultMode,
  activeRole,
  busy,
  onStartDemo,
  onPause,
  onResume,
  onReset,
  onSpeedChange,
  onFaultModeChange,
  onRoleChange,
}: Props) {
  return (
    <div className="space-y-3">
      {/* Top breadcrumb + environment badge */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="mb-1 flex items-center gap-1.5 text-xs text-slate-500">
            <Link to="/dashboard" className="hover:text-navy-800">Home</Link>
            <ChevronRight className="size-3.5" />
            <Link to="/illustrations" className="hover:text-navy-800">Illustrations</Link>
            <ChevronRight className="size-3.5" />
            <span className="font-medium text-navy-900">Agentic Underwriting</span>
          </nav>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-navy-950">
              Agentic AI Life Insurance Underwriting
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-800">
              <ShieldAlert className="size-3" />
              {app.environment} · Synthetic Data
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                sseConnected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-100 text-slate-600',
              )}
            >
              {sseConnected ? <Wifi className="size-3" /> : <WifiOff className="size-3" />}
              {sseConnected ? 'SSE Live' : 'Reconnecting'}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Application <span className="font-mono font-medium text-slate-700">{app.application_number}</span>
            {app.quote_id ? <> · Quote <span className="font-mono">{app.quote_id}</span></> : null}
            {' · '}
            <span className="font-medium text-slate-700">{app.customer.full_name}</span> (Age {app.customer.age})
            {' · '}
            {app.product_name} · SA {formatINR(app.requested_sum_assured)}
          </p>
        </div>

        <Button asChild variant="outline" size="sm">
          <Link to="/illustrations">
            <ArrowLeft className="size-3.5" /> Back to Illustrations
          </Link>
        </Button>
      </div>

      {/* Live Demo Orchestration Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={onStartDemo}
            disabled={busy || app.is_running}
            className="bg-navy-900 text-white hover:bg-navy-800"
          >
            <Sparkles className="size-3.5" />
            {app.is_running ? 'Agents Running…' : 'Start Underwriting'}
          </Button>

          {app.is_paused ? (
            <Button size="sm" variant="outline" onClick={onResume} disabled={busy}>
              <Play className="size-3.5 text-emerald-600" /> Resume
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={onPause} disabled={busy || !app.is_running}>
              <Pause className="size-3.5 text-amber-600" /> Pause
            </Button>
          )}

          <Button size="sm" variant="outline" onClick={onReset} disabled={busy}>
            <RotateCcw className="size-3.5" /> Restart Workflow
          </Button>

          <span className="hidden h-5 w-px bg-slate-200 sm:inline-block" aria-hidden />

          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <Activity className="size-3.5 text-blue-600" />
            <span>Overall:</span>
            <span className="font-semibold text-navy-900">{app.overall_progress_percentage}%</span>
            <span className="text-slate-400">({app.completed_steps}/{app.total_steps} steps)</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <label className="flex items-center gap-1.5 text-slate-600">
            <span>Speed:</span>
            <select
              aria-label="Simulation speed"
              value={simulationSpeed}
              onChange={(e) => onSpeedChange(Number(e.target.value))}
              className="h-7 rounded border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-800"
            >
              <option value={0.5}>0.5x (Slow)</option>
              <option value={1}>1x (Realistic)</option>
              <option value={1.5}>1.5x</option>
              <option value={2}>2x (Fast)</option>
              <option value={4}>4x</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-slate-600">
            <span>Scenario:</span>
            <select
              aria-label="Fault simulation mode"
              value={faultMode}
              onChange={(e) => onFaultModeChange(e.target.value as FaultMode)}
              className="h-7 rounded border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-800"
            >
              <option value="none">Normal (Success)</option>
              <option value="partial_download">Partial ITR Download (Auto-Retry)</option>
              <option value="itd_timeout">ITD Gateway Timeout (Fail & Retry)</option>
              <option value="missing_document">Missing AY 2023-24 Document</option>
              <option value="expired_consent">Expired ITR Consent (Block)</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-slate-600">
            <ShieldCheck className="size-3.5 text-navy-700" />
            <span>Role:</span>
            <select
              aria-label="Demo OIDC role"
              value={activeRole}
              onChange={(e) => onRoleChange(e.target.value as UserRole)}
              className="h-7 rounded border border-navy-200 bg-navy-50 px-2 text-xs font-semibold text-navy-900"
            >
              <option value="customer">Customer (Applicant)</option>
              <option value="underwriter">Human Underwriter</option>
              <option value="admin">Admin</option>
            </select>
          </label>
        </div>
      </div>
    </div>
  )
}
