import type { InterviewStatus, Progress } from '@app/contracts'

/** Worked out from the interview each time and never stored, so the two cannot disagree. */
export function progressOf(interview: InterviewStatus | null, result: { finished: boolean } | null, noAnswers = false): Progress {
  switch (interview) {
    case null: return 'NOT_APPROVED'
    case 'PENDING': return 'NOT_STARTED'
    case 'IN_PROGRESS': return 'NOT_FINISHED'
    case 'WITHDRAWN': return 'CONSENT_WITHDRAWN'
    case 'COMPLETED':
      if (!result) return noAnswers ? 'NO_ANSWERS' : 'WAITING_FOR_SCORE'
      return result.finished ? 'SCORED' : 'NOT_FINISHED'
  }
}
