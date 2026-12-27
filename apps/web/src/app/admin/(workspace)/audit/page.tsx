import type { Metadata } from 'next'
import { PlatformAudit } from '@/components/platform/audit-page'
import { Only } from '@/components/workspace/workspace'

export const metadata: Metadata = { title: 'Audit log' }

export default function Page() {
  return <Only role="PLATFORM_ADMIN"><PlatformAudit /></Only>
}
