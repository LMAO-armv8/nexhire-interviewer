import type { Metadata } from 'next'
import { AuthShell } from '@/components/auth/auth-shell'
import { LoginForm } from '@/components/auth/login-form'

export const metadata: Metadata = { title: 'Team sign in' }

export default async function Page({ searchParams }: { searchParams: Promise<{ reason?: string | string[] }> }) {
  const { reason } = await searchParams
  return (
    <AuthShell portal="admin" title="Team sign in" intro="For recruiters and platform administrators.">
      <LoginForm portal="admin" reason={typeof reason === 'string' ? reason : undefined} />
    </AuthShell>
  )
}
