'use client'
import { useState } from 'react'
import { AppShell, PageLoading } from '@/components/app-shell'
import { ApplicationsCard } from '@/components/candidate/applications-card'
import { OpenInterviewsCard } from '@/components/open-interview/open-interviews-card'
import { SubmitButton, TextField } from '@/components/fields'
import { UnsentRecording } from '@/components/interview/unsent-recording'
import { Alert } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api } from '@/lib/api'
import { profileSchema } from '@/lib/schemas'
import { useAccount } from '@/lib/use-account'
import { useApiForm } from '@/lib/use-api-form'

interface Profile { id: string; fullName: string; email: string; phone: string | null; headline: string; location: string }

export function CandidateDashboard() {
  const { account, setAccount, error, retry, signOut, onAuthError } = useAccount<Profile>('candidate')
  if (!account) return <PageLoading error={error} retry={retry} />
  return (
    <AppShell area="Candidate" onSignOut={signOut}>
      <div>
        <h1 className="text-2xl font-semibold break-words sm:text-3xl">Welcome, {account.fullName}</h1>
        <p className="mt-1 text-muted-foreground">Signed in as <span className="break-all">{account.email}</span></p>
      </div>
      <UnsentRecording />
      <ApplicationsCard onAuthError={onAuthError} />
      <OpenInterviewsCard onAuthError={onAuthError} />
      <ProfileCard profile={account} onSaved={setAccount} onAuthError={onAuthError} />
    </AppShell>
  )
}

function ProfileCard({ profile, onSaved, onAuthError }: { profile: Profile; onSaved: (p: Profile) => void; onAuthError: (e: unknown) => boolean }) {
  const [saved, setSaved] = useState(false)
  const { form, error, onSubmit, pending } = useApiForm(profileSchema, { fullName: profile.fullName, phone: profile.phone ?? '', headline: profile.headline, location: profile.location }, async (values) => {
    setSaved(false)
    try {
      const next = await api<Profile>('PATCH', '/candidate/profile', values)
      form.reset({ fullName: next.fullName, phone: next.phone ?? '', headline: next.headline, location: next.location })
      onSaved(next)
      setSaved(true)
    } catch (e) { if (!onAuthError(e)) throw e }
  })
  const { errors, isDirty } = form.formState
  return (
    <Card>
      <CardHeader><CardTitle>Your profile</CardTitle></CardHeader>
      <CardContent>
        <form method="post" onSubmit={onSubmit} noValidate className="grid gap-5">
          {error ? <Alert variant="destructive">{error.message}</Alert> : saved && !isDirty && <Alert>Profile saved.</Alert>}
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField label="Full name" autoComplete="name" error={errors.fullName?.message} registration={form.register('fullName')} />
            <TextField label="Phone" type="tel" autoComplete="tel" hint="Include the country code." error={errors.phone?.message} registration={form.register('phone')} />
            <TextField label="Headline" hint="For example, your current role." error={errors.headline?.message} registration={form.register('headline')} />
            <TextField label="Location" autoComplete="address-level2" error={errors.location?.message} registration={form.register('location')} />
          </div>
          <SubmitButton pending={pending} className="justify-self-start">Save profile</SubmitButton>
        </form>
      </CardContent>
    </Card>
  )
}
