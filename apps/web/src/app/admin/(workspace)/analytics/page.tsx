import type { Metadata } from 'next'
import { PlatformAnalyticsPage } from '@/components/platform/analytics-page'
import { Only } from '@/components/workspace/workspace'

export const metadata: Metadata = { title: 'Analytics' }

export default function Page() {
  return <Only role="PLATFORM_ADMIN"><PlatformAnalyticsPage /></Only>
}
