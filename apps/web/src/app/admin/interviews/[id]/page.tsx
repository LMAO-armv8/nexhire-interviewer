import type { Metadata } from 'next'
import { RecruiterInterview } from '@/components/interview/recruiter-interview'

export const metadata: Metadata = { title: 'Interview' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <RecruiterInterview id={(await params).id} />
}
