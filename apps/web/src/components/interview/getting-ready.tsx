'use client'
import type { Preparation } from '@app/contracts'
import { LoaderCircle } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { SubmitButton } from '@/components/fields'
import { ResumeForm } from '@/components/resume-form'
import { Alert } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api } from '@/lib/api'
import { uploadResume } from '@/lib/apply'

const ASK_AGAIN_MS = 3000

/** Has the questions prepared, and shows the interview when they are. */
export function GettingReady({ interviewId, onSettled, children }: { interviewId: string; onSettled: () => Promise<void>; children: ReactNode }) {
  const [status, setStatus] = useState<Preparation>('PREPARING')
  const [attempt, setAttempt] = useState(0)
  const ask = useCallback(() => api<{ status: Preparation }>('POST', `/interviews/${interviewId}/prepare`), [interviewId])

  useEffect(() => {
    let timer: number | undefined
    let stopped = false
    const next = async () => {
      const { status } = await ask().catch(() => ({ status: 'FAILED' as const }))
      if (stopped) return
      setStatus(status)
      if (status === 'PREPARING') timer = window.setTimeout(() => void next(), ASK_AGAIN_MS)
      // It can also have ended or been withdrawn in another tab. Prepared questions can name their skills.
      else await onSettled()
    }
    void next()
    return () => { stopped = true; window.clearTimeout(timer) }
  }, [ask, attempt, onSettled])

  const again = () => { setStatus('PREPARING'); setAttempt((n) => n + 1) }
  if (status === 'READY') return children
  if (status === 'RESUME_REFUSED') {
    return (
      <Card>
        <CardHeader><CardTitle>We need another resume</CardTitle></CardHeader>
        <CardContent>
          <ResumeForm submit="Use this resume" onFile={async (file) => { await api('POST', `/open-interviews/${interviewId}/resume`, await uploadResume(file)); again() }}>
            <p>We found no skills in your resume. It can be a scan or a picture without text. Please upload one that names your skills as text. You do not pay again.</p>
          </ResumeForm>
        </CardContent>
      </Card>
    )
  }
  return (
    <Card>
      <CardHeader><CardTitle>{status === 'FAILED' ? 'Your interview is not ready' : 'Getting your interview ready'}</CardTitle></CardHeader>
      <CardContent className="grid justify-items-start gap-5">
        {status === 'FAILED' ? (
          <>
            <Alert variant="destructive">We could not prepare your questions. Nothing is lost. Please try again in a moment.</Alert>
            <SubmitButton type="button" pending={false} onClick={again}>Try again</SubmitButton>
          </>
        ) : <p role="status" className="flex items-center gap-3"><LoaderCircle aria-hidden className="size-5 shrink-0 animate-spin" />We are reading your resume and writing your questions. This can take a minute. Please keep this page open.</p>}
      </CardContent>
    </Card>
  )
}
