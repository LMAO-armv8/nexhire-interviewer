'use client'
import { APPLICATION_STATUSES, type ApplicationDetails, type ApplicationStatus, type EmailStatus, type InterviewResult, type SessionUser, type StatusEmail } from '@app/contracts'
import { useState } from 'react'
import { AppShell, PageLoading } from '@/components/app-shell'
import { SubmitButton } from '@/components/fields'
import { RecordingPlayer } from '@/components/interview/recording-player'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api, messageOf } from '@/lib/api'
import { useAccount } from '@/lib/use-account'
import { useLoad } from '@/lib/use-load'
import { formatDate } from '@/lib/utils'
import { APPLICATION_STATUS, LEVEL, PROGRESS } from './labels'
import { StatusEmailDialog } from './status-email-dialog'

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
      <Profile application={data} onAuthError={onAuthError} />
      <Decision application={data} replyTo={account.email} onChange={setData} onAuthError={onAuthError} />
      {data.result && <Result result={data.result} />}
      {data.canScore && <ScoreNow id={data.id} onChange={setData} onAuthError={onAuthError} />}
      {data.progress === 'NO_ANSWERS' && <Alert>The candidate has not answered any question, so there is no score.</Alert>}
      {data.progress === 'CONSENT_WITHDRAWN' ? <Alert>The candidate withdrew consent, so the recording was deleted and cannot be opened.</Alert>
        : data.interviewId && <RecordingPlayer interviewId={data.interviewId} onAuthError={onAuthError} />}
    </AppShell>
  )
}

/** Runs one request at a time and keeps its error. */
function useAction(onAuthError: (e: unknown) => boolean) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run(work: () => Promise<void>) {
    setPending(true)
    setError(null)
    try { await work() } catch (e) { if (!onAuthError(e)) setError(messageOf(e)) } finally { setPending(false) }
  }
  return { pending, error, run }
}

function Profile({ application: { id, candidate, resumeName, notes }, onAuthError }: { application: ApplicationDetails; onAuthError: (e: unknown) => boolean }) {
  const { pending, error, run } = useAction(onAuthError)
  const rows = [['Email', candidate.email], ['Phone', candidate.phone], ['Headline', candidate.headline], ['Location', candidate.location]].filter(([, value]) => value)
  // Storage answers with a file to save, so this page stays open.
  const download = () => run(async () => window.location.assign((await api<{ url: string }>('POST', `/applications/${id}/resume/open`)).url))
  return (
    <Card>
      <CardHeader><CardTitle>Candidate</CardTitle></CardHeader>
      <CardContent className="grid justify-items-start gap-4">
        {error && <Alert variant="destructive">{error}</Alert>}
        <dl className="grid w-full gap-3 sm:grid-cols-2">{rows.map(([label, value]) => <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div>)}</dl>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton type="button" variant="outline" pending={pending} onClick={download}>Download resume</SubmitButton>
          <span className="text-sm break-all">{resumeName}</span>
        </div>
        {notes.map((note) => <Alert key={note}>{note}</Alert>)}
        <p className="text-sm text-muted-foreground">Open files from people you do not know with care. Each time a resume is opened, your name and the time are logged.</p>
      </CardContent>
    </Card>
  )
}

function Decision({ application, replyTo, onChange, onAuthError }: { application: ApplicationDetails; replyTo: string; onChange: (a: ApplicationDetails) => void; onAuthError: (e: unknown) => boolean }) {
  const { id, status, statusChange, progress, emails } = application
  const { pending, error, run } = useAction(onAuthError)
  const [asking, setAsking] = useState<EmailStatus | null>(null)
  const emailOf = (s: ApplicationStatus) => emails.find((e) => e.status === s)
  const change = (s: ApplicationStatus, email: boolean) => run(async () => {
    onChange(await api('PATCH', `/applications/${id}/status`, { status: s, email }))
    setAsking(null)
  })
  const send = (s: EmailStatus) => run(async () => {
    onChange(await api('POST', `/applications/${id}/status-email`, { status: s }))
    setAsking(null)
  })
  function choose(s: ApplicationStatus) {
    if (s === status) return
    // The candidate gets each email once.
    if (s === 'NEW' || emailOf(s)?.sentAt) void change(s, false)
    else setAsking(s)
  }
  return (
    <Card>
      <CardHeader><CardTitle>Your decision</CardTitle></CardHeader>
      <CardContent className="grid justify-items-start gap-5">
        {error && !asking && <Alert variant="destructive">{error}</Alert>}
        {progress === 'NOT_APPROVED' && (
          <div className="grid justify-items-start gap-3">
            <p>The candidate can take the AI interview after you approve it. They see this on their dashboard. We do not send an email about it yet, so please tell them.</p>
            <SubmitButton type="button" pending={pending} onClick={() => run(async () => onChange(await api('POST', `/applications/${id}/approval`)))}>Approve interview</SubmitButton>
          </div>
        )}
        <div className="grid gap-2">
          <p id="status-label" className="text-sm font-medium">Status</p>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="status-label">
            {APPLICATION_STATUSES.map((s) => (
              <Button key={s} size="sm" variant={s === status ? 'default' : 'outline'} aria-pressed={s === status} disabled={pending} onClick={() => choose(s)}>{APPLICATION_STATUS[s]}</Button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">{statusChange ? `Set by ${statusChange.by ?? 'a former recruiter'} on ${formatDate(statusChange.at)}.` : 'Only you and your colleagues change this. The score never does. The candidate learns it only from an email that you confirm.'}</p>
        </div>
        {status !== 'NEW' && <EmailState email={emailOf(status)} pending={pending} onSend={() => setAsking(status)} />}
        {asking && (
          <StatusEmailDialog application={application} status={asking} replyTo={replyTo} pending={pending} error={error} onClose={() => setAsking(null)}
            onSend={() => void (asking === status ? send(asking) : change(asking, true))} onWithout={asking === status ? undefined : () => void change(asking, false)} />
        )}
      </CardContent>
    </Card>
  )
}

function EmailState({ email, pending, onSend }: { email: StatusEmail | undefined; pending: boolean; onSend: () => void }) {
  if (email?.sentAt) return <p className="text-sm">The candidate was told by email on {formatDate(email.sentAt)}.</p>
  return (
    <div className="grid justify-items-start gap-3">
      {email ? <Alert variant="destructive">The email could not be sent. The status is saved.</Alert> : <p className="text-sm">No email was sent about this status.</p>}
      <Button size="sm" variant="outline" disabled={pending} onClick={onSend}>{email ? 'Send again' : 'Send email'}</Button>
    </div>
  )
}

function ScoreNow({ id, onChange, onAuthError }: { id: string; onChange: (a: ApplicationDetails) => void; onAuthError: (e: unknown) => boolean }) {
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

function Result({ result }: { result: InterviewResult }) {
  return (
    <Card>
      <CardHeader><CardTitle>{result.finished ? 'Score' : 'Partial score'}</CardTitle></CardHeader>
      <CardContent className="grid gap-3">
        {!result.finished && <Alert>The interview ended before the last question, so this score cannot be compared with others.</Alert>}
        <p><strong className="text-3xl">{result.score}</strong> of 100. {result.points} of {result.maxPoints} points. Level reached: {result.levelReached ? LEVEL[result.levelReached] : 'none'}.</p>
        <p className="text-sm text-muted-foreground">An AI gave these points for the meaning of each answer, not for grammar or accent. It can be wrong. Harder levels give more points.</p>
      </CardContent>
      <div className="relative overflow-x-auto border-t" tabIndex={0} role="region" aria-label="Reasons table">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground">{['Skill', 'Level', 'Score', 'Points', 'Reason'].map((h) => <th key={h} scope="col" className="px-5 py-3 sm:px-6 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {result.questions.map((q) => (
              <tr key={q.id} className="border-b align-top last:border-0">
                <td className="px-5 py-3 sm:px-6 font-medium">{q.skill}</td>
                <td className="px-5 py-3 sm:px-6">{LEVEL[q.level]}</td>
                <td className="px-5 py-3 sm:px-6 whitespace-nowrap">{q.answered ? `${q.score} of 5` : 'No answer'}</td>
                <td className="px-5 py-3 sm:px-6">{q.points}</td>
                <td className="min-w-64 px-5 py-3 sm:px-6 break-words">{q.evidence}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
