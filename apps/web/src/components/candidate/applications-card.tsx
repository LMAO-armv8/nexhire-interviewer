'use client'
import type { OwnApplication } from '@app/contracts'
import Link from 'next/link'
import { ConfirmButton } from '@/components/confirm-button'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { useLoad } from '@/lib/use-load'
import { formatDate } from '@/lib/utils'

const unpaid = (interview: OwnApplication['interview']) => interview?.payment?.paid === false

/** The interview that the candidate can take or pay now. Who has paid keeps it, whatever the recruiter decides. */
export const openInterviewOf = ({ withdrawn, status, interview }: OwnApplication) =>
  !withdrawn && (status !== 'REJECTED' || interview?.payment?.paid) && (interview?.status === 'PENDING' || interview?.status === 'IN_PROGRESS') ? interview : null

export function InterviewButton({ interview }: { interview: NonNullable<OwnApplication['interview']> }) {
  return <Button asChild size="sm"><Link href={`/candidate/interviews/${interview.id}`}>{unpaid(interview) ? 'Take the AI interview now' : interview.status === 'PENDING' ? 'Go to the interview' : 'Continue the interview'}</Link></Button>
}

function stateOf(application: OwnApplication): string {
  const { withdrawn, deletionPending, status, interview } = application
  if (deletionPending) return 'You withdrew this application. The hiring team can no longer open it. Deleting your files is still pending. We try again each time this page is opened.'
  if (withdrawn) return 'You withdrew this application. Your files are deleted.'
  if (status === 'REJECTED') return 'The hiring team has decided not to go on with your application.'
  if (status === 'HIRED') return 'Good news. The hiring team would like to hire you and will contact you.'
  if (status === 'SHORTLISTED' && !openInterviewOf(application)) return 'You are shortlisted. The hiring team will contact you about the next steps.'
  return `${status === 'SHORTLISTED' ? 'You are shortlisted. ' : ''}${interviewStateOf(interview)}`
}

function interviewStateOf(interview: OwnApplication['interview']): string {
  switch (interview?.status) {
    case undefined: return 'The hiring team is reading your application.'
    case 'PENDING': return unpaid(interview)
      ? 'The hiring team will contact you if they invite you to a manual interview. If you do not want to wait, take the AI interview now.'
      : 'Your interview is ready. You can start it now.'
    case 'IN_PROGRESS': return 'Your interview is not finished.'
    case 'COMPLETED': return 'Your interview is finished. The hiring team will contact you.'
    case 'WITHDRAWN': return interview.payment?.refunded ? 'You got your money back, so the AI interview is closed. Your application stays.' : 'You withdrew your consent, so the interview is closed.'
  }
}

export function ApplicationsCard({ onAuthError }: { onAuthError: (e: unknown) => boolean }) {
  const { data, setData, error, load } = useLoad<OwnApplication[]>('/candidate/applications', true, onAuthError)
  return (
    <Card>
      <CardHeader><CardTitle>Your applications</CardTitle></CardHeader>
      <CardContent>
        {error ? <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-3">{error}<Button variant="outline" size="sm" onClick={load}>Try again</Button></Alert>
          : !data ? <Skeleton className="h-16" />
          : data.length === 0 ? <p className="text-muted-foreground">You have not applied yet. Open the job link that you received from the hiring team.</p> : (
            <ul className="grid gap-5">
              {data.map((a) => { const open = openInterviewOf(a); return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 border-b pb-5 last:border-0 last:pb-0">
                  <div className="min-w-0">
                    <h3 className="font-medium break-words">{a.jobTitle}</h3>
                    <p className="text-sm break-words text-muted-foreground">{a.organizationName}. Applied on {formatDate(a.appliedAt)}.</p>
                    <p className="mt-1">{stateOf(a)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {open && <InterviewButton interview={open} />}
                    {!a.withdrawn && (
                      <ConfirmButton
                        label="Withdraw" ariaLabel={`Withdraw application for ${a.jobTitle}`} title="Withdraw your application?" confirm="Withdraw and delete"
                        description={`We delete your resume and any interview recording, and the hiring team can no longer open your application. You cannot undo this or apply for this job again.${a.interview?.payment?.paid ? ' You do not get your money back.' : ''}`}
                        onConfirm={async () => setData(await api<OwnApplication[]>('POST', `/applications/${a.id}/withdrawal`))}
                      />
                    )}
                  </div>
                </li>
              ) })}
            </ul>
          )}
      </CardContent>
    </Card>
  )
}
