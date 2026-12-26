import type { Metadata } from 'next'
import { PlatformInterviews } from '@/components/platform/interviews-page'

export const metadata: Metadata = { title: 'All interviews' }

export default function Page() {
  return <PlatformInterviews />
}
