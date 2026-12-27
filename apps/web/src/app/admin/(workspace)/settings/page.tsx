import type { Metadata } from 'next'
import { StaffSettings } from '@/components/workspace/settings'

export const metadata: Metadata = { title: 'Settings' }

export default function Page() {
  return <StaffSettings />
}
