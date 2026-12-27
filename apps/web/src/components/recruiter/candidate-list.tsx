'use client'
import { type CandidateEntry, type CandidatePage, type InterviewStatus, type Job, STAGES } from '@app/contracts'
import { Download, Users } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { TextLink } from '@/components/text-link'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Avatar, Empty, Failed, FilterSelect, PageHeader, SearchBox, Tabs } from '@/components/workspace/page'
import { Cell, type Column, DataTable, None, Pages, Row, TableLoading } from '@/components/workspace/table'
import { useWorkspace } from '@/components/workspace/workspace'
import { api } from '@/lib/api'
import { useAction } from '@/lib/use-action'
import { useFilters } from '@/lib/use-filters'
import { useLoad } from '@/lib/use-load'
import { shortDate } from '@/lib/utils'
import { Badge, INTERVIEW, LEVEL, PROGRESS, STAGE } from './labels'

type View = 'all' | 'interviews' | 'results' | 'shortlisted'
type Field = 'job' | 'interview' | 'evaluation' | 'score' | 'level' | 'applied' | 'completed' | 'stage' | 'resume'

const COLUMN: Record<Field, Column> = {
  job: { name: 'Job' }, interview: { name: 'AI interview' }, evaluation: { name: 'AI evaluation', wide: true }, score: { name: 'AI score' }, level: { name: 'Level reached', wide: true },
  applied: { name: 'Applied', wide: true }, completed: { name: 'Completed', wide: true }, stage: { name: 'Stage' }, resume: { name: 'Resume' },
}
/** The same applications, seen for four different questions. */
const VIEWS: Record<View, { title: string; about: string; fields: Field[]; sort: string; fixed: Record<string, string>; empty: string }> = {
  all: { title: 'Candidates', about: 'Everyone who applied to one of your jobs.', fields: ['job', 'interview', 'score', 'stage', 'applied', 'resume'], sort: 'newest', fixed: {}, empty: 'Nobody has applied yet. Send the link of a job to your candidates.' },
  interviews: { title: 'AI interviews', about: 'Where each interview stands. Candidates start whenever they want, without an appointment.', fields: ['job', 'interview', 'evaluation', 'applied', 'completed'], sort: 'newest', fixed: {}, empty: 'An interview is ready as soon as a candidate applies.' },
  results: { title: 'Interview results', about: 'Scores are given by an AI and can be wrong. Jobs test different skills, so compare people only inside one job.', fields: ['job', 'score', 'level', 'completed', 'stage'], sort: 'newest', fixed: { scored: 'true' }, empty: 'A result appears here a few minutes after an interview ends.' },
  shortlisted: { title: 'Shortlisted', about: 'Candidates that your team has shortlisted.', fields: ['job', 'interview', 'score', 'applied', 'resume'], sort: 'newest', fixed: { stage: 'SHORTLISTED' }, empty: 'Open a candidate and choose "Shortlisted" to see the person here.' },
}
const SORTS: [string, string][] = [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['name', 'Name'], ['score', 'Highest score first']]

export function CandidateList({ view }: { view: View }) {
  const { onAuthError } = useWorkspace()
  const { title, about, fields, sort, fixed, empty } = VIEWS[view]
  const { values, set } = useFilters({ search: '', jobId: '', stage: '', interview: '', sort })
  const { data, error, load } = useLoad<CandidatePage>(`/recruiter/candidates?${new URLSearchParams({ ...values, ...fixed })}`, true, onAuthError)
  const { data: jobs } = useLoad<Job[]>('/jobs', true, onAuthError)
  const all = data ? (view === 'interviews' ? Object.values(data.interviews) : Object.values(data.stages)).reduce((a, b) => a + b, 0) : undefined
  const filtered = values.search !== '' || values.jobId !== '' || values.stage !== '' || values.interview !== ''
  return (
    <>
      <PageHeader title={title} description={about} />
      <Card>
        {view === 'interviews' ? (
          <Tabs label="State of the interview" value={values.interview} onChange={(interview) => set({ interview })} options={[{ value: '', name: 'All', count: all }, ...(Object.keys(INTERVIEW) as InterviewStatus[]).map((s) => ({ value: s, name: INTERVIEW[s].name, count: data?.interviews[s] }))]} />
        ) : view !== 'shortlisted' && (
          <Tabs label="Stage" value={values.stage} onChange={(stage) => set({ stage })} options={[{ value: '', name: 'All', count: all }, ...STAGES.filter((s) => view === 'all' || (s !== 'APPLIED' && s !== 'INTERVIEW')).map((s) => ({ value: s, name: STAGE[s].name, count: data?.stages[s] }))]} />
        )}
        <div className="flex flex-wrap gap-3 border-b p-4 sm:px-6">
          <SearchBox label="Search by name or email" value={values.search} onChange={(search) => set({ search })} />
          <FilterSelect key={jobs ? 'jobs' : 'empty'} label="Job" value={values.jobId} onChange={(jobId) => set({ jobId })} options={[['', 'All jobs'], ...(jobs ?? []).map((j): [string, string] => [j.id, j.title])]} />
          <FilterSelect label="Order" value={values.sort} onChange={(next) => set({ sort: next })} options={SORTS} />
        </div>
        {error ? <CardContent><Failed error={error} retry={load} /></CardContent> : !data ? <TableLoading />
          : data.entries.length === 0 ? (
            <Empty icon={Users} title={filtered ? 'Nobody matches' : 'Nobody here yet'}>
              {filtered ? <Button size="sm" variant="outline" className="mt-2" onClick={() => set({ search: '', jobId: '', stage: '', interview: '' })}>Clear all filters</Button> : empty}
            </Empty>
          ) : (
            <DataTable label={`${title} table`} columns={[{ name: 'Candidate' }, ...fields.map((f) => COLUMN[f]), { name: 'Open', hidden: true }]}>
              {data.entries.map((c) => (
                <Row key={c.id}>
                  <Cell><Person name={c.fullName} email={c.email} href={`/admin/applications/${c.id}`} /></Cell>
                  {fields.map((f) => <Cell key={f} wide={COLUMN[f].wide} nowrap={f !== 'job'}>{valueOf(f, c)}</Cell>)}
                  <Cell right><Button asChild size="sm" variant="outline"><Link href={`/admin/applications/${c.id}`} aria-label={`Open ${c.fullName}`}>Open</Link></Button></Cell>
                </Row>
              ))}
            </DataTable>
          )}
        {data && <Pages label="Pages of candidates" page={data.page} total={data.total} pageSize={data.pageSize} onChange={(page) => set({ page: String(page) })} />}
      </Card>
    </>
  )
}

export const Person = ({ name, email, href }: { name: string; email: string; href?: string }) => (
  <div className="flex items-center gap-3">
    <Avatar name={name} />
    <div className="min-w-0"><p className="font-medium break-words">{href ? <TextLink href={href}>{name}</TextLink> : name}</p><p className="max-w-36 truncate sm:max-w-56 text-muted-foreground" title={email}>{email}</p></div>
  </div>
)

function valueOf(field: Field, c: CandidateEntry): ReactNode {
  switch (field) {
    case 'job': return <TextLink href={`/admin/jobs/${c.job.id}`}>{c.job.title}</TextLink>
    case 'interview': return <Badge tone={c.progress === 'NOT_FINISHED' ? 'warning' : c.progress === 'NOT_STARTED' || c.progress === 'NOT_PAID' ? 'plain' : c.progress === 'IN_PROGRESS' ? 'info' : c.progress === 'CONSENT_WITHDRAWN' ? 'bad' : 'good'}>{PROGRESS[c.progress].interview}</Badge>
    case 'evaluation': return PROGRESS[c.progress].evaluation
    case 'score': return c.score === null ? <None>No score</None> : <Score value={c.score} partial={c.progress === 'NOT_FINISHED'} />
    case 'level': return c.levelReached ? LEVEL[c.levelReached] : <None />
    case 'applied': return shortDate(c.appliedAt)
    case 'completed': return c.completedAt ? shortDate(c.completedAt) : <None>Not yet</None>
    case 'stage': return <Badge tone={STAGE[c.stage].tone}>{STAGE[c.stage].name}</Badge>
    case 'resume': return <Resume id={c.id} name={c.fullName} />
  }
}

const Score = ({ value, partial }: { value: number; partial: boolean }) => (
  <div className="w-24">
    <p><span className="font-semibold">{value}</span><span className="text-muted-foreground"> of 100</span></p>
    <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-series-1" style={{ width: `${value}%` }} /></div>
    {partial && <p className="mt-1 text-xs text-muted-foreground">Partial</p>}
  </div>
)

/** Each opening is logged with the name of the recruiter. */
function Resume({ id, name }: { id: string; name: string }) {
  const { onAuthError, notify } = useWorkspace()
  const { pending, error, run } = useAction(onAuthError)
  const download = () => run(async () => {
    const { url } = await api<{ url: string }>('POST', `/applications/${id}/resume/open`)
    window.location.assign(url)
    notify(`The resume of ${name} is downloading. Your name and the time were logged.`)
  })
  return <><Button size="sm" variant="ghost" disabled={pending} onClick={download} aria-label={`Download the resume of ${name}`}><Download aria-hidden />Resume</Button>{error && <span role="alert" className="block max-w-40 text-xs whitespace-normal text-destructive">{error}</span>}</>
}
