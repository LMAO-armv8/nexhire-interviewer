import type { Metadata } from 'next'
import { PlatformInterviews } from '@/components/platform/interviews-page'
import { Only } from '@/components/workspace/workspace'

export const metadata: Metadata = { title: 'AI interviews' }

export default function Page() {
  return <Only role="PLATFORM_ADMIN"><PlatformInterviews /></Only>
}
