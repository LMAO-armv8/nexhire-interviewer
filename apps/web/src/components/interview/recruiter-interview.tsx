'use client'
import type { InterviewStatus, SessionUser } from '@app/contracts'
import { AppShell, PageLoading } from '@/components/app-shell'
import { Alert } from '@/components/ui/alert'
import { useAccount } from '@/lib/use-account'
import { useInterview } from '@/lib/use-interview'
import { RecordingPlayer } from './recording-player'

const STATUS: Record<InterviewStatus, string> = { PENDING: 'Not started', IN_PROGRESS: 'Started, not finished', COMPLETED: 'Finished', WITHDRAWN: 'Withdrawn by the candidate' }

export function RecruiterInterview({ id }: { id: string }) {
  const { account, error, retry, signOut, onAuthError } = useAccount<SessionUser>('admin')
  const { interview, error: loadError, load } = useInterview(id, account !== null, onAuthError)
  if (!account || !interview) return <PageLoading error={error ?? loadError} retry={account ? load : retry} />
  return (
    <AppShell area="Recruiter" onSignOut={signOut}>
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">Interview</h1>
        <p className="mt-1 text-muted-foreground">{interview.organizationName}. {STATUS[interview.status]}.</p>
      </div>
      {interview.status === 'WITHDRAWN' ? <Alert>The candidate withdrew consent, so the recording was deleted and cannot be opened.</Alert>
        : <RecordingPlayer interviewId={id} onAuthError={onAuthError} />}
    </AppShell>
  )
}
