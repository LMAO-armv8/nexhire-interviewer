import type { Metadata } from 'next'
import { RecruiterApplication } from '@/components/recruiter/application-page'
import { Only } from '@/components/workspace/workspace'

export const metadata: Metadata = { title: 'Applicant' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Only role="RECRUITER"><RecruiterApplication id={(await params).id} /></Only>
}
