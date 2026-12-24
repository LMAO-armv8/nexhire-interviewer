import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))

export const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { dateStyle: 'long' })
