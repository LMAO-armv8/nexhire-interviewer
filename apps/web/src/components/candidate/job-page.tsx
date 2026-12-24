'use client'
import type { OwnApplication, PublicJob } from '@app/contracts'
import Link from 'next/link'
import { type SubmitEvent, useCallback, useEffect, useState } from 'react'
import { SubmitButton } from '@/components/fields'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { api, ApiError, messageOf } from '@/lib/api'
import { ACCEPTED, applyWithResume, resumeProblem } from '@/lib/apply'
import { BRAND } from '@/lib/brand'
import { rememberJob } from '@/lib/job-to-apply'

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
                  <Alert>{applied.withdrawn ? 'You withdrew your application for this job. You cannot apply again.' : <>You applied for this job. <TextLink href="/candidate/dashboard">Follow it on your dashboard</TextLink>.</>}</Alert>
                ) : view.applications ? <ApplyForm job={view.job} onApplied={load} /> : (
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

function ApplyForm({ job, onApplied }: { job: PublicJob; onApplied: () => Promise<void> }) {
  const [file, setFile] = useState<File>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(event: SubmitEvent) {
    event.preventDefault()
    const problem = resumeProblem(file)
    setError(problem)
    if (problem || !file) return
    setPending(true)
    try {
      await applyWithResume(job.id, file)
      await onApplied()
    } catch (e) {
      setError(messageOf(e))
      if (e instanceof ApiError && e.code === 'ALREADY_APPLIED') await onApplied()
    } finally { setPending(false) }
  }
  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <div className="grid gap-2 leading-relaxed">
        <p>Recruiters of <strong className="break-words">{job.organizationName}</strong> will read your resume, name, email, phone, headline and location. They decide whether to invite you to an AI interview.</p>
        <p>Google Cloud stores the file. Supabase stores your application. We keep both until the hiring team deletes the job or you withdraw your application. You can withdraw at any time on your dashboard.</p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="resume">Your resume</Label>
        <input
          id="resume" type="file" accept=".pdf,.docx" aria-invalid={!!error} aria-describedby={error ? 'resume-e resume-m' : 'resume-m'}
          onChange={(e) => { setFile(e.target.files?.[0]); setError(null) }}
          className="w-full min-w-0 cursor-pointer rounded-md border border-input bg-card text-sm outline-none file:mr-4 file:h-11 file:cursor-pointer file:border-0 file:bg-muted file:px-4 file:font-semibold focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive"
        />
        <p id="resume-m" className="text-sm text-muted-foreground">{ACCEPTED}</p>
        {error && <p id="resume-e" role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <SubmitButton pending={pending} className="justify-self-start">Send application</SubmitButton>
    </form>
  )
}
