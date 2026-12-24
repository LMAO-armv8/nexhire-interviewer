'use client'
import type { Interview, SessionUser } from '@app/contracts'
import { AppShell, PageLoading } from '@/components/app-shell'
import { ConfirmButton } from '@/components/confirm-button'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api } from '@/lib/api'
import { useCall } from '@/lib/call/use-call'
import { useRecording } from '@/lib/recording/use-recording'
import { useAccount } from '@/lib/use-account'
import { useLoad } from '@/lib/use-load'
import { formatDate } from '@/lib/utils'
import { ConsentForm } from './consent-form'
import { GettingReady } from './getting-ready'
import { InterviewRoom } from './interview-room'

export function CandidateInterview({ id }: { id: string }) {
  const { account, error, retry, signOut, onAuthError } = useAccount<SessionUser>('candidate')
  const { data: interview, setData: setInterview, error: loadError, load } = useLoad<Interview>(`/interviews/${encodeURIComponent(id)}`, account !== null, onAuthError)
  const recording = useRecording(id)
  const call = useCall({ interviewId: id, camera: recording.camera, onVoice: recording.addVoice })
  if (!account || !interview) return <PageLoading error={error ?? loadError} retry={account ? load : retry} />

  const { status, consent, consentText, organizationName } = interview
  const post = async (path: string, body?: unknown) => {
    const next = await api<Interview>('POST', `/interviews/${id}/${path}`, body)
    setInterview(next)
    return next
  }
  return (
    <AppShell area="Candidate" onSignOut={signOut}>
      <div>
        <p className="mb-3 text-sm"><TextLink href="/candidate/dashboard">Your dashboard</TextLink></p>
        <h1 className="text-2xl font-semibold break-words sm:text-3xl">Interview with {organizationName}</h1>
      </div>
      {status === 'WITHDRAWN' ? (
        <Alert>{interview.deletionPending
          ? 'You withdrew your consent. Nobody can open your recording, your answers or your score any more. Deleting the files is still pending. We try again each time this page is opened.'
          : 'You withdrew your consent. Your recording, answers and scores are deleted and this interview is closed.'}</Alert>
      ) : consentText ? (
        <ConsentForm text={consentText} organizationName={organizationName} onAgree={(version) => post('consent', { version })} onOutdated={load} />
      ) : status === 'COMPLETED' ? (
        <Card><CardHeader><CardTitle>Thank you</CardTitle></CardHeader><CardContent><p>Your interview is finished. The hiring team will look at it and contact you.</p></CardContent></Card>
      ) : (
        <GettingReady interviewId={id} onClosed={load}>
          <InterviewRoom recording={recording} call={call} started={status === 'IN_PROGRESS'} onFinished={load} />
        </GettingReady>
      )}
      {consent && status !== 'WITHDRAWN' && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <p>You agreed to the interview and the recording on {formatDate(consent.givenAt)}.</p>
          <ConfirmButton
            label="Withdraw consent" title="Withdraw consent?" confirm="Delete and close"
            description="We delete your recording, your answers and your scores, and close this interview. You cannot undo this. To interview again, contact the hiring team."
            onConfirm={async () => { await call.leave(); await recording.release(); await post('withdrawal') }}
          />
        </div>
      )}
    </AppShell>
  )
}
