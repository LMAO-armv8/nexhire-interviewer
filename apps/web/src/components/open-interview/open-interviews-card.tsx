'use client'
import { inRupees, OPEN_INTERVIEW_PRICE, type OwnOpenInterview, type OwnOpenInterviews } from '@app/contracts'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ResumeForm } from '@/components/resume-form'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api } from '@/lib/api'
import { uploadResume } from '@/lib/apply'
import { useLoad } from '@/lib/use-load'
import { formatDate } from '@/lib/utils'

const isOpen = (i: OwnOpenInterview) => i.status === 'PENDING' || i.status === 'IN_PROGRESS'

function stateOf({ status, paid, refunded, deletionPending }: OwnOpenInterview): string {
  if (deletionPending) return 'This interview is closed. Deleting your files is still pending. We try again each time this page is opened.'
  switch (status) {
    case 'PENDING': return paid ? 'Paid. You can start.' : 'Not paid yet.'
    case 'IN_PROGRESS': return 'Your interview is not finished.'
    case 'COMPLETED': return 'Your interview is finished.'
    case 'WITHDRAWN': return refunded ? 'You got your money back, so this interview is closed. Your files are deleted.' : 'You closed this interview. Your files are deleted.'
  }
}

/** Interviews without a job. Not shown while they are switched off and the candidate has none. */
export function OpenInterviewsCard({ onAuthError }: { onAuthError: (e: unknown) => boolean }) {
  const router = useRouter()
  const { data, error, load } = useLoad<OwnOpenInterviews>('/candidate/open-interviews', true, onAuthError)
  if (!error && (!data || (!data.available && data.interviews.length === 0))) return null
  const start = async (file: File) => router.push(`/candidate/interviews/${(await api<{ id: string }>('POST', '/candidate/open-interviews', await uploadResume(file))).id}`)
  return (
    <Card>
      <CardHeader><CardTitle>Test interview without a job</CardTitle></CardHeader>
      <CardContent className="grid gap-6">
        {error && <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-3">{error}<Button variant="outline" size="sm" onClick={load}>Try again</Button></Alert>}
        {data && data.interviews.length > 0 && (
          <ul className="grid gap-5">
            {data.interviews.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 border-b pb-5 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <h3 className="font-medium">Test interview of {formatDate(i.createdAt)}</h3>
                  <p className="mt-1">{stateOf(i)}</p>
                </div>
                {i.status !== 'WITHDRAWN' && <Button asChild size="sm" variant={isOpen(i) ? 'default' : 'outline'}><Link href={`/candidate/interviews/${i.id}`}>{isOpen(i) ? 'Continue the test interview' : 'Open'}</Link></Button>}
              </li>
            ))}
          </ul>
        )}
        {data?.available && !data.interviews.some(isOpen) && (
          <ResumeForm submit="Start with this resume" onFile={start}>
            <p>Take an AI interview about the skills in your resume. When it is finished and scored, recruiters of all organizations here can see it and contact you. Nobody promises you a job.</p>
            <p>It costs {inRupees(OPEN_INTERVIEW_PRICE.amount)}. You read the conditions and agree before you pay. Until then only you can open your resume here.</p>
          </ResumeForm>
        )}
      </CardContent>
    </Card>
  )
}
