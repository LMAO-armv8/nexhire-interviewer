import type { Metadata } from 'next'
import { SetPasswordForm } from '@/components/auth/set-password-form'

export const metadata: Metadata = { title: 'Set your password' }

export default function Page() {
  return <SetPasswordForm portal="admin" mode="setup" />
}
