'use client'
import type { InterviewType, PlatformInterview, PlatformInterviewPage, PlatformResult, PlatformView } from '@app/contracts'
import { Bot } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { SelectField, TextField } from '@/components/fields'
import { RecordingPlayer } from '@/components/interview/recording-player'
import { Badge, INTERVIEW, LEVEL } from '@/components/recruiter/labels'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Empty, Failed, PageHeader, Tabs } from '@/components/workspace/page'
import { Cell, DataTable, None, Pages, Row, TableLoading } from '@/components/workspace/table'
import { useWorkspace } from '@/components/workspace/workspace'
import { api } from '@/lib/api'
import { useAction } from '@/lib/use-action'
import { useFilters } from '@/lib/use-filters'
import { useLoad } from '@/lib/use-load'
import { shortDate } from '@/lib/utils'

const VIEW: Record<PlatformView, string> = {
  ALL: 'All interviews', COMPLETED: 'Completed', IN_PROGRESS: 'In progress', PENDING: 'Not started', SCORED: 'Scored', UNSCORED: 'Unscored', NO_INTERVIEW: 'No interview yet',
}
const TYPE: Record<InterviewType, string> = { JOB: 'For a job', OPEN: 'Paid, without a job' }
const NO_FILTER = { search: '', organizationId: '', type: '', status: '', job: '', from: '', to: '' }
type Filter = typeof NO_FILTER

/** All interviews of all organizations, read-only, for platform admins. */
export function PlatformInterviews() {
  const { onAuthError } = useWorkspace()
  const { values, set, query } = useFilters({ ...NO_FILTER, view: 'ALL' })
  const { data, error, load } = useLoad<PlatformInterviewPage>(`/platform/interviews?${query}`, true, onAuthError)
  const [opened, setOpened] = useState<{ entry: PlatformInterview; result: PlatformResult } | null>(null)
  const [watched, setWatched] = useState<PlatformInterview | null>(null)
  const { pending, error: openError, run } = useAction(onAuthError)
  const open = (entry: PlatformInterview) => run(async () => setOpened({ entry, result: await api('POST', `/platform/interviews/${entry.id}/result/open`) }))
  const filter = Object.fromEntries(Object.keys(NO_FILTER).map((name) => [name, values[name as keyof Filter]])) as Filter
  return (
    <>
      <PageHeader title="Interviews of all organizations" description="Only platform admins see this page. Your visits are logged. Resumes and answers stay with the recruiters." />
      {openError && <Failed error={openError} />}
      <Card>
        <CardHeader><CardTitle>Find interviews</CardTitle></CardHeader>
        {/* A new form when the address or the names change, because a select cannot show a choice that it does not have yet. */}
        <CardContent><Search key={`${data !== null}${JSON.stringify(filter)}`} filter={filter} organizations={data?.organizations ?? []} onSearch={set} /></CardContent>
      </Card>
      <Card>
        <Tabs label="Views" value={values.view} onChange={(view) => set({ view })} options={(Object.keys(VIEW) as PlatformView[]).map((v) => ({ value: v, name: VIEW[v], count: data?.counts[v] }))} />
        {error ? <CardContent><Failed error={error} retry={load} /></CardContent> : !data ? <TableLoading />
          : data.entries.length === 0 ? <Empty icon={Bot} title="Nothing matches.">Change the search or choose another view.</Empty> : (
            <DataTable label="Interviews table" columns={['Candidate', 'Organization', 'Job', 'Type', 'Status', 'AI score', 'Video', 'Created', 'Completed', 'Interview ID'].map((name) => ({ name }))}>
              {data.entries.map((e) => (
                <Row key={e.id}>
                  <Cell><span className="block font-medium">{e.candidate.fullName}</span><span className="text-muted-foreground">{e.candidate.email}</span></Cell>
                  <Cell>{e.organization?.name ?? <None />}</Cell>
                  <Cell>{e.jobTitle ?? <None />}</Cell>
                  <Cell nowrap>{e.type ? TYPE[e.type] : <None />}</Cell>
                  <Cell><Badge tone={e.status ? INTERVIEW[e.status].tone : 'plain'}>{e.status ? INTERVIEW[e.status].name : e.type ? 'Applied, no interview' : 'Registered only'}</Badge></Cell>
                  <Cell nowrap>{e.score === null ? <None /> : <>{e.score}{!e.finished && ' (partial)'} <Button size="sm" variant="outline" className="ml-2" disabled={pending} onClick={() => open(e)} aria-label={`Points of ${e.candidate.fullName}`}>Points</Button></>}</Cell>
                  <Cell>{e.status === 'IN_PROGRESS' || e.status === 'COMPLETED' ? <Button size="sm" variant="outline" onClick={() => setWatched(e)} aria-label={`Video of ${e.candidate.fullName}`}>Video</Button> : <None />}</Cell>
                  <Cell nowrap>{shortDate(e.createdAt)}</Cell>
                  <Cell nowrap>{e.completedAt ? shortDate(e.completedAt) : <None>Not yet</None>}</Cell>
                  <Cell nowrap className="font-mono text-xs">{e.interviewId ?? <None />}</Cell>
                </Row>
              ))}
            </DataTable>
          )}
        {data && <Pages label="Pages of interviews" page={Number(values.page)} total={data.counts[values.view as PlatformView]} pageSize={data.pageSize} onChange={(page) => set({ page: String(page) })} />}
      </Card>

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
    </>
  )
}

function Search({ filter, organizations, onSearch }: { filter: Filter; organizations: PlatformInterviewPage['organizations']; onSearch: (filter: Filter) => void }) {
  const { register, handleSubmit } = useForm({ defaultValues: filter })
  return (
    <form role="search" onSubmit={handleSubmit((next) => onSearch(next))} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="sm:col-span-2"><TextField label="Name, email or interview ID" maxLength={254} registration={register('search')} /></div>
      <SelectField label="Organization" registration={register('organizationId')}>
        <option value="">All</option>
        {organizations.map((o) => o.id && <option key={o.id} value={o.id}>{o.name}</option>)}
      </SelectField>
      <TextField label="Job title" maxLength={120} registration={register('job')} />
      <SelectField label="Type" registration={register('type')}>
        <option value="">All</option>
        {Object.entries(TYPE).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </SelectField>
      <SelectField label="Status" registration={register('status')}>
        <option value="">All</option>
        {Object.entries(INTERVIEW).map(([value, { name }]) => <option key={value} value={value}>{name}</option>)}
      </SelectField>
      <TextField label="Created from" type="date" registration={register('from')} />
      <TextField label="Created until" type="date" registration={register('to')} />
      <div className="flex flex-wrap gap-3 sm:col-span-2 lg:col-span-4">
        <Button type="submit">Search</Button>
        <Button type="button" variant="outline" onClick={() => onSearch(NO_FILTER)}>Clear</Button>
      </div>
    </form>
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
