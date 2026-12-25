'use client'
import type { ApplicationDetails, InterviewResult } from '@app/contracts'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api } from '@/lib/api'
import { useAction } from '@/lib/use-action'
import { LEVEL } from './labels'

interface ProfileProps { candidate: ApplicationDetails['candidate']; resumeName: string; notes?: string[]; resumePath: string; onAuthError: (e: unknown) => boolean }

export function Profile({ candidate, resumeName, notes = [], resumePath, onAuthError }: ProfileProps) {
  const { pending, error, run } = useAction(onAuthError)
  const rows = [['Email', candidate.email], ['Phone', candidate.phone], ['Headline', candidate.headline], ['Location', candidate.location]].filter(([, value]) => value)
  // Storage answers with a file to save, so this page stays open.
  const download = () => run(async () => window.location.assign((await api<{ url: string }>('POST', resumePath)).url))
  return (
    <Card>
      <CardHeader><CardTitle>Candidate</CardTitle></CardHeader>
      <CardContent className="grid justify-items-start gap-4">
        {error && <Alert variant="destructive">{error}</Alert>}
        <dl className="grid w-full gap-3 sm:grid-cols-2">{rows.map(([label, value]) => <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div>)}</dl>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton type="button" variant="outline" pending={pending} onClick={download}>Download resume</SubmitButton>
          <span className="text-sm break-all">{resumeName}</span>
        </div>
        {notes.map((note) => <Alert key={note}>{note}</Alert>)}
        <p className="text-sm text-muted-foreground">Open files from people you do not know with care. Each time a resume is opened, your name and the time are logged.</p>
      </CardContent>
    </Card>
  )
}

export function Result({ result }: { result: InterviewResult }) {
  return (
    <Card>
      <CardHeader><CardTitle>{result.finished ? 'Score' : 'Partial score'}</CardTitle></CardHeader>
      <CardContent className="grid gap-3">
        {!result.finished && <Alert>The interview ended before the last question, so this score cannot be compared with others.</Alert>}
        <p><strong className="text-3xl">{result.score}</strong> of 100. {result.points} of {result.maxPoints} points. Level reached: {result.levelReached ? LEVEL[result.levelReached] : 'none'}.</p>
        <p className="text-sm text-muted-foreground">An AI gave these points for the meaning of each answer, not for grammar or accent. It can be wrong. Harder levels give more points.</p>
      </CardContent>
      <div className="relative overflow-x-auto border-t" tabIndex={0} role="region" aria-label="Reasons table">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground">{['Skill', 'Level', 'Score', 'Points', 'Reason'].map((h) => <th key={h} scope="col" className="px-5 py-3 sm:px-6 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {result.questions.map((q) => (
              <tr key={q.id} className="border-b align-top last:border-0">
                <td className="px-5 py-3 sm:px-6 font-medium">{q.skill}</td>
                <td className="px-5 py-3 sm:px-6">{LEVEL[q.level]}</td>
                <td className="px-5 py-3 sm:px-6 whitespace-nowrap">{q.answered ? `${q.score} of 5` : 'No answer'}</td>
                <td className="px-5 py-3 sm:px-6">{q.points}</td>
                <td className="min-w-64 px-5 py-3 sm:px-6 break-words">{q.evidence}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
