import type { Metadata } from 'next'
import { PlatformPlans } from '@/components/platform/plans-page'
import { Only } from '@/components/workspace/workspace'

export const metadata: Metadata = { title: 'Plans' }

export default function Page() {
  return <Only role="PLATFORM_ADMIN"><PlatformPlans /></Only>
}
