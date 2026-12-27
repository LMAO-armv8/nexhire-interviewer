import type { Metadata } from 'next'
import { RecruiterJobs } from '@/components/recruiter/job-list'
import { Only } from '@/components/workspace/workspace'

export const metadata: Metadata = { title: 'Jobs' }

export default function Page() {
  return <Only role="RECRUITER"><RecruiterJobs /></Only>
}
