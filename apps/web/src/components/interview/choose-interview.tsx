import { inRupees, INTERVIEW_PRICE } from '@app/contracts'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

/** After applying. Waiting needs no step, so nothing is stored about it. */
export function ChooseInterview({ organizationName, onAi }: { organizationName: string; onAi: () => void }) {
  return (
    <>
      <p className="leading-relaxed">Your application has arrived. Choose how you want to go on.</p>
      <div className="grid gap-6 sm:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>AI interview now</CardTitle><p className="font-semibold">{inRupees(INTERVIEW_PRICE.amount)}</p></CardHeader>
          <CardContent className="grid justify-items-start gap-4 leading-relaxed">
            <p>You can start at once. The hiring team sees your result as soon as you finish.</p>
            <p>You read the conditions before you pay. Paying does not give you the job.</p>
            <Button type="button" onClick={onAi}>Take the AI interview</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Manual interview</CardTitle><p className="font-semibold">Free</p></CardHeader>
          <CardContent className="grid justify-items-start gap-4 leading-relaxed">
            <p><span className="break-words">{organizationName}</span> reads your application and contacts you if they invite you to an interview. This can take longer.</p>
            <p>You can still change to the AI interview later.</p>
            <Button asChild variant="outline"><Link href="/candidate/dashboard">Wait for a manual interview</Link></Button>
          </CardContent>
        </Card>
      </div>
    </>
  )
}
