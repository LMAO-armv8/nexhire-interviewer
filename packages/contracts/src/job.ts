export const JOB_STATUSES = ['OPEN', 'CLOSED'] as const
export type JobStatus = (typeof JOB_STATUSES)[number]

/** What anyone with the link sees. */
export interface PublicJob { id: string; title: string; description: string; organizationName: string }

/** What recruiters of the organization see. */
export interface Job {
  id: string
  organizationId: string
  organizationName: string
  title: string
  description: string
  skills: string[]
  questionsPerSkill: number
  status: JobStatus
  /** Somebody applied and can take the interview, so only the title can change. */
  locked: boolean
  createdAt: string
  applicants: number
  /** New applicants whose interview is completed. */
  toReview: number
}

/** The same limits as in the engine. */
export const JOB_LIMITS = { minQuestions: 4, maxQuestions: 12, maxSkillLength: 100 } as const

/** Says why the engine would refuse these skills, or null if they are fine. */
export function skillListProblem(skills: string[], questionsPerSkill: number): string | null {
  const { minQuestions, maxQuestions, maxSkillLength } = JOB_LIMITS
  const names = skills.map((s) => s.trim().replace(/\s+/g, ' ').toLowerCase())
  if (names.length === 0) return 'Enter at least one skill.'
  if (names.includes('')) return 'A skill is blank.'
  if (skills.some((s) => s.length > maxSkillLength)) return `Use ${maxSkillLength} characters or fewer for each skill.`
  if (new Set(names).size !== names.length) return 'A skill is listed twice.'
  const questions = names.length * questionsPerSkill
  if (questions < minQuestions || questions > maxQuestions) {
    return `This gives ${questions} questions. Skills multiplied by questions per skill must be ${minQuestions} to ${maxQuestions}.`
  }
  return null
}
