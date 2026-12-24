'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { PasswordField, SubmitButton, TextField } from '@/components/fields'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { api, messageOf } from '@/lib/api'
import { afterSignIn } from '@/lib/job-to-apply'
import { loginSchema } from '@/lib/schemas'
import type { Portal } from '@/lib/use-account'
import { useApiForm } from '@/lib/use-api-form'

const NOTICES: Record<string, string> = {
  expired: 'Sign in to continue.',
  disabled: 'This account has been disabled. Contact support for help.',
  portal: 'That account does not have access to this area. Sign in with a different one.',
  verified: 'Your email is confirmed. You can sign in now.',
  password: 'Your password is set. Sign in with it now.',
}

export function LoginForm({ portal, reason }: { portal: Portal; reason?: string }) {
  const router = useRouter()
  const [resent, setResent] = useState<string | null>(null)
  const { form, error, onSubmit, pending } = useApiForm(loginSchema, { email: '', password: '' }, async (values) => {
    setResent(null)
    await api('POST', `/auth/${portal}/login`, values)
    router.replace(portal === 'candidate' ? afterSignIn() : '/admin/dashboard')
  })
  const notice = reason && Object.hasOwn(NOTICES, reason) ? NOTICES[reason] : null
  const { errors } = form.formState

  async function resend() {
    try {
      await api('POST', '/auth/candidate/resend-verification', { email: form.getValues('email') })
      setResent('We sent a new confirmation link. Check your inbox.')
    } catch (e) { setResent(messageOf(e)) }
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="grid gap-5">
      {error ? <Alert variant="destructive">{error.message}</Alert> : notice && <Alert variant={reason === 'disabled' || reason === 'portal' ? 'destructive' : 'default'}>{notice}</Alert>}
      {error?.code === 'EMAIL_NOT_VERIFIED' && (resent ? <Alert>{resent}</Alert> : <Button type="button" variant="outline" onClick={resend}>Send a new confirmation link</Button>)}
      <TextField label="Email" type="email" autoComplete="username" error={errors.email?.message} registration={form.register('email')} />
      <PasswordField label="Password" autoComplete="current-password" error={errors.password?.message} registration={form.register('password')} />
      <SubmitButton pending={pending}>Sign in</SubmitButton>
      <p className="text-sm"><TextLink href={`/${portal}/forgot-password`}>Forgot your password?</TextLink></p>
    </form>
  )
}
