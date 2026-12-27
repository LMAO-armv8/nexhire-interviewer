import type { Metadata } from 'next'
import { PlatformOrganizations } from '@/components/platform/organizations-page'
import { Only } from '@/components/workspace/workspace'

export const metadata: Metadata = { title: 'Organizations' }

export default function Page() {
  return <Only role="PLATFORM_ADMIN"><PlatformOrganizations /></Only>
}
