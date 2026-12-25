import type { ApplicationStatus } from './application.js'

/** New is no decision, so it has no email. */
export type EmailStatus = Exclude<ApplicationStatus, 'NEW'>
export const EMAIL_STATUSES = ['SHORTLISTED', 'REJECTED', 'HIRED'] as const satisfies readonly EmailStatus[]

/** `sentAt` is empty when it was asked for, but could not be sent. */
export interface StatusEmail { status: EmailStatus; sentAt: string | null }

export interface StatusEmailNames { candidateName: string; jobTitle: string; organizationName: string }
export interface EmailText { subject: string; paragraphs: string[] }

/** For an interview without a job. The candidate did not apply, so there is no email about a rejection. */
export type OpenEmailStatus = Exclude<EmailStatus, 'REJECTED'>
export const OPEN_EMAIL_STATUSES = ['SHORTLISTED', 'HIRED'] as const satisfies readonly OpenEmailStatus[]

export function openStatusEmailText(status: OpenEmailStatus, { candidateName, organizationName }: Omit<StatusEmailNames, 'jobTitle'>): EmailText {
  const hello = `Hello ${candidateName},`
  switch (status) {
    case 'SHORTLISTED': return {
      subject: `${organizationName} has shortlisted you after your test interview`,
      paragraphs: [hello, `Good news. The hiring team of ${organizationName} has seen your test interview and shortlisted you.`, 'They will contact you about the next steps. If you have a question, reply to this email.'],
    }
    case 'HIRED': return {
      subject: `Good news from ${organizationName} about your test interview`,
      paragraphs: [hello, `The hiring team of ${organizationName} has seen your test interview and would like to hire you. Congratulations!`, 'They will contact you about the next steps. This email is not a contract. If you have a question, reply to this email.'],
    }
  }
}

/** The recruiter confirms this text, and the candidate gets the same. It never has a score or a remark of the AI. */
export function statusEmailText(status: EmailStatus, { candidateName, jobTitle, organizationName }: StatusEmailNames): EmailText {
  const hello = `Hello ${candidateName},`
  switch (status) {
    case 'SHORTLISTED': return {
      subject: `You are shortlisted: ${jobTitle} at ${organizationName}`,
      paragraphs: [hello, `Good news. The hiring team of ${organizationName} has shortlisted you for the job "${jobTitle}".`, 'They will contact you about the next steps. If you have a question, reply to this email.'],
    }
    case 'REJECTED': return {
      subject: `Your application: ${jobTitle} at ${organizationName}`,
      paragraphs: [hello, `Thank you for your application for the job "${jobTitle}" and for your time.`, `The hiring team of ${organizationName} has decided not to go on with your application.`, 'We wish you success in your search.'],
    }
    case 'HIRED': return {
      subject: `Good news about your application: ${jobTitle} at ${organizationName}`,
      paragraphs: [hello, `The hiring team of ${organizationName} would like to hire you for the job "${jobTitle}". Congratulations!`, 'They will contact you about the next steps. This email is not a contract. If you have a question, reply to this email.'],
    }
  }
}
