import type { Metadata } from 'next'
import { RecruiterJob } from '@/components/recruiter/job-page'
import { Only } from '@/components/workspace/workspace'

export const metadata: Metadata = { title: 'Job' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Only role="RECRUITER"><RecruiterJob id={(await params).id} /></Only>
}
