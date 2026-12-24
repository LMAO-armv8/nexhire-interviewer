'use client'
import { type ReactNode, useState } from 'react'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { messageOf } from '@/lib/api'
import { BRAND } from '@/lib/brand'

export function AppShell({ area, onSignOut, children }: { area: string; onSignOut: () => Promise<void>; children: ReactNode }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function signOut() {
    setPending(true)
    setError(null)
    try { await onSignOut() } catch (e) { setError(messageOf(e)); setPending(false) }
  }
  return (
    <div className="min-h-dvh">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-5">
          <p className="font-semibold">{BRAND} <span className="ml-2 hidden border-l pl-3 font-normal text-muted-foreground sm:inline">{area}</span></p>
          <SubmitButton type="button" variant="outline" size="sm" pending={pending} onClick={signOut}>Sign out</SubmitButton>
        </div>
      </header>
      <main className="mx-auto grid max-w-5xl grid-cols-1 gap-6 px-5 py-8 sm:py-10">
        {error && <Alert variant="destructive">{error}</Alert>}
        {children}
      </main>
    </div>
  )
}

export function PageLoading({ error, retry }: { error: string | null; retry: () => void }) {
  return (
    <main className="mx-auto grid max-w-5xl gap-6 px-5 py-10">
      {error ? <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-3">{error}<Button variant="outline" size="sm" onClick={retry}>Try again</Button></Alert> : (
        <>
          <p role="status" className="sr-only">Loading your account</p>
          <Skeleton className="h-9 w-64" /><Skeleton className="h-72" />
        </>
      )}
    </main>
  )
}
