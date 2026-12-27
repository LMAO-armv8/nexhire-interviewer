'use client'
import type { ApplicationDetails, InterviewResult } from '@app/contracts'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Cell, DataTable, Row } from '@/components/workspace/table'
import { useWorkspace } from '@/components/workspace/workspace'
import { api } from '@/lib/api'
import { useAction } from '@/lib/use-action'
import { Badge, LEVEL } from './labels'

interface ProfileProps { candidate: ApplicationDetails['candidate']; resumeName: string; notes?: string[]; resumePath: string }

export function Profile({ candidate, resumeName, notes = [], resumePath }: ProfileProps) {
  const { onAuthError } = useWorkspace()
  const { pending, error, run } = useAction(onAuthError)
  const rows = [['Email', candidate.email], ['Phone', candidate.phone], ['Headline', candidate.headline], ['Location', candidate.location]].filter(([, value]) => value)
  // Storage answers with a file to save, so this page stays open.
  const download = () => run(async () => window.location.assign((await api<{ url: string }>('POST', resumePath)).url))
  return (
    <Card>
      <CardHeader><CardTitle>Candidate</CardTitle></CardHeader>
      <CardContent className="grid justify-items-start gap-4">
        {error && <Alert variant="destructive">{error}</Alert>}
        <dl className="grid w-full gap-3 sm:grid-cols-2 xl:grid-cols-1">{rows.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div>)}</dl>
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

const STRONG = 4
const WEAK = 2.5
/** The average of the questions of a skill, from 0 to 5. A question without an answer counts 0. */
function skillsOf({ questions }: InterviewResult) {
  const scores = new Map<string, number[]>()
  for (const q of questions) scores.set(q.skill, [...(scores.get(q.skill) ?? []), q.answered ? q.score : 0])
  return [...scores].map(([name, all]) => ({ name, average: all.reduce((a, b) => a + b, 0) / all.length }))
}

export function Result({ result }: { result: InterviewResult }) {
  const skills = skillsOf(result)
  const named = (test: (average: number) => boolean) => skills.filter((s) => test(s.average)).map((s) => s.name).join(', ') || 'None'
  return (
    <Card>
      <CardHeader><CardTitle>{result.finished ? 'Score' : 'Partial score'}</CardTitle><Badge tone="info">Given by AI</Badge></CardHeader>
      <CardContent className="grid gap-5">
        {!result.finished && <Alert>The interview ended before the last question, so this score cannot be compared with others.</Alert>}
        <p><strong className="text-3xl">{result.score}</strong> of 100. {result.points} of {result.maxPoints} points. Level reached: {result.levelReached ? LEVEL[result.levelReached] : 'none'}.</p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {skills.map((s) => (
            <li key={s.name} className="min-w-0 text-sm">
              <p className="flex justify-between gap-3"><span className="min-w-0 font-medium break-words">{s.name}</span><span className="whitespace-nowrap text-muted-foreground">{s.average.toFixed(1)} of 5</span></p>
              <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-series-1" style={{ width: `${s.average * 20}%` }} /></div>
            </li>
          ))}
        </ul>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-muted-foreground">Strong skills, {STRONG} of 5 or more</dt><dd className="font-medium break-words">{named((a) => a >= STRONG)}</dd></div>
          <div><dt className="text-muted-foreground">Skills to check, {WEAK} of 5 or less</dt><dd className="font-medium break-words">{named((a) => a <= WEAK)}</dd></div>
        </dl>
        <p className="text-sm text-muted-foreground">An AI gave these points for the meaning of each answer, not for grammar or accent. It can be wrong. Harder levels give more points. It does not recommend whom to hire, that is your decision.</p>
      </CardContent>
      <div className="overflow-hidden rounded-b-lg border-t">
        <DataTable label="Reasons table" columns={[{ name: 'Skill' }, { name: 'Level' }, { name: 'Score' }, { name: 'Points' }, { name: 'Reason' }]}>
          {result.questions.map((q) => (
            <Row key={q.id}>
              <Cell className="align-top font-medium">{q.skill}</Cell><Cell className="align-top">{LEVEL[q.level]}</Cell>
              <Cell nowrap className="align-top">{q.answered ? `${q.score} of 5` : 'No answer'}</Cell><Cell className="align-top">{q.points}</Cell>
              <Cell className="min-w-64 align-top break-words">{q.evidence}</Cell>
            </Row>
          ))}
        </DataTable>
      </div>
    </Card>
  )
}
