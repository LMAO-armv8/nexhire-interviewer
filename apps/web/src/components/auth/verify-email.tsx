'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { SubmitButton } from '@/components/fields'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { api, messageOf } from '@/lib/api'
import { useLinkToken } from '@/lib/use-link-token'
import { AuthShell } from './auth-shell'

/** Needs a click, because mail scanners open links and would use up the token. */
export function VerifyEmail() {
  const router = useRouter()
  const tokenHash = useLinkToken()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirm() {
    setPending(true)
    setError(null)
    try {
      await api('POST', '/auth/candidate/verify-email', { tokenHash })
      router.replace('/candidate/login?reason=verified')
    } catch (e) {
      setError(messageOf(e))
      setPending(false)
    }
  }
  const shown = tokenHash === null ? 'This link is not complete. Open it again from the email.' : error
  return (
    <AuthShell portal="candidate" title="Confirm your email" intro="Select the button to finish creating your account." footer={<>Link not working? <TextLink href="/candidate/login">Sign in</TextLink> to get a new one.</>}>
      <div className="grid gap-5">
        {shown && <Alert variant="destructive">{shown}</Alert>}
        {tokenHash !== null && <SubmitButton type="button" pending={pending || tokenHash === undefined} onClick={confirm}>Confirm email</SubmitButton>}
      </div>
    </AuthShell>
  )
}
