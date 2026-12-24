import type { Preparation } from '@app/contracts'
import { EngineClient, EngineError, type PrepareStatus } from '@app/engine-client'
import type { Report } from '../common/actor.js'
import type { InterviewOrder } from '../interviews/domain/interview.js'
import { missingSettings } from './settings.js'

const PREPARATION: Record<PrepareStatus, Preparation> = { ready: 'READY', prep: 'PREPARING', rejected: 'FAILED', error: 'FAILED' }

/** The engine that prepares questions and scores answers. Without its settings the API runs, and interviews fail with a clear error. */
export class InterviewEngine {
  private readonly client: EngineClient | null

  constructor(private readonly settings: { ENGINE_URL?: string; INTERNAL_API_SECRET?: string }, private readonly report: Report) {
    const { ENGINE_URL: url, INTERNAL_API_SECRET: secret } = settings
    this.client = url !== undefined && secret !== undefined ? new EngineClient({ url, secret }) : null
  }

  /** `resumeUrl` must work long enough for the engine to fetch the file. Null when the interview was closed meanwhile. */
  async prepare(interviewId: string, order: InterviewOrder, resumeUrl: string): Promise<Preparation | null> {
    try {
      return PREPARATION[await this.engine.prepare({
        session_id: interviewId, cv_url: resumeUrl, candidate_name: order.candidateName, company: order.organizationName,
        job_title: order.title, jd_text: order.description, language_mode: { primary: 'en', mixed: true },
        skills: order.skills, questions_per_skill: order.questionsPerSkill,
      })]
    } catch (error) {
      if (!(error instanceof EngineError)) throw error
      if (error.code === 'REFUSED') return null
      this.report(`Could not prepare interview ${interviewId}`, error)
      return 'FAILED'
    }
  }

  /** False when it did not work. */
  async score(interviewId: string): Promise<boolean> {
    try {
      await this.engine.score(interviewId)
      return true
    } catch (error) {
      if (!(error instanceof EngineError)) throw error
      this.report(`Could not score interview ${interviewId}`, error)
      return false
    }
  }

  private get engine(): EngineClient {
    const { ENGINE_URL, INTERNAL_API_SECRET } = this.settings
    if (!this.client) throw missingSettings(this.report, 'ENGINE_NOT_CONFIGURED', 'The AI interviewer is not set up on this server.', { ENGINE_URL, INTERNAL_API_SECRET })
    return this.client
  }
}
