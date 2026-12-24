import type { Metadata } from 'next'
import { CandidateDashboard } from '@/components/candidate-dashboard'

export const metadata: Metadata = { title: 'Dashboard' }

export default function Page() {
  return <CandidateDashboard />
}
