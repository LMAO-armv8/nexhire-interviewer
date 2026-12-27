import { Injectable, type PipeTransform } from '@nestjs/common'
import { z } from 'zod'
import { AppError } from './errors.js'

@Injectable()
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value ?? {})
    if (result.success) return result.data
    const fields: Record<string, string> = {}
    for (const issue of result.error.issues) {
      if (issue.code === 'unrecognized_keys') for (const key of issue.keys) fields[key] ??= 'This field is not allowed.'
      else fields[issue.path.join('.') || 'body'] ??= issue.message
    }
    throw new AppError(400, 'VALIDATION_FAILED', 'Check the highlighted fields.', { fields })
  }
}

/** An empty field of a form is no filter. */
export const none = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === '' || v === undefined ? null : v), schema.nullable())
