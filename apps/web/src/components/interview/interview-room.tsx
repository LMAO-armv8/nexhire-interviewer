'use client'
import { useEffect, useRef } from 'react'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { useRecording } from '@/lib/recording/use-recording'

/** Camera check, recording and the end of the interview. The live call will be added here. */
export function InterviewRoom({ recording, started, onFinished }: { recording: ReturnType<typeof useRecording>; started: boolean; onFinished: () => Promise<void> }) {
  const { state, error, camera, start, finish } = recording
  const preview = useRef<HTMLVideoElement>(null)
  useEffect(() => { if (preview.current) preview.current.srcObject = camera }, [camera])

  const begun = state !== 'idle' && state !== 'starting'
  return (
    <Card>
      <CardHeader>
        <CardTitle>{begun ? 'Your interview' : started ? 'Continue your interview' : 'Check your camera and microphone'}</CardTitle>
        {state === 'recording' && <p role="status" className="flex items-center gap-2 text-sm font-semibold text-destructive"><span aria-hidden className="size-3 animate-pulse rounded-full bg-destructive" />Recording is on</p>}
      </CardHeader>
      <CardContent className="grid justify-items-start gap-5">
        {error && <Alert variant="destructive">{error}</Alert>}
        {!begun ? (
          <>
            <p>{started
              ? 'The page was closed or loaded again. Your earlier recording is saved. Press the button to go on.'
              : 'Sit in a quiet place with some light on your face. Your browser will ask to use your camera and microphone. Choose "Allow". The recording starts when you press the button.'}</p>
            <SubmitButton type="button" pending={state === 'starting'} onClick={start}>{started ? 'Continue the interview' : 'Start the interview'}</SubmitButton>
          </>
        ) : (
          <>
            {state === 'stopped' && !error && <Alert>The recording has stopped early, but you can go on with the interview. We saved what we could.</Alert>}
            {camera && <video ref={preview} autoPlay muted playsInline aria-label="Your camera" className="aspect-video w-full max-w-xl -scale-x-100 rounded-md bg-foreground object-cover" />}
            {state === 'saving' && <Alert>Saving your recording. Please keep this page open.</Alert>}
            <SubmitButton type="button" pending={state === 'saving'} onClick={async () => { if (await finish()) await onFinished() }}>Finish the interview</SubmitButton>
          </>
        )}
      </CardContent>
    </Card>
  )
}
