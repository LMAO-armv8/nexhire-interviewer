import type { PipeTransform } from '@nestjs/common'
import { z } from 'zod'

/** A malformed ID gets the same answer as something that does not exist. */
export class IdPipe implements PipeTransform<string, string> {
  constructor(private readonly notFound: () => Error) {}

  transform(value: string): string {
    const id = z.guid().safeParse(value)
    if (!id.success) throw this.notFound()
    return id.data.toLowerCase()
  }
}
