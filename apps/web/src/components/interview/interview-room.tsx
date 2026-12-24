'use client'
import { useCallback, useEffect, useRef } from 'react'
import { ConfirmButton } from '@/components/confirm-button'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { CallState, useCall } from '@/lib/call/use-call'
import type { useRecording } from '@/lib/recording/use-recording'

const TALK: Partial<Record<CallState, string>> = {
  waiting: 'Your interviewer is coming. This can take a minute.',
  talking: 'Your interviewer is here. Listen to the question, then answer in your own words.',
  reconnecting: 'Your connection is weak. We are trying to connect you again.',
}
/** Every one of these comes with a button to connect again. */
const PROBLEM: Partial<Record<CallState, string>> = {
  missing: 'Your interviewer did not come. Please try again.',
  left: 'Your interviewer had a technical problem. Your answers are saved. Connect again to go on with the open question.',
  lost: 'The connection was lost. Your answers are saved. Check your internet, then connect again within 5 minutes.',
  replaced: 'You opened this interview in another tab or window. Go on there and close this one.',
}

interface Props { recording: ReturnType<typeof useRecording>; call: ReturnType<typeof useCall>; started: boolean; onFinished: () => Promise<void> }

/** Camera check, call, recording and the end of the interview. */
export function InterviewRoom({ recording, call, started, onFinished }: Props) {
  const { state, error, camera, start } = recording
  const preview = useRef<HTMLVideoElement>(null)
  useEffect(() => { if (preview.current) preview.current.srcObject = camera }, [camera])

  const { leave } = call
  const { finish: save } = recording
  const finish = useCallback(async () => {
    await leave()
    if (await save()) await onFinished()
  }, [leave, save, onFinished])
  // The interviewer has said goodbye, so nothing is left to click.
  useEffect(() => { if (call.state === 'over') void finish() }, [call.state, finish])

  const begun = state !== 'idle' && state !== 'starting'
  const problem = call.state === 'refused' ? call.error : PROBLEM[call.state]
  return (
    <Card>
      <CardHeader>
        <CardTitle>{begun ? 'Your interview' : started ? 'Continue your interview' : 'Check your camera and microphone'}</CardTitle>
        {state === 'recording' && <p className="flex items-center gap-2 text-sm font-semibold text-destructive"><span aria-hidden className="size-3 animate-pulse rounded-full bg-destructive" />Recording is on</p>}
      </CardHeader>
      <CardContent className="grid justify-items-start gap-5">
        {error && <Alert variant="destructive">{error}</Alert>}
        {!begun ? (
          <>
            <p>{started
              ? 'The page was closed or loaded again. Your answers and your earlier recording are saved. Press the button to go on.'
              : 'Sit in a quiet place with some light on your face. Use headphones if you have them. Your browser will ask to use your camera and microphone. Choose "Allow". The recording starts when you press the button, and then your interviewer joins.'}</p>
            <SubmitButton type="button" pending={state === 'starting'} onClick={async () => { if (await start()) await call.connect() }}>{started ? 'Continue the interview' : 'Start the interview'}</SubmitButton>
          </>
        ) : (
          <>
            {state !== 'saving' && <p role="status" className="empty:hidden">{TALK[call.state]}</p>}
            {state !== 'saving' && problem && (
              <div className="grid justify-items-start gap-4">
                <Alert variant="destructive">{problem}</Alert>
                <SubmitButton type="button" pending={false} onClick={call.connect}>{call.state === 'replaced' ? 'Continue here instead' : 'Connect again'}</SubmitButton>
              </div>
            )}
            {state === 'stopped' && !error && <Alert>The recording has stopped early, but you can go on with the interview. We saved what we could.</Alert>}
            {camera && <video ref={preview} autoPlay muted playsInline aria-label="Your camera" className="aspect-video w-full max-w-xl -scale-x-100 rounded-md bg-foreground object-cover" />}
            {state === 'saving' ? <Alert>Saving your recording. Please keep this page open.</Alert> : (
              <ConfirmButton
                label="Finish the interview" title="Finish the interview?" confirm="Finish now"
                description="The interview ends here and you cannot go back to it. Questions that you did not answer get no points."
                onConfirm={finish}
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
