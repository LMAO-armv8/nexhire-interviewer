import type { Metadata } from 'next'
import { CandidateList } from '@/components/recruiter/candidate-list'
import { Only } from '@/components/workspace/workspace'

export const metadata: Metadata = { title: 'AI interviews' }

export default function Page() {
  return <Only role="RECRUITER"><CandidateList view="interviews" /></Only>
}
