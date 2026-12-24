import type { Metadata } from 'next'
import { RecruiterApplication } from '@/components/recruiter/application-page'

export const metadata: Metadata = { title: 'Applicant' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <RecruiterApplication id={(await params).id} />
}
