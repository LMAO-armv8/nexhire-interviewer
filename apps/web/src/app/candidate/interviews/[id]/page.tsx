import type { Metadata } from 'next'
import { CandidateInterview } from '@/components/interview/candidate-interview'

export const metadata: Metadata = { title: 'Interview' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CandidateInterview id={(await params).id} />
}
