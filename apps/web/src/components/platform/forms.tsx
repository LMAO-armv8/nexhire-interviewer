'use client'
import type { PlatformOrganization, PlatformPerson } from '@app/contracts'
import { useState } from 'react'
import { z } from 'zod'
import { SelectField, SubmitButton, TextField } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { useWorkspace } from '@/components/workspace/workspace'
import { api } from '@/lib/api'
import { email, fullName } from '@/lib/schemas'
import { useAction } from '@/lib/use-action'
import { useApiForm } from '@/lib/use-api-form'

interface DialogProps { onClose: () => void; /** After the change was saved. */ onDone: () => void }

export function AddOrganization({ onClose, onDone }: DialogProps) {
  const { notify } = useWorkspace()
  const { form, error, onSubmit, pending } = useApiForm(z.object({ name: z.string().trim().min(2, 'Enter a name.').max(120, 'Use 120 characters or fewer.') }), { name: '' }, async (values) => {
    await api('POST', '/platform/organizations', values)
    notify(`${values.name} was added.`)
    onDone()
  })
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title="Add organization" description="Recruiters belong to one organization and see only its data.">
        <form method="post" onSubmit={onSubmit} noValidate className="grid gap-5">
          {error && <Alert variant="destructive">{error.message}</Alert>}
          <TextField label="Organization name" autoComplete="off" error={form.formState.errors.name?.message} registration={form.register('name')} />
          <SubmitButton pending={pending}>Add organization</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const inviteSchema = (recruiter: boolean) => z.object({ fullName, email, organizationId: recruiter ? z.string().min(1, 'Choose an organization.') : z.string() })

export function Invite({ kind, organizations = [], onClose, onDone }: DialogProps & { kind: 'admin' | 'recruiter'; organizations?: PlatformOrganization[] }) {
  const { notify } = useWorkspace()
  const recruiter = kind === 'recruiter'
  const { form, error, onSubmit, pending } = useApiForm(inviteSchema(recruiter), { fullName: '', email: '', organizationId: '' }, async ({ organizationId, ...person }) => {
    await api('POST', recruiter ? '/platform/recruiters' : '/platform/admins', recruiter ? { ...person, organizationId } : person)
    notify(`Invitation sent to ${person.email}.`)
    onDone()
  })
  const { errors } = form.formState
  const active = organizations.filter((o) => o.status === 'ACTIVE')
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title={recruiter ? 'Invite recruiter' : 'Invite platform admin'} description={recruiter ? 'They get an email with a link to set a password.' : 'Platform admins can manage every user and organization.'}>
        {recruiter && active.length === 0 ? <Alert>Add an organization first, then invite recruiters to it.</Alert> : (
          <form method="post" onSubmit={onSubmit} noValidate className="grid gap-5">
            {error && <Alert variant="destructive">{error.message}</Alert>}
            <TextField label="Full name" autoComplete="off" error={errors.fullName?.message} registration={form.register('fullName')} />
            <TextField label="Work email" type="email" autoComplete="off" error={errors.email?.message} registration={form.register('email')} />
            {recruiter && (
              <SelectField label="Organization" error={errors.organizationId?.message} registration={form.register('organizationId')}>
                <option value="">Choose an organization</option>
                {active.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </SelectField>
            )}
            <SubmitButton pending={pending}>Send invitation</SubmitButton>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** Asks before an account is disabled or enabled. */
export function ChangeStatus({ user, onClose, onDone }: DialogProps & { user: PlatformPerson }) {
  const { notify, onAuthError } = useWorkspace()
  const { pending, error, run } = useAction(onAuthError)
  const enable = user.status === 'DISABLED'
  const [title, about, button] = enable ? [`Enable ${user.fullName}?`, 'They will be able to sign in again.', 'Enable account']
    : [`Disable ${user.fullName}?`, 'They are signed out immediately and cannot sign in until you enable the account.', 'Disable account']
  const change = () => run(async () => {
    await api('PATCH', `/platform/users/${user.id}/status`, { status: enable ? 'ACTIVE' : 'DISABLED' })
    notify(`${user.fullName} is now ${enable ? 'active' : 'disabled'}.`)
    onDone()
  })
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title={title} description={about}>
        <div className="grid gap-4">
          {error && <Alert variant="destructive">{error}</Alert>}
          <SubmitButton type="button" variant={enable ? 'default' : 'destructive'} pending={pending} onClick={change}>{button}</SubmitButton>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Which dialog of a page is open. */
export const useDialog = <T,>() => {
  const [open, setOpen] = useState<T | null>(null)
  return { open, show: setOpen, close: () => setOpen(null) }
}
