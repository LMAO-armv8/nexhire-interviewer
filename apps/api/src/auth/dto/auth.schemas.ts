import { z } from 'zod'

const CONTROL_OR_MARKUP = /[\p{C}<>]/u

export const email = z
  .string('Enter your email address.').trim().toLowerCase().max(254, 'Enter a valid email address.')
  .pipe(z.email('Enter a valid email address.'))

export const fullName = z
  .string('Enter your full name.')
  .transform((v) => v.normalize('NFC').trim().replace(/\s+/g, ' '))
  .pipe(z.string().min(2, 'Enter your full name.').max(120, 'Use 120 characters or fewer.').refine((v) => !CONTROL_OR_MARKUP.test(v), 'This name contains characters that are not allowed.'))

// bcrypt reads only the first 72 bytes, so longer passwords are refused.
export const newPassword = z
  .string('Enter a password.')
  .min(10, 'Use at least 10 characters.')
  .refine((v) => Buffer.byteLength(v) <= 72, 'Use 72 characters or fewer.')
  .refine((v) => /\p{L}/u.test(v) && /\d/.test(v), 'Include at least one letter and one number.')

const passwordPair = { password: newPassword, confirmPassword: z.string('Confirm your password.') }
const matches = (v: { password: string; confirmPassword: string }) => v.password === v.confirmPassword
const mismatch = { path: ['confirmPassword'], message: 'Passwords do not match.' }

// strictObject rejects unknown keys, so a request that sends "role" fails.
export const registerSchema = z.strictObject({ fullName, email, ...passwordPair }).refine(matches, mismatch)
export const loginSchema = z.strictObject({ email, password: z.string('Enter your password.').min(1, 'Enter your password.').max(200, 'Incorrect email or password.') })
export const emailSchema = z.strictObject({ email })

const tokenHash = z.string('This link is not valid.').regex(/^[\w-]{20,200}$/, 'This link is not valid.')
export const verifyEmailSchema = z.strictObject({ tokenHash })
export const setPasswordSchema = z.strictObject({ tokenHash, ...passwordPair }).refine(matches, mismatch)

export type RegisterInput = z.output<typeof registerSchema>
export type LoginInput = z.output<typeof loginSchema>
export type EmailInput = z.output<typeof emailSchema>
export type VerifyEmailInput = z.output<typeof verifyEmailSchema>
export type SetPasswordInput = z.output<typeof setPasswordSchema>
