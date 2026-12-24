'use client'
import { useRouter } from 'next/navigation'
import { PasswordField, SubmitButton } from '@/components/fields'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { passwordSchema } from '@/lib/schemas'
import type { Portal } from '@/lib/use-account'
import { useApiForm } from '@/lib/use-api-form'
import { useLinkToken } from '@/lib/use-link-token'
import { AuthShell } from './auth-shell'

/** Used for resets, and for the first password of an invited staff member. */
export function SetPasswordForm({ portal, mode }: { portal: Portal; mode: 'reset' | 'setup' }) {
  const router = useRouter()
  const tokenHash = useLinkToken()
  const { form, error, onSubmit, pending } = useApiForm(passwordSchema, { password: '', confirmPassword: '' }, async (values) => {
    await api('POST', `/auth/${portal}/${mode}-password`, { tokenHash, ...values })
    router.replace(`/${portal}/login?reason=password`)
  })
  const { errors } = form.formState
  const dead = tokenHash === null || error?.code === 'INVALID_OR_EXPIRED_LINK'

  return (
    <AuthShell portal={portal} title={mode === 'setup' ? 'Set your password' : 'Choose a new password'} intro={mode === 'setup' ? 'This activates your account.' : 'You will be signed out on all devices.'} footer={<TextLink href={`/${portal}/login`}>Back to sign in</TextLink>}>
      {tokenHash === undefined ? <Skeleton className="h-60" /> : dead ? (
        <Alert variant="destructive">This link is invalid or has expired. <TextLink href={`/${portal}/forgot-password`}>Request a new link</TextLink></Alert>
      ) : (
        <form method="post" onSubmit={onSubmit} noValidate className="grid gap-5">
          {error && <Alert variant="destructive">{error.message}</Alert>}
          <PasswordField label="New password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number." error={errors.password?.message} registration={form.register('password')} />
          <PasswordField label="Confirm password" autoComplete="new-password" error={errors.confirmPassword?.message} registration={form.register('confirmPassword')} />
          <SubmitButton pending={pending}>Save password</SubmitButton>
        </form>
      )}
    </AuthShell>
  )
}
