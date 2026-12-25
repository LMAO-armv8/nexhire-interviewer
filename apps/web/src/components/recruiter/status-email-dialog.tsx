'use client'
import type { ApplicationStatus, EmailText } from '@app/contracts'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { APPLICATION_STATUS } from './labels'

interface Props {
  text: EmailText; status: ApplicationStatus; to: string; replyTo: string
  /** The candidate sees the status on the dashboard. */
  visible: boolean
  pending: boolean; error: string | null
  onSend: () => void
  /** Only when the status is changed with it. */
  onWithout?: () => void
  onClose: () => void
}

const VISIBLE_NOTE = ' The candidate also sees the new status on the dashboard, even if you send no email.'

/** An email cannot be taken back, so the recruiter reads it first. */
export function StatusEmailDialog({ text: { subject, paragraphs }, status, to, replyTo, visible, pending, error, onSend, onWithout, onClose }: Props) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose() }}>
      <DialogContent title={`${APPLICATION_STATUS[status]}: tell the candidate?`} description={`This email goes to ${to}. The candidate sees your address, ${replyTo}, and answers go there.${visible && onWithout ? VISIBLE_NOTE : ''}`}>
        <div className="grid gap-4">
          {error && <Alert variant="destructive">{error}</Alert>}
          <div role="group" aria-label="Email" className="grid gap-3 rounded-md border p-4 text-sm break-words">
            <p className="font-semibold">{subject}</p>
            {paragraphs.map((p) => <p key={p}>{p}</p>)}
          </div>
          <SubmitButton type="button" pending={pending} onClick={onSend}>{onWithout ? 'Change and send email' : 'Send email'}</SubmitButton>
          {onWithout && <Button variant="outline" disabled={pending} onClick={onWithout}>Change without email</Button>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
