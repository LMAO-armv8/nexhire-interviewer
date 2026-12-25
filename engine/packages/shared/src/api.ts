import { z } from "zod";
import { CitationSchema } from "./company";
import { LanguageSchema, LanguageModeSchema } from "./primitives";
import { ScoreCardSchema } from "./score";

export const PrepRequestSchema = z.object({
  cv_url: z.string(),
  jd_text: z.string(),
  company: z.string(),
  language_mode: LanguageModeSchema,
  // Owning user (Supabase auth uid). Optional so the offline/dev path (no auth)
  // still validates; when present the agent stamps it on the `sessions` row so
  // the report's RLS read (`auth.uid() = user_id`) can see the row.
  user_id: z.string().optional(),
  // Skills to test for the job, in order. Empty means a practice interview.
  skills: z.array(z.string()).default([]),
  questions_per_skill: z.number().int().default(2),
  // Without a job: test this many skills found in the CV. Then `skills` is empty.
  skills_from_cv: z.number().int().default(0),
  // The caller's own id for the session. Makes the request safe to repeat.
  session_id: z.string().optional(),
  // Known facts. Without them the model reads them from the CV and the JD.
  candidate_name: z.string().optional(),
  job_title: z.string().optional(),
});
export type PrepRequest = z.infer<typeof PrepRequestSchema>;

export const PrepResponseSchema = z.object({
  session_id: z.string(),
  // "prep" means that another request is still preparing this session.
  status: z.enum(["prep", "ready", "rejected", "error"]),
});
export type PrepResponse = z.infer<typeof PrepResponseSchema>;

export const ScoreRequestSchema = z.object({
  session_id: z.string(),
});
export type ScoreRequest = z.infer<typeof ScoreRequestSchema>;

export const ScoreResponseSchema = z.object({
  session_id: z.string(),
  scorecard: ScoreCardSchema,
});
export type ScoreResponse = z.infer<typeof ScoreResponseSchema>;

// `store_key` is the knowledge-store PARTITION key, not a user id: in the OSS
// auth-free flow it is the `session_id` (the prep pipeline ingests under it and
// the Study Coach retrieves with it). Named `store_key` so the contract doesn't
// imply per-user stores that the OSS flow doesn't have.
export const KbIngestRequestSchema = z.object({
  store_key: z.string(),
  files: z.array(z.string()),
});
export type KbIngestRequest = z.infer<typeof KbIngestRequestSchema>;

export const KbIngestResponseSchema = z.object({
  track_id: z.string(),
});
export type KbIngestResponse = z.infer<typeof KbIngestResponseSchema>;

export const KbQueryRequestSchema = z.object({
  store_key: z.string(),
  query: z.string(),
  lang: LanguageSchema,
});
export type KbQueryRequest = z.infer<typeof KbQueryRequestSchema>;

export const KbQueryResponseSchema = z.object({
  answer: z.string(),
  citations: z.array(CitationSchema),
});
export type KbQueryResponse = z.infer<typeof KbQueryResponseSchema>;
