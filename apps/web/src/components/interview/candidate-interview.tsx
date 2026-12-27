'use client'
import type { Interview, SessionUser } from '@app/contracts'
import Link from 'next/link'
import { useState } from 'react'
import { AppShell, PageLoading } from '@/components/app-shell'
import { ConfirmButton } from '@/components/confirm-button'
import { OpenInterviewFinished } from '@/components/open-interview/finished'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api } from '@/lib/api'
import { useAccount } from '@/lib/use-account'
import { useLoad } from '@/lib/use-load'
import { forgetInterview } from '@/lib/recording/local-copy'
import { formatDate } from '@/lib/utils'
import { ConsentForm } from './consent-form'
import { ChooseInterview } from './choose-interview'
import { GettingReady } from './getting-ready'
import { UnsentRecording } from './unsent-recording'

export function CandidateInterview({ id }: { id: string }) {
  const { account, error, retry, signOut, onAuthError } = useAccount<SessionUser>('candidate')
  const { data: interview, setData: setInterview, error: loadError, load } = useLoad<Interview>(`/interviews/${encodeURIComponent(id)}`, account !== null, onAuthError)
  const [wantsAi, setWantsAi] = useState(false)
  if (!account || !interview) return <PageLoading error={error ?? loadError} retry={account ? load : retry} />

  const { status, consent, consentText, organizationName, open, payment } = interview
  const unpaid = payment !== null && !payment.paid
  const paymentPage = `/candidate/interviews/${encodeURIComponent(id)}/payment`
  const post = async (path: string, body?: unknown) => {
    const next = await api<Interview>('POST', `/interviews/${id}/${path}`, body)
    setInterview(next)
    return next
  }
  return (
    <AppShell area="Candidate" onSignOut={signOut}>
      <div>
        <p className="mb-3 text-sm"><TextLink href="/candidate/dashboard">Your dashboard</TextLink></p>
        <h1 className="text-2xl font-semibold break-words sm:text-3xl">{open ? 'Test interview' : `Interview with ${organizationName}`}</h1>
      </div>
      {status !== 'WITHDRAWN' && <UnsentRecording />}
      {status === 'WITHDRAWN' ? (
        <Alert>{interview.deletionPending
          ? 'This interview is closed. Nobody can open your recording, your answers or your score any more. Deleting the files is still pending. We try again each time this page is opened.'
          : payment?.refunded ? `You got your money back, so this interview is closed. ${open ? 'Your files are deleted.' : 'Your application stays, and the hiring team can still contact you.'}`
          : `${consent ? 'You withdrew your consent' : 'You deleted this interview'}. Your ${open ? 'resume, ' : ''}recording, answers and scores are deleted and this interview is closed.`}</Alert>
      ) : consentText && organizationName !== null && unpaid && !wantsAi ? (
        <ChooseInterview organizationName={organizationName} onAi={() => setWantsAi(true)} />
      ) : consentText ? (
        <ConsentForm text={consentText} organizationName={organizationName} onOutdated={load} onAgree={async (version) => {
          const next = await post('consent', { version })
          if (next.payment && !next.payment.paid) window.location.assign(paymentPage)
          return next
        }} />
      ) : status === 'COMPLETED' ? open ? <OpenInterviewFinished id={id} scoring={open.scoring} onChange={setInterview} onAuthError={onAuthError} /> : (
        <Card><CardHeader><CardTitle>Thank you</CardTitle></CardHeader><CardContent><p>Your interview is finished. The hiring team will look at it and contact you.</p></CardContent></Card>
      ) : unpaid ? (
        <Card>
          <CardHeader><CardTitle>Payment</CardTitle></CardHeader>
          <CardContent className="grid justify-items-start gap-4">
            <p>You agreed to the interview. The next step is the payment.{!open && ' If you do not pay, you wait for a manual interview.'}</p>
            {/* A full page load, see PaymentPage. */}
            <Button asChild><a href={paymentPage}>Go to the payment</a></Button>
          </CardContent>
        </Card>
      ) : (
        <GettingReady interviewId={id} onSettled={load}>
          <Card>
            <CardHeader><CardTitle>{status === 'IN_PROGRESS' ? 'Your interview is still open' : 'Your interview is ready'}</CardTitle></CardHeader>
            <CardContent className="grid justify-items-start gap-4">
              {open && open.skills.length > 0 && <p>Your questions are about these skills from your resume: <strong className="break-words">{open.skills.join(', ')}</strong>.</p>}
              <p>{status === 'IN_PROGRESS' ? 'Your answers are saved. Go back to the interview room to continue.' : 'The interview is a video call with an AI interviewer. It opens on its own page.'}</p>
              <Button asChild><Link href={`/candidate/interviews/${encodeURIComponent(id)}/call`}>Open the interview room</Link></Button>
            </CardContent>
          </Card>
        </GettingReady>
      )}
      {(consent ?? open) && status !== 'WITHDRAWN' && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <p>{consent ? `You agreed to the interview and the recording on ${formatDate(consent.givenAt)}.` : `Your resume: ${open?.resumeName}`}</p>
          <ConfirmButton
            label={consent ? 'Withdraw consent' : 'Delete this interview'} title={consent ? 'Withdraw consent?' : 'Delete this interview?'} confirm="Delete and close"
            description={!open ? `We delete your recording, your answers and your scores, and close this interview. You cannot undo this. To interview again, contact the hiring team.${payment?.paid ? ' You do not get your money back.' : ''}`
              : `We delete your resume, your recording, your answers and your scores, and close this interview. Recruiters no longer see it. You cannot undo this.${payment?.paid ? ' You do not get your money back.' : ''}`}
            onConfirm={async () => { await post('withdrawal'); await forgetInterview(id) }}
          />
        </div>
      )}
    </AppShell>
  )
}
