// WebM first: smaller files at this quality. Safari only records MP4.
const TYPES = [
  { mimeType: 'video/webm;codecs=vp8,opus', contentType: 'video/webm' },
  { mimeType: 'video/webm', contentType: 'video/webm' },
  { mimeType: 'video/mp4', contentType: 'video/mp4' },
] as const

/** Null when this browser cannot record. */
export const recordingType = () =>
  typeof MediaRecorder === 'undefined' ? null : TYPES.find((t) => MediaRecorder.isTypeSupported(t.mimeType)) ?? null

/** Asks for the camera and the microphone. Only call this after consent. */
export const openCamera = () => navigator.mediaDevices.getUserMedia({
  video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 15, max: 15 } },
  audio: { echoCancellation: true, noiseSuppression: true },
})

interface Options {
  camera: MediaStream
  mimeType: string
  partSeconds: number
  onPart: (data: Blob) => void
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
    this.recorder.addEventListener('dataavailable', ({ data }) => { if (data.size > 0) onPart(data) })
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
