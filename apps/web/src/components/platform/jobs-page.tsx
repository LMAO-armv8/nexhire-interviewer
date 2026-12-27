'use client'
import type { PlatformJobPage, PlatformOrganization } from '@app/contracts'
import { Briefcase } from 'lucide-react'
import { Badge } from '@/components/recruiter/labels'
import { Card, CardContent } from '@/components/ui/card'
import { Empty, Failed, FilterSelect, PageHeader, SearchBox } from '@/components/workspace/page'
import { Cell, DataTable, Pages, Row, TableLoading } from '@/components/workspace/table'
import { useWorkspace } from '@/components/workspace/workspace'
import { useFilters } from '@/lib/use-filters'
import { useLoad } from '@/lib/use-load'
import { shortDate } from '@/lib/utils'

export function PlatformJobs() {
  const { onAuthError } = useWorkspace()
  const { values, set, query } = useFilters({ search: '', organizationId: '', status: '' })
  const { data: organizations } = useLoad<PlatformOrganization[]>('/platform/organizations', true, onAuthError)
  const { data, error, load } = useLoad<PlatformJobPage>(`/platform/jobs?${query}`, true, onAuthError)
  return (
    <>
      <PageHeader title="Jobs" description="The jobs of all organizations. Only their recruiters can change them." />
      <Card>
        <div className="flex flex-wrap gap-3 border-b p-4 sm:px-6">
          <SearchBox label="Search by job title" value={values.search} onChange={(search) => set({ search })} />
          <FilterSelect key={organizations ? 'names' : 'empty'} label="Organization" value={values.organizationId} onChange={(organizationId) => set({ organizationId })} options={[['', 'All organizations'], ...(organizations ?? []).map((o): [string, string] => [o.id, o.name])]} />
          <FilterSelect label="Status" value={values.status} onChange={(status) => set({ status })} options={[['', 'All jobs'], ['OPEN', 'Open'], ['CLOSED', 'Closed']]} />
        </div>
        {error ? <CardContent><Failed error={error} retry={load} /></CardContent> : !data ? <TableLoading />
          : data.entries.length === 0 ? <Empty icon={Briefcase} title="No job found">Recruiters create jobs in their own workspace.</Empty> : (
            <DataTable label="Jobs table" columns={[{ name: 'Job' }, { name: 'Organization' }, { name: 'Tested skills', wide: true }, { name: 'Applicants', right: true }, { name: 'Interviews completed', right: true }, { name: 'Status' }, { name: 'Created', wide: true }]}>
              {data.entries.map((j) => (
                <Row key={j.id}>
                  <Cell className="font-medium">{j.title}</Cell><Cell>{j.organization.name}</Cell><Cell wide className="max-w-72">{j.skills.join(', ')}</Cell><Cell right>{j.applicants}</Cell><Cell right>{j.completed}</Cell>
                  <Cell><Badge tone={j.status === 'OPEN' ? 'good' : 'plain'}>{j.status === 'OPEN' ? 'Open' : 'Closed'}</Badge></Cell><Cell wide nowrap>{shortDate(j.createdAt)}</Cell>
                </Row>
              ))}
            </DataTable>
          )}
        {data && <Pages label="Pages of jobs" page={data.page} total={data.total} pageSize={data.pageSize} onChange={(page) => set({ page: String(page) })} />}
      </Card>
    </>
  )
}
