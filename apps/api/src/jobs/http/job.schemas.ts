import { JOB_LIMITS, JOB_STATUSES, skillListProblem } from '@app/contracts'
import { z } from 'zod'
import { line, paragraphs } from '../../common/text.js'

const content = {
  title: line(120, 3),
  description: paragraphs(20_000),
  skills: z.array(line(JOB_LIMITS.maxSkillLength)).max(JOB_LIMITS.maxQuestions, `Use ${JOB_LIMITS.maxQuestions} skills or fewer.`),
  questionsPerSkill: z.number().int().min(1).max(JOB_LIMITS.maxQuestions),
}
function checkSkills({ value, issues }: z.core.ParsePayload<{ skills: string[]; questionsPerSkill: number }>): void {
  const message = skillListProblem(value.skills, value.questionsPerSkill)
  if (message !== null) issues.push({ code: 'custom', path: ['skills'], message, input: value.skills })
}

export const updateJobSchema = z.strictObject(content).check(checkSkills)
export const createJobSchema = z.strictObject({ organizationId: z.guid(), ...content }).check(checkSkills)
export const jobStatusSchema = z.strictObject({ status: z.enum(JOB_STATUSES) })
