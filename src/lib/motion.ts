import * as React from 'react'

/** Smoothly interpolates a numeric value on change for live simulator readouts. */
export function useAnimatedNumber(target: number, durationMs = 340): number {
  const [display, setDisplay] = React.useState(target)
  const fromRef = React.useRef(target)

  React.useEffect(() => {
    const start = fromRef.current
    const diff = target - start
    if (Math.abs(diff) < 0.01) {
      setDisplay(target)
      fromRef.current = target
      return
    }
    let raf = 0
    const t0 = performance.now()
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / durationMs)
      const eased = 1 - Math.pow(1 - p, 3)
      const next = start + diff * eased
      fromRef.current = next
      setDisplay(next)
      if (p < 1) {
        raf = requestAnimationFrame(step)
      } else {
        fromRef.current = target
        setDisplay(target)
      }
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, durationMs])

  return display
}

export function formatINR(value: number, compact = false): string {
  const n = Math.round(value)
  if (compact) {
    if (Math.abs(n) >= 10_000_000) return `₹${(n / 10_000_000).toFixed(2)} Cr`
    if (Math.abs(n) >= 100_000) return `₹${(n / 100_000).toFixed(2)} L`
  }
  return `₹${n.toLocaleString('en-IN')}`
}
