'use client'
import { openStatusEmailText, type SessionUser, type TalentDetails } from '@app/contracts'
import { AppShell, PageLoading } from '@/components/app-shell'
import { RecordingPlayer } from '@/components/interview/recording-player'
import { TextLink } from '@/components/text-link'
import { api } from '@/lib/api'
import { useAccount } from '@/lib/use-account'
import { useLoad } from '@/lib/use-load'
import { formatDate } from '@/lib/utils'
import { Profile, Result } from './candidate-cards'
import { Decision } from './decision'

/** One finished interview without a job. */
export function RecruiterTalentDetails({ id }: { id: string }) {
  const { account, error, retry, signOut, onAuthError } = useAccount<SessionUser>('admin')
  const { data, setData, error: loadError, load } = useLoad<TalentDetails>(`/talent/${encodeURIComponent(id)}`, account !== null, onAuthError)
  if (!account || !data) return <PageLoading error={error ?? loadError} retry={account ? load : retry} />
  return (
    <AppShell area="Recruiter" onSignOut={signOut}>
      <div>
        <p className="mb-3 text-sm"><TextLink href="/admin/talent">Back to Talent</TextLink></p>
        <h1 className="text-2xl font-semibold break-words sm:text-3xl">{data.candidate.fullName}</h1>
        <p className="mt-1 text-muted-foreground">Took a test interview without a job on {formatDate(data.completedAt)}. Recruiters of all organizations see it.</p>
      </div>
      <Profile candidate={data.candidate} resumeName={data.resumeName} resumePath={`/talent/${data.id}/resume/open`} onAuthError={onAuthError} />
      {data.decisions.map((d) => (
        <Decision
          key={d.organizationId} title={`Decision of ${d.organizationName}`} current={d} to={data.candidate.email} replyTo={account.email} onAuthError={onAuthError}
          textOf={(s) => s === 'REJECTED' ? null : openStatusEmailText(s, { candidateName: data.candidate.fullName, organizationName: d.organizationName })}
          onStatus={async (status, email) => setData(await api('PATCH', `/talent/${data.id}/status`, { organizationId: d.organizationId, status, email }))}
          onEmail={async (status) => setData(await api('POST', `/talent/${data.id}/status-email`, { organizationId: d.organizationId, status }))}
        >
          <p className="text-sm text-muted-foreground">Other organizations do not see your decision. The candidate did not apply to you, so Rejected sends no email.</p>
        </Decision>
      ))}
      <Result result={data.result} />
      <RecordingPlayer interviewId={data.id} onAuthError={onAuthError} />
    </AppShell>
  )
}
