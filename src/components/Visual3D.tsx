import * as React from 'react'
import { HeartPulse, PiggyBank, Shield, TrendingUp } from 'lucide-react'
import { cn } from '@/lib/utils'

/* ============================================================================
 * 1. Bespoke CoverNova Insurance Brand Mark (Custom Geometric Shield-Umbrella)
 *    Clean, timeless, unmistakably insurance: a sculpted protective shield
 *    cradling a warm canopy arc & guiding life-star.
 * ========================================================================== */

export function CoverNovaLogo({ size = 34, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <defs>
        <linearGradient id="cn-shield-bg" x1="6" y1="4" x2="34" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0EA5E9" />
          <stop offset="55%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1E1B4B" />
        </linearGradient>
        <linearGradient id="cn-canopy" x1="11" y1="12" x2="29" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#BAE6FD" />
        </linearGradient>
        <linearGradient id="cn-gold" x1="16" y1="22" x2="24" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
      </defs>

      {/* Outer sculpted protection shield */}
      <path
        d="M20 3L33.5 8.2C34.4 8.55 35 9.42 35 10.38V19.6C35 28.1 28.7 34.8 20.65 37.3C20.23 37.43 19.77 37.43 19.35 37.3C11.3 34.8 5 28.1 5 19.6V10.38C5 9.42 5.6 8.55 6.5 8.2L20 3Z"
        fill="url(#cn-shield-bg)"
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="1.2"
      />

      {/* Protective umbrella canopy (classic insurance protection symbol) */}
      <path
        d="M11.5 19.8C11.9 14.9 15.55 11.5 20 11.5C24.45 11.5 28.1 14.9 28.5 19.8C26.7 18.75 24.8 18.75 23.1 19.8C21.6 18.75 18.4 18.75 16.9 19.8C15.2 18.75 13.3 18.75 11.5 19.8Z"
        fill="url(#cn-canopy)"
      />

      {/* Umbrella stem curving into a caring handle + glowing life-dot */}
      <path
        d="M20 10V26.2C20 27.6 18.9 28.7 17.5 28.7C16.35 28.7 15.4 27.95 15.15 26.9"
        stroke="url(#cn-gold)"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <circle cx="20" cy="9.2" r="1.4" fill="#FDE68A" />
    </svg>
  )
}

/* ============================================================================
 * 2. Interactive 3D Mouse-Tilt Card with Soft Luxury Specular Sheen
 * ========================================================================== */

interface Tilt3DCardProps extends React.HTMLAttributes<HTMLDivElement> {
  maxTilt?: number
  glare?: boolean
  children: React.ReactNode
}

export function Tilt3DCard({ maxTilt = 5.5, glare = true, className, children, ...rest }: Tilt3DCardProps) {
  const ref = React.useRef<HTMLDivElement>(null)
  const [transform, setTransform] = React.useState('perspective(1100px) rotateX(0deg) rotateY(0deg) translateY(0px)')
  const [glarePos, setGlarePos] = React.useState({ x: 50, y: 50, opacity: 0 })

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    const rx = (0.5 - py) * maxTilt * 2
    const ry = (px - 0.5) * maxTilt * 2
    setTransform(`perspective(1100px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-4px)`)
    if (glare) setGlarePos({ x: px * 100, y: py * 100, opacity: 1 })
  }

  const handleLeave = () => {
    setTransform('perspective(1100px) rotateX(0deg) rotateY(0deg) translateY(0px)')
    if (glare) setGlarePos((g) => ({ ...g, opacity: 0 }))
  }

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={{
        transform,
        transition: 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 260ms ease',
      }}
      className={cn('preserve-3d relative will-change-transform', className)}
      {...rest}
    >
      {children}
      {glare && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-20 rounded-[inherit] transition-opacity duration-300"
          style={{
            opacity: glarePos.opacity,
            background: `radial-gradient(circle 280px at ${glarePos.x}% ${glarePos.y}%, rgba(255,255,255,0.26), rgba(56,189,248,0.05) 45%, transparent 72%)`,
          }}
        />
      )}
    </div>
  )
}

/* ============================================================================
 * 3. Sculptural 3D Rotating Protection Centerpiece (Clean, Zero Text Clutter)
 * ========================================================================== */

export function HeroShield3D() {
  return (
    <div className="scene-3d relative mx-auto flex h-[250px] w-full max-w-[300px] select-none items-center justify-center sm:h-[270px]">
      {/* Soft ambient aura */}
      <div
        aria-hidden
        className="pointer-events-none absolute size-52 rounded-full bg-gradient-to-tr from-sky-400/20 via-indigo-500/20 to-emerald-400/18 blur-3xl"
      />

      {/* Pure 3D Gyroscopic Protection Rings */}
      <div className="preserve-3d relative flex size-56 items-center justify-center">
        {/* Outer tilted rotating protection ring */}
        <div
          aria-hidden
          className="animate-orbit-outer preserve-3d absolute inset-0 rounded-full border-[1.5px] border-dashed border-sky-300/45 shadow-[0_0_28px_rgba(56,189,248,0.2)]"
        >
          <span className="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rounded-full bg-sky-300 shadow-[0_0_14px_3px_rgba(56,189,248,0.85)]" />
          <span className="absolute -bottom-1.5 left-1/2 size-2.5 -translate-x-1/2 rounded-full bg-emerald-300 shadow-[0_0_12px_2px_rgba(52,211,153,0.85)]" />
        </div>

        {/* Middle counter-rotating ring */}
        <div
          aria-hidden
          className="animate-orbit-mid preserve-3d absolute inset-3.5 rounded-full border border-indigo-200/45"
        >
          <span className="absolute right-1 top-1/4 size-2.5 rounded-full bg-amber-300 shadow-[0_0_14px_3px_rgba(252,211,77,0.85)]" />
        </div>

        {/* Inner subtle orbital ring */}
        <div
          aria-hidden
          className="animate-orbit-inner preserve-3d absolute inset-7 rounded-full border border-white/25"
        />

        {/* 3D Gently Swaying Crystal Shield Core with Bespoke Insurance Logo */}
        <div className="animate-shield-3d preserve-3d relative z-10 flex size-24 items-center justify-center rounded-3xl border border-white/25 bg-white/10 shadow-[0_24px_48px_rgba(7,15,33,0.55)] backdrop-blur-md">
          <CoverNovaLogo size={60} className="drop-shadow-[0_6px_18px_rgba(14,165,233,0.45)]" />
        </div>
      </div>
    </div>
  )
}

/* ============================================================================
 * 4. Themed 3D Rotating Plan Orb (Compact & Refined)
 * ========================================================================== */

const ORB_PALETTES = {
  emerald: {
    outer: 'border-emerald-400/65',
    inner: 'border-teal-300/60',
    dot: 'bg-emerald-400 shadow-[0_0_8px_2px_rgba(52,211,153,0.8)]',
    core: 'from-emerald-500 to-teal-600 shadow-emerald-500/25',
    icon: HeartPulse,
  },
  amber: {
    outer: 'border-amber-400/70',
    inner: 'border-orange-300/60',
    dot: 'bg-amber-400 shadow-[0_0_8px_2px_rgba(251,191,36,0.8)]',
    core: 'from-amber-500 to-orange-500 shadow-amber-500/25',
    icon: PiggyBank,
  },
  indigo: {
    outer: 'border-indigo-400/70',
    inner: 'border-sky-300/60',
    dot: 'bg-sky-400 shadow-[0_0_8px_2px_rgba(56,189,248,0.8)]',
    core: 'from-blue-600 to-indigo-600 shadow-indigo-500/25',
    icon: Shield,
  },
  violet: {
    outer: 'border-violet-400/70',
    inner: 'border-purple-300/60',
    dot: 'bg-violet-400 shadow-[0_0_8px_2px_rgba(167,139,250,0.8)]',
    core: 'from-violet-600 to-purple-600 shadow-violet-500/25',
    icon: TrendingUp,
  },
}

export function RotatingPlanOrb({
  accent,
  size = 'md',
}: {
  accent: 'emerald' | 'amber' | 'indigo' | 'violet'
  size?: 'sm' | 'md' | 'lg'
}) {
  const palette = ORB_PALETTES[accent]
  const Icon = palette.icon

  const dims =
    size === 'lg'
      ? { box: 'size-28', core: 'size-14', icon: 'size-7', dot: 'size-2' }
      : size === 'sm'
        ? { box: 'size-10', core: 'size-6', icon: 'size-3.5', dot: 'size-1.5' }
        : { box: 'size-13', core: 'size-8', icon: 'size-4', dot: 'size-1.5' }

  return (
    <div className={cn('scene-3d relative flex shrink-0 items-center justify-center', dims.box)}>
      <div
        aria-hidden
        className={cn(
          'animate-orbit-outer preserve-3d pointer-events-none absolute inset-0 rounded-full border-[1.5px] border-dashed',
          palette.outer,
        )}
      >
        <span className={cn('absolute -top-0.5 left-1/2 -translate-x-1/2 rounded-full', dims.dot, palette.dot)} />
      </div>
      <div
        aria-hidden
        className={cn('animate-orbit-mid preserve-3d pointer-events-none absolute inset-1 rounded-full border', palette.inner)}
      />
      <div
        className={cn(
          'relative z-10 flex items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md ring-1 ring-white/30',
          dims.core,
          palette.core,
        )}
      >
        <Icon className={dims.icon} />
      </div>
    </div>
  )
}
