'use client'
import { type ApplicationDetails, type SessionUser, type StatusEmail, statusEmailText } from '@app/contracts'
import { AppShell, PageLoading } from '@/components/app-shell'
import { SubmitButton } from '@/components/fields'
import { RecordingPlayer } from '@/components/interview/recording-player'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api } from '@/lib/api'
import { useAccount } from '@/lib/use-account'
import { useAction } from '@/lib/use-action'
import { useLoad } from '@/lib/use-load'
import { formatDate } from '@/lib/utils'
import { Profile, Result } from './candidate-cards'
import { Decision } from './decision'
import { PROGRESS } from './labels'

export function RecruiterApplication({ id }: { id: string }) {
  const { account, error, retry, signOut, onAuthError } = useAccount<SessionUser>('admin')
  const { data, setData, error: loadError, load } = useLoad<ApplicationDetails>(`/applications/${encodeURIComponent(id)}`, account !== null, onAuthError)
  if (!account || !data) return <PageLoading error={error ?? loadError} retry={account ? load : retry} />
  return (
    <AppShell area="Recruiter" onSignOut={signOut}>
      <div>
        <p className="mb-3 text-sm"><TextLink href={`/admin/jobs/${data.job.id}`}>Back to {data.job.title}</TextLink></p>
        <h1 className="text-2xl font-semibold break-words sm:text-3xl">{data.candidate.fullName}</h1>
        <p className="mt-1 text-muted-foreground">Applied on {formatDate(data.appliedAt)}. Interview: {PROGRESS[data.progress].toLowerCase()}.</p>
      </div>
      <Profile candidate={data.candidate} resumeName={data.resumeName} notes={data.notes} resumePath={`/applications/${data.id}/resume/open`} onAuthError={onAuthError} />
      <Decision visible
        title="Your decision" current={data} to={data.candidate.email} replyTo={account.email} onAuthError={onAuthError}
        textOf={(s) => statusEmailText(s, { candidateName: data.candidate.fullName, jobTitle: data.job.title, organizationName: data.organizationName })}
        onStatus={async (status, email) => setData(await api('PATCH', `/applications/${data.id}/status`, { status, email }))}
        onEmail={async (status) => setData(await api('POST', `/applications/${data.id}/status-email`, { status }))}
      >
        {data.progress === 'NOT_APPROVED' && <Approval id={data.id} onChange={setData} onAuthError={onAuthError} />}
        {data.progress === 'NOT_STARTED' && <InterviewEmail id={data.id} email={data.emails.find((e) => e.status === 'INTERVIEW')} onChange={setData} onAuthError={onAuthError} />}
      </Decision>
      {data.result && <Result result={data.result} />}
      {data.canScore && <ScoreNow id={data.id} onChange={setData} onAuthError={onAuthError} />}
      {data.progress === 'NO_ANSWERS' && <Alert>The candidate has not answered any question, so there is no score.</Alert>}
      {data.progress === 'CONSENT_WITHDRAWN' ? <Alert>The candidate withdrew consent, so the recording was deleted and cannot be opened.</Alert>
        : data.interviewId && <RecordingPlayer interviewId={data.interviewId} onAuthError={onAuthError} />}
    </AppShell>
  )
}

type Change = { id: string; onChange: (a: ApplicationDetails) => void; onAuthError: (e: unknown) => boolean }

function Approval({ id, onChange, onAuthError }: Change) {
  const { pending, error, run } = useAction(onAuthError)
  return (
    <div className="grid justify-items-start gap-3">
      {error && <Alert variant="destructive">{error}</Alert>}
      <p>The candidate can take the AI interview after you approve it. We then send them an email with a link, and answers to it go to you.</p>
      <SubmitButton type="button" pending={pending} onClick={() => run(async () => onChange(await api('POST', `/applications/${id}/approval`)))}>Approve interview</SubmitButton>
    </div>
  )
}

function InterviewEmail({ id, email, onChange, onAuthError }: Change & { email: StatusEmail | undefined }) {
  const { pending, error, run } = useAction(onAuthError)
  if (email?.sentAt) return <p className="text-sm">The email about the interview was sent on {formatDate(email.sentAt)}.</p>
  return (
    <div className="grid justify-items-start gap-3">
      <Alert variant="destructive">{error ?? 'The candidate can take the interview, but got no email about it.'}</Alert>
      <SubmitButton type="button" pending={pending} onClick={() => run(async () => onChange(await api('POST', `/applications/${id}/status-email`, { status: 'INTERVIEW' })))}>Send interview email</SubmitButton>
    </div>
  )
}

function ScoreNow({ id, onChange, onAuthError }: Change) {
  const { pending, error, run } = useAction(onAuthError)
  return (
    <Card>
      <CardHeader><CardTitle>Score</CardTitle></CardHeader>
      <CardContent className="grid justify-items-start gap-4">
        {error && <Alert variant="destructive">{error}</Alert>}
        <p>The answers are saved, but they were not scored. This can take a minute.</p>
        <SubmitButton type="button" pending={pending} onClick={() => run(async () => onChange(await api('POST', `/applications/${id}/score`)))}>Score now</SubmitButton>
      </CardContent>
    </Card>
  )
}
