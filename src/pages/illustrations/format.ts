const inr0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const inr2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const plain = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

/** ₹12,50,000 (Indian digit grouping). */
export const formatINR = (n: number) => inr0.format(n)
/** ₹12,345.67, used for premium lines. */
export const formatINR2 = (n: number) => inr2.format(n)

/** "1250000" -> "12,50,000" for use inside inputs. */
export function groupIndian(digits: string): string {
  return digits ? plain.format(Number(digits)) : ''
}

/** Keep digits only. */
export const digitsOnly = (v: string) => v.replace(/\D/g, '')

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function below100(n: number): string {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`
}
function below1000(n: number): string {
  const h = Math.floor(n / 100)
  const r = n % 100
  return [h ? `${ONES[h]} Hundred` : '', r ? below100(r) : ''].filter(Boolean).join(' ')
}

/** Indian number system: 12,50,000 -> "Twelve Lakh Fifty Thousand Rupees". */
export function amountInWords(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return ''
  let rest = Math.floor(n)
  const parts: string[] = []
  const crore = Math.floor(rest / 10000000)
  rest %= 10000000
  const lakh = Math.floor(rest / 100000)
  rest %= 100000
  const thousand = Math.floor(rest / 1000)
  rest %= 1000
  if (crore) parts.push(`${crore >= 100 ? below1000(crore) : below100(crore)} Crore`)
  if (lakh) parts.push(`${below100(lakh)} Lakh`)
  if (thousand) parts.push(`${below100(thousand)} Thousand`)
  if (rest) parts.push(below1000(rest))
  return `${parts.join(' ')} Rupees`
}

/** "246813579026" -> "2468 1357 9026" while typing. */
export function groupAadhaar(digits: string): string {
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ').trim()
}

export const maskAadhaar = (digits: string) => `XXXX XXXX ${digits.slice(-4)}`

/* Mirrors the backend validation so the user gets instant feedback. */
const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
]
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
]

export function verhoeffValid(num: string): boolean {
  let c = 0
  const rev = num.split('').reverse()
  for (let i = 0; i < rev.length; i++) c = D[c][P[i % 8][Number(rev[i])]]
  return c === 0
}

/** Returns an error message, or null when the Aadhaar looks valid (format and validity). */
export function aadhaarError(digits: string): string | null {
  if (digits.length === 0) return null
  if (digits.length < 12) return `${12 - digits.length} more digit${12 - digits.length === 1 ? '' : 's'} needed`
  if (digits[0] === '0' || digits[0] === '1' || !verhoeffValid(digits)) return 'Invalid Aadhaar number'
  return null
}

export function formatDOB(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export const modeLabel = (m: string) => {
  if (m === 'HALF_YEARLY') return 'Half-yearly'
  if (m === 'QUARTERLY') return 'Quarterly'
  if (m === 'MONTHLY') return 'Monthly'
  if (m === 'YEARLY') return 'Yearly'
  return m
}

export function pptLabel(p: string): string {
  if (p === 'SINGLE') return 'Single pay'
  if (p === 'REGULAR') return 'Regular pay (whole term)'
  if (p === 'LIMITED_TERM_MINUS_5') return 'Limited pay (Term − 5 yrs)'
  const m = /^LIMITED_(\d+)$/.exec(p)
  return m ? `Limited pay, ${m[1]} years` : p
}
