'use client'
import { type ApplicationDetails, statusEmailText } from '@app/contracts'
import { SubmitButton } from '@/components/fields'
import { RecordingPlayer } from '@/components/interview/recording-player'
import { Alert } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader, PageState } from '@/components/workspace/page'
import { useWorkspace } from '@/components/workspace/workspace'
import { api } from '@/lib/api'
import { useAction } from '@/lib/use-action'
import { useLoad } from '@/lib/use-load'
import { shortDate } from '@/lib/utils'
import { Profile, Result } from './candidate-cards'
import { Decision } from './decision'
import { PROGRESS } from './labels'

export function RecruiterApplication({ id }: { id: string }) {
  const { account, onAuthError, notify } = useWorkspace()
  const { data, setData, error, load } = useLoad<ApplicationDetails>(`/applications/${encodeURIComponent(id)}`, true, onAuthError)
  if (!data) return <PageState error={error} retry={load} />
  return (
    <>
      <PageHeader title={data.candidate.fullName} crumbs={[{ label: 'Jobs', href: '/admin/jobs' }, { label: data.job.title, href: `/admin/jobs/${data.job.id}` }]}
        description={`Applied on ${shortDate(data.appliedAt)}. Interview: ${PROGRESS[data.progress].interview.toLowerCase()}. Evaluation: ${PROGRESS[data.progress].evaluation.toLowerCase()}.`} />
      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="grid min-w-0 gap-6">
          <Profile candidate={data.candidate} resumeName={data.resumeName} notes={data.notes} resumePath={`/applications/${data.id}/resume/open`} />
          <Decision visible
            title="Your decision" current={data} to={data.candidate.email} replyTo={account.email} onAuthError={onAuthError}
            textOf={(s) => statusEmailText(s, { candidateName: data.candidate.fullName, jobTitle: data.job.title, organizationName: data.organizationName })}
            onStatus={async (status, email) => { setData(await api('PATCH', `/applications/${data.id}/status`, { status, email })); notify('Decision saved.') }}
            onEmail={async (status) => setData(await api('POST', `/applications/${data.id}/status-email`, { status }))}
          />
        </div>
        <div className="grid min-w-0 gap-6 xl:col-span-2">
          {data.result && <Result result={data.result} />}
          {data.canScore && <ScoreNow id={data.id} onChange={setData} />}
          {data.progress === 'NOT_PAID' && <Alert>The candidate has not paid for the AI interview and waits for a manual one. Read the resume and contact them by email{data.candidate.phone ? ' or phone' : ''}. If they pay later, the score and the recording appear here.</Alert>}
          {data.progress === 'NOT_STARTED' && <Alert>The candidate has not started the interview yet. The score and the recording appear here afterwards.</Alert>}
          {data.progress === 'NO_ANSWERS' && <Alert>The candidate has not answered any question, so there is no score.</Alert>}
          {data.progress === 'CONSENT_WITHDRAWN' ? <Alert>The candidate withdrew consent, so the recording was deleted and cannot be opened.</Alert>
            : data.interviewId && data.progress !== 'NOT_STARTED' && data.progress !== 'NOT_PAID' && <RecordingPlayer interviewId={data.interviewId} onAuthError={onAuthError} />}
        </div>
      </div>
    </>
  )
}

function ScoreNow({ id, onChange }: { id: string; onChange: (a: ApplicationDetails) => void }) {
  const { onAuthError } = useWorkspace()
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
