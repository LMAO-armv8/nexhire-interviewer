'use client'
import { useCallback, useEffect, useState } from 'react'
import { AppShell, PageLoading } from '@/components/app-shell'
import { SelectField, SubmitButton, TextField } from '@/components/fields'
import { JobList } from '@/components/recruiter/job-list'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { api, messageOf, type Role, type SessionUser } from '@/lib/api'
import { email, fullName } from '@/lib/schemas'
import { useAccount } from '@/lib/use-account'
import { useApiForm } from '@/lib/use-api-form'
import { cn } from '@/lib/utils'
import { z } from 'zod'

interface AdminProfile extends SessionUser { organizations: { id: string; name: string; organizationRole: string }[] }
interface Organization { id: string; name: string; status: string }
interface PlatformUser { id: string; fullName: string; email: string; role: Role; status: 'INVITED' | 'ACTIVE' | 'DISABLED'; organization: string | null }
type DialogName = 'recruiter' | 'admin' | 'organization'

const ROLE: Record<Role, string> = { CANDIDATE: 'Candidate', RECRUITER: 'Recruiter', PLATFORM_ADMIN: 'Platform admin' }
const STATUS = { INVITED: 'Invited', ACTIVE: 'Active', DISABLED: 'Disabled' }

export function AdminDashboard() {
  const { account, error, retry, signOut, onAuthError } = useAccount<AdminProfile>('admin')
  if (!account) return <PageLoading error={error} retry={retry} />
  return (
    <AppShell area={ROLE[account.role]} onSignOut={signOut}>
      <div>
        <h1 className="text-2xl font-semibold break-words sm:text-3xl">{account.role === 'PLATFORM_ADMIN' ? 'People and organizations' : `Welcome, ${account.fullName}`}</h1>
        <p className="mt-1 text-muted-foreground">Signed in as <span className="break-all">{account.email}</span></p>
        {account.organizations.map((o) => <p key={o.id} className="mt-1 break-words text-muted-foreground">{o.organizationRole === 'ORG_ADMIN' ? 'Organization admin' : 'Recruiter'} at <span className="font-medium text-foreground">{o.name}</span></p>)}
      </div>
      {account.role === 'PLATFORM_ADMIN' ? <Platform selfId={account.id} onAuthError={onAuthError} /> : <RecruiterHome organizations={account.organizations} onAuthError={onAuthError} />}
    </AppShell>
  )
}

const STEPS = [
  { title: 'Create a job', text: 'Describe the work and list the skills to test.' },
  { title: 'Send its link', text: 'Candidates open the link, apply with a resume and talk to the AI interviewer.' },
  { title: 'Review the results', text: 'See scores, answers and recordings. You decide who is hired.' },
]

function RecruiterHome({ organizations, onAuthError }: { organizations: AdminProfile['organizations']; onAuthError: (e: unknown) => boolean }) {
  if (organizations.length === 0) return <Alert>Your organization is not active. Contact your platform administrator.</Alert>
  return (
    <>
      <JobList organizations={organizations} onAuthError={onAuthError} />
      <Card>
        <CardHeader><CardTitle>How it works</CardTitle></CardHeader>
        <CardContent>
          <ol className="grid gap-5 sm:grid-cols-3 sm:gap-6">
            {STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-3">
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-accent font-semibold text-accent-foreground">{i + 1}</span>
                <div><p className="mt-1 font-semibold">{step.title}</p><p className="mt-1 text-muted-foreground">{step.text}</p></div>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Talent</CardTitle></CardHeader>
        <CardContent><p>These people took a test interview on their own, without applying to a job. <TextLink href="/admin/talent">See their results and contact them</TextLink>.</p></CardContent>
      </Card>
    </>
  )
}

function Platform({ selfId, onAuthError }: { selfId: string; onAuthError: (e: unknown) => boolean }) {
  const [data, setData] = useState<{ users: PlatformUser[]; organizations: Organization[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [open, setOpen] = useState<DialogName | null>(null)
  const [target, setTarget] = useState<PlatformUser | null>(null)

  const load = useCallback(async () => {
    try {
      const [users, organizations] = await Promise.all([api<PlatformUser[]>('GET', '/platform/users'), api<Organization[]>('GET', '/platform/organizations')])
      setData({ users, organizations })
      setError(null)
    } catch (e) { if (!onAuthError(e)) setError(messageOf(e)) }
  }, [onAuthError])
  useEffect(() => { void load() }, [load])

  const done = async (message: string) => {
    setOpen(null)
    setTarget(null)
    setNotice(message)
    await load()
  }

  return (
    <>
      {error && <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-3">{error}<Button variant="outline" size="sm" onClick={load}>Try again</Button></Alert>}
      {notice && <Alert>{notice}</Alert>}
      <Card>
        <CardHeader><CardTitle>Interviews</CardTitle></CardHeader>
        <CardContent><p><TextLink href="/admin/interviews">See the interviews of all organizations</TextLink>, with their status and score.</p></CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Users</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setOpen('admin')}>Invite admin</Button>
            <Button size="sm" onClick={() => setOpen('recruiter')} disabled={!data}>Invite recruiter</Button>
          </div>
        </CardHeader>
        {data ? <UserTable users={data.users} selfId={selfId} onSelect={setTarget} /> : !error && <CardContent><Skeleton className="h-40" /></CardContent>}
      </Card>
      <Card>
        <CardHeader><CardTitle>Organizations</CardTitle><Button size="sm" variant="outline" onClick={() => setOpen('organization')}>Add organization</Button></CardHeader>
        <CardContent>
          {!data ? !error && <Skeleton className="h-12" /> : data.organizations.length === 0 ? <p className="text-muted-foreground">No organizations yet. Add one before inviting recruiters.</p> : (
            <ul className="grid gap-3">{data.organizations.map((o) => <li key={o.id} className="flex justify-between gap-4"><span className="min-w-0 break-words"><TextLink href={`/admin/interviews?organizationId=${o.id}`}>{o.name}</TextLink></span><span className="text-muted-foreground">{o.status === 'ACTIVE' ? 'Active' : 'Suspended'}</span></li>)}</ul>
          )}
        </CardContent>
      </Card>

      <Dialog open={open === 'organization'} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent title="Add organization" description="Recruiters belong to one organization and see only its data."><OrganizationForm onDone={done} /></DialogContent>
      </Dialog>
      <Dialog open={open === 'admin' || open === 'recruiter'} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent title={open === 'admin' ? 'Invite platform admin' : 'Invite recruiter'} description={open === 'admin' ? 'Platform admins can manage every user and organization.' : 'They get an email with a link to set a password.'}>
          <InviteForm kind={open === 'admin' ? 'admin' : 'recruiter'} organizations={data?.organizations ?? []} onDone={done} />
        </DialogContent>
      </Dialog>
      <Dialog open={target !== null} onOpenChange={(v) => !v && setTarget(null)}>
        {target && <DialogContent title={target.status === 'DISABLED' ? `Enable ${target.fullName}?` : `Disable ${target.fullName}?`} description={target.status === 'DISABLED' ? 'They will be able to sign in again.' : 'They are signed out immediately and cannot sign in until you enable the account.'}><StatusForm user={target} onDone={done} /></DialogContent>}
      </Dialog>
    </>
  )
}

function UserTable({ users, selfId, onSelect }: { users: PlatformUser[]; selfId: string; onSelect: (u: PlatformUser) => void }) {
  return (
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Users table">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-muted-foreground">{['Name', 'Role', 'Organization', 'Status'].map((h) => <th key={h} scope="col" className="px-5 py-3 font-medium sm:px-6">{h}</th>)}<th scope="col" className="px-5 py-3"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id} className="border-b last:border-0">
              <td className="px-5 py-3 sm:px-6"><span className="block font-medium">{u.fullName}</span><span className="text-muted-foreground">{u.email}</span></td>
              <td className="px-5 py-3 whitespace-nowrap sm:px-6">{ROLE[u.role]}</td>
              <td className="px-5 py-3 sm:px-6">{u.organization ?? <span className="text-muted-foreground">None</span>}</td>
              <td className="px-5 py-3 sm:px-6"><span className={cn('rounded-md px-2 py-1 text-xs font-semibold', u.status === 'ACTIVE' ? 'bg-accent text-accent-foreground' : u.status === 'DISABLED' ? 'bg-destructive-soft text-destructive' : 'bg-muted text-foreground')}>{STATUS[u.status]}</span></td>
              <td className="px-5 py-3 text-right sm:px-6">{u.id === selfId ? <span className="text-muted-foreground">You</span> : <Button size="sm" variant={u.status === 'DISABLED' ? 'outline' : 'destructive'} onClick={() => onSelect(u)} aria-label={`${u.status === 'DISABLED' ? 'Enable' : 'Disable'} ${u.fullName}`}>{u.status === 'DISABLED' ? 'Enable' : 'Disable'}</Button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

type Done = (message: string) => Promise<void>

function OrganizationForm({ onDone }: { onDone: Done }) {
  const { form, error, onSubmit, pending } = useApiForm(z.object({ name: z.string().trim().min(2, 'Enter a name.').max(120, 'Use 120 characters or fewer.') }), { name: '' }, async (values) => {
    await api('POST', '/platform/organizations', values)
    await onDone(`${values.name} was added.`)
  })
  return (
    <form method="post" onSubmit={onSubmit} noValidate className="grid gap-5">
      {error && <Alert variant="destructive">{error.message}</Alert>}
      <TextField label="Organization name" autoComplete="off" error={form.formState.errors.name?.message} registration={form.register('name')} />
      <SubmitButton pending={pending}>Add organization</SubmitButton>
    </form>
  )
}

const inviteSchema = (recruiter: boolean) => z.object({ fullName, email, organizationId: recruiter ? z.string().min(1, 'Choose an organization.') : z.string() })

function InviteForm({ kind, organizations, onDone }: { kind: 'admin' | 'recruiter'; organizations: Organization[]; onDone: Done }) {
  const recruiter = kind === 'recruiter'
  const { form, error, onSubmit, pending } = useApiForm(inviteSchema(recruiter), { fullName: '', email: '', organizationId: '' }, async ({ organizationId, ...person }) => {
    await api('POST', recruiter ? '/platform/recruiters' : '/platform/admins', recruiter ? { ...person, organizationId } : person)
    await onDone(`Invitation sent to ${person.email}.`)
  })
  const { errors } = form.formState
  const active = organizations.filter((o) => o.status === 'ACTIVE')
  if (recruiter && active.length === 0) return <Alert>Add an organization first, then invite recruiters to it.</Alert>
  return (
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
  )
}

function StatusForm({ user, onDone }: { user: PlatformUser; onDone: Done }) {
  const enable = user.status === 'DISABLED'
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function confirm() {
    setPending(true)
    try {
      await api('PATCH', `/platform/users/${user.id}/status`, { status: enable ? 'ACTIVE' : 'DISABLED' })
      await onDone(`${user.fullName} is now ${enable ? 'active' : 'disabled'}.`)
    } catch (e) { setError(messageOf(e)); setPending(false) }
  }
  return (
    <div className="grid gap-4">
      {error && <Alert variant="destructive">{error}</Alert>}
      <SubmitButton type="button" variant={enable ? 'default' : 'destructive'} pending={pending} onClick={confirm}>{enable ? 'Enable account' : 'Disable account'}</SubmitButton>
    </div>
  )
}
