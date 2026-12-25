'use client'
import type { SessionUser, TalentPage } from '@app/contracts'
import { type SubmitEvent, useState } from 'react'
import { AppShell, PageLoading } from '@/components/app-shell'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { useAccount } from '@/lib/use-account'
import { useLoad } from '@/lib/use-load'
import { formatDate } from '@/lib/utils'
import { APPLICATION_STATUS, Badge, LEVEL } from './labels'

/** Finished interviews without a job, newest first. There is no rank, because the skills differ. */
export function RecruiterTalent() {
  const { account, error, retry, signOut, onAuthError } = useAccount<SessionUser>('admin')
  const [search, setSearch] = useState({ skill: '', page: 1 })
  const [typed, setTyped] = useState('')
  const { data, error: loadError, load } = useLoad<TalentPage>(`/talent?${new URLSearchParams({ skill: search.skill, page: String(search.page) })}`, account !== null, onAuthError)
  if (!account) return <PageLoading error={error} retry={retry} />
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const submit = (e: SubmitEvent) => { e.preventDefault(); setSearch({ skill: typed.trim(), page: 1 }) }
  return (
    <AppShell area="Recruiter" onSignOut={signOut}>
      <div>
        <p className="mb-3 text-sm"><TextLink href="/admin/dashboard">Your dashboard</TextLink></p>
        <h1 className="text-2xl font-semibold sm:text-3xl">Talent</h1>
        <p className="mt-1 text-muted-foreground">People who took a test interview without a job and agreed that recruiters see it. The newest are first. Each was asked about other skills, so do not compare the scores alone.</p>
      </div>
      <Card>
        <CardHeader><CardTitle>{data ? `${data.total} ${data.total === 1 ? 'person' : 'people'}` : 'People'}</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={submit} role="search" className="flex flex-wrap items-end gap-3">
            <div className="grid min-w-0 flex-1 basis-60 gap-1.5"><Label htmlFor="skill">Tested skill</Label><Input id="skill" maxLength={100} value={typed} onChange={(e) => setTyped(e.target.value)} /></div>
            <Button type="submit" variant="outline">Search</Button>
          </form>
        </CardContent>
        {loadError ? <CardContent><Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-3">{loadError}<Button variant="outline" size="sm" onClick={load}>Try again</Button></Alert></CardContent>
          : !data ? <CardContent><Skeleton className="h-40" /></CardContent>
          : data.entries.length === 0 ? <CardContent><p className="text-muted-foreground">{search.skill ? 'Nobody was tested in this skill.' : 'Nobody has finished a test interview yet.'}</p></CardContent> : (
            <div className="relative overflow-x-auto border-t" tabIndex={0} role="region" aria-label="Talent table">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-left text-muted-foreground">{['Name', 'Tested skills', 'Score', 'Level reached', 'Location', 'Finished', 'Your status'].map((h) => <th key={h} scope="col" className="px-5 py-3 sm:px-6 font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
                <tbody>
                  {data.entries.map((t) => (
                    <tr key={t.id} className="border-b last:border-0">
                      <td className="px-5 py-3 sm:px-6"><TextLink href={`/admin/talent/${t.id}`}>{t.fullName}</TextLink>{t.headline && <span className="block text-muted-foreground">{t.headline}</span>}</td>
                      <td className="px-5 py-3 sm:px-6">{t.skills.join(', ')}</td>
                      <td className="px-5 py-3 sm:px-6 whitespace-nowrap">{t.score}{!t.finished && ' (partial)'}</td>
                      <td className="px-5 py-3 sm:px-6">{t.levelReached && LEVEL[t.levelReached]}</td>
                      <td className="px-5 py-3 sm:px-6">{t.location}</td>
                      <td className="px-5 py-3 sm:px-6 whitespace-nowrap">{formatDate(t.completedAt)}</td>
                      <td className="px-5 py-3 sm:px-6"><div className="flex flex-wrap gap-2">{t.statuses.map((s) => <Badge key={s.organizationId} strong={s.status === 'SHORTLISTED' || s.status === 'HIRED'}>{t.statuses.length > 1 ? `${s.organizationName}: ${APPLICATION_STATUS[s.status]}` : APPLICATION_STATUS[s.status]}</Badge>)}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        {pages > 1 && (
          <nav aria-label="Pages of people" className="flex items-center justify-between gap-3 border-t px-5 py-4">
            <Button size="sm" variant="outline" disabled={search.page === 1} onClick={() => setSearch({ ...search, page: search.page - 1 })}>Previous</Button>
            <p className="text-sm">Page {search.page} of {pages}</p>
            <Button size="sm" variant="outline" disabled={search.page >= pages} onClick={() => setSearch({ ...search, page: search.page + 1 })}>Next</Button>
          </nav>
        )}
      </Card>
    </AppShell>
  )
}
