'use client'
import type { InterviewStatus, InterviewType, PlatformInterview, PlatformInterviewPage, PlatformResult, PlatformView, SessionUser } from '@app/contracts'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { AppShell, PageLoading } from '@/components/app-shell'
import { SelectField, TextField } from '@/components/fields'
import { RecordingPlayer } from '@/components/interview/recording-player'
import { Badge, LEVEL } from '@/components/recruiter/labels'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { useAccount } from '@/lib/use-account'
import { useAction } from '@/lib/use-action'
import { useLoad } from '@/lib/use-load'
import { formatDate } from '@/lib/utils'

const VIEW: Record<PlatformView, string> = {
  ALL: 'All interviews', COMPLETED: 'Completed', IN_PROGRESS: 'In progress', PENDING: 'Pending', SCORED: 'Scored', UNSCORED: 'Unscored', NO_INTERVIEW: 'No interview yet',
}
const STATUS: Record<InterviewStatus, string> = { PENDING: 'Pending', IN_PROGRESS: 'In progress', COMPLETED: 'Completed', WITHDRAWN: 'Withdrawn' }
const TYPE: Record<InterviewType, string> = { JOB: 'For a job', OPEN: 'Paid, without a job' }
const NO_FILTER = { search: '', organizationId: '', type: '', status: '', job: '', from: '', to: '' }

const cell = 'px-5 py-3 sm:px-6'
const Head = ({ names }: { names: string[] }) => (
  <thead><tr className="border-b text-left text-muted-foreground">{names.map((h) => <th key={h} scope="col" className="px-5 py-3 font-medium whitespace-nowrap sm:px-6">{h}</th>)}</tr></thead>
)

/** All interviews of all organizations, read-only, for platform admins. A link can choose one organization. */
export function PlatformInterviews({ organizationId }: { organizationId: string }) {
  const { account, error, retry, signOut, onAuthError } = useAccount<SessionUser>('admin')
  const [query, setQuery] = useState({ ...NO_FILTER, organizationId, view: 'ALL' as PlatformView, page: 1 })
  const { data, error: loadError, load } = useLoad<PlatformInterviewPage>(`/platform/interviews?${new URLSearchParams({ ...query, page: String(query.page) })}`, account !== null, onAuthError)
  const { register, handleSubmit, reset } = useForm({ defaultValues: { ...NO_FILTER, organizationId } })
  const [opened, setOpened] = useState<{ entry: PlatformInterview; result: PlatformResult } | null>(null)
  const [watched, setWatched] = useState<PlatformInterview | null>(null)
  const { pending, error: openError, run } = useAction(onAuthError)
  if (!account) return <PageLoading error={error} retry={retry} />

  const pages = data ? Math.max(1, Math.ceil(data.counts[query.view] / data.pageSize)) : 1
  const open = (entry: PlatformInterview) => run(async () => setOpened({ entry, result: await api('POST', `/platform/interviews/${entry.id}/result/open`) }))
  return (
    <AppShell area="Platform admin" onSignOut={signOut}>
      <div>
        <p className="mb-3 text-sm"><TextLink href="/admin/dashboard">People and organizations</TextLink></p>
        <h1 className="text-2xl font-semibold sm:text-3xl">Interviews of all organizations</h1>
        <p className="mt-1 text-muted-foreground">Only platform admins see this page. Your visits are logged. Resumes and answers stay with the recruiters.</p>
      </div>
      {(loadError ?? openError) && <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-3">{loadError ?? openError}{loadError && <Button variant="outline" size="sm" onClick={load}>Try again</Button>}</Alert>}

      <Card>
        <CardHeader><CardTitle>Find interviews</CardTitle></CardHeader>
        <CardContent>
          <form role="search" onSubmit={handleSubmit((filter) => setQuery({ ...query, ...filter, page: 1 }))} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2"><TextField label="Name, email or interview ID" maxLength={254} registration={register('search')} /></div>
            {/* A new field once the names are there, because a select cannot show a choice that it does not have yet. */}
            <SelectField key={data ? 'names' : 'empty'} label="Organization" registration={register('organizationId')}>
              <option value="">All</option>
              {data?.organizations.map((o) => o.id && <option key={o.id} value={o.id}>{o.name}</option>)}
            </SelectField>
            <TextField label="Job title" maxLength={120} registration={register('job')} />
            <SelectField label="Type" registration={register('type')}>
              <option value="">All</option>
              {Object.entries(TYPE).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </SelectField>
            <SelectField label="Status" registration={register('status')}>
              <option value="">All</option>
              {Object.entries(STATUS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </SelectField>
            <TextField label="Created from" type="date" registration={register('from')} />
            <TextField label="Created until" type="date" registration={register('to')} />
            <div className="flex flex-wrap gap-3 sm:col-span-2 lg:col-span-4">
              <Button type="submit">Search</Button>
              <Button type="button" variant="outline" onClick={() => { reset(NO_FILTER); setQuery({ ...NO_FILTER, view: 'ALL', page: 1 }) }}>Clear</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{VIEW[query.view]}</CardTitle>
          <div role="group" aria-label="Views" className="flex flex-wrap gap-2">
            {(Object.keys(VIEW) as PlatformView[]).map((view) => (
              <Button key={view} size="sm" variant={view === query.view ? 'default' : 'outline'} aria-pressed={view === query.view} onClick={() => setQuery({ ...query, view, page: 1 })}>
                {VIEW[view]}{data && ` (${data.counts[view]})`}
              </Button>
            ))}
          </div>
        </CardHeader>
        {!data ? !loadError && <CardContent><Skeleton className="h-40" /></CardContent>
          : data.entries.length === 0 ? <CardContent><p className="text-muted-foreground">Nothing matches.</p></CardContent> : (
            <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Interviews table">
              <table className="w-full text-sm">
                <Head names={['Candidate', 'Organization', 'Job', 'Type', 'Status', 'Score', 'Video', 'Created', 'Completed', 'Interview ID']} />
                <tbody>
                  {data.entries.map((e) => (
                    <tr key={e.id} className="border-b align-top last:border-0">
                      <td className={cell}><span className="block font-medium">{e.candidate.fullName}</span><span className="text-muted-foreground">{e.candidate.email}</span></td>
                      <td className={cell}>{e.organization?.name ?? <span className="text-muted-foreground">None</span>}</td>
                      <td className={cell}>{e.jobTitle ?? <span className="text-muted-foreground">None</span>}</td>
                      <td className={`${cell} whitespace-nowrap`}>{e.type ? TYPE[e.type] : <span className="text-muted-foreground">None</span>}</td>
                      <td className={cell}><Badge strong={e.status === 'COMPLETED'}>{e.status ? STATUS[e.status] : e.type ? 'Applied, not approved' : 'Registered only'}</Badge></td>
                      <td className={`${cell} whitespace-nowrap`}>
                        {e.score === null ? <span className="text-muted-foreground">None</span> : (
                          <>{e.score}{!e.finished && ' (partial)'} <Button size="sm" variant="outline" className="ml-2" disabled={pending} onClick={() => open(e)} aria-label={`Points of ${e.candidate.fullName}`}>Points</Button></>
                        )}
                      </td>
                      <td className={cell}>
                        {e.status === 'IN_PROGRESS' || e.status === 'COMPLETED'
                          ? <Button size="sm" variant="outline" onClick={() => setWatched(e)} aria-label={`Video of ${e.candidate.fullName}`}>Video</Button>
                          : <span className="text-muted-foreground">None</span>}
                      </td>
                      <td className={`${cell} whitespace-nowrap`}>{formatDate(e.createdAt)}</td>
                      <td className={`${cell} whitespace-nowrap`}>{e.completedAt ? formatDate(e.completedAt) : <span className="text-muted-foreground">Not yet</span>}</td>
                      <td className={`${cell} font-mono text-xs whitespace-nowrap`}>{e.interviewId ?? <span className="text-muted-foreground">None</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        {pages > 1 && (
          <nav aria-label="Pages of interviews" className="flex items-center justify-between gap-3 border-t px-5 py-4">
            <Button size="sm" variant="outline" disabled={query.page === 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>Previous</Button>
            <p className="text-sm">Page {query.page} of {pages}</p>
            <Button size="sm" variant="outline" disabled={query.page >= pages} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Next</Button>
          </nav>
        )}
      </Card>

      {data && (
        <Card>
          <CardHeader><CardTitle>Interviews by organization</CardTitle></CardHeader>
          <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Organizations table">
            <table className="w-full text-sm">
              <Head names={['Organization', 'Interviews', 'Completed', 'In progress', 'Pending', 'Scored']} />
              <tbody>
                {data.organizations.map((o) => (
                  <tr key={o.id} className="border-b last:border-0">
                    <th scope="row" className={`${cell} text-left font-medium`}>{o.name ?? 'Paid, without a job'}</th>
                    {[o.interviews, o.completed, o.inProgress, o.pending, o.scored].map((n, i) => <td key={i} className={cell}>{n}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Dialog open={opened !== null} onOpenChange={(v) => !v && setOpened(null)}>
        {opened && <DialogContent title={`Points of ${opened.entry.candidate.fullName}`} description="An AI gave these points. It can be wrong. The reasons stay with the recruiters."><Points result={opened.result} /></DialogContent>}
      </Dialog>
      <Dialog open={watched !== null} onOpenChange={(v) => !v && setWatched(null)}>
        {watched && (
          <DialogContent wide title={`Video of ${watched.candidate.fullName}`} description="You can open it only if the candidate agreed to a text that names platform admins.">
            <RecordingPlayer interviewId={watched.id} area="/platform/interviews" onAuthError={onAuthError} />
          </DialogContent>
        )}
      </Dialog>
    </AppShell>
  )
}

function Points({ result }: { result: PlatformResult }) {
  return (
    <div className="grid gap-4">
      <p><strong className="text-3xl">{result.score}</strong> of 100. {result.points} of {result.maxPoints} points. Level reached: {result.levelReached ? LEVEL[result.levelReached] : 'none'}.</p>
      {!result.finished && <Alert>The interview ended before the last question, so this score cannot be compared with others.</Alert>}
      <ul className="grid gap-2 text-sm">
        {result.questions.map((q) => (
          <li key={q.id} className="flex flex-wrap justify-between gap-x-4 border-t pt-2">
            <span className="font-medium">{q.skill}<span className="font-normal text-muted-foreground">, {LEVEL[q.level]}</span></span>
            <span>{q.answered ? `${q.score} of 5, points: ${q.points}` : 'No answer'}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
