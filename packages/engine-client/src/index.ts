import { z } from 'zod'

/** The parts of the engine's requests and answers that we use. A test compares them with the engine's own schemas. */
export const prepareRequest = z.strictObject({
  session_id: z.guid(),
  cv_url: z.url(),
  candidate_name: z.string(),
  company: z.string(),
  job_title: z.string().optional(),
  jd_text: z.string(),
  language_mode: z.strictObject({ primary: z.literal('en'), mixed: z.boolean() }),
  /** Either these, or skills that the engine finds in the resume. */
  skills: z.array(z.string()),
  skills_from_cv: z.number().int().optional(),
  questions_per_skill: z.number().int(),
})
/** `prep`: another request is still preparing this session. */
export const prepareAnswer = z.object({ session_id: z.guid(), status: z.enum(['prep', 'ready', 'rejected', 'error']) })
export const scoreRequest = z.strictObject({ session_id: z.guid() })
export const scoreAnswer = z.object({ session_id: z.guid() })

export type PrepareRequest = z.input<typeof prepareRequest>
export type PrepareStatus = z.output<typeof prepareAnswer>['status']

/** REFUSED: the engine may not store anything for this session. FAILED: anything else, and trying again can help. */
export class EngineError extends Error {
  constructor(readonly code: 'REFUSED' | 'FAILED', message: string) { super(message) }
}

/** Longer than the engine needs, and shorter than the 5 minutes after which Cloud Run ends a request. */
const LIMIT_MS = 240_000

/** Both calls answer when the work is done, and both are safe to repeat. */
export class EngineClient {
  constructor(private readonly settings: { url: string; secret: string; limitMs?: number }) {}

  async prepare(request: PrepareRequest): Promise<PrepareStatus> {
    return (await this.post('/api/prep', prepareRequest, request, prepareAnswer)).status
  }

  /** The engine stores the scorecard itself. */
  async score(sessionId: string): Promise<void> {
    await this.post('/api/score', scoreRequest, { session_id: sessionId }, scoreAnswer)
  }

  private async post<Request extends z.ZodType, Answer extends z.ZodType>(path: string, request: Request, body: z.input<Request>, answer: Answer): Promise<z.output<Answer>> {
    const { url, secret, limitMs = LIMIT_MS } = this.settings
    try {
      const response = await fetch(`${url}${path}`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-secret': secret },
        body: JSON.stringify(request.parse(body)), signal: AbortSignal.timeout(limitMs),
      })
      if (response.status === 409) throw new EngineError('REFUSED', `${path} was refused`)
      if (!response.ok) throw new EngineError('FAILED', `${path} answered ${response.status}`)
      return answer.parse(await response.json())
    } catch (error) {
      if (error instanceof EngineError) throw error
      // Names only: a message could quote personal data.
      throw new EngineError('FAILED', `${path} failed with ${error instanceof Error ? error.name : 'an unknown error'}`)
    }
  }
}
