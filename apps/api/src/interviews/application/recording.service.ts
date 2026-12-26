import type { RecordingContentType, RecordingSegment, RecordingStatus, SegmentCheck, SegmentReport, UploadLink } from '@app/contracts'
import type { Actor, Report } from '../../common/actor.js'
import type { StoredFile } from '../../storage/files.js'
import { isComplete, isExpired, isQuiet, missingParts, type OpenedRecording, partPath, playableParts, type Recording, recordingStatus, segmentFolder, takesUploads, videoPath } from '../domain/recording.js'
import { WebmReader, withDuration } from '../domain/webm.js'
import type { InterviewService } from './interview.service.js'
import type { InterviewRepository, LiveCalls, RecordingStorage } from './ports.js'

/** Uploading, joining and opening recordings. Video goes straight to storage. */
export class RecordingService {
  constructor(
    private readonly access: InterviewService, private readonly interviews: InterviewRepository,
    private readonly storage: RecordingStorage, private readonly calls: LiveCalls, private readonly report: Report, private readonly quietMs: number,
  ) {}

  async start(actor: Actor, id: string, contentType: RecordingContentType): Promise<{ segment: number }> {
    return { segment: await this.interviews.startSegment(actor, id, contentType) }
  }

  async uploadLink(actor: Actor, id: string, segment: number, part: number): Promise<UploadLink> {
    const contentType = await this.interviews.openSegment(actor, id, segment)
    return this.storage.uploadLink(partPath(id, segment, part), contentType)
  }

  /** The list of files in storage decides what is saved, never the word of the browser. */
  async end(actor: Actor, id: string, segment: number, { sizes, milliseconds, cutOff }: SegmentReport): Promise<SegmentCheck> {
    const store = (parts: number) => this.interviews.endSegment(actor, id, segment, { parts, milliseconds, cutOff })
    let recording = await store(sizes.length)
    if (recording.closed) return { saved: true, missing: [] }
    const files = await this.storage.list(segmentFolder(id, segment))
    const missing = missingParts(files, id, segment, sizes)
    // A page that was closed may have sent a part that it could not remember.
    const there = playableParts(files, id, segment).length
    if (missing.length === 0 && there > sizes.length) recording = await store(there)
    return { saved: missing.length === 0 && (await this.join(recording, files)).closed, missing }
  }

  /** Ends the interview, so that the answers are scored. What is missing of the recording can still arrive. */
  async finish(actor: Actor, id: string, segment: number, parts: number | null): Promise<void> {
    await this.interviews.complete(actor, id, segment, parts)
    // The interviewer then has the answers scored.
    await this.calls.end(id)
  }

  async status(actor: Actor, id: string): Promise<{ status: RecordingStatus }> {
    const { status, completedAt } = await this.access.load(actor, id)
    const recordings = await Promise.all((await this.interviews.recordings(actor, id)).map(async (r) => {
      if (r.joinedParts !== null || status !== 'COMPLETED') return r
      const files = await this.storage.list(segmentFolder(id, r.segment))
      return playableParts(files, id, r.segment).length === 0 ? { ...r, joinedParts: 0 } : r
    }))
    return { status: recordingStatus(recordings, status, completedAt, new Date()) }
  }

  async open(actor: Actor, id: string, ip: string | null): Promise<RecordingSegment[]> {
    const { status, uploadsUntil, completedAt } = await this.access.load(actor, id)
    const opened = await this.current((await this.interviews.recordings(actor, id)).map((recording) => ({ recording, status, uploadsUntil, completedAt })))
    if (opened.some((r) => r.state === 'READY')) await this.interviews.logOpened(actor, id, ip)
    return this.withLinks(opened)
  }

  /** The database checks the consent and logs the opening. */
  async openForPlatform(actor: Actor, id: string, ip: string | null): Promise<RecordingSegment[]> {
    return this.withLinks(await this.current(await this.interviews.openForPlatform(actor, id, ip)))
  }

  /** What can be played now. Joins what has arrived. */
  private current(opened: OpenedRecording[]) {
    const now = new Date()
    return Promise.all(opened.map(async ({ recording, status, uploadsUntil, completedAt }) => {
      const over = status === 'COMPLETED' && (uploadsUntil === null || uploadsUntil <= now)
      if (status === 'WITHDRAWN' || isExpired(recording, now)) return { recording, state: 'DELETED' as const, moreMayCome: false }
      const moreMayCome = (r: Recording) => !r.closed && takesUploads(status, completedAt, now)
      const joined = await this.joinIfDone(recording, over, now)
      if (joined.joinedParts === null) return { recording: joined, state: 'PROCESSING' as const, moreMayCome: moreMayCome(joined) }
      return { recording: joined, state: joined.joinedParts === 0 ? 'EMPTY' as const : 'READY' as const, moreMayCome: moreMayCome(joined) }
    }))
  }

  private withLinks(opened: { recording: Recording; state: RecordingSegment['state']; moreMayCome: boolean }[]): Promise<RecordingSegment[]> {
    return Promise.all(opened.map(async ({ recording, state, moreMayCome }) => ({
      segment: recording.segment, state, complete: isComplete(recording), moreMayCome, startedAt: recording.startedAt.toISOString(),
      url: state === 'READY' ? await this.storage.readLink(videoPath(recording.interviewId, recording.segment)) : null,
    })))
  }

  private async joinIfDone(recording: Recording, interviewOver: boolean, now: Date): Promise<Recording> {
    if (recording.closed) return recording
    const files = await this.storage.list(segmentFolder(recording.interviewId, recording.segment))
    if (recording.joinedParts === null ? !interviewOver && !isQuiet(files, recording.startedAt, now, this.quietMs)
      : playableParts(files, recording.interviewId, recording.segment).length <= recording.joinedParts) return recording
    return this.join(recording, files)
  }

  /**
   * Makes one file of the parts that are there. The parts are deleted only when the browser has nothing
   * more to send, and last, so a crash at any point can be repeated.
   */
  private async join(recording: Recording, files: StoredFile[]): Promise<Recording> {
    const { id, interviewId, segment } = recording
    if (!(await this.interviews.claimJoin(id))) return recording
    try {
      const video = videoPath(interviewId, segment)
      const parts = playableParts(files, interviewId, segment)
      const file = parts.length > 0 ? await this.makeVideo(recording, parts, files) : { size: 0, durationMs: null }
      const outcome = await this.interviews.storeFile(id, { parts: parts.length, ...file })
      if (outcome === 'WITHDRAWN') {
        await this.access.deleteFiles(interviewId)
        return recording
      }
      const closed = outcome === 'CLOSED'
      // Leftover parts cannot be opened and expire with the bucket rule.
      if (closed) await this.storage.remove(files.map((f) => f.path).filter((p) => p !== video)).catch((e: unknown) => this.report(`Could not delete the parts of recording ${id}`, e))
      const joined = { ...recording, joinedParts: parts.length, durationMs: file.durationMs, closed }
      if (closed && !recording.cutOff && !isComplete(joined)) this.report(`Recording ${id} is damaged or too short`, new Error(`${file.durationMs} of ${recording.capturedMs} ms`))
      return joined
    } catch (error) {
      await this.interviews.releaseJoin(id)
      throw error
    }
  }

  private async makeVideo({ interviewId, segment, contentType, startedAt }: Recording, parts: string[], files: StoredFile[]): Promise<{ size: number; durationMs: number | null }> {
    const target = videoPath(interviewId, segment)
    const sizes = new Map(files.map((f) => [f.path, f.size]))
    const size = parts.reduce((sum, p) => sum + (sizes.get(p) ?? 0), 0)
    await this.storage.join(parts, target, { contentType, recordedAt: startedAt, size })
    if (contentType !== 'video/webm') return { size, durationMs: null }
    // The whole file as it is in storage, not what the browser says about it.
    const reader = new WebmReader()
    for await (const piece of this.storage.read(target, size)) reader.push(piece)
    const { durationMs } = reader
    const [first = '', ...others] = parts
    const start = durationMs === null ? null : withDuration(await this.whole(first, sizes.get(first) ?? 0), durationMs)
    if (!start) return { size, durationMs }
    const better = `${target}-start`
    const newSize = size - (sizes.get(first) ?? 0) + start.length
    await this.storage.write(better, start, contentType)
    await this.storage.join([better, ...others], target, { contentType, recordedAt: startedAt, size: newSize })
    await this.storage.remove([better])
    return { size: newSize, durationMs }
  }

  private async whole(path: string, size: number): Promise<Buffer> {
    const pieces: Buffer[] = []
    for await (const piece of this.storage.read(path, size)) pieces.push(piece)
    return Buffer.concat(pieces)
  }
}
