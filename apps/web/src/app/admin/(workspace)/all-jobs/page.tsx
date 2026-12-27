import type { Metadata } from 'next'
import { PlatformJobs } from '@/components/platform/jobs-page'
import { Only } from '@/components/workspace/workspace'

export const metadata: Metadata = { title: 'Jobs' }

export default function Page() {
  return <Only role="PLATFORM_ADMIN"><PlatformJobs /></Only>
}
