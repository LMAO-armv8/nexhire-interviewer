import type { SegmentCheck, SegmentReport, UploadLink } from '@app/contracts'
import { api, ApiError } from '@/lib/api'
import { forgetSegment, keepInfo, keepPart, readParts, unsent } from './local-copy'
import { SegmentUpload, UploadRefused } from './uploader'

/** Errors that trying again cannot solve become UploadRefused. */
export async function call<T = void>(path: string, body?: unknown): Promise<T> {
  try {
    return await api<T>('POST', path, body)
  } catch (e) {
    if (e instanceof ApiError && e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status)) throw new UploadRefused(e.status)
    throw e
  }
}

const folder = (interviewId: string, segment: number) => `/interviews/${interviewId}/recording/segments/${segment}`

const serverOf = (interviewId: string, segment: number) => ({
  send: async (part: number, data: Blob) => {
    const link = await call<UploadLink>(`${folder(interviewId, segment)}/parts/${part}`)
    const res = await fetch(link.url, { method: 'PUT', headers: link.headers, body: data, signal: AbortSignal.timeout(60_000) })
    if (!res.ok) throw new Error(`Storage answered ${res.status}`)
  },
  end: (report: SegmentReport) => call<SegmentCheck>(`${folder(interviewId, segment)}/end`, report),
})

/** While a page records or sends a segment, no other page of this browser touches it. */
const lockOf = (interviewId: string, segment: number) => `recording-${interviewId}-${segment}`

/** Runs until the server has all of it, then deletes the copy. False when the server refused it. */
async function complete(upload: SegmentUpload, interviewId: string, segment: number, report: Omit<SegmentReport, 'sizes'>): Promise<boolean> {
  try {
    await upload.finish(report)
    await forgetSegment(interviewId, segment)
    return true
  } catch (e) {
    if (!(e instanceof UploadRefused)) throw e
    // 409: withdrawn or too late. Otherwise another candidate may be signed in, and the owner can come back.
    if (e.status === 409) await forgetSegment(interviewId, segment)
    return false
  }
}

/** One segment that this page records. */
export class LiveSegment {
  readonly upload: SegmentUpload
  /** False when this browser keeps no copy, so the page has to stay open. */
  kept = true
  private milliseconds = 0
  private writes: Promise<unknown> = Promise.resolve()
  private result: Promise<boolean> | null = null
  private unlock: () => void = () => undefined

  constructor(private readonly interviewId: string, readonly segment: number, onStop: () => void, onProgress: () => void) {
    this.upload = new SegmentUpload({ ...serverOf(interviewId, segment), onStop, onProgress })
    if ('locks' in navigator) void navigator.locks.request(lockOf(interviewId, segment), () => new Promise<void>((done) => { this.unlock = done }))
  }

  add(data: Blob, milliseconds: number): void {
    this.milliseconds = milliseconds
    for (const { part, data: piece } of this.upload.add(data)) {
      // A copy with a gap is of no use, so there is none at all when the disk is full.
      this.writes = this.writes.then(async () => {
        if (!this.kept || await keepPart(this.info(false, true), part, piece)) return
        this.kept = false
        await forgetSegment(this.interviewId, this.segment)
      })
    }
  }

  /** `cutOff`: the camera was lost. Resolves when the server has everything, false when it refused it. */
  end(cutOff: boolean): Promise<boolean> {
    return (this.result ??= (async () => {
      await this.writes
      if (this.kept) await keepInfo(this.info(true, cutOff))
      return complete(this.upload, this.interviewId, this.segment, { milliseconds: this.milliseconds, cutOff })
    })().finally(() => this.unlock()))
  }

  private info(ended: boolean, cutOff: boolean) {
    return { interviewId: this.interviewId, segment: this.segment, milliseconds: this.milliseconds, ended, cutOff, savedAt: Date.now() }
  }
}

let running: Promise<void> | null = null

/** Sends what an earlier page could not. Without locks it could end a segment that another tab still records. */
export function sendUnsent(): Promise<void> {
  return (running ??= (async () => {
    if (!('locks' in navigator)) return
    for (const { interviewId, segment } of await unsent()) {
      await navigator.locks.request(lockOf(interviewId, segment), { ifAvailable: true }, async (lock) => {
        // Read again, another page may have sent it meanwhile.
        const info = lock && (await unsent()).find((s) => s.interviewId === interviewId && s.segment === segment)
        if (!info) return
        const upload = new SegmentUpload({ ...serverOf(interviewId, segment), onStop: () => undefined }, await readParts(interviewId, segment))
        await complete(upload, interviewId, segment, { milliseconds: info.milliseconds, cutOff: info.cutOff })
      })
    }
  })().finally(() => { running = null }))
}
