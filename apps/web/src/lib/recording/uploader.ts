import { RECORDING, type SegmentCheck, type SegmentReport } from '@app/contracts'

/** Thrown when trying again cannot help, for example after consent was withdrawn. */
export class UploadRefused extends Error {
  constructor(readonly status: number) { super('The server refused the recording') }
}

interface Options {
  send: (part: number, data: Blob) => Promise<void>
  /** Asks the server whether all of it is in storage. */
  end: (report: SegmentReport) => Promise<SegmentCheck>
  /** The server refused a part, or the segment is full. Stop recording. */
  onStop: () => void
  onProgress?: () => void
  /** Longest wait between two tries. */
  maxDelayMs?: number
}

/** A request that hangs must not hold up everything after it. All requests here can be repeated. */
const REQUEST_MS = 90_000
const wait = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms) })

/** Repeats until it works. Fails only with UploadRefused. */
export async function untilDone<T>(work: () => Promise<T>, maxDelayMs = 10_000): Promise<T> {
  for (let delay = Math.min(1000, maxDelayMs); ; delay = Math.min(delay * 2, maxDelayMs)) {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([work(), new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new Error('No answer')), REQUEST_MS) })])
    } catch (error) {
      if (error instanceof UploadRefused) throw error
    } finally { clearTimeout(timer) }
    await wait(delay)
  }
}

/** Sends the parts of one segment in order and is done only when the server has confirmed all of them. */
export class SegmentUpload {
  private readonly blobs: Blob[]
  private readonly queue: number[] = []
  private sending: Promise<void> = Promise.resolve()
  private refused: UploadRefused | null = null
  private stopped = false
  bytes = 0
  sentBytes = 0

  /** `earlier`: parts from before a reload. The server says which of them are missing. */
  constructor(private readonly options: Options, earlier: Blob[] = []) {
    this.blobs = [...earlier]
    this.bytes = this.sentBytes = earlier.reduce((sum, b) => sum + b.size, 0)
  }

  get parts(): number { return this.blobs.length }

  /** Returns what has to be kept, with the number of each part. A very large piece becomes several parts. */
  add(data: Blob): { part: number; data: Blob }[] {
    const added: { part: number; data: Blob }[] = []
    for (let start = 0; start < data.size && !this.stopped; start += RECORDING.maxPartBytes) {
      const piece = data.slice(start, start + RECORDING.maxPartBytes)
      this.blobs.push(piece)
      this.bytes += piece.size
      added.push({ part: this.blobs.length, data: piece })
      this.enqueue([this.blobs.length])
      if (this.blobs.length === RECORDING.maxParts) this.stop()
    }
    return added
  }

  /** Resolves when the server has everything. Fails only with UploadRefused. */
  async finish({ milliseconds, cutOff }: Omit<SegmentReport, 'sizes'>): Promise<void> {
    const report = { sizes: this.blobs.map((b) => b.size), milliseconds, cutOff }
    const maxDelay = this.options.maxDelayMs ?? 10_000
    for (let round = 0; ; round++) {
      await this.sending
      if (this.refused) throw this.refused
      const { saved, missing } = await untilDone(() => this.options.end(report), maxDelay)
      if (saved) return
      // The first time the parts are simply sent. After that something is slow, so do not hurry.
      if (round > 0 || missing.length === 0) await wait(Math.min(1000 * 2 ** round, maxDelay))
      for (const part of missing) this.sentBytes -= this.sizeOf(part)
      this.enqueue(missing)
    }
  }

  private readonly sizeOf = (part: number) => this.blobs[part - 1]?.size ?? 0

  private enqueue(parts: number[]): void {
    this.queue.push(...parts)
    this.options.onProgress?.()
    this.sending = this.sending.then(() => this.run())
  }

  private async run(): Promise<void> {
    for (let part = this.queue.shift(); part !== undefined && !this.refused; part = this.queue.shift()) {
      const number = part
      const data = this.blobs[number - 1]
      if (!data) continue
      try {
        await untilDone(() => this.options.send(number, data), this.options.maxDelayMs)
        this.sentBytes += data.size
        this.options.onProgress?.()
      } catch (error) {
        this.refused = error as UploadRefused
        this.stop()
      }
    }
  }

  private stop(): void {
    if (this.stopped) return
    this.stopped = true
    this.options.onStop()
  }
}
