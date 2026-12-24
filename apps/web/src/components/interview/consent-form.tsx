'use client'
import type { ConsentText, Interview } from '@app/contracts'
import { type SubmitEvent, useState } from 'react'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ApiError, messageOf } from '@/lib/api'

interface Props { text: ConsentText; organizationName: string; onAgree: (version: string) => Promise<Interview>; onOutdated: () => Promise<void> }

export function ConsentForm({ text, organizationName, onAgree, onOutdated }: Props) {
  const [ticked, setTicked] = useState(false)
  const [pending, setPending] = useState(false)
  const [declined, setDeclined] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    setPending(true)
    setError(null)
    try {
      await onAgree(text.version)
    } catch (e) {
      setError(messageOf(e))
      setTicked(false)
      if (e instanceof ApiError && e.code === 'CONSENT_OUTDATED') await onOutdated().catch(() => undefined)
      setPending(false)
    }
  }

  if (declined) {
    return (
      <Card>
        <CardHeader><CardTitle>The interview has not started</CardTitle></CardHeader>
        <CardContent className="grid justify-items-start gap-4">
          <p>You did not agree, so nothing was recorded. Please contact the hiring team at {organizationName}. Ask them for another way to do the interview.</p>
          <Button variant="outline" onClick={() => setDeclined(false)}>Read the text again</Button>
        </CardContent>
      </Card>
    )
  }
  return (
    <Card>
      <CardHeader><CardTitle>{text.title}</CardTitle></CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid max-w-2xl gap-5 leading-relaxed">
          {error && <Alert variant="destructive">{error}</Alert>}
          <p>{text.intro} The hiring organization is <strong className="break-words">{organizationName}</strong>.</p>
          <ul className="grid list-disc gap-2 pl-5">{text.points.map((p) => <li key={p}>{p}</li>)}</ul>
          <div>
            <h3 className="font-semibold">{text.providersTitle}</h3>
            <ul className="mt-2 grid list-disc gap-2 pl-5">{text.providers.map((p) => <li key={p.name}><strong>{p.name}</strong> {p.receives}</li>)}</ul>
          </div>
          <p>{text.withdraw}</p>
          <label className="flex cursor-pointer items-start gap-3 rounded-md border bg-muted/40 p-4">
            <input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} className="mt-1 size-5 shrink-0 accent-primary" />
            <span>{text.agreement}</span>
          </label>
          <div className="flex flex-wrap gap-3">
            <SubmitButton pending={pending} disabled={pending || !ticked}>I agree, continue</SubmitButton>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setDeclined(true)}>I do not agree</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
