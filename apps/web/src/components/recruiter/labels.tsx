import type { ApplicationStatus, JobStatus, Level, Progress } from '@app/contracts'
import { cn } from '@/lib/utils'

export const JOB_STATUS: Record<JobStatus, string> = { OPEN: 'Open', CLOSED: 'Closed' }
export const APPLICATION_STATUS: Record<ApplicationStatus, string> = { NEW: 'New', SHORTLISTED: 'Shortlisted', REJECTED: 'Rejected', HIRED: 'Hired' }
export const PROGRESS: Record<Progress, { interview: string; evaluation: string }> = {
  NOT_STARTED: { interview: 'Not started', evaluation: 'Pending' },
  IN_PROGRESS: { interview: 'In progress', evaluation: 'Pending' },
  NOT_FINISHED: { interview: 'Partially completed', evaluation: 'Completed' },
  WAITING_FOR_SCORE: { interview: 'Completed', evaluation: 'Pending' },
  NO_ANSWERS: { interview: 'Completed', evaluation: 'No answers' },
  CONSENT_WITHDRAWN: { interview: 'Consent withdrawn', evaluation: 'None' },
  SCORED: { interview: 'Completed', evaluation: 'Completed' },
}
export const LEVEL: Record<Level, string> = { basic: 'Basic', intermediate: 'Intermediate', advanced: 'Advanced', expert: 'Expert' }

export function Badge({ strong, children }: { strong?: boolean; children: string }) {
  return <span className={cn('rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap', strong ? 'bg-accent text-accent-foreground' : 'bg-muted text-foreground')}>{children}</span>
}
