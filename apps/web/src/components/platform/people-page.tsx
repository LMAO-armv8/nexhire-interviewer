'use client'
import type { AccountStatus, PlatformOrganization, PlatformPeoplePage, PlatformPerson, Role } from '@app/contracts'
import { Plus, Users } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { Person } from '@/components/recruiter/candidate-list'
import { Badge, type Tone } from '@/components/recruiter/labels'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, Failed, FilterSelect, PageHeader, SearchBox } from '@/components/workspace/page'
import { Cell, DataTable, None, Pages, Row, TableLoading } from '@/components/workspace/table'
import { useWorkspace } from '@/components/workspace/workspace'
import { useFilters } from '@/lib/use-filters'
import { useLoad } from '@/lib/use-load'
import { shortDate } from '@/lib/utils'
import { ChangeStatus, Invite, useDialog } from './forms'

const STATUS: Record<AccountStatus, { name: string; tone: Tone }> = { INVITED: { name: 'Invited', tone: 'warning' }, ACTIVE: { name: 'Active', tone: 'good' }, DISABLED: { name: 'Disabled', tone: 'bad' } }
const ANY_STATUS: [string, string][] = [['', 'All accounts'], ...Object.entries(STATUS).map(([value, { name }]): [string, string] => [value, name])]

export function PlatformPeople({ role }: { role: 'RECRUITER' | 'CANDIDATE' }) {
  const { onAuthError } = useWorkspace()
  const recruiter = role === 'RECRUITER'
  const { values, set } = useFilters({ search: '', status: '', organizationId: '' })
  const { data: organizations } = useLoad<PlatformOrganization[]>('/platform/organizations', recruiter, onAuthError)
  const { data, error, load } = useLoad<PlatformPeoplePage>(`/platform/people?${new URLSearchParams({ role, ...values })}`, true, onAuthError)
  const dialog = useDialog<'invite'>()
  return (
    <>
      <PageHeader title={recruiter ? 'Recruiters' : 'Candidates'}
        description={recruiter ? 'People who hire for an organization. A new one gets an invitation by email.' : 'Everyone who registered as a candidate. Your visits are logged. Resumes and phone numbers stay with the recruiters.'}
        actions={recruiter && <Button onClick={() => dialog.show('invite')} disabled={!organizations}><Plus aria-hidden />Invite recruiter</Button>} />
      <Card>
        <div className="flex flex-wrap gap-3 border-b p-4 sm:px-6">
          <SearchBox label="Search by name or email" value={values.search} onChange={(search) => set({ search })} />
          {recruiter && <FilterSelect key={organizations ? 'names' : 'empty'} label="Organization" value={values.organizationId} onChange={(organizationId) => set({ organizationId })} options={[['', 'All organizations'], ...(organizations ?? []).map((o): [string, string] => [o.id, o.name])]} />}
          <FilterSelect label="Status" value={values.status} onChange={(status) => set({ status })} options={recruiter ? ANY_STATUS : ANY_STATUS.filter(([value]) => value !== 'INVITED')} />
        </div>
        <PeopleTable role={role} data={data} error={error} load={load} onPage={(page) => set({ page: String(page) })} />
      </Card>
      {dialog.open && organizations && <Invite kind="recruiter" organizations={organizations} onClose={dialog.close} onDone={() => { dialog.close(); void load() }} />}
    </>
  )
}

/** The administrators, for the settings. */
export function PlatformStaff() {
  const { onAuthError } = useWorkspace()
  const [page, setPage] = useState(1)
  const { data, error, load } = useLoad<PlatformPeoplePage>(`/platform/people?role=PLATFORM_ADMIN&page=${page}`, true, onAuthError)
  const dialog = useDialog<'invite'>()
  return (
    <Card>
      <CardHeader><CardTitle>Platform admins</CardTitle><Button size="sm" onClick={() => dialog.show('invite')}><Plus aria-hidden />Invite admin</Button></CardHeader>
      <PeopleTable role="PLATFORM_ADMIN" data={data} error={error} load={load} onPage={setPage} />
      {dialog.open && <Invite kind="admin" onClose={dialog.close} onDone={() => { dialog.close(); void load() }} />}
    </Card>
  )
}

function PeopleTable({ role, data, error, load, onPage }: { role: Role; data: PlatformPeoplePage | null; error: string | null; load: () => Promise<void>; onPage: (page: number) => void }) {
  const { account } = useWorkspace()
  const dialog = useDialog<PlatformPerson>()
  if (error) return <CardContent><Failed error={error} retry={load} /></CardContent>
  if (!data) return <TableLoading />
  if (data.entries.length === 0) return <Empty icon={Users} title="Nobody matches">Change the search or the filter.</Empty>
  const candidate = role === 'CANDIDATE'
  return (
    <>
      <DataTable label="People table" columns={[{ name: 'Name' }, ...(role === 'RECRUITER' ? [{ name: 'Organization' }, { name: 'Role', wide: true }] : candidate ? [{ name: 'Applications', right: true }, { name: 'Interviews', right: true }] : []), { name: 'Status' }, { name: candidate ? 'Registered' : 'Invited on', wide: true }, { name: 'Actions', hidden: true }]}>
        {data.entries.map((u) => (
          <Row key={u.id}>
            <Cell><Person name={u.fullName} email={u.email} /></Cell>
            {role === 'RECRUITER' && <><Cell>{u.organizations.map((o) => o.name).join(', ') || <None />}</Cell><Cell wide>{u.organizations.some((o) => o.organizationRole === 'ORG_ADMIN') ? 'Organization admin' : 'Recruiter'}</Cell></>}
            {candidate && <><Cell right>{u.applications}</Cell><Cell right>{u.interviews}</Cell></>}
            <Cell><Badge tone={STATUS[u.status].tone}>{STATUS[u.status].name}</Badge></Cell>
            <Cell wide nowrap>{shortDate(u.createdAt)}</Cell>
            <Cell right nowrap>
              <div className="flex justify-end gap-2">
                {candidate && u.interviews > 0 && <Button asChild size="sm" variant="outline"><Link href={`/admin/interviews?search=${encodeURIComponent(u.email)}`} aria-label={`Interviews of ${u.fullName}`}>Interviews</Link></Button>}
                {u.id === account.id ? <span className="text-muted-foreground">You</span>
                  : <Button size="sm" variant={u.status === 'DISABLED' ? 'outline' : 'destructive'} onClick={() => dialog.show(u)} aria-label={`${u.status === 'DISABLED' ? 'Enable' : 'Disable'} ${u.fullName}`}>{u.status === 'DISABLED' ? 'Enable' : 'Disable'}</Button>}
              </div>
            </Cell>
          </Row>
        ))}
      </DataTable>
      <Pages label="Pages of people" page={data.page} total={data.total} pageSize={data.pageSize} onChange={onPage} />
      {dialog.open && <ChangeStatus user={dialog.open} onClose={dialog.close} onDone={() => { dialog.close(); void load() }} />}
    </>
  )
}
