'use client'
import type { AuditPage } from '@app/contracts'
import { ScrollText } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Empty, Failed, PageHeader, SearchBox, Tabs } from '@/components/workspace/page'
import { Cell, DataTable, None, Pages, Row, TableLoading } from '@/components/workspace/table'
import { useWorkspace } from '@/components/workspace/workspace'
import { useFilters } from '@/lib/use-filters'
import { useLoad } from '@/lib/use-load'
import { dateTime } from '@/lib/utils'
import { actionOf, detailOf } from './audit-event'

export function PlatformAudit() {
  const { onAuthError } = useWorkspace()
  const { values, set, query } = useFilters({ search: '', group: '' })
  const { data, error, load } = useLoad<AuditPage>(`/platform/audit?${query}`, true, onAuthError)
  return (
    <>
      <PageHeader title="Audit log" description="Who did what, and when. Entries cannot be changed or deleted here." />
      <Card>
        <Tabs label="Kind" value={values.group} onChange={(group) => set({ group })} options={[{ value: '', name: 'Everything' }, { value: 'CHANGES', name: 'Changes' }, { value: 'ACCESS', name: 'Access to personal data' }, { value: 'ACCOUNT', name: 'Sign-in and passwords' }]} />
        <div className="flex border-b p-4 sm:px-6"><SearchBox label="Search by name or email of a person" value={values.search} onChange={(search) => set({ search })} /></div>
        {error ? <CardContent><Failed error={error} retry={load} /></CardContent> : !data ? <TableLoading />
          : data.entries.length === 0 ? <Empty icon={ScrollText} title="No entries">Nothing matches.</Empty> : (
            <DataTable label="Audit log table" columns={[{ name: 'Time' }, { name: 'Person' }, { name: 'Action' }, { name: 'About' }, { name: 'Address', wide: true }]}>
              {data.entries.map((e) => (
                <Row key={e.id}>
                  <Cell nowrap>{dateTime(e.at)}</Cell>
                  <Cell>{e.actor ? <><span className="block font-medium">{e.actor.fullName}</span><span className="text-muted-foreground">{e.actor.email}</span></> : <None>Unknown</None>}</Cell>
                  <Cell className="font-medium">{actionOf(e)}</Cell>
                  <Cell>{detailOf(e)}</Cell>
                  <Cell wide nowrap className="font-mono text-xs">{e.ip}</Cell>
                </Row>
              ))}
            </DataTable>
          )}
        {data && <Pages label="Pages of the audit log" page={data.page} total={data.total} pageSize={data.pageSize} onChange={(page) => set({ page: String(page) })} />}
      </Card>
    </>
  )
}
