'use client'
import type { Interview, SessionUser } from '@app/contracts'
import { useState } from 'react'
import { AppShell, PageLoading } from '@/components/app-shell'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { api, messageOf } from '@/lib/api'
import { useRecording } from '@/lib/recording/use-recording'
import { useAccount } from '@/lib/use-account'
import { useInterview } from '@/lib/use-interview'
import { ConsentForm } from './consent-form'
import { InterviewRoom } from './interview-room'

export function CandidateInterview({ id }: { id: string }) {
  const { account, error, retry, signOut, onAuthError } = useAccount<SessionUser>('candidate')
  const { interview, setInterview, error: loadError, load } = useInterview(id, account !== null, onAuthError)
  const recording = useRecording(id)
  if (!account || !interview) return <PageLoading error={error ?? loadError} retry={account ? load : retry} />

  const { status, consent, consentText, organizationName } = interview
  const post = async (path: string, body?: unknown) => {
    const next = await api<Interview>('POST', `/interviews/${id}/${path}`, body)
    setInterview(next)
    return next
  }
  return (
    <AppShell area="Candidate" onSignOut={signOut}>
      <h1 className="text-2xl font-semibold break-words sm:text-3xl">Interview with {organizationName}</h1>
      {status === 'WITHDRAWN' ? (
        <Alert>{interview.deletionPending
          ? 'You withdrew your consent. Nobody can open your recording any more. Deleting the files is still pending. We try again each time this page is opened.'
          : 'You withdrew your consent. Your recording is deleted and this interview is closed.'}</Alert>
      ) : consentText ? (
        <ConsentForm text={consentText} organizationName={organizationName} onAgree={(version) => post('consent', { version })} onOutdated={load} />
      ) : status === 'COMPLETED' ? (
        <Card><CardHeader><CardTitle>Thank you</CardTitle></CardHeader><CardContent><p>Your interview is finished. The hiring team will look at it and contact you.</p></CardContent></Card>
      ) : (
        <InterviewRoom recording={recording} started={status === 'IN_PROGRESS'} onFinished={load} />
      )}
      {consent && status !== 'WITHDRAWN' && <Withdraw givenAt={consent.givenAt} onConfirm={async () => { await recording.release(); await post('withdrawal') }} />}
    </AppShell>
  )
}

function Withdraw({ givenAt, onConfirm }: { givenAt: string; onConfirm: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function confirm() {
    setPending(true)
    setError(null)
    try { await onConfirm() } catch (e) { setError(messageOf(e)); setPending(false) }
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <p>You agreed to the interview and the recording on {new Date(givenAt).toLocaleDateString('en-IN', { dateStyle: 'long' })}.</p>
      <Button variant="destructive" size="sm" onClick={() => setOpen(true)}>Withdraw consent</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Withdraw consent?" description="We delete your recording and close this interview. You cannot undo this. To interview again, contact the hiring team.">
          <div className="grid gap-4">
            {error && <Alert variant="destructive">{error}</Alert>}
            <SubmitButton type="button" variant="destructive" pending={pending} onClick={confirm}>Delete and close</SubmitButton>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
