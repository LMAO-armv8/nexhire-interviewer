import type { Metadata } from 'next'
import { InterviewRoom } from '@/components/interview/interview-room'

export const metadata: Metadata = { title: 'Interview room' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <InterviewRoom id={(await params).id} />
}
