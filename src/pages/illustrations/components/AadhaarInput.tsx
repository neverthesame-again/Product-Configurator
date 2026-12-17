import * as React from 'react'
import { BadgeCheck, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/form'
import { FormField } from '@/components/page'
import { cn } from '@/lib/utils'
import { aadhaarError, digitsOnly, groupAadhaar, maskAadhaar } from '../format'

const OTP_LENGTH = 6

interface Props {
  value: string // digits only
  onChange: (digits: string) => void
  otpStatus: 'idle' | 'sending' | 'sent'
  otp: string
  onOtpChange: (digits: string) => void
  resendAt: number | null
  onSendOtp: () => void
  onVerify: () => void
  verifying: boolean
  serverError: string | null
  verified: boolean
}

/** Seconds left until `resendAt`, ticking once a second. */
function useCountdown(resendAt: number | null): number {
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    if (!resendAt) return
    setNow(Date.now())
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [resendAt])
  return resendAt ? Math.max(0, Math.ceil((resendAt - now) / 1000)) : 0
}

export function AadhaarInput({
  value, onChange, otpStatus, otp, onOtpChange, resendAt, onSendOtp, onVerify, verifying, serverError, verified,
}: Props) {
  const clientError = aadhaarError(value)
  const complete = value.length === 12
  const blocking = complete && clientError !== null
  const sent = otpStatus === 'sent'
  const sending = otpStatus === 'sending'
  const canSend = complete && clientError === null && !sending && !verifying
  const wait = useCountdown(resendAt)

  return (
    <div className="space-y-3">
      <FormField
        label="Aadhaar number"
        htmlFor="aadhaar"
        required
        hint="Enter your 12-digit Aadhaar number."
      >
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-60 flex-1">
            <Input
              id="aadhaar"
              inputMode="numeric"
              autoComplete="off"
              placeholder="XXXX XXXX XXXX"
              maxLength={14}
              readOnly={verified}
              value={verified ? maskAadhaar(value) : groupAadhaar(value)}
              onChange={(e) => onChange(digitsOnly(e.target.value).slice(0, 12))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canSend && !sent) onSendOtp()
              }}
              aria-invalid={blocking || (!!serverError && !sent)}
              aria-describedby="aadhaar-msg"
              className={cn('font-mono tracking-wider', verified && 'bg-slate-50 pr-9 text-slate-700')}
            />
            {verified && <BadgeCheck className="absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-emerald-600" aria-hidden />}
          </div>
          {verified ? (
            <Button variant="outline" onClick={() => onChange('')}>Change</Button>
          ) : (
            !sent && (
              <Button onClick={onSendOtp} disabled={!canSend}>
                {sending && <LoaderCircle className="animate-spin" />}
                {sending ? 'Sending OTP…' : 'Send OTP'}
              </Button>
            )
          )}
        </div>
      </FormField>

      {/* The OTP step appears as soon as an OTP has been sent */}
      {sent && !verified && (
        <div className="space-y-2.5 rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 animate-fade-in">
          <FormField
            label={`Enter the ${OTP_LENGTH}-digit OTP`}
            htmlFor="otp"
            required
            hint={`Sent to the mobile number linked with ${maskAadhaar(value)}. It is valid for 5 minutes.`}
          >
            <div className="flex flex-wrap gap-2">
              <Input
                id="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="• • • • • •"
                maxLength={OTP_LENGTH}
                value={otp}
                onChange={(e) => onOtpChange(digitsOnly(e.target.value).slice(0, OTP_LENGTH))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && otp.length === OTP_LENGTH && !verifying) onVerify()
                }}
                aria-invalid={!!serverError}
                aria-describedby="aadhaar-msg"
                className="w-44 font-mono text-base tracking-[0.4em]"
              />
              <Button onClick={onVerify} disabled={otp.length !== OTP_LENGTH || verifying}>
                {verifying && <LoaderCircle className="animate-spin" />}
                {verifying ? 'Verifying…' : 'Verify and fetch details'}
              </Button>
              <Button variant="ghost" onClick={onSendOtp} disabled={wait > 0 || sending || verifying}>
                {wait > 0 ? `Resend OTP in ${wait}s` : 'Resend OTP'}
              </Button>
            </div>
          </FormField>
        </div>
      )}

      <p id="aadhaar-msg" aria-live="polite" className={cn('min-h-4 text-xs', blocking || serverError ? 'text-red-700' : 'text-slate-500')}>
        {serverError ?? (verified || sent ? '' : clientError)}
      </p>
    </div>
  )
}
