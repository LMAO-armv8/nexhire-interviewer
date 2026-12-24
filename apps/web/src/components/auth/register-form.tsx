'use client'
import { useState } from 'react'
import { PasswordField, SubmitButton, TextField } from '@/components/fields'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { api } from '@/lib/api'
import { registerSchema } from '@/lib/schemas'
import { useApiForm } from '@/lib/use-api-form'
import { AuthShell } from './auth-shell'

export function RegisterForm() {
  const [sentTo, setSentTo] = useState<string | null>(null)
  const { form, error, onSubmit, pending } = useApiForm(registerSchema, { fullName: '', email: '', password: '', confirmPassword: '' }, async (values) => {
    await api('POST', '/auth/candidate/register', values)
    setSentTo(values.email)
  })
  const { errors } = form.formState

  if (sentTo) {
    return (
      <AuthShell portal="candidate" title="Check your email" intro={<>We sent the next step to <strong className="font-semibold break-all text-foreground">{sentTo}</strong>. Open the link to confirm your address.</>} footer={<TextLink href="/candidate/login">Go to sign in</TextLink>}>
        <Alert>No email after a few minutes? Check your spam folder. If you already have an account, sign in or reset your password instead.</Alert>
      </AuthShell>
    )
  }
  return (
    <AuthShell portal="candidate" title="Create your account" intro="For candidates taking part in interviews." footer={<>Already registered? <TextLink href="/candidate/login">Sign in</TextLink></>}>
      <form method="post" onSubmit={onSubmit} noValidate className="grid gap-5">
        {error && <Alert variant="destructive">{error.message}</Alert>}
        <TextField label="Full name" autoComplete="name" error={errors.fullName?.message} registration={form.register('fullName')} />
        <TextField label="Email" type="email" autoComplete="email" error={errors.email?.message} registration={form.register('email')} />
        <PasswordField label="Password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number." error={errors.password?.message} registration={form.register('password')} />
        <PasswordField label="Confirm password" autoComplete="new-password" error={errors.confirmPassword?.message} registration={form.register('confirmPassword')} />
        <SubmitButton pending={pending}>Create account</SubmitButton>
      </form>
    </AuthShell>
  )
}
