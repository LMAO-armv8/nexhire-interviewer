import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { assessmentSchema } from '@app/contracts'

// Made by build_assessment of the engine, from six and from one scored answer.
const made = JSON.parse(readFileSync(resolve(import.meta.dirname, '../fixtures/assessment.json'), 'utf8'))
export const assessment = assessmentSchema.parse(made.finished)
export const unfinished = assessmentSchema.parse(made.unfinished)
