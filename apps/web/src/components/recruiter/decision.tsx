'use client'
import { APPLICATION_STATUSES, type ApplicationStatus, type EmailText, type StatusEmail } from '@app/contracts'
import { type ReactNode, useId, useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAction } from '@/lib/use-action'
import { formatDate } from '@/lib/utils'
import { APPLICATION_STATUS, Badge } from './labels'
import { StatusEmailDialog } from './status-email-dialog'

interface Props {
  title: string
  current: { status: ApplicationStatus; statusChange: { by: string | null; at: string } | null; emails: StatusEmail[] }
  textOf: (status: ApplicationStatus) => EmailText
  to: string
  replyTo: string
  /** The candidate sees the status on the dashboard, not only in an email. */
  visible?: boolean
  onStatus: (status: ApplicationStatus, email: boolean) => Promise<void>
  onEmail: (status: ApplicationStatus) => Promise<void>
  onAuthError: (e: unknown) => boolean
  children?: ReactNode
}

export function Decision({ title, current: { status, statusChange, emails }, textOf, to, replyTo, visible = false, onStatus, onEmail, onAuthError, children }: Props) {
  const label = useId()
  const { pending, error, run } = useAction(onAuthError)
  const [asking, setAsking] = useState<ApplicationStatus | null>(null)
  const change = (s: ApplicationStatus, email: boolean) => run(async () => { await onStatus(s, email); setAsking(null) })
  const send = (s: ApplicationStatus) => run(async () => { await onEmail(s); setAsking(null) })
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle><Badge>Decided by people</Badge></CardHeader>
      <CardContent className="grid justify-items-start gap-5">
        {error && !asking && <Alert variant="destructive">{error}</Alert>}
        {children}
        <div className="grid gap-2">
          <p id={label} className="text-sm font-medium">Status</p>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby={label}>
            {APPLICATION_STATUSES.map((s) => (
              <Button key={s} size="sm" variant={s === status ? 'default' : 'outline'} aria-pressed={s === status} disabled={pending} onClick={() => { if (s !== status) setAsking(s) }}>{APPLICATION_STATUS[s]}</Button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">{statusChange ? `Set by ${statusChange.by ?? 'a former recruiter'} on ${formatDate(statusChange.at)}.` : `Only you and your colleagues change this. The score never does. ${visible ? 'The candidate sees a change at once.' : 'The candidate learns it only from an email that you confirm.'}`}</p>
        </div>
        {statusChange && <EmailState email={emails.find((e) => e.status === status)} pending={pending} onSend={() => setAsking(status)} />}
        {asking && (
          <StatusEmailDialog text={textOf(asking)} to={to} status={asking} replyTo={replyTo} visible={visible} pending={pending} error={error} onClose={() => setAsking(null)}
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

