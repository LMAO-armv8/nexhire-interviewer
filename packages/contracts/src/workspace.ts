import type { AccountStatus, Role } from './index.js'
import type { ApplicationStatus, Progress } from './application.js'
import type { Level } from './assessment.js'
import type { InterviewStatus } from './interview.js'
import type { JobStatus } from './job.js'

/** Where an application stands. NEW applications are told apart by their interview. */
export const STAGES = ['APPLIED', 'INTERVIEW', 'REVIEW', 'SHORTLISTED', 'HIRED', 'REJECTED'] as const
export type Stage = (typeof STAGES)[number]

export const CANDIDATE_SORTS = ['newest', 'oldest', 'name', 'score'] as const
export type CandidateSort = (typeof CANDIDATE_SORTS)[number]

/** One application to any job of the recruiter's organizations. */
export interface CandidateEntry {
  id: string
  fullName: string
  email: string
  job: { id: string; title: string }
  resumeName: string
  stage: Stage
  status: ApplicationStatus
  progress: Progress
  /** A partial score when the interview was not finished. */
  score: number | null
  levelReached: Level | null
  appliedAt: string
  completedAt: string | null
}
export interface CandidatePage {
  entries: CandidateEntry[]
  /** How many match the other filters, in each stage and in each state of the interview. */
  stages: Record<Stage, number>
  interviews: Record<InterviewStatus, number>
  total: number
  page: number
  pageSize: number
}

/** How many finished interviews have 0 to 19, 20 to 39, 40 to 59, 60 to 79 and 80 to 100. */
export type ScoreRanges = [number, number, number, number, number]
/** Of finished interviews only, because partial scores cannot be compared. */
export interface ScoreSummary { count: number; average: number | null; ranges: ScoreRanges }

export interface RecruiterActivity { kind: 'APPLIED' | 'COMPLETED' | 'STATUS'; applicationId: string; fullName: string; jobTitle: string; status: ApplicationStatus; at: string }
export interface RecruiterOverview {
  jobs: { open: number; total: number }
  /** People, not applications. */
  candidates: number
  completed: number
  stages: Record<Stage, number>
  scores: ScoreSummary
  /** Nobody has an appointment: these can start whenever they want. */
  notStarted: { applicationId: string; fullName: string; jobTitle: string; appliedAt: string }[]
  activity: RecruiterActivity[]
}

/** A week starts on Monday, in India. */
export interface WeekCount { start: string; created: number; completed: number }
export interface InterviewStats { statuses: Record<InterviewStatus, number>; scored: number; scores: ScoreSummary; weeks: WeekCount[] }

export interface PlatformOrganization {
  id: string; name: string; status: 'ACTIVE' | 'SUSPENDED'; createdAt: string
  recruiters: number; jobs: number; candidates: number; interviews: number
}
export interface PlatformOverview {
  organizations: { active: number; total: number }
  recruiters: number
  candidates: number
  jobs: { open: number; total: number }
  interviews: InterviewStats
  /** How many organizations there were at the end of each month. */
  growth: { month: string; total: number }[]
  events: AuditEvent[]
}
export interface PlatformAnalytics {
  stats: InterviewStats
  /** The one with the id null has the interviews without a job. */
  organizations: { id: string | null; name: string | null; interviews: number; pending: number; inProgress: number; completed: number; scored: number; average: number | null }[]
}

export interface PlatformPerson {
  id: string; fullName: string; email: string; role: Role; status: AccountStatus; createdAt: string
  organizations: { id: string; name: string; organizationRole: 'ORG_ADMIN' | 'RECRUITER' }[]
  /** Zero for staff. */
  applications: number
  interviews: number
}
export interface PlatformPeoplePage { entries: PlatformPerson[]; total: number; page: number; pageSize: number }

export interface PlatformJob {
  id: string; title: string; organization: { id: string; name: string }; status: JobStatus; skills: string[]
  applicants: number; completed: number; createdAt: string
}
export interface PlatformJobPage { entries: PlatformJob[]; total: number; page: number; pageSize: number }

/** CHANGES: something was changed. ACCESS: personal data was opened. ACCOUNT: sign-in and passwords. */
export const AUDIT_GROUPS = ['CHANGES', 'ACCESS', 'ACCOUNT'] as const
export type AuditGroup = (typeof AUDIT_GROUPS)[number]
export interface AuditEvent {
  id: string
  action: string
  /** Null: nobody was signed in, or the account no longer exists. */
  actor: { fullName: string; email: string } | null
  target: { fullName: string; email: string } | null
  organizationName: string | null
  from: string | null
  to: string | null
  title: string | null
  ip: string | null
  at: string
}
export interface AuditPage { entries: AuditEvent[]; total: number; page: number; pageSize: number }
