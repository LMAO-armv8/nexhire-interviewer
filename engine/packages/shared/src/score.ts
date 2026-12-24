import { z } from "zod";
import { LevelSchema, MasteryLevelSchema } from "./primitives";

export const CompetencyScoreSchema = z.object({
  competency: z.string(),
  score: z.number(),
  evidence: z.string(),
  level: MasteryLevelSchema,
});
export type CompetencyScore = z.infer<typeof CompetencyScoreSchema>;

export const LanguageReportSchema = z.object({
  fluency_score: z.number(),
  filler_word_count: z.number().int(),
  clarity_score: z.number(),
  code_switching_notes: z.string(),
  pronunciation_notes: z.string(),
  summary: z.string(),
});
export type LanguageReport = z.infer<typeof LanguageReportSchema>;

export const ModelAnswerSchema = z.object({
  question_id: z.string(),
  answer: z.string(),
});
export type ModelAnswer = z.infer<typeof ModelAnswerSchema>;

export const QuestionResultSchema = z.object({
  question_id: z.string(),
  skill: z.string(),
  level: LevelSchema,
  answered: z.boolean(),
  score: z.number(),
  points: z.number(),
  evidence: z.string(),
});
export type QuestionResult = z.infer<typeof QuestionResultSchema>;

// Comparable result of a leveled interview. It informs human review and never
// holds a pass or fail decision.
export const AssessmentSchema = z.object({
  score: z.number(),
  points: z.number(),
  max_points: z.number(),
  level_reached: LevelSchema.nullable().default(null),
  finished: z.boolean(),
  questions: z.array(QuestionResultSchema),
});
export type Assessment = z.infer<typeof AssessmentSchema>;

export const ScoreCardSchema = z.object({
  overall_score: z.number(),
  competency_scores: z.array(CompetencyScoreSchema),
  strengths: z.array(z.string()),
  weaknesses: z.array(z.string()),
  weak_competencies: z.array(z.string()),
  model_answers: z.array(ModelAnswerSchema),
  next_steps: z.array(z.string()),
  language_report: LanguageReportSchema,
  summary: z.string(),
  // Fraction of planned questions actually answered (0.0-1.0). Unanswered
  // questions are excluded from overall_score and weak_competencies; this lets
  // consumers tell a short/aborted interview apart from genuinely weak answers.
  // Defaults to 1.0 for scorecards persisted before this field existed.
  coverage_pct: z.number().default(1.0),
  // Null for a practice interview.
  assessment: AssessmentSchema.nullable().default(null),
});
export type ScoreCard = z.infer<typeof ScoreCardSchema>;
