import type { Metadata } from 'next'
import { RecruiterTalent } from '@/components/recruiter/talent-list'
import { Only } from '@/components/workspace/workspace'

export const metadata: Metadata = { title: 'Talent' }

export default function Page() {
  return <Only role="RECRUITER"><RecruiterTalent /></Only>
}
