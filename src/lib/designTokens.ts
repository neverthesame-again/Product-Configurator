/**
 * Centralized JavaScript design tokens mirroring `src/index.css`.
 * Use for SVG/Recharts visualizations instead of hardcoding hex colours in components.
 */

export const BRAND_COLORS = {
  navy950: '#0b152a',
  navy900: '#14233f',
  navy800: '#1f3256',
  navy700: '#2a426c',
  accent: '#0284c7',
  accentLight: '#38bdf8',
} as const

export const SEMANTIC_COLORS = {
  success: '#059669',
  info: '#0284c7',
  warning: '#d97706',
  danger: '#dc2626',
  neutral: '#64748b',
} as const

export const CHART_COLORS = {
  gridStroke: '#e2e8f0',
  axisText: '#475569',
  seriesPrimary: BRAND_COLORS.navy800,
  seriesSecondary: BRAND_COLORS.accent,
  scoreHigh: SEMANTIC_COLORS.success,
  scoreMedium: SEMANTIC_COLORS.info,
  scoreLow: SEMANTIC_COLORS.warning,
  scoreCritical: SEMANTIC_COLORS.danger,
} as const
