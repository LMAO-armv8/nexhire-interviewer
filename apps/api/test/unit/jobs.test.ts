import { RESUME, skillListProblem } from '@app/contracts'
import { describe, expect, it } from 'vitest'
import { progressOf } from '../../src/applications/domain/progress.js'
import { resumeKind, resumeName } from '../../src/applications/domain/resume.js'
import { createJobSchema } from '../../src/jobs/http/job.schemas.js'
import { assessment, unfinished } from '../support/assessment.js'

describe('Skills of a job', () => {
  it.each([
    [['SQL', ' '], 2, 'blank'], [['SQL', 'x'.repeat(101)], 2, '100 characters'], [['SQL', ' sql '], 2, 'twice'], [['Unit  tests', 'unit tests'], 2, 'twice'],
    [['SQL'], 3, '4 to 12'], [['SQL', 'Python', 'Go'], 5, '4 to 12'], [[], 4, 'at least one'],
  ])('%j with %i questions each is refused', (skills, count, message) => expect(skillListProblem(skills, count)).toContain(message))
  it.each([[['SQL'], 4], [['SQL', 'Python', 'Go'], 4], [['SQL', 'Python', 'Go'], 2]])('%j with %i questions each is fine', (skills, count) => expect(skillListProblem(skills, count)).toBeNull())

  it('are checked with the other fields', () => {
    const job = { organizationId: 'b3b0c3a0-0000-4000-8000-000000000000', title: ' Backend  engineer ', description: ' Line 1\r\n\r\nUse List<T> ', skills: [' System  design ', 'SQL'], questionsPerSkill: 2 }
    expect(createJobSchema.parse(job)).toMatchObject({ title: 'Backend engineer', description: 'Line 1\n\nUse List<T>', skills: ['System design', 'SQL'] })
    for (const change of [{ title: 'ab' }, { title: '<b>x</b>' }, { description: ' ' }, { skills: ['SQL'] }, { questionsPerSkill: 1.5 }, { status: 'CLOSED' }]) {
      expect(createJobSchema.safeParse({ ...job, ...change }).success).toBe(false)
    }
  })
})

describe('Resume files', () => {
  const file = (start: string, end = start, size = 1000) => ({ size, start: Buffer.from(start, 'latin1'), end: Buffer.from(end, 'latin1') })
  it('are recognized by content', () => {
    expect(resumeKind(file('%PDF-1.7 ...'))).toBe('pdf')
    expect(resumeKind(file('PK\x03\x04...', '...word/document.xml...'))).toBe('docx')
    for (const other of [file('PK\x03\x04...', 'xl/workbook.xml'), file('MZ...'), file('<html>'), file('%PDF-', '', 0), file('%PDF-', '', RESUME.maxBytes + 1)]) expect(resumeKind(other)).toBeNull()
  })
  it('get a safe name with the real extension', () => {
    expect(resumeName('Asha Rao.PDF', 'pdf')).toBe('Asha Rao.pdf')
    expect(resumeName('../../x"\r\n<y>.docx', 'pdf')).toBe('.. .. x y.pdf')
    expect(resumeName('.pdf', 'pdf')).toBe('resume.pdf')
    expect(resumeName('x'.repeat(255), 'docx')).toHaveLength(105)
  })
})

describe('Progress of an applicant', () => {
  it('is scored only when the interview was finished', () => {
    expect([progressOf('PENDING', null), progressOf('IN_PROGRESS', null), progressOf('WITHDRAWN', null), progressOf('COMPLETED', null)])
      .toEqual(['NOT_STARTED', 'IN_PROGRESS', 'CONSENT_WITHDRAWN', 'WAITING_FOR_SCORE'])
    expect([progressOf('PENDING', null, false, true), progressOf('IN_PROGRESS', null, false, true)]).toEqual(['NOT_PAID', 'IN_PROGRESS'])
    expect([progressOf('COMPLETED', assessment), progressOf('COMPLETED', unfinished), progressOf('COMPLETED', null, true)]).toEqual(['SCORED', 'NOT_FINISHED', 'NO_ANSWERS'])
  })
  it('the engine\'s results fit our schema, and their points add up', () => {
    expect([assessment.finished, unfinished.finished]).toEqual([true, false])
    for (const a of [assessment, unfinished]) expect(a.questions.reduce((sum, q) => sum + q.points, 0)).toBeCloseTo(a.points, 2)
  })
})
