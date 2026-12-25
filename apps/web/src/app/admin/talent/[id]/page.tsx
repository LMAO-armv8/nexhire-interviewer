import type { Metadata } from 'next'
import { RecruiterTalentDetails } from '@/components/recruiter/talent-page'

export const metadata: Metadata = { title: 'Talent' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <RecruiterTalentDetails id={(await params).id} />
}
