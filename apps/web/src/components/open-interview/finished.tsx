'use client'
import type { Interview, OpenInterviewState } from '@app/contracts'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api } from '@/lib/api'
import { useAction } from '@/lib/use-action'

/** After an interview without a job. The candidate never sees the score. */
export function OpenInterviewFinished({ id, scoring, onChange, onAuthError }: { id: string; scoring: OpenInterviewState['scoring']; onChange: (i: Interview) => void; onAuthError: (e: unknown) => boolean }) {
  const { pending, error, run } = useAction(onAuthError)
  return (
    <Card>
      <CardHeader><CardTitle>Thank you</CardTitle></CardHeader>
      <CardContent className="grid justify-items-start gap-4">
        {error && <Alert variant="destructive">{error}</Alert>}
        {scoring === 'SCORED' && <p>Your interview is finished and scored. Recruiters can see it now. If one is interested, they contact you by email or phone.</p>}
        {scoring === 'WAITING' && <p>Your interview is finished. We are scoring your answers. After that recruiters can see it. You can close this page.</p>}
        {scoring === 'NO_ANSWERS' && <p>Your interview is finished, but no answer was heard. So there is no score, and recruiters do not see it.</p>}
        {scoring === 'FAILED' && (
          <>
            <p>Your interview is finished and your answers are saved, but scoring them did not work. Recruiters see the interview only with a score. This can take a minute.</p>
            <SubmitButton type="button" pending={pending} onClick={() => run(async () => onChange(await api<Interview>('POST', `/open-interviews/${id}/score`)))}>Score my answers</SubmitButton>
          </>
        )}
      </CardContent>
    </Card>
  )
}
