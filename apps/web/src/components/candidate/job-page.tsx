'use client'
import { inRupees, INTERVIEW_PRICE, type OwnApplication, type PublicJob } from '@app/contracts'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { ResumeForm } from '@/components/resume-form'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { api, ApiError, messageOf } from '@/lib/api'
import { uploadResume } from '@/lib/apply'
import { BRAND } from '@/lib/brand'
import { rememberJob } from '@/lib/job-to-apply'
import { InterviewButton, openInterviewOf } from './applications-card'

type View = { job: PublicJob; applications: OwnApplication[] | null }

/** The page behind a job link. Visitors can read it; candidates can apply. */
export function JobPage({ id }: { id: string }) {
  const [view, setView] = useState<View | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    try {
      const [job, applications] = await Promise.all([
        api<PublicJob>('GET', `/public/jobs/${encodeURIComponent(id)}`),
        // Null for visitors and for staff.
        api<OwnApplication[]>('GET', '/candidate/applications').catch((e: unknown) => { if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null; throw e }),
      ])
      setView({ job, applications })
      setError(null)
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'JOB_NOT_OPEN' ? 'This job is not open. Ask the hiring team for a new link.' : messageOf(e))
    }
  }, [id])
  useEffect(() => { void load() }, [load])

  const applied = view?.applications?.find((a) => a.jobId === view.job.id)
  const interview = applied && openInterviewOf(applied)
  return (
    <div className="min-h-dvh">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-5">
          <p className="font-semibold">{BRAND}</p>
          {view?.applications && <TextLink href="/candidate/dashboard">Your dashboard</TextLink>}
        </div>
      </header>
      <main className="mx-auto grid max-w-3xl grid-cols-1 gap-6 px-5 py-8 sm:py-10">
        {error ? <><h1 className="text-2xl font-semibold sm:text-3xl">Job</h1><Alert variant="destructive">{error}</Alert></> : !view ? <><p role="status" className="sr-only">Loading the job</p><Skeleton className="h-9 w-64" /><Skeleton className="h-72" /></> : (
          <>
            <div>
              <h1 className="text-2xl font-semibold break-words sm:text-3xl">{view.job.title}</h1>
              <p className="mt-1 break-words text-muted-foreground">{view.job.organizationName}</p>
            </div>
            <p className="leading-relaxed break-words whitespace-pre-line">{view.job.description}</p>
            <Card>
              <CardHeader><CardTitle>Apply for this job</CardTitle></CardHeader>
              <CardContent>
                {applied ? (
                  <div className="grid justify-items-start gap-4">
                    <Alert>{applied.withdrawn ? 'You withdrew your application for this job. You cannot apply again.' : <>You applied for this job. <TextLink href="/candidate/dashboard">Follow it on your dashboard</TextLink>.</>}</Alert>
                    {interview && <InterviewButton interview={interview} />}
                  </div>
                ) : view.applications ? <ApplyForm job={view.job} onAlreadyApplied={load} /> : (
                  <div className="grid gap-4">
                    <p>You need an account to apply. After you sign in, you come back to this page.</p>
                    <div className="flex flex-wrap gap-3">
                      <Button asChild><Link href="/candidate/register" onClick={() => rememberJob(view.job.id)}>Create an account</Link></Button>
                      <Button asChild variant="outline"><Link href="/candidate/login" onClick={() => rememberJob(view.job.id)}>Sign in</Link></Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </main>
    </div>
  )
}

function ApplyForm({ job, onAlreadyApplied }: { job: PublicJob; onAlreadyApplied: () => Promise<void> }) {
  const router = useRouter()
  async function apply(file: File) {
    try {
      const { interviewId } = await api<{ interviewId: string }>('POST', `/jobs/${job.id}/applications`, await uploadResume(file))
      router.push(`/candidate/interviews/${interviewId}`)
    } catch (e) {
      if (!(e instanceof ApiError && e.code === 'ALREADY_APPLIED')) throw e
      await onAlreadyApplied()
    }
  }
  return (
    <ResumeForm submit="Send application" onFile={apply}>
      <p>Applying is free. Afterwards you can take an AI interview at once for {inRupees(INTERVIEW_PRICE.amount)}, or wait for a manual interview without paying.</p>
      <p>Recruiters of <strong className="break-words">{job.organizationName}</strong> will read your resume, name, email, phone, headline and location. They see the result of an AI interview and make the decision, not the AI.</p>
      <p>Google Cloud stores the file. Supabase stores your application. We keep both until the hiring team deletes the job or you withdraw your application. You can withdraw at any time on your dashboard.</p>
    </ResumeForm>
  )
}
