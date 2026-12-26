// WebM first: smaller files at this quality. Safari only records MP4.
const TYPES = [
  { mimeType: 'video/webm;codecs=vp8,opus', contentType: 'video/webm' },
  { mimeType: 'video/webm', contentType: 'video/webm' },
  { mimeType: 'video/mp4', contentType: 'video/mp4' },
] as const

/** Null when this browser cannot record. */
export const recordingType = () =>
  typeof MediaRecorder === 'undefined' ? null : TYPES.find((t) => MediaRecorder.isTypeSupported(t.mimeType)) ?? null

/** The microphone is connected but sends no data, not even silence. Chrome ends such a microphone after 15 seconds. */
export class DeadMicrophone extends Error {
  constructor(readonly label: string) { super() }
}
const MICROPHONE_MS = 5000

/** What the candidate chose. Another device is used when the chosen one is gone. */
export interface Devices { camera?: string; microphone?: string }

/** Asks for the camera and the microphone. Only call this after consent. */
export async function openCamera(chosen: Devices): Promise<MediaStream> {
  // Without `exact`, Chrome silently takes another device.
  const only = (id?: string) => (id ? { exact: id } : undefined)
  const camera = await navigator.mediaDevices.getUserMedia({
    video: { deviceId: only(chosen.camera), width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 15, max: 15 } },
    audio: { deviceId: only(chosen.microphone), echoCancellation: true, noiseSuppression: true },
  }).catch((e: unknown) => {
    if ((e as Error).name === 'OverconstrainedError' && (chosen.camera ?? chosen.microphone)) return null
    throw e
  })
  if (!camera) return openCamera({})
  const [microphone] = camera.getAudioTracks()
  if (microphone && !await sendsData(microphone)) {
    for (const track of camera.getTracks()) track.stop()
    throw new DeadMicrophone(microphone.label)
  }
  return camera
}

/** A recorder of the microphone alone writes nothing until the first data arrives. */
const sendsData = (microphone: MediaStreamTrack) => new Promise<boolean>((done) => {
  const probe = new MediaRecorder(new MediaStream([microphone]))
  const stop = () => { if (probe.state !== 'inactive') probe.stop() }
  const timer = window.setTimeout(stop, MICROPHONE_MS)
  probe.addEventListener('dataavailable', ({ data }) => { if (data.size > 0) { done(true); stop() } })
  probe.addEventListener('stop', () => { window.clearTimeout(timer); done(false) })
  probe.start(100)
})

interface Options {
  camera: MediaStream
  mimeType: string
  partSeconds: number
  /** `milliseconds`: how long it has recorded until the end of this part. */
  onPart: (data: Blob, milliseconds: number) => void
  /** The browser stopped by itself, for example because the camera was unplugged. */
  onInterrupted: () => void
}

/** Records the camera with one sound track that mixes the microphone and every added voice. */
export class Recorder {
  private readonly audio = new AudioContext()
  private readonly mix = this.audio.createMediaStreamDestination()
  private readonly recorder: MediaRecorder
  private readonly stopped: Promise<void>
  private stopping = false

  constructor({ camera, mimeType, partSeconds, onPart, onInterrupted }: Options) {
    this.addVoice(camera)
    this.recorder = new MediaRecorder(new MediaStream([...camera.getVideoTracks(), ...this.mix.stream.getAudioTracks()]), {
      mimeType, videoBitsPerSecond: 440_000, audioBitsPerSecond: 60_000,
    })
    let startedAt = performance.now()
    this.recorder.addEventListener('start', () => { startedAt = performance.now() })
    this.recorder.addEventListener('dataavailable', ({ data }) => { if (data.size > 0) onPart(data, Math.round(performance.now() - startedAt)) })
    this.stopped = new Promise((done) => {
      this.recorder.addEventListener('stop', () => {
        void this.audio.close()
        if (!this.stopping) onInterrupted()
        done()
      })
    })
    // The mixed track never ends by itself, so a lost camera would go unnoticed.
    for (const track of camera.getTracks()) track.addEventListener('ended', () => { if (this.recorder.state !== 'inactive') this.recorder.stop() })
    void this.audio.resume()
    this.recorder.start(partSeconds * 1000)
  }

  /** Adds the interviewer's sound. Does nothing after the recording has stopped. */
  addVoice(stream: MediaStream): void {
    if (this.audio.state === 'closed') return
    this.audio.createMediaStreamSource(stream).connect(this.mix)
  }

  /** Resolves after the last part was handed over. */
  async stop(): Promise<void> {
    this.stopping = true
    if (this.recorder.state !== 'inactive') this.recorder.stop()
    await this.stopped
  }
}
