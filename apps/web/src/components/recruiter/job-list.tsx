'use client'
import type { Job } from '@app/contracts'
import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { useLoad } from '@/lib/use-load'
import { JobForm, type JobValues } from './job-form'
import { Badge } from './labels'

export function JobList({ organizations, onAuthError }: { organizations: { id: string; name: string }[]; onAuthError: (e: unknown) => boolean }) {
  const router = useRouter()
  const { data, error, load } = useLoad<Job[]>('/jobs', true, onAuthError)
  const [open, setOpen] = useState(false)
  const create = async (values: JobValues) => router.push(`/admin/jobs/${(await api<Job>('POST', '/jobs', values)).id}`)
  return (
    <Card>
      <CardHeader><CardTitle>Your jobs</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Create job</Button></CardHeader>
      <CardContent>
        {error ? <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-3">{error}<Button variant="outline" size="sm" onClick={load}>Try again</Button></Alert>
          : !data ? <Skeleton className="h-16" />
          : data.length === 0 ? <p className="text-muted-foreground">No jobs yet. Create one and send its link to candidates.</p> : (
            <ul className="-my-5 divide-y sm:-my-6">
              {data.map((j) => <JobRow key={j.id} job={j} organization={organizations.length > 1} />)}
            </ul>
          )}
      </CardContent>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Create job" description="Candidates see the title and the description. They do not see the skills."><JobForm organizations={organizations} onSave={create} submit="Create job" /></DialogContent>
      </Dialog>
    </Card>
  )
}

/** The whole row is the link, and it says what to do next. */
function JobRow({ job, organization }: { job: Job; organization: boolean }) {
  const { applicants, toReview } = job
  const open = job.status === 'OPEN'
  const [news, action] = toReview > 0 ? [`${toReview} finished ${toReview === 1 ? 'interview' : 'interviews'} to review`, 'Review now']
    : applicants > 0 ? ['Nothing to review now', 'See applicants']
    : open ? ['Send the link to candidates', 'Get the link'] : ['', 'See job']
  return (
    <li className="group relative -mx-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-5 hover:bg-muted/50 sm:-mx-6 sm:px-6">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Link href={`/admin/jobs/${job.id}`} className="min-w-0 text-lg font-semibold break-words outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{job.title}</Link>
          <Badge strong={open}>{open ? 'Accepting applications' : 'Closed'}</Badge>
        </p>
        {organization && <p className="mt-1 text-muted-foreground">{job.organizationName}</p>}
        <p className="mt-1 text-muted-foreground">
          {applicants === 0 ? 'No applicants yet' : `${applicants} ${applicants === 1 ? 'applicant' : 'applicants'}`}
          {news && <>. <span className={toReview > 0 ? 'font-semibold text-primary' : undefined}>{news}</span></>}.
        </p>
      </div>
      <span aria-hidden className={`inline-flex h-9 items-center gap-1 rounded-md border px-3 text-sm font-semibold ${toReview > 0 ? 'border-primary bg-primary text-primary-foreground' : 'border-input/50 bg-card'}`}>{action}<ChevronRight className="size-4" /></span>
    </li>
  )
}
