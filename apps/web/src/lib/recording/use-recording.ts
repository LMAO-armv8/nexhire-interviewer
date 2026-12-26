'use client'
import { RECORDING, type UploadLink } from '@app/contracts'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, messageOf } from '@/lib/api'
import { DeadMicrophone, type Devices, openCamera, Recorder, recordingType } from './recorder'
import { PartUploader, UploadRefused } from './uploader'

/**
 * `checking`: the camera is opening. `ready`: the candidate sees the camera, but nothing is recorded.
 * `stopped`: the interview goes on, but the recording ended early.
 */
export type RecordingState = 'idle' | 'checking' | 'ready' | 'starting' | 'recording' | 'stopped' | 'saving'

interface Session { camera: MediaStream; recorder: Recorder; uploader: PartUploader; segment: number; early: boolean }

/** How long to wait for the last parts before the interview ends without them. */
const SAVE_MS = 60_000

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

async function sendPart(interviewId: string, segment: number, part: number, data: Blob): Promise<void> {
  if (part > RECORDING.maxParts || data.size > RECORDING.maxPartBytes) throw new UploadRefused()
  let link: UploadLink
  try {
    link = await api<UploadLink>('POST', `/interviews/${interviewId}/recording/segments/${segment}/parts/${part}`)
  } catch (e) {
    if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) throw new UploadRefused()
    throw e
  }
  const res = await fetch(link.url, { method: 'PUT', headers: link.headers, body: data })
  if (!res.ok) throw new Error(`Storage answered ${res.status}`)
}

/** Records one interview from this page. A reload or a lost camera starts the next segment. */
export function useRecording(interviewId: string) {
  const [state, setState] = useState<RecordingState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [camera, setCamera] = useState<MediaStream | null>(null)
  /** The picture of the check before the start. The recording goes on with it. */
  const [preview, setPreview] = useState<MediaStream | null>(null)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [chosen, setChosen] = useState<Devices>({})
  const checked = useRef<MediaStream | null>(null)
  const session = useRef<Session | null>(null)
  const uploaders = useRef<PartUploader[]>([])
  const voice = useRef<MediaStream | null>(null)
  const closed = useRef(false)

  const turnOff = useCallback(async () => {
    const current = session.current
    if (!current) return
    await current.recorder.stop()
    turnOffTracks(current.camera)
    setCamera(null)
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
      const uploader = new PartUploader({
        maxQueueBytes: RECORDING.maxQueueBytes, onGiveUp: () => void stopEarly(),
        send: (part, data) => sendPart(interviewId, segment, part, data),
      })
      const recorder = new Recorder({
        camera: stream, mimeType: type.mimeType, partSeconds: RECORDING.partSeconds, onPart: (data) => uploader.add(data),
        // The camera was lost for a moment. If it does not come back or keeps failing, the interview goes on without it.
        onInterrupted: () => void stopEarly().then(() => (closed.current || segment >= RECORDING.maxAutomaticSegments ? undefined : openCamera(devicesOf(stream)).then(next))).catch(() => undefined),
      })
      if (voice.current) recorder.addVoice(voice.current)
      session.current = { camera: stream, recorder, uploader, segment, early: false }
      uploaders.current.push(uploader)
      setCamera(stream)
      setState('recording')
    } catch (e) {
      turnOffTracks(stream)
      throw e
    }
  }, [interviewId, turnOff])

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

  /** Sends the rest and ends the interview. False when that failed and can be tried again. */
  const finish = useCallback(async (): Promise<boolean> => {
    setError(null)
    setState('saving')
    try {
      await release()
      const current = session.current
      if (!current) return false
      await Promise.all(uploaders.current.map((u) => u.drain(SAVE_MS)))
      await api('POST', `/interviews/${interviewId}/recording/finish`, { segment: current.segment, parts: current.early ? null : current.uploader.parts })
      return true
    } catch (e) {
      setError(messageOf(e))
      setState('stopped')
      return false
    }
  }, [interviewId, release])

  return { state, error, camera, preview, devices, chosen, check, start, addVoice, finish, release }
}
