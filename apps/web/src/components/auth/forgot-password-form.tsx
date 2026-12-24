'use client'
import { useState } from 'react'
import { SubmitButton, TextField } from '@/components/fields'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { api } from '@/lib/api'
import { emailSchema } from '@/lib/schemas'
import type { Portal } from '@/lib/use-account'
import { useApiForm } from '@/lib/use-api-form'
import { AuthShell } from './auth-shell'

export function ForgotPasswordForm({ portal }: { portal: Portal }) {
  const [sent, setSent] = useState(false)
  const { form, error, onSubmit, pending } = useApiForm(emailSchema, { email: '' }, async (values) => {
    await api('POST', `/auth/${portal}/forgot-password`, values)
    setSent(true)
  })
  return (
    <AuthShell portal={portal} title="Reset your password" intro="Enter your email and we will send you a link to choose a new password." footer={<TextLink href={`/${portal}/login`}>Back to sign in</TextLink>}>
      {sent ? <Alert>If that address has an account, a reset link is on its way. It can take a few minutes.</Alert> : (
        <form method="post" onSubmit={onSubmit} noValidate className="grid gap-5">
          {error && <Alert variant="destructive">{error.message}</Alert>}
          <TextField label="Email" type="email" autoComplete="username" error={form.formState.errors.email?.message} registration={form.register('email')} />
          <SubmitButton pending={pending}>Send reset link</SubmitButton>
        </form>
      )}
    </AuthShell>
  )
}
