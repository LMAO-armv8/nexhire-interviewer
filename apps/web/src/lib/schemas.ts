import { z } from 'zod'

// These give quick feedback in the form. The API checks everything again.
export const email = z.string().trim().min(1, 'Enter your email address.').pipe(z.email('Enter a valid email address.'))
export const fullName = z.string().trim().min(2, 'Enter your full name.').max(120, 'Use 120 characters or fewer.')
export const newPassword = z.string()
  .min(10, 'Use at least 10 characters.')
  .refine((v) => new TextEncoder().encode(v).length <= 72, 'Use 72 characters or fewer.')
  .refine((v) => /\p{L}/u.test(v) && /\d/.test(v), 'Include at least one letter and one number.')

const pair = { password: newPassword, confirmPassword: z.string().min(1, 'Confirm your password.') }
const matches = (v: { password: string; confirmPassword: string }) => v.password === v.confirmPassword
const mismatch = { path: ['confirmPassword'], message: 'Passwords do not match.' }

export const registerSchema = z.object({ fullName, email, ...pair }).refine(matches, mismatch)
export const passwordSchema = z.object(pair).refine(matches, mismatch)
export const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password.') })
export const emailSchema = z.object({ email })
export const profileSchema = z.object({
  fullName,
  phone: z.string().refine((v) => v.trim() === '' || /^\+[1-9]\d{6,14}$/.test(v.replace(/[\s()-]/g, '')), 'Use the international format, for example +91 98765 43210.'),
  headline: z.string().max(120, 'Use 120 characters or fewer.'),
  location: z.string().max(120, 'Use 120 characters or fewer.'),
})
