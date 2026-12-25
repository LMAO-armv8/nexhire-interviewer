import type { CallTicket, Preparation } from '@app/contracts'
import type { Actor } from '../../common/actor.js'
import { InterviewError } from '../domain/errors.js'
import type { InterviewRepository, LiveCalls, QuestionEngine, RecordingStorage } from './ports.js'

/** Preparing the questions and joining the call. */
export class CallService {
  constructor(
    private readonly interviews: InterviewRepository, private readonly storage: RecordingStorage,
    private readonly engine: QuestionEngine, private readonly calls: LiveCalls,
  ) {}

  /** Safe to repeat: the engine prepares every interview once. */
  async prepare(actor: Actor, id: string): Promise<{ status: Preparation }> {
    const order = await this.interviews.order(actor, id)
    if (order.resumeRefused) return { status: 'RESUME_REFUSED' }
    const status = await this.engine.prepare(id, order, await this.storage.readLink(order.resumePath))
    if (!status) throw new InterviewError('INTERVIEW_CLOSED')
    return { status }
  }

  async join(actor: Actor, id: string): Promise<CallTicket> {
    await this.interviews.checkCall(actor, id)
    const ticket = await this.calls.ticket(id)
    if (!ticket) throw new InterviewError('CALL_UNAVAILABLE')
    return ticket
  }
}
