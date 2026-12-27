import type { AuditEvent } from '@app/contracts'

/** What the audit log calls it, in plain words. An action that is missing here is shown by its own name. */
const ACTION: Record<string, string> = {
  'auth.register': 'Registered', 'auth.email_verified': 'Confirmed the email address', 'auth.login': 'Signed in', 'auth.login_failed': 'Sign-in failed', 'auth.logout': 'Signed out',
  'auth.password_reset_requested': 'Asked for a new password', 'auth.password_changed': 'Changed the password', 'auth.access_denied': 'Was refused access',
  'platform.admin_created': 'Invited a platform admin', 'platform.recruiter_created': 'Invited a recruiter', 'platform.user_status_changed': 'Changed an account', 'platform.organization_created': 'Added an organization',
  'platform.interviews_listed': 'Looked at the interviews', 'platform.candidates_listed': 'Looked at the candidates', 'platform.result_opened': 'Opened the points of an interview', 'platform.recording_opened': 'Opened a recording',
  'application.interview_approved': 'Approved an interview', 'application.status_changed': 'Decided about a candidate', 'application.resume_opened': 'Opened a resume',
  'open_interview.status_changed': 'Decided about a talent', 'open_interview.resume_opened': 'Opened the resume of a talent', 'interview.recording_opened': 'Opened a recording', 'job.deleted': 'Deleted a job',
}
const words = (value: string) => value.toLowerCase().replaceAll('_', ' ')
export const actionOf = (e: AuditEvent) => ACTION[e.action] ?? e.action
export const detailOf = (e: AuditEvent) => [
  e.target && e.target.email !== e.actor?.email ? e.target.fullName : null, e.title, e.organizationName, e.from !== null && e.to !== null ? `${words(e.from)} to ${words(e.to)}` : null,
].filter((part) => part !== null).join(', ')
