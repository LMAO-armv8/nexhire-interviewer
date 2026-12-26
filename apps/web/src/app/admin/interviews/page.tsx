import type { Metadata } from 'next'
import { PlatformInterviews } from '@/components/platform/interviews-page'

export const metadata: Metadata = { title: 'All interviews' }

export default async function Page({ searchParams }: { searchParams: Promise<{ organizationId?: string | string[] }> }) {
  const { organizationId } = await searchParams
  return <PlatformInterviews organizationId={typeof organizationId === 'string' ? organizationId : ''} />
}
