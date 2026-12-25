import { type ApplicationStatus, type OpenEmailStatus, openStatusEmailText, type TalentDetails, type TalentPage } from '@app/contracts'
import type { EmailSender, ResumeStorage } from '../../applications/application/ports.js'
import { openResumePath } from '../../applications/domain/resume.js'
import type { Actor } from '../../common/actor.js'
import { OpenInterviewError } from '../domain/errors.js'
import type { TalentRepository } from './ports.js'

export interface TalentChange { organizationId: string; status: ApplicationStatus; email: boolean }

/** What recruiters of all organizations do with scored interviews without a job. */
export class TalentService {
  constructor(private readonly talent: TalentRepository, private readonly storage: Pick<ResumeStorage, 'readLink'>, private readonly emails: EmailSender) {}

  list(actor: Actor, skill: string, page: number): Promise<TalentPage> {
    return this.talent.list(actor, skill, page)
  }

  async get(actor: Actor, id: string): Promise<TalentDetails> {
    const { resumeId: _, ...details } = await this.find(actor, id)
    return details
  }

  /** The status stays when the email fails. The details then say that it was not sent. */
  async setStatus(actor: Actor, id: string, { organizationId, status, email }: TalentChange, ip: string | null): Promise<TalentDetails> {
    await this.talent.setStatus(actor, id, organizationId, status, ip)
    if (email && (status === 'SHORTLISTED' || status === 'HIRED')) {
      try { await this.inform(actor, id, organizationId, status) } catch (e) { if (!(e instanceof OpenInterviewError)) throw e }
    }
    return this.get(actor, id)
  }

  /** Sends the email about the present status if the candidate has not got it. */
  async sendStatusEmail(actor: Actor, id: string, { organizationId, status }: { organizationId: string; status: OpenEmailStatus }): Promise<TalentDetails> {
    if (!(await this.inform(actor, id, organizationId, status))) throw new OpenInterviewError('EMAIL_NOT_SENT')
    return this.get(actor, id)
  }

  /** The log entry comes first: without it there is no link. */
  async openResume(actor: Actor, id: string, ip: string | null): Promise<{ url: string }> {
    const { resumeId } = await this.find(actor, id)
    await this.talent.logResumeOpened(actor, id, ip)
    return { url: await this.storage.readLink(openResumePath(id, resumeId)) }
  }

  private async find(actor: Actor, id: string) {
    const talent = await this.talent.find(actor, id)
    if (!talent) throw new OpenInterviewError('TALENT_NOT_FOUND')
    return talent
  }

  private async inform(actor: Actor, id: string, organizationId: string, status: OpenEmailStatus): Promise<boolean> {
    const order = await this.talent.takeStatusEmail(actor, id, organizationId, status)
    if (!order) return true
    const sent = await this.emails.send({ key: order.id, to: order.to, replyTo: order.replyTo, ...openStatusEmailText(status, order) })
    await this.talent.finishStatusEmail(order.id, sent)
    return sent
  }
}
