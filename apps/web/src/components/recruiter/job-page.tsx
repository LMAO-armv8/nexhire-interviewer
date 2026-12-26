'use client'
import type { ApplicantPage, Job, SessionUser } from '@app/contracts'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { AppShell, PageLoading } from '@/components/app-shell'
import { ConfirmButton } from '@/components/confirm-button'
import { SubmitButton } from '@/components/fields'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { api, messageOf } from '@/lib/api'
import { useAccount } from '@/lib/use-account'
import { useLoad } from '@/lib/use-load'
import { formatDate } from '@/lib/utils'
import { JobForm } from './job-form'
import { APPLICATION_STATUS, Badge, JOB_STATUS, LEVEL, PROGRESS } from './labels'

export function RecruiterJob({ id }: { id: string }) {
  const { account, error, retry, signOut, onAuthError } = useAccount<SessionUser>('admin')
  const { data: job, setData: setJob, error: loadError, load } = useLoad<Job>(`/jobs/${encodeURIComponent(id)}`, account !== null, onAuthError)
  if (!account || !job) return <PageLoading error={error ?? loadError} retry={account ? load : retry} />
  return (
    <AppShell area="Recruiter" onSignOut={signOut}>
      <div>
        <p className="mb-3 text-sm"><TextLink href="/admin/dashboard">All jobs</TextLink></p>
        <h1 className="text-2xl font-semibold break-words sm:text-3xl">{job.title}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-3 text-muted-foreground"><Badge strong={job.status === 'OPEN'}>{JOB_STATUS[job.status]}</Badge>{job.organizationName}. Created on {formatDate(job.createdAt)}.</p>
      </div>
      <JobCard job={job} onChange={setJob} />
      <Ranking jobId={job.id} onAuthError={onAuthError} />
    </AppShell>
  )
}

function JobCard({ job, onChange }: { job: Job; onChange: (job: Job) => void }) {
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
              onConfirm={async () => { await api('POST', `/jobs/${job.id}/deletion`); router.replace('/admin/dashboard') }}
            />
          )}
        </div>
      </CardHeader>
      <CardContent className="grid gap-4">
        {error && <Alert variant="destructive">{error}</Alert>}
        {open ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 rounded-md bg-muted px-3 py-2 text-sm break-all">{link}</p>
            <Button size="sm" onClick={copy}>Copy link</Button>
            <p role="status" className="text-sm text-muted-foreground">{copied && 'Copied. Send it to your candidates.'}</p>
          </div>
        ) : <p className="text-muted-foreground">The link does not work while the job is closed. Applicants can still take their interview.</p>}
        <dl className="grid gap-3 sm:grid-cols-2">
          <div><dt className="text-sm text-muted-foreground">Skills to test</dt><dd className="break-words">{job.skills.join(', ')}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Questions</dt><dd>{job.skills.length * job.questionsPerSkill} in total, {job.questionsPerSkill} per skill</dd></div>
        </dl>
      </CardContent>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent title="Edit job" description="Candidates see the title and the description. They do not see the skills.">
          <JobForm organizations={[]} job={job} submit="Save job" onSave={async (values) => { onChange(await api<Job>('PATCH', `/jobs/${job.id}`, values)); setEditing(false) }} />
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function Ranking({ jobId, onAuthError }: { jobId: string; onAuthError: (e: unknown) => boolean }) {
  const [page, setPage] = useState(1)
  const { data, error, load } = useLoad<ApplicantPage>(`/jobs/${jobId}/applicants?page=${page}`, true, onAuthError)
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  return (
    <Card>
      <CardHeader><CardTitle>Applicants</CardTitle>{data && <p className="text-sm text-muted-foreground">{data.total} in total</p>}</CardHeader>
      <CardContent className="border-b">
        <p className="text-sm text-muted-foreground">The ranking helps you decide whom to review first. It is not a decision. Small differences between scores mean little, so read the reasons. Nobody is rejected automatically.</p>
      </CardContent>
      {error ? <CardContent><Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-3">{error}<Button variant="outline" size="sm" onClick={load}>Try again</Button></Alert></CardContent>
        : !data ? <CardContent><Skeleton className="h-24" /></CardContent>
        : data.total === 0 ? <CardContent><p className="text-muted-foreground">Nobody has applied yet.</p></CardContent> : (
          <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Applicants table">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-muted-foreground">{['Rank', 'Name', 'Score', 'Level reached', 'Interview', 'Evaluation', 'Status', 'Applied'].map((h) => <th key={h} scope="col" className="px-3 py-3 first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6 font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
              <tbody>
                {data.applicants.map((a) => (
                  <tr key={a.id} className="border-b last:border-0">
                    <td className="px-3 py-3 first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6 font-semibold">{a.rank ?? <span className="font-normal text-muted-foreground">None</span>}</td>
                    <td className="px-3 py-3 first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6"><TextLink href={`/admin/applications/${a.id}`}>{a.fullName}</TextLink></td>
                    <td className="px-3 py-3 first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6 whitespace-nowrap">{a.score !== null && `${a.score}${a.rank === null ? ' (partial)' : ''}`}</td>
                    <td className="px-3 py-3 first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6">{a.levelReached && LEVEL[a.levelReached]}</td>
                    <td className="px-3 py-3 first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6 whitespace-nowrap">{PROGRESS[a.progress].interview}</td>
                    <td className="px-3 py-3 first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6 whitespace-nowrap">{PROGRESS[a.progress].evaluation}</td>
                    <td className="px-3 py-3 first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6"><Badge strong={a.status === 'SHORTLISTED' || a.status === 'HIRED'}>{APPLICATION_STATUS[a.status]}</Badge></td>
                    <td className="px-3 py-3 first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6 whitespace-nowrap">{formatDate(a.appliedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {pages > 1 && (
        <nav aria-label="Pages of applicants" className="flex items-center justify-between gap-3 border-t px-5 py-4">
          <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <p className="text-sm">Page {page} of {pages}</p>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
        </nav>
      )}
    </Card>
  )
}
