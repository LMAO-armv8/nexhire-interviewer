'use client'
import { inRupees, INTERVIEW_PRICE, OPEN_INTERVIEW_QUESTIONS } from '@app/contracts'
import { CreditCard } from 'lucide-react'
import { TextLink } from '@/components/text-link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, PageHeader } from '@/components/workspace/page'

/** There is no subscription in the product, and this page must not look as if there were one. */
export function PlatformPlans() {
  return (
    <>
      <PageHeader title="Plans" description="What organizations and candidates pay for." />
      <Card>
        <CardHeader><CardTitle>Organizations</CardTitle></CardHeader>
        <Empty icon={CreditCard} title="No subscriptions yet">Organizations are not billed, and there are no plans to choose from. Every organization has all features.</Empty>
      </Card>
      <Card>
        <CardHeader><CardTitle>AI interview for a job</CardTitle><p className="text-sm font-semibold">{inRupees(INTERVIEW_PRICE.amount)}</p></CardHeader>
        <CardContent><p>Applying is free. An applicant pays once for the AI interview, or waits for a manual interview by the hiring team.</p></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Test interview without a job</CardTitle><p className="text-sm font-semibold">{inRupees(INTERVIEW_PRICE.amount)}</p></CardHeader>
        <CardContent className="grid gap-3">
          <p>A candidate pays once for one interview about up to {OPEN_INTERVIEW_QUESTIONS.skills} skills of the resume, if this is switched on. Refunds are made by hand in the account of the payment service.</p>
          <p><TextLink href="/admin/interviews?type=OPEN">See these interviews</TextLink></p>
        </CardContent>
      </Card>
    </>
  )
}
