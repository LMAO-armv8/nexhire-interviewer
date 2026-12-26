'use client'
import { RECORDING } from '@app/contracts'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, messageOf } from '@/lib/api'
import { DeadMicrophone, type Devices, openCamera, Recorder, recordingType } from './recorder'
import { call, LiveSegment } from './segment'
import { untilDone, UploadRefused } from './uploader'

/**
 * `checking`: the camera is opening. `ready`: the candidate sees the camera, but nothing is recorded.
 * `stopped`: the interview goes on, but the recording ended early.
 */
export type RecordingState = 'idle' | 'checking' | 'ready' | 'starting' | 'recording' | 'stopped' | 'saving'

interface Session { camera: MediaStream; recorder: Recorder; live: LiveSegment; early: boolean }

/** `slow`: it takes long. `lost`: the server does not take the rest any more. `kept`: the rest can also be sent later from this browser. */
export interface Saving { percent: number; slow: boolean; kept: boolean; lost: boolean }
const SLOW_MS = 30_000

class CannotRecord extends Error {
  constructor() { super('This browser cannot record video. Please use a new version of Chrome, Edge or Safari.') }
}
const CAMERA_PROBLEMS: Partial<Record<string, string>> = {
  NotAllowedError: 'The browser blocked your camera or microphone. Click the camera sign next to the web address, choose "Allow", and try again.',
  NotFoundError: 'We could not find a camera and a microphone. Connect both and try again.',
  NotReadableError: 'Another program is using your camera or microphone. Close it and try again.',
}
function problemOf(e: unknown): string {
  if (e instanceof CannotRecord) return e.message
  if (e instanceof DeadMicrophone) return `Your microphone${e.label && ` "${e.label}"`} sends no sound. Choose another microphone, or disconnect your Bluetooth device, and try again.`
  if (e instanceof DOMException) return CAMERA_PROBLEMS[e.name] ?? 'We could not start your camera and microphone. Check them and try again.'
  return messageOf(e)
}

const devicesOf = (stream: MediaStream): Devices => ({ camera: stream.getVideoTracks()[0]?.getSettings().deviceId, microphone: stream.getAudioTracks()[0]?.getSettings().deviceId })
const turnOffTracks = (stream: MediaStream) => { for (const track of stream.getTracks()) track.stop() }

/** Records one interview from this page. A reload or a lost camera starts the next segment. */
export function useRecording(interviewId: string) {
  const [state, setState] = useState<RecordingState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [camera, setCamera] = useState<MediaStream | null>(null)
  /** The picture of the check before the start. The recording goes on with it. */
  const [preview, setPreview] = useState<MediaStream | null>(null)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [saving, setSaving] = useState<Saving>({ percent: 0, slow: false, kept: true, lost: false })
  const [chosen, setChosen] = useState<Devices>({})
  const checked = useRef<MediaStream | null>(null)
  const session = useRef<Session | null>(null)
  const segments = useRef<LiveSegment[]>([])
  const voice = useRef<MediaStream | null>(null)
  const closed = useRef(false)

  const showSaving = useCallback(() => {
    const uploads = segments.current.map((s) => s.upload)
    const sum = (of: (u: LiveSegment['upload']) => number) => uploads.reduce((total, u) => total + of(u), 0)
    // The last percent is the check on the server.
    const percent = Math.min(99, Math.floor((100 * sum((u) => u.sentBytes)) / Math.max(1, sum((u) => u.bytes))))
    setSaving((s) => ({ ...s, percent, kept: segments.current.every((l) => l.kept) }))
  }, [])

  /** Stops the segment. The rest of it is sent in the background, also when the candidate leaves the page of the call. */
  const turnOff = useCallback(async () => {
    const current = session.current
    if (!current) return
    await current.recorder.stop()
    turnOffTracks(current.camera)
    setCamera(null)
    void current.live.end(current.early).catch(() => undefined)
  }, [])

  const endCheck = useCallback(() => {
    if (checked.current) turnOffTracks(checked.current)
    checked.current = null
    setPreview(null)
  }, [])

  /** Turns everything off without ending the interview. */
  const release = useCallback(async () => {
    closed.current = true
    endCheck()
    await turnOff()
  }, [endCheck, turnOff])
  useEffect(() => {
    closed.current = false
    return () => { void release() }
  }, [release])

  // The browser asks before the page is closed.
  const busy = state === 'recording' || state === 'saving'
  useEffect(() => {
    if (!busy) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [busy])

  /** Opens the camera and the microphone, so that the candidate can try them. */
  const check = useCallback(async (choice: Devices): Promise<void> => {
    setError(null)
    setState('checking')
    setChosen(choice)
    endCheck()
    try {
      // Missing on pages without HTTPS, whatever the types say.
      if (!recordingType() || !('mediaDevices' in navigator)) throw new CannotRecord()
      const stream = await openCamera(choice)
      if (closed.current) { turnOffTracks(stream); return }
      checked.current = stream
      for (const track of stream.getTracks()) {
        track.addEventListener('ended', () => {
          if (checked.current !== stream) return
          endCheck()
          setError('Your camera or microphone has stopped. Check them and try again.')
          setState('idle')
        })
      }
      setChosen(devicesOf(stream))
      setPreview(stream)
      setState('ready')
    } catch (e) {
      setError(problemOf(e))
      setState('idle')
    }
    // The browser tells the names only after the candidate has allowed the camera.
    const all = 'mediaDevices' in navigator ? await navigator.mediaDevices.enumerateDevices().catch(() => []) : []
    setDevices(all.filter((d) => d.deviceId && d.label))
  }, [endCheck])

  const record = useCallback(async function next(stream: MediaStream): Promise<void> {
    try {
      const type = recordingType()
      if (!type) throw new CannotRecord()
      const { segment } = await api<{ segment: number }>('POST', `/interviews/${interviewId}/recording/segments`, { contentType: type.contentType })
      if (closed.current) throw new CannotRecord()
      const stopEarly = async () => {
        if (session.current) session.current.early = true
        setState((s) => (s === 'recording' ? 'stopped' : s))
        await turnOff()
      }
      const live = new LiveSegment(interviewId, segment, () => void stopEarly(), showSaving)
      const recorder = new Recorder({
        camera: stream, mimeType: type.mimeType, partSeconds: RECORDING.partSeconds, onPart: (data, milliseconds) => live.add(data, milliseconds),
        // The camera was lost for a moment. If it does not come back or keeps failing, the interview goes on without it.
        onInterrupted: () => void stopEarly().then(() => (closed.current || segment >= RECORDING.maxAutomaticSegments ? undefined : openCamera(devicesOf(stream)).then(next))).catch(() => undefined),
      })
      if (voice.current) recorder.addVoice(voice.current)
      session.current = { camera: stream, recorder, live, early: false }
      segments.current.push(live)
      setCamera(stream)
      setState('recording')
    } catch (e) {
      turnOffTracks(stream)
      throw e
    }
  }, [interviewId, turnOff, showSaving])

  /** Records again after it has stopped. The interview goes on meanwhile. */
  const again = useCallback(async (): Promise<void> => {
    setError(null)
    try { await record(await openCamera(chosen)) } catch (e) { setError(problemOf(e)) }
  }, [record, chosen])

  /** The interviewer's sound, for this segment and all later ones. */
  const addVoice = useCallback((stream: MediaStream) => {
    voice.current = stream
    session.current?.recorder.addVoice(stream)
  }, [])

  /** Records what the check has opened. False when the recording could not be started. */
  const start = useCallback(async (): Promise<boolean> => {
    const stream = checked.current
    if (!stream) return false
    checked.current = null
    setPreview(null)
    setError(null)
    setState('starting')
    try {
      await record(stream)
      return true
    } catch (e) {
      setError(problemOf(e))
      setState('idle')
      return false
    }
  }, [record])

  /**
   * Ends the interview, so that the answers are scored, and then sends the rest. False when that
   * failed. With an `error` it can be tried again, with `saving.lost` it cannot.
   */
  const finish = useCallback(async (): Promise<boolean> => {
    setError(null)
    setState('saving')
    let timer: number | undefined
    try {
      await release()
      const current = session.current
      if (!current) return false
      showSaving()
      timer = window.setTimeout(() => setSaving((s) => ({ ...s, slow: true })), SLOW_MS)
      const { live, early } = current
      await untilDone(() => call(`/interviews/${interviewId}/recording/finish`, { segment: live.segment, parts: early ? null : live.upload.parts }))
      // Each one answers when the server has checked it. What it refuses, it would refuse again.
      const saved = (await Promise.all(segments.current.map((s) => s.end(false)))).every(Boolean)
      if (!saved) setSaving((s) => ({ ...s, lost: true }))
      return saved
    } catch (e) {
      setError(e instanceof UploadRefused ? 'We could not end the interview. Please try again.' : messageOf(e))
      setState('stopped')
      return false
    } finally { window.clearTimeout(timer) }
  }, [interviewId, release, showSaving])

  return { state, error, camera, preview, devices, chosen, saving, check, start, again, addVoice, finish, release }
}
