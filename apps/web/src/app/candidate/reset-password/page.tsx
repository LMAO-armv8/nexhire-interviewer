import type { Metadata } from 'next'
import { SetPasswordForm } from '@/components/auth/set-password-form'

export const metadata: Metadata = { title: 'New password' }

export default function Page() {
  return <SetPasswordForm portal="candidate" mode="reset" />
}
