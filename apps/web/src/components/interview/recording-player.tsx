'use client'
import type { RecordingSegment, RecordingStatus } from '@app/contracts'
import { useRef, useState } from 'react'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api, messageOf } from '@/lib/api'
import { useLoad } from '@/lib/use-load'

const NOTE: Record<Exclude<RecordingSegment['state'], 'READY'>, string> = {
  PROCESSING: 'This recording is not ready yet. Try again in a few minutes.',
  EMPTY: 'No video was saved here.',
  DELETED: 'This recording was deleted. Recordings are kept for 90 days. Scores stay.',
}

const STATUS: Record<RecordingStatus, string> = {
  NOT_STARTED: 'There is no recording for this interview yet.',
  RECORDING: 'The interview is not finished yet, so the recording is not complete.',
  UPLOADING: 'The recording is still being sent by the candidate\'s browser. Look again in a few minutes.',
  READY: 'The recording is available and complete.',
  INCOMPLETE: 'A part of this recording is missing. You can play what was saved.',
  FAILED: 'The recording could not be saved. No video arrived from the candidate\'s browser. The scores are not affected.',
  DELETED: NOTE.DELETED,
}
const NOTHING_TO_OPEN: RecordingStatus[] = ['NOT_STARTED', 'FAILED', 'DELETED']

/** Show this below the score and its reasons, so that a face does not come first. */
export function RecordingPlayer({ interviewId, area = '/interviews', onAuthError }: { interviewId: string; area?: '/interviews' | '/platform/interviews'; onAuthError: (e: unknown) => boolean }) {
  // Platform admins see it only by opening the recording, because the consent has to be checked first.
  const { data } = useLoad<{ status: RecordingStatus }>(`/interviews/${interviewId}/recording`, area === '/interviews', onAuthError)
  const [segments, setSegments] = useState<RecordingSegment[] | null>(null)
  const [index, setIndex] = useState(0)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [autoPlay, setAutoPlay] = useState(false)
  // Links work for 5 minutes. After that the video asks for a new one and goes on here.
  const openedAt = useRef(0)
  const resumeAt = useRef(0)

  async function open() {
    setPending(true)
    setError(null)
    try {
      const next = await api<RecordingSegment[]>('POST', `${area}/${interviewId}/recording/open`)
      openedAt.current = Date.now()
      setSegments(next)
    } catch (e) { if (!onAuthError(e)) setError(messageOf(e)) } finally { setPending(false) }
  }
  function show(next: number, play: boolean) {
    resumeAt.current = 0
    setAutoPlay(play)
    setIndex(next)
  }
  async function onVideoError(at: number) {
    // A fresh link that fails is a real problem, so do not ask again and again.
    if (Date.now() - openedAt.current < 60_000) { setError('The video could not be played. Please try again.'); return }
    resumeAt.current = at
    setAutoPlay(true)
    await open()
  }

  const current = segments?.[index]
  return (
    <Card>
      <CardHeader><CardTitle>Recording</CardTitle></CardHeader>
      <CardContent className="grid justify-items-start gap-4">
        {error && <Alert variant="destructive">{error}</Alert>}
        {!segments && data && <p>{STATUS[data.status]}</p>}
        {segments?.length === 0 && <p className="text-muted-foreground">There is no recording for this interview yet.</p>}
        {segments && segments.length > 1 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Parts of the recording">
            {segments.map((s, i) => <Button key={s.segment} size="sm" variant={i === index ? 'default' : 'outline'} aria-pressed={i === index} onClick={() => show(i, false)}>Part {s.segment}</Button>)}
          </div>
        )}
        {current && (current.url ? (
          <>
            <video
              key={current.segment} src={current.url} controls playsInline autoPlay={autoPlay} aria-label={`Recording, part ${current.segment}`} className="aspect-video w-full max-w-3xl rounded-md bg-foreground"
              onLoadedMetadata={(e) => { if (resumeAt.current > 0) e.currentTarget.currentTime = resumeAt.current }}
              onEnded={() => { if (index + 1 < segments.length) show(index + 1, true) }}
              onError={(e) => onVideoError(e.currentTarget.currentTime)}
            />
            {!current.complete && <p className="text-sm text-muted-foreground">This part is incomplete. The connection was lost or the page was closed, so the end may be missing.{current.moreMayCome && ' The rest can still arrive. Open the recording again later.'}</p>}
          </>
        ) : current.state !== 'READY' && <Alert>{NOTE[current.state]}</Alert>)}
        {(segments ? segments.some((s) => s.state === 'PROCESSING') : !data || !NOTHING_TO_OPEN.includes(data.status)) && (
          <SubmitButton type="button" variant="outline" pending={pending} onClick={open}>{segments ? 'Try again' : 'Open recording'}</SubmitButton>
        )}
        <p className="text-sm text-muted-foreground">Each time a recording is opened, your name and the time are logged. The AI score does not use the video.</p>
      </CardContent>
    </Card>
  )
}
