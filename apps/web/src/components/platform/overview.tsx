'use client'
import type { InterviewStatus, PlatformOverview } from '@app/contracts'
import { Bot, Briefcase, Building2, UserCog, Users } from 'lucide-react'
import { INTERVIEW } from '@/components/recruiter/labels'
import { TextLink } from '@/components/text-link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Bars, ColumnChart, Scores, WeekChart } from '@/components/workspace/charts'
import { PageHeader, PageState, Stat } from '@/components/workspace/page'
import { useWorkspace } from '@/components/workspace/workspace'
import { useLoad } from '@/lib/use-load'
import { timeAgo } from '@/lib/utils'
import { actionOf, detailOf } from './audit-event'

const month = (value: string) => new Date(`${value}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' })

export function PlatformHome() {
  const { onAuthError } = useWorkspace()
  const { data, error, load } = useLoad<PlatformOverview>('/platform/overview', true, onAuthError)
  const header = <PageHeader title="Platform overview" description="All organizations, people and interviews in one place." />
  if (!data) return <>{header}<PageState error={error} retry={load} /></>
  const { interviews } = data
  const total = Object.values(interviews.statuses).reduce((a, b) => a + b, 0)
  return (
    <>
      {header}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
        <Stat label="Organizations" value={data.organizations.total} note={`${data.organizations.active} active`} icon={Building2} href="/admin/organizations" />
        <Stat label="Recruiters" value={data.recruiters} note="In all organizations" icon={UserCog} href="/admin/recruiters" />
        <Stat label="Candidates" value={data.candidates} note="Registered people" icon={Users} href="/admin/people" />
        <Stat label="Jobs" value={data.jobs.total} note={`${data.jobs.open} open`} icon={Briefcase} href="/admin/all-jobs" />
        <Stat label="AI interviews" value={total} note={`${interviews.scored} scored`} icon={Bot} href="/admin/interviews" />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="grid min-w-0 gap-6 xl:col-span-2">
          <Card>
            <CardHeader><CardTitle>Platform activity</CardTitle><p className="text-sm text-muted-foreground">Interviews in the last 12 weeks</p></CardHeader>
            <CardContent><WeekChart weeks={interviews.weeks} /></CardContent>
          </Card>
          <div className="grid items-start gap-6 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Interview status</CardTitle></CardHeader>
              <CardContent><Bars max={Math.max(1, total)} items={(Object.keys(INTERVIEW) as InterviewStatus[]).map((s) => ({ name: INTERVIEW[s].name, value: interviews.statuses[s] }))} /></CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>AI scores</CardTitle><p className="text-sm"><TextLink href="/admin/analytics">Analytics</TextLink></p></CardHeader>
              <CardContent><Scores scores={interviews.scores} /></CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader><CardTitle>Organization growth</CardTitle><p className="text-sm text-muted-foreground">Total at the end of each month</p></CardHeader>
            <CardContent><ColumnChart label="Organizations at the end of each month" series={['Organizations']} points={data.growth.map((g) => ({ name: month(g.month), values: [g.total] }))} /></CardContent>
          </Card>
        </div>
        <Card>
          <CardHeader><CardTitle>Recent changes</CardTitle><p className="text-sm"><TextLink href="/admin/audit">Audit log</TextLink></p></CardHeader>
          {data.events.length === 0 ? <CardContent><p className="text-sm text-muted-foreground">Nothing was changed yet.</p></CardContent> : (
            <ul className="divide-y">
              {data.events.map((e) => (
                <li key={e.id} className="px-5 py-3.5 text-sm sm:px-6">
                  <p className="font-medium">{actionOf(e)}</p>
                  {detailOf(e) && <p className="break-words text-muted-foreground">{detailOf(e)}</p>}
                  <p className="mt-0.5 text-xs text-muted-foreground">{e.actor?.fullName ?? 'Unknown'}, {timeAgo(e.at)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  )
}
