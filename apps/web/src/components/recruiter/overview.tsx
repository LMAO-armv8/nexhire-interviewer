'use client'
import { type Job, type RecruiterActivity, type RecruiterOverview, STAGES } from '@app/contracts'
import { ArrowRight, Briefcase, ChevronRight, CircleCheck, ClipboardCheck, FilePlus2, type LucideIcon, Star, UserCheck, Users } from 'lucide-react'
import Link from 'next/link'
import { TextLink } from '@/components/text-link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Scores } from '@/components/workspace/charts'
import { Failed, PageHeader, PageState, Stat } from '@/components/workspace/page'
import { useWorkspace } from '@/components/workspace/workspace'
import { useLoad } from '@/lib/use-load'
import { cn, plural, timeAgo } from '@/lib/utils'
import { CreateJob, JobRows } from './job-list'
import { STAGE } from './labels'

const NEW_JOBS = 5
const STEPS = [
  { title: 'Create a job', text: 'Describe the work and list the skills to test.' },
  { title: 'Send its link', text: 'Candidates open the link, apply with a resume and talk to the AI interviewer.' },
  { title: 'Review the results', text: 'See scores, reasons and recordings. You decide who is hired.' },
]

export function RecruiterHome() {
  const { account, onAuthError } = useWorkspace()
  const member = account.organizations.length > 0
  const { data, error, load } = useLoad<RecruiterOverview>('/recruiter/overview', member, onAuthError)
  const { data: jobs, error: jobsError, load: loadJobs } = useLoad<Job[]>('/jobs', member, onAuthError)
  const header = <PageHeader title={`Welcome, ${account.fullName}`} description="What happens in your hiring, and what waits for you." actions={member && <CreateJob />} />
  if (!member) return <>{header}<Failed error="Your organization is not active. Contact your platform administrator." /></>
  if (!data || !jobs) return <>{header}<PageState error={error ?? jobsError} retry={() => { void load(); void loadJobs() }} /></>
  if (data.jobs.total === 0) return <>{header}<FirstSteps /></>
  const { stages } = data
  return (
    <>
      {header}
      {stages.REVIEW > 0 && (
        <Link href="/admin/candidates?stage=REVIEW" className="group flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/20 bg-accent px-5 py-4 text-accent-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="font-semibold">{plural(stages.REVIEW, 'candidate waits', 'candidates wait')} for your decision</span>
          <span className="flex items-center gap-1.5 text-sm font-semibold">Review now<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden /></span>
        </Link>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Active jobs" value={data.jobs.open} note={`${data.jobs.total} in total`} icon={Briefcase} href="/admin/jobs" />
        <Stat label="Candidates" value={data.candidates} note="People who applied" icon={Users} href="/admin/candidates" />
        <Stat label="Interviews completed" value={data.completed} note={`${data.scores.count} with a full score`} icon={ClipboardCheck} href="/admin/ai-interviews?interview=COMPLETED" />
        <Stat label="Shortlisted" value={stages.SHORTLISTED} note={`${stages.HIRED} hired`} icon={Star} href="/admin/shortlisted" />
      </div>
      <Pipeline stages={stages} />
      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="grid min-w-0 gap-6 xl:col-span-2">
          <Card>
            <CardHeader><CardTitle>Recent jobs</CardTitle><p className="text-sm"><TextLink href="/admin/jobs">All jobs</TextLink></p></CardHeader>
            <JobRows jobs={jobs.slice(0, NEW_JOBS)} />
          </Card>
          <Card>
            <CardHeader><CardTitle>Recent activity</CardTitle></CardHeader>
            {data.activity.length === 0 ? <CardContent><p className="text-sm text-muted-foreground">Nothing has happened yet. Send the link of a job to your candidates.</p></CardContent>
              : <ul className="grid gap-5 p-5 sm:p-6">{data.activity.map((a) => <ActivityItem key={`${a.kind}${a.applicationId}`} entry={a} />)}</ul>}
          </Card>
        </div>
        <div className="grid min-w-0 gap-6">
          <Card>
            <CardHeader><CardTitle>Candidate performance</CardTitle></CardHeader>
            <CardContent className="grid gap-4"><Scores scores={data.scores} />{data.scores.count > 0 && <p className="text-xs text-muted-foreground">Over all jobs. Jobs test different skills, so compare people only inside one job.</p>}</CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>AI interview not started</CardTitle><p className="text-sm"><TextLink href="/admin/ai-interviews?interview=PENDING">See all</TextLink></p></CardHeader>
            {data.notStarted.length === 0 ? <CardContent><p className="text-sm text-muted-foreground">Nobody is waiting. Every new applicant has started the AI interview.</p></CardContent> : (
              <>
                <ul className="divide-y">
                  {data.notStarted.map((n) => (
                    <li key={n.applicationId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3.5 text-sm sm:px-6">
                      <span className="min-w-0 break-words"><TextLink href={`/admin/applications/${n.applicationId}`}>{n.fullName}</TextLink><span className="text-muted-foreground">, {n.jobTitle}</span></span>
                      <span className="text-muted-foreground">Applied: {timeAgo(n.appliedAt)}</span>
                    </li>
                  ))}
                </ul>
                <p className="border-t px-5 py-3 text-sm text-muted-foreground sm:px-6">Candidates who do not pay for the AI interview wait until you contact them.</p>
              </>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}

function Pipeline({ stages }: { stages: RecruiterOverview['stages'] }) {
  const total = STAGES.reduce((sum, s) => sum + stages[s], 0)
  return (
    <Card>
      <CardHeader><CardTitle>Recruitment pipeline</CardTitle><p className="text-sm text-muted-foreground">{plural(total, 'application')}</p></CardHeader>
      <ol className="grid grid-cols-2 gap-px overflow-hidden rounded-b-lg bg-border md:grid-cols-3 xl:grid-cols-6">
        {STAGES.map((s) => (
          <li key={s} className="relative bg-card p-5 transition-colors hover:bg-muted/50">
            <p className="flex items-center justify-between gap-2 text-sm font-semibold">
              <Link href={`/admin/candidates?stage=${s}`} className="outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{STAGE[s].name}</Link>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </p>
            <p className="mt-3 text-3xl font-semibold tracking-tight">{stages[s]}</p>
            <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', s === 'REJECTED' ? 'bg-input' : 'bg-series-1')} style={{ width: `${total > 0 ? (stages[s] / total) * 100 : 0}%` }} /></div>
            <p className="mt-3 text-xs text-muted-foreground">{STAGE[s].about}</p>
          </li>
        ))}
      </ol>
    </Card>
  )
}

const KIND: Record<RecruiterActivity['kind'], { icon: LucideIcon; text: (a: RecruiterActivity) => string }> = {
  APPLIED: { icon: FilePlus2, text: () => 'applied for' },
  COMPLETED: { icon: CircleCheck, text: () => 'completed the interview for' },
  STATUS: { icon: UserCheck, text: (a) => a.status === 'NEW' ? 'was set back to new for' : `was marked as ${STAGE[a.status].name.toLowerCase()} for` },
}
function ActivityItem({ entry }: { entry: RecruiterActivity }) {
  const { icon: Icon, text } = KIND[entry.kind]
  return (
    <li className="flex gap-3 text-sm">
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground"><Icon className="size-4" /></span>
      <div className="min-w-0"><p className="break-words"><TextLink href={`/admin/applications/${entry.applicationId}`}>{entry.fullName}</TextLink> {text(entry)} {entry.jobTitle}</p><p className="mt-0.5 text-xs text-muted-foreground">{timeAgo(entry.at)}</p></div>
    </li>
  )
}

function FirstSteps() {
  return (
    <Card>
      <CardHeader><CardTitle>How it works</CardTitle><p className="text-sm text-muted-foreground">No jobs yet.</p></CardHeader>
      <CardContent>
        <ol className="grid gap-6 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex gap-3">
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-accent font-semibold text-accent-foreground">{i + 1}</span>
              <div><p className="mt-1 font-semibold">{step.title}</p><p className="mt-1 text-muted-foreground">{step.text}</p></div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}
