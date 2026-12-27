'use client'
import { PlatformHome } from '@/components/platform/overview'
import { RecruiterHome } from '@/components/recruiter/overview'
import { useWorkspace } from './workspace'

export function StaffOverview() {
  const { account } = useWorkspace()
  return account.role === 'PLATFORM_ADMIN' ? <PlatformHome /> : <RecruiterHome />
}
