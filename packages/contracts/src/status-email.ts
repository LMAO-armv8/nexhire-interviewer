import type { ApplicationStatus } from './application.js'

/** About the present status. `sentAt` is empty when it was asked for, but could not be sent. */
export interface StatusEmail { status: ApplicationStatus; sentAt: string | null }

export interface StatusEmailNames { candidateName: string; jobTitle: string; organizationName: string }
export interface EmailText { subject: string; paragraphs: string[] }

/** The recruiter confirms this text, and the candidate gets the same. It never has a score or a remark of the AI. */
export function statusEmailText(status: ApplicationStatus, { candidateName, jobTitle, organizationName }: StatusEmailNames): EmailText {
  const hello = `Hello ${candidateName},`
  switch (status) {
    case 'NEW': return {
      subject: `Your application is under review again: ${jobTitle} at ${organizationName}`,
      paragraphs: [hello, `The hiring team of ${organizationName} is looking at your application for the job "${jobTitle}" again. There is no decision at the moment.`, 'If you have a question, reply to this email.'],
    }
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
