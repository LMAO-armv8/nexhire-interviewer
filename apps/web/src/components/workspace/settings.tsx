'use client'
import { JOB_LIMITS, RESUME } from '@app/contracts'
import { Building2, KeyRound } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { PlatformStaff } from '@/components/platform/people-page'
import { Person } from '@/components/recruiter/candidate-list'
import { Badge } from '@/components/recruiter/labels'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useLoad } from '@/lib/use-load'
import { Empty, Failed, PageHeader } from './page'
import { useWorkspace } from './workspace'

interface Member { id: string; fullName: string; email: string; organizationRole: 'ORG_ADMIN' | 'RECRUITER' }
export const MEMBER = { ORG_ADMIN: 'Organization admin', RECRUITER: 'Recruiter' }

export function StaffSettings() {
  const { account } = useWorkspace()
  const admin = account.role === 'PLATFORM_ADMIN'
  return (
    <>
      <PageHeader title="Settings" description={admin ? 'Your account, the administrators and the fixed rules of the platform.' : 'Your account and your team.'} />
      <Card>
        <CardHeader><CardTitle>Your account</CardTitle><Button asChild size="sm" variant="outline"><Link href="/admin/forgot-password"><KeyRound aria-hidden />Change password</Link></Button></CardHeader>
        <CardContent className="grid gap-4">
          <Facts items={[['Name', account.fullName], ['Email', account.email], ['Role', admin ? 'Platform admin' : 'Recruiter']]} />
          <p className="text-sm text-muted-foreground">To change the password you get an email with a link. {admin ? 'Another platform admin can disable your account.' : 'A platform admin creates and disables accounts.'}</p>
        </CardContent>
      </Card>
      {admin ? <><PlatformStaff /><Rules /></> : account.organizations.map((o) => <Team key={o.id} organization={o} />)}
      {!admin && account.organizations.length === 0 && <Card><Empty icon={Building2} title="No active organization">Contact your platform administrator.</Empty></Card>}
    </>
  )
}

const Facts = ({ items }: { items: [string, ReactNode][] }) => <dl className="grid gap-4 sm:grid-cols-3">{items.map(([name, value]) => <div key={name} className="min-w-0"><dt className="text-sm text-muted-foreground">{name}</dt><dd className="mt-0.5 font-medium break-words">{value}</dd></div>)}</dl>

function Team({ organization }: { organization: { id: string; name: string } }) {
  const { account, onAuthError } = useWorkspace()
  const { data, error, load } = useLoad<Member[]>(`/organizations/${organization.id}/members`, true, onAuthError)
  return (
    <Card>
      <CardHeader><CardTitle>Team of {organization.name}</CardTitle>{data && <p className="text-sm text-muted-foreground">{data.length} in total</p>}</CardHeader>
      {error ? <CardContent><Failed error={error} retry={load} /></CardContent> : !data ? <CardContent><Skeleton className="h-24" /></CardContent> : (
        <ul className="divide-y">{data.map((m) => <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm sm:px-6"><Person name={m.id === account.id ? `${m.fullName} (you)` : m.fullName} email={m.email} /><Badge tone={m.organizationRole === 'ORG_ADMIN' ? 'info' : 'plain'}>{MEMBER[m.organizationRole]}</Badge></li>)}</ul>
      )}
      <p className="border-t px-5 py-3 text-sm text-muted-foreground sm:px-6">All of you see the same jobs and candidates. A platform admin invites new colleagues.</p>
    </Card>
  )
}

/** Set in the code for everyone, so there is nothing to change here. */
function Rules() {
  return (
    <Card>
      <CardHeader><CardTitle>Rules of the platform</CardTitle><p className="text-sm text-muted-foreground">The same for all organizations</p></CardHeader>
      <CardContent className="grid gap-4">
        <Facts items={[
          ['Recordings', 'Deleted after 90 days'],
          ['Resumes', `PDF or DOCX, up to ${RESUME.maxBytes / 1024 / 1024} MB`],
          ['Questions in an interview', `${JOB_LIMITS.minQuestions} to ${JOB_LIMITS.maxQuestions}`],
          ['Who starts an interview', 'The candidate, without an approval'],
          ['Who decides about a candidate', 'Recruiters, never the AI'],
          ['What the AI scores', 'The meaning of answers, not accent or grammar'],
        ]} />
        <p className="text-sm text-muted-foreground">These rules are part of the program and of the consent text, so they cannot be changed here.</p>
      </CardContent>
    </Card>
  )
}
