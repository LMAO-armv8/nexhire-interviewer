'use client'
import { CircleCheck, Mic, Volume2 } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { SubmitButton } from '@/components/fields'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import type { useRecording } from '@/lib/recording/use-recording'
import { CameraView } from './camera-view'

/** The loudest point of normal speech is far above this, a quiet room below. */
const HEARD = 0.02

interface Props { recording: ReturnType<typeof useRecording>; startLabel: string; onStart: () => void }

/** The candidate sees the camera, speaks and hears a sound before the interview can start. Nothing is recorded here. */
export function DeviceCheck({ recording: { state, error, preview, devices, chosen, check }, startLabel, onStart }: Props) {
  const [heard, setHeard] = useState<MediaStream | null>(null)
  const [hears, setHears] = useState(false)
  const [playing, setPlaying] = useState(false)
  const busy = state === 'checking' || state === 'starting'

  async function play() {
    setPlaying(true)
    await playSound().catch(() => undefined)
    setPlaying(false)
  }
  return (
    <>
      {error && <Alert variant="destructive">{error}</Alert>}
      {preview && (
        <>
          <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black"><CameraView stream={preview} /></div>
          <section className="grid w-full gap-2">
            <h2 className="font-semibold">1. Say a few words</h2>
            <Level key={preview.id} stream={preview} ignore={playing} onHeard={() => setHeard(preview)} />
            <p role="status" className="flex items-center gap-2 text-sm">
              {heard === preview
                ? <><CircleCheck aria-hidden className="size-5 shrink-0 text-primary" />We can hear you.</>
                : <><Mic aria-hidden className="size-5 shrink-0" />We cannot hear you yet. Speak until the bar moves, or choose another microphone.</>}
            </p>
          </section>
          <section className="grid justify-items-start gap-3">
            <h2 className="font-semibold">2. Listen to the test sound</h2>
            <Button type="button" variant="outline" disabled={playing} onClick={play}><Volume2 aria-hidden />Play the test sound</Button>
            <label className="flex cursor-pointer items-center gap-3">
              <input type="checkbox" checked={hears} onChange={(e) => setHears(e.target.checked)} className="size-5 shrink-0 accent-primary" />
              <span>I can hear the sound clearly</span>
            </label>
            <p className="text-sm text-muted-foreground">If not, turn up the volume, or disconnect your Bluetooth headset and use the speakers or a headset with a cable.</p>
          </section>
        </>
      )}
      <div className="grid w-full gap-3 empty:hidden sm:grid-cols-2">
        <Choice label="Microphone" devices={devices.filter((d) => d.kind === 'audioinput')} value={chosen.microphone} disabled={busy} onChoose={(microphone) => check({ ...chosen, microphone })} />
        <Choice label="Camera" devices={devices.filter((d) => d.kind === 'videoinput')} value={chosen.camera} disabled={busy} onChoose={(camera) => check({ ...chosen, camera })} />
      </div>
      {preview || state === 'starting'
        ? <SubmitButton type="button" pending={state === 'starting'} disabled={busy || !hears || heard !== preview} onClick={onStart}>{startLabel}</SubmitButton>
        : <SubmitButton type="button" pending={state === 'checking'} onClick={() => check(chosen)}>Check camera and microphone</SubmitButton>}
    </>
  )
}

/** Hidden while there is nothing to choose. */
function Choice({ label, devices, value, disabled, onChoose }: { label: string; devices: MediaDeviceInfo[]; value?: string; disabled: boolean; onChoose: (id: string) => void }) {
  const id = useId()
  if (devices.length < 2) return null
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChoose(e.target.value)} className="h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40">
        {devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
      </select>
    </div>
  )
}

/** Shows how loud the microphone is. The test sound can come back through it and must not count as speech. */
function Level({ stream, ignore, onHeard }: { stream: MediaStream; ignore: boolean; onHeard: () => void }) {
  const [level, setLevel] = useState(0)
  const latest = useRef({ ignore, onHeard })
  useEffect(() => { latest.current = { ignore, onHeard } })
  useEffect(() => {
    const audio = new AudioContext()
    const analyser = audio.createAnalyser()
    audio.createMediaStreamSource(stream).connect(analyser)
    void audio.resume()
    const samples = new Float32Array(analyser.fftSize)
    let loud = 0
    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples)
      const peak = samples.reduce((most, s) => Math.max(most, Math.abs(s)), 0)
      setLevel(peak)
      // More than one moment, so a click of the mouse is not enough.
      if (peak > HEARD && !latest.current.ignore && ++loud === 3) latest.current.onHeard()
    }, 100)
    return () => { window.clearInterval(timer); void audio.close() }
  }, [stream])
  // Speech uses only a small part of the full range.
  const percent = Math.round(Math.min(1, Math.sqrt(level)) * 100)
  return (
    <div role="meter" aria-label="Volume of your microphone" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-3 overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full bg-primary transition-[width] duration-100" style={{ width: `${percent}%` }} />
    </div>
  )
}

/** Two notes, about a second. */
async function playSound(): Promise<void> {
  const audio = new AudioContext()
  try {
    await audio.resume()
    const volume = new GainNode(audio, { gain: 0.2 })
    volume.connect(audio.destination)
    const start = audio.currentTime
    await Promise.all([523, 784].map((frequency, i) => new Promise((done) => {
      const note = new OscillatorNode(audio, { frequency })
      note.addEventListener('ended', done)
      note.connect(volume)
      note.start(start + i * 0.5)
      note.stop(start + i * 0.5 + 0.45)
    })))
  } finally { await audio.close() }
}
