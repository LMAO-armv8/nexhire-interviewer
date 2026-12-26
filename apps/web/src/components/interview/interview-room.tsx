'use client'
import type { Interview, SessionUser } from '@app/contracts'
import { Bot, LoaderCircle, VideoOff } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { PageLoading } from '@/components/app-shell'
import { ConfirmButton } from '@/components/confirm-button'
import { SubmitButton } from '@/components/fields'
import { TextLink } from '@/components/text-link'
import { Alert } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { BRAND } from '@/lib/brand'
import { type CallState, type Captions, useCall } from '@/lib/call/use-call'
import { sendUnsent } from '@/lib/recording/segment'
import { useRecording } from '@/lib/recording/use-recording'
import { useAccount } from '@/lib/use-account'
import { useLoad } from '@/lib/use-load'
import { cn } from '@/lib/utils'
import { CameraView } from './camera-view'
import { DeviceCheck } from './device-check'
import { GettingReady } from './getting-ready'

const TALK: Partial<Record<CallState, string>> = {
  waiting: 'Your interviewer is coming. This can take a minute.',
  returning: 'Your interviewer had a technical problem and is coming back. Your answers are saved. Please wait.',
  talking: 'Your interviewer is here.',
  reconnecting: 'Your connection is weak. We are trying to connect you again.',
}
/** Every one of these comes with a button to connect again. */
const PROBLEM: Partial<Record<CallState, string>> = {
  missing: 'Your interviewer did not come. Please try again.',
  left: 'Your interviewer had a technical problem. Your answers are saved. Connect again to go on with the open question.',
  lost: 'The connection was lost. Your answers are saved. Check your internet, then connect again within 5 minutes.',
  replaced: 'You opened this interview in another tab or window. Go on there and close this one.',
}
const ACTIVITY: Record<string, string> = { speaking: 'Speaking', listening: 'Listening to you', thinking: 'Thinking' }

/** The call on a page of its own: camera check, call, recording and the end of the interview. */
export function InterviewRoom({ id }: { id: string }) {
  const router = useRouter()
  const { account, error, retry, onAuthError } = useAccount<SessionUser>('candidate')
  const { data: interview, error: loadError, load } = useLoad<Interview>(`/interviews/${encodeURIComponent(id)}`, account !== null, onAuthError)
  const back = `/candidate/interviews/${encodeURIComponent(id)}`
  // The page of the interview has everything else: consent, payment, thanks.
  const open = interview && !interview.consentText && (interview.status === 'PENDING' || interview.status === 'IN_PROGRESS') && (!interview.open || interview.open.paid)
  const leave = useCallback(() => router.replace(back), [router, back])
  useEffect(() => { if (interview && !open) leave() }, [interview, open, leave])
  if (!account || !interview || !open) return <PageLoading error={error ?? loadError} retry={account ? load : retry} />
  return (
    // While the questions are prepared, there is only a card on the page.
    <div className="flex min-h-dvh flex-col bg-panel p-4 has-[>main]:p-0 [&>[data-slot=card]]:m-auto [&>[data-slot=card]]:w-full [&>[data-slot=card]]:max-w-2xl">
      <GettingReady interviewId={id} onSettled={load}>
        <Room id={id} started={interview.status === 'IN_PROGRESS'} back={back} onFinished={leave} />
      </GettingReady>
    </div>
  )
}

function Room({ id, started, back, onFinished }: { id: string; started: boolean; back: string; onFinished: () => void }) {
  const recording = useRecording(id)
  const call = useCall({ interviewId: id, camera: recording.camera, onVoice: recording.addVoice })
  const { state, error, camera, saving, start, again, finish: save } = recording
  const { leave } = call
  const [over, setOver] = useState(false)
  const [restarting, setRestarting] = useState(false)
  // What was recorded here before the page was loaded again.
  useEffect(() => { void sendUnsent().catch(() => undefined) }, [])
  const finish = useCallback(async () => {
    setOver(true)
    await leave()
    if (await save()) onFinished()
  }, [leave, save, onFinished])
  // The interviewer has said goodbye, so nothing is left to click.
  useEffect(() => { if (call.state === 'over') void finish() }, [call.state, finish])

  if (over) {
    return (
      <Middle title="Your interview is over">
        <p>Thank you for your time.</p>
        {error ? (
          <>
            <Alert variant="destructive">{error}</Alert>
            <SubmitButton type="button" pending={false} onClick={finish}>Try again</SubmitButton>
          </>
        ) : saving.lost ? (
          <>
            <Alert variant="destructive">Your answers are saved, but a part of your recording could not be saved. You do not have to repeat the interview.</Alert>
            <SubmitButton type="button" pending={false} onClick={onFinished}>Continue</SubmitButton>
          </>
        ) : (
          <>
            <p className="flex items-center gap-3"><LoaderCircle aria-hidden className="size-5 shrink-0 animate-spin" /><span><span role="status">Saving your recording. Please keep this page open.</span> {saving.percent}%</span></p>
            {saving.slow && <Alert>Your connection is slow, so this takes longer. {saving.kept
              ? 'If you have to close this page, sign in again on this computer within 2 days and open your dashboard. The rest is then sent from there.'
              : 'Your browser cannot keep a copy, so the recording is lost if you close this page.'}</Alert>}
          </>
        )}
      </Middle>
    )
  }
  if (state === 'idle' || state === 'checking' || state === 'ready' || state === 'starting') {
    return (
      <Middle title={started ? 'Continue your interview' : 'Check your camera and microphone'}>
        {started ? <p>The page was closed or loaded again. Your answers and your earlier recording are saved. Check your camera and microphone again to go on.</p> : (
          <>
            <p>Sit in a quiet place with some light on your face. Use headphones if you have them. Your browser will ask to use your camera and microphone. Choose &quot;Allow&quot;. Nothing is recorded during this check.</p>
            <p>The recording starts when you press &quot;Start the interview&quot;, and then your interviewer joins. First you both introduce yourselves. You can always ask the interviewer to repeat a question or to say it in simpler words.</p>
          </>
        )}
        <DeviceCheck recording={recording} startLabel={started ? 'Continue the interview' : 'Start the interview'} onStart={async () => { if (await start()) await call.connect() }} />
        <p className="text-sm"><TextLink href={back}>Back</TextLink></p>
      </Middle>
    )
  }

  const problem = call.state === 'refused' ? call.error : PROBLEM[call.state]
  const speaking = call.state === 'talking' && call.activity === 'speaking'
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 p-4 text-panel-foreground sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-semibold">{BRAND}</h1>
        {state === 'recording' && <p className="flex items-center gap-2 text-sm font-semibold"><span aria-hidden className="size-3 animate-pulse rounded-full bg-red-500" />Recording is on</p>}
      </header>

      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <Tile name="AI interviewer" note={call.state === 'talking' ? ACTIVITY[call.activity] : undefined} active={speaking}>
          <span className={cn('grid size-20 place-items-center rounded-full bg-primary sm:size-32', speaking && 'animate-pulse')}><Bot aria-hidden className="size-10 sm:size-16" /></span>
        </Tile>
        <Tile name="You">
          {camera ? <CameraView stream={camera} /> : <VideoOff aria-hidden className="size-10 text-panel-muted" />}
        </Tile>
      </div>

      {/* Seen until the first words arrive. After that the captions show that the interviewer is there. */}
      <p role="status" className={cn('text-center empty:hidden', call.state === 'talking' && call.captions.interviewer && 'sr-only')}>{TALK[call.state]}</p>
      {problem && (
        <div className="grid justify-items-center gap-4">
          <Alert variant="destructive">{problem}</Alert>
          <SubmitButton type="button" pending={false} onClick={() => call.connect()}>{call.state === 'replaced' ? 'Continue here instead' : 'Connect again'}</SubmitButton>
        </div>
      )}
      {state === 'stopped' && (
        <div className="grid justify-items-center gap-4">
          <Alert>The recording has stopped early, but you can go on with the interview. We saved what we could.</Alert>
          {error && <Alert variant="destructive">{error}</Alert>}
          <SubmitButton type="button" pending={restarting} onClick={async () => { setRestarting(true); await again(); setRestarting(false) }}>Record again</SubmitButton>
        </div>
      )}
      <Words captions={call.captions} />

      <footer className="mt-auto flex justify-center pt-2">
        <ConfirmButton
          label="Finish the interview" title="Finish the interview?" confirm="Finish now"
          description="The interview ends here and you cannot go back to it. Questions that you did not answer get no points."
          onConfirm={finish}
        />
      </footer>
    </main>
  )
}

function Middle({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto grid w-full max-w-2xl flex-1 content-center p-4">
      <Card>
        <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
        <CardContent className="grid justify-items-start gap-5">{children}</CardContent>
      </Card>
    </main>
  )
}

function Tile({ name, note, active, children }: { name: string; note?: string; active?: boolean; children: ReactNode }) {
  return (
    <figure className={cn('relative grid aspect-[3/4] place-items-center overflow-hidden rounded-lg bg-black/40 ring-2 ring-transparent transition-shadow sm:aspect-video', active && 'ring-emerald-400')}>
      {children}
      <figcaption className="absolute bottom-2 left-2 rounded-md bg-black/80 px-2 py-1 text-sm font-semibold text-white">{name}{note && <span className="font-normal">: {note}</span>}</figcaption>
    </figure>
  )
}

/** The last words of the interviewer stay in large letters until the next ones, so the question can be read while answering. */
function Words({ captions: { interviewer, candidate } }: { captions: Captions }) {
  if (!interviewer) return null
  return (
    <section aria-label="Captions" className="grid gap-3 rounded-lg bg-card p-4 text-foreground sm:p-6">
      <div>
        <h2 className="text-sm font-semibold text-muted-foreground">AI interviewer</h2>
        <p className="mt-1 text-xl leading-relaxed font-medium break-words sm:text-2xl sm:leading-relaxed">{interviewer}</p>
      </div>
      {candidate && (
        <div className="border-t pt-3">
          <h2 className="text-sm font-semibold text-muted-foreground">You</h2>
          {/* A long answer shows its end. */}
          <div className="mt-1 flex max-h-20 flex-col justify-end overflow-hidden"><p className="leading-relaxed break-words">{candidate}</p></div>
        </div>
      )}
    </section>
  )
}
