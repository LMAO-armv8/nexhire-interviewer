'use client'
import type { Job } from '@app/contracts'
import { Briefcase, ChevronRight, Plus } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Empty, Failed, FilterSelect, PageHeader, SearchBox } from '@/components/workspace/page'
import { TableLoading } from '@/components/workspace/table'
import { useWorkspace } from '@/components/workspace/workspace'
import { api } from '@/lib/api'
import { useFilters } from '@/lib/use-filters'
import { useLoad } from '@/lib/use-load'
import { cn, plural, shortDate } from '@/lib/utils'
import { JobForm, type JobValues } from './job-form'
import { Badge } from './labels'

export function CreateJob() {
  const { account, notify } = useWorkspace()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const create = async (values: JobValues) => {
    const { id, title } = await api<Job>('POST', '/jobs', values)
    notify(`The job "${title}" is open. Send its link to candidates.`)
    router.push(`/admin/jobs/${id}`)
  }
  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus aria-hidden />Create job</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Create job" description="Candidates see the title and the description. They do not see the skills."><JobForm organizations={account.organizations} onSave={create} submit="Create job" /></DialogContent>
      </Dialog>
    </>
  )
}

/** The API returns all jobs at once, so they are searched here. */
export function RecruiterJobs() {
  const { onAuthError } = useWorkspace()
  const { data, error, load } = useLoad<Job[]>('/jobs', true, onAuthError)
  const { values, set } = useFilters({ search: '', status: '' })
  const found = data?.filter((j) => j.title.toLowerCase().includes(values.search.toLowerCase()) && (values.status === '' || j.status === values.status))
  return (
    <>
      <PageHeader title="Jobs" description="Each job has its own link. Send it to candidates, they apply and take the interview at once." actions={<CreateJob />} />
      <Card>
        <div className="flex flex-wrap gap-3 border-b p-4 sm:px-6">
          <SearchBox label="Search by job title" value={values.search} onChange={(search) => set({ search })} />
          <FilterSelect label="Status" value={values.status} onChange={(status) => set({ status })} options={[['', 'All jobs'], ['OPEN', 'Accepting applications'], ['CLOSED', 'Closed']]} />
        </div>
        {error ? <CardContent><Failed error={error} retry={load} /></CardContent> : !data || !found ? <TableLoading />
          : data.length === 0 ? <Empty icon={Briefcase} title="No jobs yet">Create one and send its link to candidates.</Empty>
          : found.length === 0 ? <Empty icon={Briefcase} title="No job matches">Change the search or the filter.</Empty> : <JobRows jobs={found} />}
      </Card>
    </>
  )
}

export const JobRows = ({ jobs }: { jobs: Job[] }) => <ul className="divide-y overflow-hidden rounded-b-lg">{jobs.map((j) => <JobRow key={j.id} job={j} />)}</ul>

/** The whole row is the link, and it says what to do next. */
function JobRow({ job }: { job: Job }) {
  const { account } = useWorkspace()
  const { applicants, toReview } = job
  const open = job.status === 'OPEN'
  const [news, action] = toReview > 0 ? [`${plural(toReview, 'finished interview')} to review`, 'Review now']
    : applicants > 0 ? ['Nothing to review now', 'See applicants']
    : open ? ['Send the link to candidates', 'Get the link'] : ['', 'See job']
  return (
    <li className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4 transition-colors hover:bg-muted/50 sm:px-6">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Link href={`/admin/jobs/${job.id}`} className="min-w-0 font-semibold break-words outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{job.title}</Link>
          <Badge tone={open ? 'good' : 'plain'}>{open ? 'Accepting applications' : 'Closed'}</Badge>
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {applicants === 0 ? 'No applicants yet' : plural(applicants, 'applicant')}{news && <>. <span className={toReview > 0 ? 'font-semibold text-primary' : undefined}>{news}</span></>}.
          {' '}{account.organizations.length > 1 && `${job.organizationName}. `}Created on {shortDate(job.createdAt)}.
        </p>
      </div>
      <span aria-hidden className={cn('inline-flex h-9 items-center gap-1 rounded-md border px-3 text-sm font-semibold', toReview > 0 ? 'border-primary bg-primary text-primary-foreground' : 'border-input/50 bg-card')}>{action}<ChevronRight className="size-4" /></span>
    </li>
  )
}
