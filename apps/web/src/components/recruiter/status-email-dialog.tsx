'use client'
import { type ApplicationDetails, type EmailStatus, statusEmailText } from '@app/contracts'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { APPLICATION_STATUS } from './labels'

interface Props {
  application: ApplicationDetails; status: EmailStatus; replyTo: string
  pending: boolean; error: string | null
  onSend: () => void
  /** Only when the status is changed with it. */
  onWithout?: () => void
  onClose: () => void
}

/** An email cannot be taken back, so the recruiter reads it first. */
export function StatusEmailDialog({ application: { candidate, job, organizationName }, status, replyTo, pending, error, onSend, onWithout, onClose }: Props) {
  const { subject, paragraphs } = statusEmailText(status, { candidateName: candidate.fullName, jobTitle: job.title, organizationName })
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose() }}>
      <DialogContent title={`${APPLICATION_STATUS[status]}: tell the candidate?`} description={`This email goes to ${candidate.email}. The candidate sees your address, ${replyTo}, and answers go there.`}>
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
