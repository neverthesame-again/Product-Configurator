import { BadgeCheck } from 'lucide-react'
import type { Profile } from '@/types/illustration'
import { formatDOB } from '../format'

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-900">{children}</dd>
    </div>
  )
}

export function ProfileSkeleton() {
  return (
    <div className="animate-pulse space-y-3 rounded-lg border border-slate-200 bg-white p-4" aria-busy="true" aria-label="Loading profile">
      <div className="h-4 w-40 rounded bg-slate-200" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="space-y-1.5">
            <div className="h-3 w-16 rounded bg-slate-200" />
            <div className="h-4 w-24 rounded bg-slate-200" />
          </div>
        ))}
      </div>
      <div className="h-4 w-3/4 rounded bg-slate-200" />
    </div>
  )
}

/** Read-only eKYC profile. Age is computed by the backend (age last birthday). */
export function ProfileCard({ profile }: { profile: Profile }) {
  const a = profile.address
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 animate-fade-in" aria-label="Verified applicant profile">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-navy-900">{profile.name}</h3>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
          <BadgeCheck className="size-3.5" aria-hidden /> {profile.ekyc_source}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <Field label="Aadhaar">
          <span className="font-mono">{profile.aadhaar_masked}</span>
        </Field>
        <Field label="Date of birth">{formatDOB(profile.dob)}</Field>
        <Field label="Age (last birthday)">{profile.age} years</Field>
        <Field label="Gender">{profile.gender === 'F' ? 'Female' : 'Male'}</Field>
        <Field label="Address" className="col-span-2 sm:col-span-4">
          {a.house}, {a.street}, {a.locality}, {a.district}, {a.state} – {a.pin}
        </Field>
      </dl>
    </div>
  )
}
