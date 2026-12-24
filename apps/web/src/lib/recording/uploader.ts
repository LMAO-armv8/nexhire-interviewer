/** Thrown by `send` when trying again cannot help, for example after the interview was closed. */
export class UploadRefused extends Error {}

interface Options {
  send: (part: number, data: Blob) => Promise<void>
  /** The connection cannot keep up, or the server refused a part. Stop recording. */
  onGiveUp: () => void
  maxQueueBytes: number
  /** Longest wait between two tries. */
  maxDelayMs?: number
}

/** Sends the parts in order, one at a time, and tries again until each one has arrived. */
export class PartUploader {
  private readonly queue: { part: number; data: Blob }[] = []
  private queuedBytes = 0
  private sending: Promise<void> | null = null
  private gaveUp = false
  /** Number of parts added so far. */
  parts = 0

  constructor(private readonly options: Options) {}

  add(data: Blob): void {
    if (this.gaveUp) return
    this.queue.push({ part: ++this.parts, data })
    this.queuedBytes += data.size
    // Parts that are already waiting are still sent.
    if (this.queuedBytes > this.options.maxQueueBytes) this.giveUp()
    this.sending ??= this.run().finally(() => { this.sending = null })
  }

  /** Waits until everything was sent, but not longer than this. */
  async drain(timeoutMs: number): Promise<void> {
    await Promise.race([this.sending ?? Promise.resolve(), wait(timeoutMs)])
  }

  private async run(): Promise<void> {
    let delay = 1000
    for (let next = this.queue[0]; next; next = this.queue[0]) {
      try {
        await this.options.send(next.part, next.data)
        this.queue.shift()
        this.queuedBytes -= next.data.size
        delay = 1000
      } catch (error) {
        if (error instanceof UploadRefused) {
          this.queue.length = 0
          this.giveUp()
          return
        }
        await wait(delay)
        delay = Math.min(delay * 2, this.options.maxDelayMs ?? 10_000)
      }
    }
  }

  private giveUp(): void {
    if (this.gaveUp) return
    this.gaveUp = true
    this.options.onGiveUp()
  }
}

const wait = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms) })
