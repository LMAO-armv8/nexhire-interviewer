import type { Metadata } from 'next'
import { AuthShell } from '@/components/auth/auth-shell'
import { LoginForm } from '@/components/auth/login-form'
import { TextLink } from '@/components/text-link'

export const metadata: Metadata = { title: 'Sign in' }

export default async function Page({ searchParams }: { searchParams: Promise<{ reason?: string | string[] }> }) {
  const { reason } = await searchParams
  return (
    <AuthShell portal="candidate" title="Sign in" intro="Welcome back." footer={<>New here? <TextLink href="/candidate/register">Create an account</TextLink></>}>
      <LoginForm portal="candidate" reason={typeof reason === 'string' ? reason : undefined} />
    </AuthShell>
  )
}
