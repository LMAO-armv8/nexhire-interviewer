import type { Metadata } from 'next'
import { RecruiterJob } from '@/components/recruiter/job-page'

export const metadata: Metadata = { title: 'Job' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <RecruiterJob id={(await params).id} />
}
