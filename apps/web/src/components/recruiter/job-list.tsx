'use client'
import type { Job } from '@app/contracts'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { useLoad } from '@/lib/use-load'
import { JobForm, type JobValues } from './job-form'
import { Badge, JOB_STATUS } from './labels'

export function JobList({ organizations, onAuthError }: { organizations: { id: string; name: string }[]; onAuthError: (e: unknown) => boolean }) {
  const router = useRouter()
  const { data, error, load } = useLoad<Job[]>('/jobs', true, onAuthError)
  const [open, setOpen] = useState(false)
  const create = async (values: JobValues) => router.push(`/admin/jobs/${(await api<Job>('POST', '/jobs', values)).id}`)
  return (
    <Card>
      <CardHeader><CardTitle>Jobs</CardTitle><Button size="sm" onClick={() => setOpen(true)}>Create job</Button></CardHeader>
      <CardContent>
        {error ? <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-3">{error}<Button variant="outline" size="sm" onClick={load}>Try again</Button></Alert>
          : !data ? <Skeleton className="h-16" />
          : data.length === 0 ? <p className="text-muted-foreground">No jobs yet. Create one and send its link to candidates.</p> : (
            <ul className="grid gap-4">
              {data.map((j) => (
                <li key={j.id} className="flex flex-wrap items-center justify-between gap-3 border-b pb-4 last:border-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="break-words"><TextLink href={`/admin/jobs/${j.id}`}>{j.title}</TextLink></p>
                    <p className="mt-1 text-sm text-muted-foreground">{j.applicants} {j.applicants === 1 ? 'applicant' : 'applicants'}{j.toReview > 0 && `, ${j.toReview} to review`}{organizations.length > 1 && `. ${j.organizationName}`}</p>
                  </div>
                  <Badge strong={j.status === 'OPEN'}>{JOB_STATUS[j.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
      </CardContent>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Create job" description="Candidates see the title and the description. They do not see the skills."><JobForm organizations={organizations} onSave={create} submit="Create job" /></DialogContent>
      </Dialog>
    </Card>
  )
}
