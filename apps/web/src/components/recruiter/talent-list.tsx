'use client'
import type { TalentPage } from '@app/contracts'
import { Sparkles } from 'lucide-react'
import { TextLink } from '@/components/text-link'
import { Card, CardContent } from '@/components/ui/card'
import { Empty, Failed, PageHeader, SearchBox } from '@/components/workspace/page'
import { Cell, DataTable, Pages, Row, TableLoading } from '@/components/workspace/table'
import { useWorkspace } from '@/components/workspace/workspace'
import { useFilters } from '@/lib/use-filters'
import { useLoad } from '@/lib/use-load'
import { shortDate } from '@/lib/utils'
import { APPLICATION_STATUS, Badge, LEVEL, STAGE } from './labels'

/** Finished interviews without a job, newest first. There is no rank, because the skills differ. */
export function RecruiterTalent() {
  const { onAuthError } = useWorkspace()
  const { values, set, query } = useFilters({ skill: '' })
  const { data, error, load } = useLoad<TalentPage>(`/talent?${query}`, true, onAuthError)
  return (
    <>
      <PageHeader title="Talent" description="People who took a test interview without a job and agreed that recruiters see it. The newest are first. Each was asked about other skills, so do not compare the scores alone." />
      <Card>
        <div className="flex border-b p-4 sm:px-6"><SearchBox label="Tested skill" maxLength={100} value={values.skill} onChange={(skill) => set({ skill })} /></div>
        {error ? <CardContent><Failed error={error} retry={load} /></CardContent> : !data ? <TableLoading />
          : data.entries.length === 0 ? <Empty icon={Sparkles} title={values.skill ? 'Nobody was tested in this skill.' : 'Nobody has finished a test interview yet.'} /> : (
            <DataTable label="Talent table" columns={[{ name: 'Name' }, { name: 'Tested skills' }, { name: 'AI score' }, { name: 'Level reached' }, { name: 'Location', wide: true }, { name: 'Finished' }, { name: 'Your status' }]}>
              {data.entries.map((t) => (
                <Row key={t.id}>
                  <Cell className="font-medium"><TextLink href={`/admin/talent/${t.id}`}>{t.fullName}</TextLink>{t.headline && <span className="block font-normal text-muted-foreground">{t.headline}</span>}</Cell>
                  <Cell>{t.skills.join(', ')}</Cell>
                  <Cell nowrap>{t.score}{!t.finished && ' (partial)'}</Cell>
                  <Cell>{t.levelReached && LEVEL[t.levelReached]}</Cell>
                  <Cell wide>{t.location}</Cell>
                  <Cell nowrap>{shortDate(t.completedAt)}</Cell>
                  <Cell><div className="flex flex-wrap gap-2">{t.statuses.map((s) => <Badge key={s.organizationId} tone={s.status === 'NEW' ? 'plain' : STAGE[s.status].tone}>{t.statuses.length > 1 ? `${s.organizationName}: ${APPLICATION_STATUS[s.status]}` : APPLICATION_STATUS[s.status]}</Badge>)}</div></Cell>
                </Row>
              ))}
            </DataTable>
          )}
        {data && <Pages label="Pages of people" page={Number(values.page)} total={data.total} pageSize={data.pageSize} onChange={(page) => set({ page: String(page) })} />}
      </Card>
    </>
  )
}
