'use client'
import { APPLICATION_STATUSES, type ApplicationStatus, type EmailStatus, type EmailText, type StatusEmail } from '@app/contracts'
import { type ReactNode, useId, useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAction } from '@/lib/use-action'
import { formatDate } from '@/lib/utils'
import { APPLICATION_STATUS } from './labels'
import { StatusEmailDialog } from './status-email-dialog'

interface Props {
  title: string
  current: { status: ApplicationStatus; statusChange: { by: string | null; at: string } | null; emails: StatusEmail[] }
  /** Null when there is no email about this status. */
  textOf: (status: EmailStatus) => EmailText | null
  to: string
  replyTo: string
  onStatus: (status: ApplicationStatus, email: boolean) => Promise<void>
  onEmail: (status: EmailStatus) => Promise<void>
  onAuthError: (e: unknown) => boolean
  children?: ReactNode
}

export function Decision({ title, current: { status, statusChange, emails }, textOf, to, replyTo, onStatus, onEmail, onAuthError, children }: Props) {
  const label = useId()
  const { pending, error, run } = useAction(onAuthError)
  const [asking, setAsking] = useState<EmailStatus | null>(null)
  const text = asking && textOf(asking)
  const emailOf = (s: ApplicationStatus) => emails.find((e) => e.status === s)
  const change = (s: ApplicationStatus, email: boolean) => run(async () => { await onStatus(s, email); setAsking(null) })
  const send = (s: EmailStatus) => run(async () => { await onEmail(s); setAsking(null) })
  function choose(s: ApplicationStatus) {
    if (s === status) return
    // The candidate gets each email once.
    if (s === 'NEW' || !textOf(s) || emailOf(s)?.sentAt) void change(s, false)
    else setAsking(s)
  }
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent className="grid justify-items-start gap-5">
        {error && !asking && <Alert variant="destructive">{error}</Alert>}
        {children}
        <div className="grid gap-2">
          <p id={label} className="text-sm font-medium">Status</p>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby={label}>
            {APPLICATION_STATUSES.map((s) => (
              <Button key={s} size="sm" variant={s === status ? 'default' : 'outline'} aria-pressed={s === status} disabled={pending} onClick={() => choose(s)}>{APPLICATION_STATUS[s]}</Button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">{statusChange ? `Set by ${statusChange.by ?? 'a former recruiter'} on ${formatDate(statusChange.at)}.` : 'Only you and your colleagues change this. The score never does. The candidate learns it only from an email that you confirm.'}</p>
        </div>
        {status !== 'NEW' && textOf(status) && <EmailState email={emailOf(status)} pending={pending} onSend={() => setAsking(status)} />}
        {asking && text && (
          <StatusEmailDialog text={text} to={to} status={asking} replyTo={replyTo} pending={pending} error={error} onClose={() => setAsking(null)}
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

