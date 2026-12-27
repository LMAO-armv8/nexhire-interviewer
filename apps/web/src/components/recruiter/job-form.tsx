'use client'
import { type Job, JOB_LIMITS, skillListProblem } from '@app/contracts'
import { z } from 'zod'
import { SelectField, SubmitButton, TextAreaField, TextField } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { useApiForm } from '@/lib/use-api-form'

export interface JobValues { organizationId?: string; title: string; description: string; skills: string[]; questionsPerSkill: number }

const { minQuestions, maxQuestions } = JOB_LIMITS
const list = (text: string) => text.split('\n').map((s) => s.trim()).filter((s) => s !== '')

const schema = z.object({
  organizationId: z.string().min(1, 'Choose an organization.'),
  title: z.string().trim().min(3, 'Use 3 characters or more.').max(120, 'Use 120 characters or fewer.'),
  description: z.string().trim().min(1, 'Enter a description.').max(20_000, 'Use 20000 characters or fewer.'),
  skills: z.string(),
  questionsPerSkill: z.number('Enter a number.').int('Enter a whole number.').min(1, 'Use 1 or more.').max(maxQuestions, `Use ${maxQuestions} or fewer.`),
}).check(({ value, issues }) => {
  const message = skillListProblem(list(value.skills), value.questionsPerSkill)
  if (message !== null) issues.push({ code: 'custom', path: ['skills'], message, input: value.skills })
})

/** Creates a job, or changes `job`. After the first application only the title can change. */
export function JobForm({ organizations, job, submit, onSave }: { organizations: { id: string; name: string }[]; job?: Job; submit: string; onSave: (values: JobValues) => Promise<void> }) {
  const { form, error, onSubmit, pending } = useApiForm(schema, {
    organizationId: job?.organizationId ?? (organizations.length === 1 ? organizations[0]?.id : '') ?? '', title: job?.title ?? '', description: job?.description ?? '',
    skills: job?.skills.join('\n') ?? '', questionsPerSkill: job?.questionsPerSkill ?? 2,
  }, async ({ organizationId, skills, ...values }) => onSave({ ...values, skills: list(skills), ...(job ? {} : { organizationId }) }))
  const { errors } = form.formState
  const locked = job?.locked ?? false
  return (
    <form method="post" onSubmit={onSubmit} noValidate className="grid gap-5">
      {error && <Alert variant="destructive">{error.message}</Alert>}
      {locked && <Alert>Somebody already applied, so only the title can change. This keeps the test the same for everyone.</Alert>}
      {!job && organizations.length > 1 && (
        <SelectField label="Organization" error={errors.organizationId?.message} registration={form.register('organizationId')}>
          <option value="">Choose an organization</option>
          {organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </SelectField>
      )}
      <TextField label="Title" autoComplete="off" error={errors.title?.message} registration={form.register('title')} />
      <TextAreaField label="Description" rows={6} readOnly={locked} hint="Name the daily tasks and tools. The interviewer asks about the skills below with examples from this text." error={errors.description?.message} registration={form.register('description')} />
      <TextAreaField label="Skills to test" rows={4} readOnly={locked} hint="One skill on each line. Every candidate is tested on the same skills." error={errors.skills?.message} registration={form.register('skills')} />
      <TextField label="Questions per skill" type="number" min={1} max={maxQuestions} readOnly={locked} hint={`An interview has ${minQuestions} to ${maxQuestions} questions in total.`} error={errors.questionsPerSkill?.message} registration={form.register('questionsPerSkill', { valueAsNumber: true })} />
      <SubmitButton pending={pending}>{submit}</SubmitButton>
    </form>
  )
}
