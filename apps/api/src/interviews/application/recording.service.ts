import type { RecordingContentType, RecordingSegment, UploadLink } from '@app/contracts'
import type { Actor, Report } from '../../common/actor.js'
import { isComplete, isExpired, isQuiet, partPath, playableParts, type Recording, segmentFolder, videoPath } from '../domain/recording.js'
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

  async finish(actor: Actor, id: string, segment: number, parts: number | null): Promise<void> {
    const recordings = await this.interviews.complete(actor, id, segment, parts)
    // The interviewer then has the answers scored.
    await this.calls.end(id)
    // The interview is over either way. A failed join is tried again when opened.
    await Promise.all(recordings.map((r) => this.join(r).catch((e: unknown) => this.report(`Could not join recording ${r.id}`, e))))
  }

  async open(actor: Actor, id: string, ip: string | null): Promise<RecordingSegment[]> {
    const { status, uploadsUntil } = await this.access.load(actor, id)
    const now = new Date()
    const over = status === 'COMPLETED' && (uploadsUntil === null || uploadsUntil <= now)
    const recordings = await Promise.all((await this.interviews.recordings(actor, id)).map(async (recording) => {
      if (status === 'WITHDRAWN' || isExpired(recording, now)) return { recording, state: 'DELETED' as const }
      const joined = await this.joinIfDone(recording, over, now)
      if (joined.joinedParts === null) return { recording: joined, state: 'PROCESSING' as const }
      return { recording: joined, state: joined.joinedParts === 0 ? 'EMPTY' as const : 'READY' as const }
    }))
    if (recordings.some((r) => r.state === 'READY')) await this.interviews.logOpened(actor, id, ip)
    return Promise.all(recordings.map(async ({ recording, state }) => ({
      segment: recording.segment, state, complete: isComplete(recording), startedAt: recording.startedAt.toISOString(),
      url: state === 'READY' ? await this.storage.readLink(videoPath(id, recording.segment)) : null,
    })))
  }

  private async joinIfDone(recording: Recording, interviewOver: boolean, now: Date): Promise<Recording> {
    if (recording.joinedParts !== null) return recording
    if (!interviewOver) {
      const files = await this.storage.list(segmentFolder(recording.interviewId, recording.segment))
      if (!isQuiet(files, recording.startedAt, now, this.quietMs)) return recording
    }
    return this.join(recording)
  }

  /** The order matters: parts are deleted last, so a crash at any point can be repeated. */
  private async join(recording: Recording): Promise<Recording> {
    const { id, interviewId, segment, contentType, startedAt } = recording
    if (recording.joinedParts !== null || !(await this.interviews.claimJoin(id))) return recording
    const files = await this.storage.list(segmentFolder(interviewId, segment))
    const parts = playableParts(files, interviewId, segment)
    const video = videoPath(interviewId, segment)
    if (parts.length > 0) await this.storage.join(parts, video, { contentType, recordedAt: startedAt })
    if (!(await this.interviews.finishJoin(id, parts.length))) {
      await this.access.deleteFiles(interviewId)
      return recording
    }
    // Leftover parts cannot be opened and expire with the bucket rule.
    await this.storage.remove(files.map((f) => f.path).filter((p) => p !== video))
      .catch((e: unknown) => this.report(`Could not delete the parts of recording ${id}`, e))
    return { ...recording, joinedParts: parts.length }
  }
}
