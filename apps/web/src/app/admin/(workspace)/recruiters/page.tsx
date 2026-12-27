import type { Metadata } from 'next'
import { PlatformPeople } from '@/components/platform/people-page'
import { Only } from '@/components/workspace/workspace'

export const metadata: Metadata = { title: 'Recruiters' }

export default function Page() {
  return <Only role="PLATFORM_ADMIN"><PlatformPeople role="RECRUITER" /></Only>
}
