import { z } from 'zod'

/** One line of text without control characters or markup. */
export const line = (max: number, min = 0) =>
  z.string().transform((v) => v.normalize('NFC').trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(min, `Use ${min} characters or more.`).max(max, `Use ${max} characters or fewer.`)
      .refine((v) => !/[\p{C}<>]/u.test(v), 'This text contains characters that are not allowed.'))

/** Several lines of text without control characters. */
export const paragraphs = (max: number) =>
  z.string().transform((v) => v.normalize('NFC').replace(/\r\n?/g, '\n').trim())
    .pipe(z.string().min(1, 'Enter a text.').max(max, `Use ${max} characters or fewer.`)
      .refine((v) => !/\p{Cc}/u.test(v.replace(/[\n\t]/g, '')), 'This text contains characters that are not allowed.'))
