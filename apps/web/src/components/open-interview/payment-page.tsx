'use client'
import { type Checkout, inRupees, type Interview, INTERVIEW_PRICE, OPEN_INTERVIEW_QUESTIONS, type SessionUser } from '@app/contracts'
import { useEffect } from 'react'
import { AppShell, PageLoading } from '@/components/app-shell'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api } from '@/lib/api'
import { payWith } from '@/lib/checkout'
import { useAccount } from '@/lib/use-account'
import { useAction } from '@/lib/use-action'
import { useLoad } from '@/lib/use-load'

/**
 * A page of its own, because only here a script of the payment service may run. That permission
 * belongs to the loaded document, so the ways in and out are full page loads, never a <Link>.
 */
export function PaymentPage({ id }: { id: string }) {
  const { account, error, retry, signOut, onAuthError } = useAccount<SessionUser>('candidate')
  const { data: interview, error: loadError, load } = useLoad<Interview>(`/interviews/${encodeURIComponent(id)}`, account !== null, onAuthError)
  const { pending, error: payError, run } = useAction(onAuthError)
  const back = `/candidate/interviews/${encodeURIComponent(id)}`
  // Nothing to pay here: no consent yet, paid already, closed, or free.
  const payable = interview?.payment && !interview.payment.paid && interview.consent && interview.status === 'PENDING'
  useEffect(() => { if (interview && !payable) window.location.replace(back) }, [interview, payable, back])
  if (!account || !interview || !payable) return <PageLoading error={error ?? loadError} retry={account ? load : retry} />

  const pay = () => run(async () => {
    // Also finds a payment whose answer got lost.
    const checkout = await api<Checkout>('POST', `/open-interviews/${id}/checkout`)
    if (!checkout.paid) {
      const answer = await payWith(checkout, interview.open ? 'Test interview' : 'AI interview')
      if (!answer) return
      await api('POST', `/open-interviews/${id}/payment`, answer)
    }
    window.location.assign(back)
  })
  return (
    <AppShell area="Candidate" onSignOut={signOut}>
      <h1 className="text-2xl font-semibold sm:text-3xl">{interview.open ? 'Pay for your test interview' : 'Pay for your AI interview'}</h1>
      <Card>
        <CardHeader><CardTitle>{inRupees(INTERVIEW_PRICE.amount)}, once</CardTitle></CardHeader>
        <CardContent className="grid justify-items-start gap-5 leading-relaxed">
          {payError && <Alert variant="destructive">{payError}</Alert>}
          <ul className="grid list-disc gap-2 pl-5">
            {interview.open ? (
              <>
                <li>You get one AI interview with about {OPEN_INTERVIEW_QUESTIONS.skills * OPEN_INTERVIEW_QUESTIONS.questionsPerSkill} questions about the skills in your resume. If the connection breaks, you go on without paying again.</li>
                <li>This is a test interview. Paying for it does not give you a job, and nobody promises you one.</li>
                <li>When it is finished and scored, recruiters of all organizations on this platform can see it and contact you.</li>
              </>
            ) : (
              <>
                <li>You get one AI interview for this application and can start it at once. If the connection breaks, you go on without paying again.</li>
                <li>You do not have to pay. Your application counts without it, and you then wait for a manual interview.</li>
                <li>Paying does not give you the job, and nobody promises you one. {interview.organizationName} decides, not the AI.</li>
              </>
            )}
            <li>You get your money back if we cannot give you the interview because of a technical problem. You do not get it back if you change your mind, withdraw or do not like the score.</li>
          </ul>
          <p>The payment service asks for your card or UPI details in its own window. We never see or store them.</p>
          <div className="flex flex-wrap gap-3">
            <SubmitButton type="button" pending={pending} onClick={pay}>Pay {inRupees(INTERVIEW_PRICE.amount)}</SubmitButton>
            <Button asChild variant="outline"><a href={back}>Not now</a></Button>
          </div>
        </CardContent>
      </Card>
    </AppShell>
  )
}
