import { assessmentSchema, type InterviewResult } from '@app/contracts'

export interface ResultColumns { score: number | null; points: number | null; max_points: number | null; level_reached: string | null; finished: boolean | null; questions: unknown }

/** A row of interview_results, for recruiters. */
export function toResult({ score, points, max_points, level_reached, finished, questions }: ResultColumns): InterviewResult {
  const a = assessmentSchema.parse({ score, points, max_points, level_reached, finished, questions })
  return {
    score: a.score, points: a.points, maxPoints: a.max_points, levelReached: a.level_reached, finished: a.finished,
    questions: a.questions.map(({ question_id, ...q }) => ({ id: question_id, ...q })),
  }
}
