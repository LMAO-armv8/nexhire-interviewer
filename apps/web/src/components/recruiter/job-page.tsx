'use client'
import type { ApplicantPage, Job } from '@app/contracts'
import { Copy, Users } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ConfirmButton } from '@/components/confirm-button'
import { SubmitButton } from '@/components/fields'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Empty, Failed, PageHeader, PageState } from '@/components/workspace/page'
import { Cell, DataTable, None, Pages, Row, TableLoading } from '@/components/workspace/table'
import { useWorkspace } from '@/components/workspace/workspace'
import { api, messageOf } from '@/lib/api'
import { useLoad } from '@/lib/use-load'
import { shortDate } from '@/lib/utils'
import { JobForm } from './job-form'
import { APPLICATION_STATUS, Badge, JOB_STATUS, LEVEL, PROGRESS, STAGE } from './labels'

export function RecruiterJob({ id }: { id: string }) {
  const { onAuthError } = useWorkspace()
  const { data: job, setData: setJob, error, load } = useLoad<Job>(`/jobs/${encodeURIComponent(id)}`, true, onAuthError)
  if (!job) return <PageState error={error} retry={load} />
  return (
    <>
      <PageHeader title={job.title} crumbs={[{ label: 'Jobs', href: '/admin/jobs' }]}
        description={<p className="flex flex-wrap items-center gap-3"><Badge tone={job.status === 'OPEN' ? 'good' : 'plain'}>{JOB_STATUS[job.status]}</Badge>{job.organizationName}. Created on {shortDate(job.createdAt)}.</p>} />
      <JobCard job={job} onChange={setJob} />
      <Ranking jobId={job.id} />
    </>
  )
}

function JobCard({ job, onChange }: { job: Job; onChange: (job: Job) => void }) {
  const { notify } = useWorkspace()
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const link = `${window.location.origin}/jobs/${job.id}`
  const open = job.status === 'OPEN'

  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true) } catch { setError('The browser did not allow copying. Select the link and copy it yourself.') }
  }
  async function toggle() {
    setPending(true)
    setError(null)
    try { onChange(await api<Job>('PATCH', `/jobs/${job.id}/status`, { status: open ? 'CLOSED' : 'OPEN' })) } catch (e) { setError(messageOf(e)) } finally { setPending(false) }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Job details</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Edit</Button>
          <SubmitButton type="button" size="sm" variant="outline" pending={pending} onClick={toggle}>{open ? 'Close job' : 'Open again'}</SubmitButton>
          {!open && (
            <ConfirmButton
              label="Delete job" title="Delete this job?" confirm="Delete everything"
              description={`This deletes the job with its ${job.applicants} ${job.applicants === 1 ? 'applicant' : 'applicants'}, and all their resumes, interviews, recordings and scores. You cannot undo this.`}
              onConfirm={async () => { await api('POST', `/jobs/${job.id}/deletion`); notify('The job was deleted.'); router.replace('/admin/jobs') }}
            />
          )}
        </div>
      </CardHeader>
      <CardContent className="grid gap-5">
        {error && <Alert variant="destructive">{error}</Alert>}
        {open ? (
          <div className="grid gap-2">
            <p className="text-sm font-medium">Link for candidates</p>
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 rounded-md border bg-muted px-3 py-2 text-sm break-all">{link}</p>
              <Button size="sm" onClick={copy}><Copy aria-hidden />Copy link</Button>
              <p role="status" className="text-sm text-muted-foreground">{copied && 'Copied. Send it to your candidates.'}</p>
            </div>
          </div>
        ) : <p className="text-muted-foreground">The link does not work while the job is closed. Applicants can still take their interview.</p>}
        <dl className="grid gap-4 sm:grid-cols-2">
          <div><dt className="text-sm text-muted-foreground">Skills to test</dt><dd className="break-words">{job.skills.join(', ')}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Questions</dt><dd>{job.skills.length * job.questionsPerSkill} in total, {job.questionsPerSkill} per skill</dd></div>
        </dl>
      </CardContent>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent title="Edit job" description="Candidates see the title and the description. They do not see the skills.">
          <JobForm organizations={[]} job={job} submit="Save job" onSave={async (values) => { onChange(await api<Job>('PATCH', `/jobs/${job.id}`, values)); setEditing(false); notify('The job was saved.') }} />
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function Ranking({ jobId }: { jobId: string }) {
  const { onAuthError } = useWorkspace()
  const [page, setPage] = useState(1)
  const { data, error, load } = useLoad<ApplicantPage>(`/jobs/${jobId}/applicants?page=${page}`, true, onAuthError)
  return (
    <Card>
      <CardHeader><CardTitle>Applicants</CardTitle>{data && <p className="text-sm text-muted-foreground">{data.total} in total</p>}</CardHeader>
      <p className="border-b px-5 py-4 text-sm text-muted-foreground sm:px-6">The ranking helps you decide whom to review first. It is not a decision. Small differences between scores mean little, so read the reasons. Nobody is rejected automatically.</p>
      {error ? <CardContent><Failed error={error} retry={load} /></CardContent> : !data ? <TableLoading />
        : data.total === 0 ? <Empty icon={Users} title="Nobody has applied yet.">Send the link of this job to your candidates.</Empty> : (
          <DataTable label="Applicants table" columns={[{ name: 'Rank' }, { name: 'Name' }, { name: 'AI score' }, { name: 'Level reached' }, { name: 'Interview' }, { name: 'Evaluation' }, { name: 'Your decision' }, { name: 'Applied' }]}>
            {data.applicants.map((a) => (
              <Row key={a.id}>
                <Cell className="font-semibold">{a.rank ?? <None />}</Cell>
                <Cell className="font-medium"><TextLink href={`/admin/applications/${a.id}`}>{a.fullName}</TextLink></Cell>
                <Cell nowrap>{a.score !== null && `${a.score}${a.rank === null ? ' (partial)' : ''}`}</Cell>
                <Cell>{a.levelReached && LEVEL[a.levelReached]}</Cell>
                <Cell nowrap>{PROGRESS[a.progress].interview}</Cell>
                <Cell nowrap>{PROGRESS[a.progress].evaluation}</Cell>
                <Cell><Badge tone={a.status === 'NEW' ? 'plain' : STAGE[a.status].tone}>{APPLICATION_STATUS[a.status]}</Badge></Cell>
                <Cell nowrap>{shortDate(a.appliedAt)}</Cell>
              </Row>
            ))}
          </DataTable>
        )}
      {data && <Pages label="Pages of applicants" page={page} total={data.total} pageSize={data.pageSize} onChange={setPage} />}
    </Card>
  )
}
