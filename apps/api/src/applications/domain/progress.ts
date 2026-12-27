import type { InterviewStatus, Progress } from '@app/contracts'

/** Worked out from the interview each time and never stored, so the two cannot disagree. */
export function progressOf(interview: InterviewStatus | null, result: { finished: boolean } | null, noAnswers = false, unpaid = false): Progress {
  switch (interview) {
    // Every application has an interview. Null is only the type of the join.
    case null:
    case 'PENDING': return unpaid ? 'NOT_PAID' : 'NOT_STARTED'
    case 'IN_PROGRESS': return 'IN_PROGRESS'
    case 'WITHDRAWN': return 'CONSENT_WITHDRAWN'
    case 'COMPLETED':
      if (!result) return noAnswers ? 'NO_ANSWERS' : 'WAITING_FOR_SCORE'
      return result.finished ? 'SCORED' : 'NOT_FINISHED'
  }
}
