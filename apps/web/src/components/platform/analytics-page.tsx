'use client'
import type { InterviewStatus, PlatformAnalytics } from '@app/contracts'
import { BarChart3, Bot, CircleCheck, ClipboardCheck, Gauge } from 'lucide-react'
import { INTERVIEW } from '@/components/recruiter/labels'
import { TextLink } from '@/components/text-link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Bars, Scores, WeekChart } from '@/components/workspace/charts'
import { Empty, FilterSelect, PageHeader, PageState, Stat } from '@/components/workspace/page'
import { Cell, DataTable, None, Row } from '@/components/workspace/table'
import { useWorkspace } from '@/components/workspace/workspace'
import { useFilters } from '@/lib/use-filters'
import { useLoad } from '@/lib/use-load'

export function PlatformAnalyticsPage() {
  const { onAuthError } = useWorkspace()
  const { values, set } = useFilters({ organizationId: '' })
  const { data, error, load } = useLoad<PlatformAnalytics>(`/platform/analytics?organizationId=${encodeURIComponent(values.organizationId)}`, true, onAuthError)
  const header = (
    <PageHeader title="Interview analytics" description="Counted from stored interviews, right now."
      actions={data && <FilterSelect label="Organization" value={values.organizationId} onChange={(organizationId) => set({ organizationId })} options={[['', 'All organizations'], ...data.organizations.flatMap((o): [string, string][] => o.id !== null && o.name !== null ? [[o.id, o.name]] : [])]} />} />
  )
  if (!data) return <>{header}<PageState error={error} retry={load} /></>
  const { statuses, scored, scores, weeks } = data.stats
  const total = Object.values(statuses).reduce((a, b) => a + b, 0)
  return (
    <>
      {header}
      {error && <PageState error={error} retry={load} />}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Interviews" value={total} icon={Bot} note="In every state" />
        <Stat label="Completed" value={statuses.COMPLETED} icon={CircleCheck} note={total > 0 ? `${Math.round((statuses.COMPLETED / total) * 100)}% of all` : undefined} />
        <Stat label="Scored" value={scored} icon={ClipboardCheck} note={`${scores.count} finished, ${scored - scores.count} partial`} />
        <Stat label="Average AI score" value={scores.average === null ? 'None' : Math.round(scores.average)} icon={Gauge} note="Finished interviews, of 100" />
      </div>
      {total === 0 ? <Card><Empty icon={BarChart3} title="No interviews yet">Charts appear with the first interview.</Empty></Card> : (
        <>
          <Card>
            <CardHeader><CardTitle>Interviews each week</CardTitle><p className="text-sm text-muted-foreground">Last 12 weeks</p></CardHeader>
            <CardContent><WeekChart weeks={weeks} /></CardContent>
          </Card>
          <div className="grid items-start gap-6 md:grid-cols-2">
            <Card><CardHeader><CardTitle>Status</CardTitle></CardHeader><CardContent><Bars max={total} items={(Object.keys(INTERVIEW) as InterviewStatus[]).map((s) => ({ name: INTERVIEW[s].name, value: statuses[s] }))} /></CardContent></Card>
            <Card><CardHeader><CardTitle>AI scores</CardTitle></CardHeader><CardContent><Scores scores={scores} /></CardContent></Card>
          </div>
        </>
      )}
      <Card>
        <CardHeader><CardTitle>By organization</CardTitle><p className="text-sm text-muted-foreground">Always all organizations</p></CardHeader>
        <DataTable label="Numbers by organization" columns={['Organization', 'Interviews', 'Not started', 'In progress', 'Completed', 'Scored', 'Average score'].map((name, i) => ({ name, right: i > 0 }))}>
          {data.organizations.map((o) => (
            <Row key={o.id}>
              <Cell className="font-medium">{o.id !== null && o.name !== null ? <TextLink href={`/admin/interviews?organizationId=${o.id}`}>{o.name}</TextLink> : 'Paid, without a job'}</Cell>
              {[o.interviews, o.pending, o.inProgress, o.completed, o.scored].map((n, i) => <Cell key={i} right>{n}</Cell>)}
              <Cell right>{o.average === null ? <None /> : Math.round(o.average)}</Cell>
            </Row>
          ))}
        </DataTable>
      </Card>
    </>
  )
}
