import type { ApplicationStatus, InterviewStatus, JobStatus, Level, Progress, Stage } from '@app/contracts'
import { cn } from '@/lib/utils'

export const JOB_STATUS: Record<JobStatus, string> = { OPEN: 'Open', CLOSED: 'Closed' }
export const APPLICATION_STATUS: Record<ApplicationStatus, string> = { NEW: 'New', SHORTLISTED: 'Shortlisted', REJECTED: 'Rejected', HIRED: 'Hired' }
export const STAGE: Record<Stage, { name: string; about: string; tone: Tone }> = {
  APPLIED: { name: 'Applied', about: 'No AI interview yet', tone: 'plain' },
  INTERVIEW: { name: 'AI interview', about: 'Interview is running', tone: 'info' },
  REVIEW: { name: 'Under review', about: 'Waits for your decision', tone: 'warning' },
  SHORTLISTED: { name: 'Shortlisted', about: 'Chosen by your team', tone: 'info' },
  HIRED: { name: 'Hired', about: 'Selected by your team', tone: 'good' },
  REJECTED: { name: 'Rejected', about: 'Not selected', tone: 'bad' },
}
export const INTERVIEW: Record<InterviewStatus, { name: string; tone: Tone }> = {
  PENDING: { name: 'Not started', tone: 'plain' }, IN_PROGRESS: { name: 'In progress', tone: 'info' }, COMPLETED: { name: 'Completed', tone: 'good' }, WITHDRAWN: { name: 'Withdrawn', tone: 'bad' },
}
export const PROGRESS: Record<Progress, { interview: string; evaluation: string }> = {
  NOT_PAID: { interview: 'Waits for manual interview', evaluation: 'None' },
  NOT_STARTED: { interview: 'Not started', evaluation: 'Pending' },
  IN_PROGRESS: { interview: 'In progress', evaluation: 'Pending' },
  NOT_FINISHED: { interview: 'Partially completed', evaluation: 'Completed' },
  WAITING_FOR_SCORE: { interview: 'Completed', evaluation: 'Pending' },
  NO_ANSWERS: { interview: 'Completed', evaluation: 'No answers' },
  CONSENT_WITHDRAWN: { interview: 'Consent withdrawn', evaluation: 'None' },
  SCORED: { interview: 'Completed', evaluation: 'Completed' },
}
export const LEVEL: Record<Level, string> = { basic: 'Basic', intermediate: 'Intermediate', advanced: 'Advanced', expert: 'Expert' }

export type Tone = 'plain' | 'info' | 'good' | 'warning' | 'bad'
const TONE: Record<Tone, string> = {
  plain: 'bg-muted text-foreground', info: 'bg-accent text-accent-foreground', good: 'bg-good-soft text-good', warning: 'bg-warning-soft text-warning', bad: 'bg-destructive-soft text-destructive',
}

export function Badge({ strong, tone = strong ? 'info' : 'plain', children }: { strong?: boolean; tone?: Tone; children: string }) {
  return <span className={cn('inline-block rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap', TONE[tone])}>{children}</span>
}
