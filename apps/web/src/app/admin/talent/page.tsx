import type { Metadata } from 'next'
import { RecruiterTalent } from '@/components/recruiter/talent-list'

export const metadata: Metadata = { title: 'Talent' }

export default function Page() {
  return <RecruiterTalent />
}
