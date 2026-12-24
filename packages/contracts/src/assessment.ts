import { z } from 'zod'

export const LEVELS = ['basic', 'intermediate', 'advanced', 'expert'] as const
export type Level = (typeof LEVELS)[number]

/** `scorecard.assessment` of the engine, see shared_models.py. */
export const assessmentSchema = z.strictObject({
  score: z.number().min(0).max(100),
  points: z.number().min(0),
  max_points: z.number().positive(),
  level_reached: z.enum(LEVELS).nullable(),
  finished: z.boolean(),
  questions: z.array(z.strictObject({
    question_id: z.string(),
    skill: z.string(),
    level: z.enum(LEVELS),
    answered: z.boolean(),
    score: z.number().min(0).max(5),
    points: z.number().min(0),
    evidence: z.string(),
  })),
})
export type Assessment = z.infer<typeof assessmentSchema>
