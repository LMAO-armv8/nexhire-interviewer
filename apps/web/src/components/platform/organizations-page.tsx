'use client'
import type { PlatformOrganization } from '@app/contracts'
import { Building2, Plus } from 'lucide-react'
import Link from 'next/link'
import { Badge } from '@/components/recruiter/labels'
import { TextLink } from '@/components/text-link'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Avatar, Empty, Failed, FilterSelect, PageHeader, SearchBox } from '@/components/workspace/page'
import { Cell, DataTable, Pages, Row, TableLoading } from '@/components/workspace/table'
import { useWorkspace } from '@/components/workspace/workspace'
import { useFilters } from '@/lib/use-filters'
import { useLoad } from '@/lib/use-load'
import { shortDate } from '@/lib/utils'
import { AddOrganization, useDialog } from './forms'

const PAGE_SIZE = 25
const ORDER: Record<string, (a: PlatformOrganization, b: PlatformOrganization) => number> = {
  name: (a, b) => a.name.localeCompare(b.name), newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
  interviews: (a, b) => b.interviews - a.interviews, candidates: (a, b) => b.candidates - a.candidates,
}

/** The API returns all organizations at once, so they are searched and sorted here. */
export function PlatformOrganizations() {
  const { onAuthError } = useWorkspace()
  const { data, error, load } = useLoad<PlatformOrganization[]>('/platform/organizations', true, onAuthError)
  const { values, set } = useFilters({ search: '', status: '', sort: 'name' })
  const dialog = useDialog<'add'>()
  const page = Math.max(1, Number(values.page) || 1)
  const found = data?.filter((o) => o.name.toLowerCase().includes(values.search.toLowerCase()) && (values.status === '' || o.status === values.status)).sort(ORDER[values.sort] ?? ORDER.name)
  return (
    <>
      <PageHeader title="Organizations" description="Every customer of the platform. Recruiters see only their own organization." actions={<Button onClick={() => dialog.show('add')}><Plus aria-hidden />Add organization</Button>} />
      <Card>
        <div className="flex flex-wrap gap-3 border-b p-4 sm:px-6">
          <SearchBox label="Search by name" value={values.search} onChange={(search) => set({ search })} />
          <FilterSelect label="Status" value={values.status} onChange={(status) => set({ status })} options={[['', 'All'], ['ACTIVE', 'Active'], ['SUSPENDED', 'Suspended']]} />
          <FilterSelect label="Order" value={values.sort} onChange={(sort) => set({ sort })} options={[['name', 'Name'], ['newest', 'Newest first'], ['interviews', 'Most interviews'], ['candidates', 'Most candidates']]} />
        </div>
        {error ? <CardContent><Failed error={error} retry={load} /></CardContent> : !found ? <TableLoading />
          : found.length === 0 ? <Empty icon={Building2} title={data?.length === 0 ? 'No organizations yet' : 'No organization matches'}>{data?.length === 0 ? 'Add one before you invite recruiters.' : 'Change the search or the filter.'}</Empty> : (
            <DataTable label="Organizations table" columns={[{ name: 'Organization' }, { name: 'Recruiters', right: true }, { name: 'Jobs', right: true }, { name: 'Candidates', right: true }, { name: 'Interviews', right: true }, { name: 'Status' }, { name: 'Created', wide: true }, { name: 'Actions', hidden: true }]}>
              {found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((o) => (
                <Row key={o.id}>
                  <Cell><div className="flex items-center gap-3"><Avatar name={o.name} /><span className="min-w-32 break-words"><TextLink href={`/admin/interviews?organizationId=${o.id}`}>{o.name}</TextLink></span></div></Cell>
                  <Cell right>{o.recruiters}</Cell><Cell right>{o.jobs}</Cell><Cell right>{o.candidates}</Cell><Cell right>{o.interviews}</Cell>
                  <Cell><Badge tone={o.status === 'ACTIVE' ? 'good' : 'warning'}>{o.status === 'ACTIVE' ? 'Active' : 'Suspended'}</Badge></Cell>
                  <Cell wide nowrap>{shortDate(o.createdAt)}</Cell>
                  <Cell right nowrap><div className="flex justify-end gap-2">{([['Recruiters', 'recruiters'], ['Jobs', 'all-jobs'], ['Analytics', 'analytics']] as const).map(([name, path]) => <Button key={path} asChild size="sm" variant="outline"><Link href={`/admin/${path}?organizationId=${o.id}`} aria-label={`${name} at ${o.name}`}>{name}</Link></Button>)}</div></Cell>
                </Row>
              ))}
            </DataTable>
          )}
        {found && <Pages label="Pages of organizations" page={page} total={found.length} pageSize={PAGE_SIZE} onChange={(next) => set({ page: String(next) })} />}
      </Card>
      {dialog.open && <AddOrganization onClose={dialog.close} onDone={() => { dialog.close(); void load() }} />}
    </>
  )
}
