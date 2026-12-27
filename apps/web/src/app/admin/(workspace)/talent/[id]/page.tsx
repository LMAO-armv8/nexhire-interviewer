import type { Metadata } from 'next'
import { RecruiterTalentDetails } from '@/components/recruiter/talent-page'
import { Only } from '@/components/workspace/workspace'

export const metadata: Metadata = { title: 'Talent' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Only role="RECRUITER"><RecruiterTalentDetails id={(await params).id} /></Only>
}
