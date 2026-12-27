'use client'
import { openStatusEmailText, type TalentDetails } from '@app/contracts'
import { RecordingPlayer } from '@/components/interview/recording-player'
import { PageHeader, PageState } from '@/components/workspace/page'
import { useWorkspace } from '@/components/workspace/workspace'
import { api } from '@/lib/api'
import { useLoad } from '@/lib/use-load'
import { shortDate } from '@/lib/utils'
import { Profile, Result } from './candidate-cards'
import { Decision } from './decision'

/** One finished interview without a job. */
export function RecruiterTalentDetails({ id }: { id: string }) {
  const { account, onAuthError, notify } = useWorkspace()
  const { data, setData, error, load } = useLoad<TalentDetails>(`/talent/${encodeURIComponent(id)}`, true, onAuthError)
  if (!data) return <PageState error={error} retry={load} />
  return (
    <>
      <PageHeader title={data.candidate.fullName} crumbs={[{ label: 'Talent', href: '/admin/talent' }]}
        description={`Took a test interview without a job on ${shortDate(data.completedAt)}. Recruiters of all organizations see it.`} />
      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="grid min-w-0 gap-6">
          <Profile candidate={data.candidate} resumeName={data.resumeName} resumePath={`/talent/${data.id}/resume/open`} />
          {data.decisions.map((d) => (
            <Decision
              key={d.organizationId} title={`Decision of ${d.organizationName}`} current={d} to={data.candidate.email} replyTo={account.email} onAuthError={onAuthError}
              textOf={(s) => openStatusEmailText(s, { candidateName: data.candidate.fullName, organizationName: d.organizationName })}
              onStatus={async (status, email) => { setData(await api('PATCH', `/talent/${data.id}/status`, { organizationId: d.organizationId, status, email })); notify('Decision saved.') }}
              onEmail={async (status) => setData(await api('POST', `/talent/${data.id}/status-email`, { organizationId: d.organizationId, status }))}
            >
              <p className="text-sm text-muted-foreground">Other organizations do not see your decision.</p>
            </Decision>
          ))}
        </div>
        <div className="grid min-w-0 gap-6 xl:col-span-2">
          <Result result={data.result} />
          <RecordingPlayer interviewId={data.id} onAuthError={onAuthError} />
        </div>
      </div>
    </>
  )
}
