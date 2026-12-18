import * as React from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowLeft,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/form'
import { Breadcrumbs } from '@/components/page'
import { cn } from '@/lib/utils'
import type { FaultMode, UnderwritingApplicationSnapshot } from '../types/underwriting'
import { formatINR } from '../utils/format'

interface Props {
  app: UnderwritingApplicationSnapshot
  sseConnected: boolean
  simulationSpeed: number
  faultMode: FaultMode
  busy: boolean
  onStartDemo: () => void
  onPause: () => void
  onResume: () => void
  onReset: () => void
  onSpeedChange: (speed: number) => void
  onFaultModeChange: (mode: FaultMode) => void
}

export function ApplicationHeader({
  app,
  sseConnected,
  simulationSpeed,
  faultMode,
  busy,
  onStartDemo,
  onPause,
  onResume,
  onReset,
  onSpeedChange,
  onFaultModeChange,
}: Props) {
  return (
    <div className="space-y-3">
      {/* Top breadcrumb + environment badge */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <Breadcrumbs
            items={[
              { label: 'Home', to: '/explore' },
              { label: 'Illustrations', to: '/illustrations' },
              { label: 'Agentic Underwriting' },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-navy-900">
              Agentic AI Life Insurance Underwriting
            </h1>
            <span className="inline-flex h-6 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 text-xs font-semibold text-amber-900">
              <ShieldAlert className="size-3.5" aria-hidden />
              {app.environment} · Synthetic Data
            </span>
            <span
              className={cn(
                'inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-xs font-medium',
                sseConnected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-slate-100 text-slate-600',
              )}
            >
              {sseConnected ? <Wifi className="size-3.5" aria-hidden /> : <WifiOff className="size-3.5" aria-hidden />}
              {sseConnected ? 'SSE Live' : 'Reconnecting'}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Application <span className="font-mono font-semibold text-navy-900">{app.application_number}</span>
            {app.quote_id ? <> · Quote <span className="font-mono">{app.quote_id}</span></> : null}
            {' · '}
            <span className="font-medium text-slate-800">{app.customer.full_name}</span> (Age {app.customer.age})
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={onStartDemo}
            disabled={busy || app.is_running}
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
            <Activity className="size-3.5 text-sky-600" aria-hidden />
            <span>Overall:</span>
            <span className="font-semibold tabular-nums text-navy-900">{app.overall_progress_percentage}%</span>
            <span className="text-slate-500">({app.completed_steps}/{app.total_steps} steps)</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <label className="flex items-center gap-1.5 font-medium text-slate-600">
            <span>Speed:</span>
            <NativeSelect
              aria-label="Simulation speed"
              value={simulationSpeed}
              onChange={(e) => onSpeedChange(Number(e.target.value))}
              className="h-8 w-auto bg-slate-50 px-2.5 pr-6 text-xs font-medium text-slate-800"
            >
              <option value={0.5}>0.5x (Slow)</option>
              <option value={1}>1x (Realistic)</option>
              <option value={1.5}>1.5x</option>
              <option value={2}>2x (Fast)</option>
              <option value={4}>4x</option>
            </NativeSelect>
          </label>

          <label className="flex items-center gap-1.5 font-medium text-slate-600">
            <span>Scenario:</span>
            <NativeSelect
              aria-label="Fault simulation mode"
              value={faultMode}
              onChange={(e) => onFaultModeChange(e.target.value as FaultMode)}
              className="h-8 w-auto bg-slate-50 px-2.5 pr-6 text-xs font-medium text-slate-800"
            >
              <option value="none">Normal (Success)</option>
              <option value="partial_download">Partial ITR Download (Auto-Retry)</option>
              <option value="itd_timeout">ITD Gateway Timeout (Fail &amp; Retry)</option>
              <option value="missing_document">Missing AY 2023-24 Document</option>
              <option value="expired_consent">Expired ITR Consent (Block)</option>
            </NativeSelect>
          </label>
        </div>
      </div>
    </div>
  )
}
