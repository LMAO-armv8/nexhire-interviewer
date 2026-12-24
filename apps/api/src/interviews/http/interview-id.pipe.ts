import { Injectable, type PipeTransform } from '@nestjs/common'
import { z } from 'zod'
import { InterviewError } from '../domain/errors.js'

/** A malformed ID gets the same answer as an interview that does not exist. */
@Injectable()
export class InterviewIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    const id = z.guid().safeParse(value)
    if (!id.success) throw new InterviewError('INTERVIEW_NOT_FOUND')
    return id.data
  }
}
