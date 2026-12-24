import type { ApplicationStatus, JobStatus, Level, Progress } from '@app/contracts'
import { cn } from '@/lib/utils'

export const JOB_STATUS: Record<JobStatus, string> = { OPEN: 'Open', CLOSED: 'Closed' }
export const APPLICATION_STATUS: Record<ApplicationStatus, string> = { NEW: 'New', SHORTLISTED: 'Shortlisted', REJECTED: 'Rejected', HIRED: 'Hired' }
export const PROGRESS: Record<Progress, string> = {
  NOT_APPROVED: 'Not approved', NOT_STARTED: 'Not started', NOT_FINISHED: 'Not finished',
  WAITING_FOR_SCORE: 'Waiting for a score', NO_ANSWERS: 'No answers', CONSENT_WITHDRAWN: 'Consent withdrawn', SCORED: 'Scored',
}
export const LEVEL: Record<Level, string> = { basic: 'Basic', intermediate: 'Intermediate', advanced: 'Advanced', expert: 'Expert' }

export function Badge({ strong, children }: { strong?: boolean; children: string }) {
  return <span className={cn('rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap', strong ? 'bg-accent text-accent-foreground' : 'bg-muted text-foreground')}>{children}</span>
}
