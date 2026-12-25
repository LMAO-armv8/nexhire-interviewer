import type { ApplicationStatus } from './application.js'

/** What an email is about: a status that a recruiter has set, or the interview that a recruiter has assigned. */
export type EmailStatus = ApplicationStatus | 'INTERVIEW'

/** About the present status or the interview. `sentAt` is empty when it was asked for, but could not be sent. */
export interface StatusEmail { status: EmailStatus; sentAt: string | null }

export interface StatusEmailNames { candidateName: string; jobTitle: string; organizationName: string }
export interface EmailText { subject: string; paragraphs: string[]; link?: { label: string; url: string } }

/** For an interview without a job. The candidate did not apply, so it does not speak of an application. */
export function openStatusEmailText(status: ApplicationStatus, { candidateName, organizationName }: Omit<StatusEmailNames, 'jobTitle'>): EmailText {
  const hello = `Hello ${candidateName},`
  switch (status) {
    case 'NEW': return {
      subject: `${organizationName} is looking at your test interview again`,
      paragraphs: [hello, `The hiring team of ${organizationName} is looking at your test interview again. There is no decision at the moment.`, 'If you have a question, reply to this email.'],
    }
    case 'REJECTED': return {
      subject: `${organizationName} about your test interview`,
      paragraphs: [hello, `Thank you for your test interview. The hiring team of ${organizationName} has seen it and has decided not to go on with you.`, 'This is the decision of one organization. Others can still contact you.', 'We wish you success in your search.'],
    }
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

/** Goes out when a recruiter assigns the interview. */
export function interviewEmailText({ candidateName, jobTitle, organizationName }: StatusEmailNames, url: string): EmailText {
  return {
    subject: `Your interview: ${jobTitle} at ${organizationName}`,
    paragraphs: [
      `Hello ${candidateName},`, `Good news. The hiring team of ${organizationName} invites you to an interview for the job "${jobTitle}".`,
      'It is a video call with an AI interviewer. You need a camera, a microphone and a quiet place. You choose when to start.', 'If you have a question, reply to this email.',
    ],
    link: { label: 'Go to your interview', url },
  }
}
