import type { EmailText } from '@app/contracts'
import type { Report } from '../common/actor.js'

export interface Email extends EmailText {
  /** The mail service sends an email with the same key only once a day. */
  key: string
  to: string
  replyTo: string | null
}

interface Settings { RESEND_API_KEY?: string; MAIL_FROM?: string; RESEND_ENDPOINT: string }

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c)

export function emailHtml({ paragraphs, link }: EmailText): string {
  const button = link ? `<p><a href="${escape(link.url)}">${escape(link.label)}</a></p>` : ''
  return `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#18181b">${paragraphs.map((p) => `<p style="line-height:1.5">${escape(p)}</p>`).join('')}${button}</div>`
}

/** Sends through Resend. Without its settings the API runs, and emails are reported as not sent. */
export class ResendSender {
  constructor(private readonly settings: Settings, private readonly report: Report) {}

  /** False when the mail service did not accept it. */
  async send(email: Email): Promise<boolean> {
    const { RESEND_API_KEY: key, MAIL_FROM: from, RESEND_ENDPOINT: endpoint } = this.settings
    try {
      if (!key || !from) throw new Error('RESEND_API_KEY or MAIL_FROM is missing')
      const response = await fetch(`${endpoint}/emails`, {
        method: 'POST', signal: AbortSignal.timeout(15_000),
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'idempotency-key': email.key },
        body: JSON.stringify({ from, to: [email.to], ...(email.replyTo && { reply_to: email.replyTo }), subject: email.subject, html: emailHtml(email), text: [...email.paragraphs, ...(email.link ? [`${email.link.label}: ${email.link.url}`] : [])].join('\n\n') }),
      })
      // Only the status: the answer can repeat the address of the candidate.
      if (!response.ok) throw new Error(`Resend answered ${response.status}`)
      return true
    } catch (error) {
      this.report(`Could not send email ${email.key}`, error)
      return false
    }
  }
}
