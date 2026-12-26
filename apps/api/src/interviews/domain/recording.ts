import { type InterviewStatus, RECORDING, type RecordingContentType, type RecordingStatus } from '@app/contracts'
import type { StoredFile } from '../../storage/files.js'

export interface Recording {
  id: string
  interviewId: string
  segment: number
  contentType: RecordingContentType
  startedAt: Date
  expiresAt: Date
  /** What the browser recorded. Null when it could not say. */
  expectedParts: number | null
  /** Null until the parts are joined into one file. */
  joinedParts: number | null
  /** All parts are in the file. Nothing more is taken. */
  closed: boolean
  /** The page was closed or the camera was lost, so the last seconds are missing. */
  cutOff: boolean
  /** How long the browser recorded, and how long the file is. Null when unknown. */
  capturedMs: number | null
  durationMs: number | null
}

/** A recording with what says whether more can arrive. */
export interface OpenedRecording { recording: Recording; status: InterviewStatus; uploadsUntil: Date | null; completedAt: Date | null }

export const interviewFolder = (interviewId: string) => `recordings/${interviewId}/`
export const segmentFolder = (interviewId: string, segment: number) => `${interviewFolder(interviewId)}${segment}/`
export const partPath = (interviewId: string, segment: number, part: number) =>
  `${segmentFolder(interviewId, segment)}${String(part).padStart(4, '0')}`
export const videoPath = (interviewId: string, segment: number) => `${segmentFolder(interviewId, segment)}video`

/** The parts from the first one up to the first gap. Later ones cannot be played. */
export function playableParts(files: StoredFile[], interviewId: string, segment: number): string[] {
  const saved = new Set(files.map((f) => f.path))
  const parts: string[] = []
  for (let path = partPath(interviewId, segment, 1); saved.has(path); path = partPath(interviewId, segment, parts.length + 1)) parts.push(path)
  return parts
}

/** The parts that did not arrive as the browser recorded them. */
export function missingParts(files: StoredFile[], interviewId: string, segment: number, sizes: number[]): number[] {
  const saved = new Map(files.map((f) => [f.path, f.size]))
  return sizes.flatMap((size, i) => (saved.get(partPath(interviewId, segment, i + 1)) === size ? [] : [i + 1]))
}

/** True when nothing arrived for a while, so the browser has most likely gone. */
export function isQuiet(files: StoredFile[], startedAt: Date, now: Date, quietMs: number): boolean {
  const last = Math.max(startedAt.getTime(), ...files.map((f) => f.savedAt.getTime()))
  return now.getTime() - last >= quietMs
}

export const isExpired = (recording: Recording, now: Date): boolean => now >= recording.expiresAt
export const isComplete = (r: Recording): boolean => r.joinedParts !== null && r.joinedParts === r.expectedParts && !r.cutOff && isLongEnough(r)

/** Only the length of WebM files is measured. The tolerance covers the start of the camera and the last frame. */
function isLongEnough({ contentType, capturedMs, durationMs, joinedParts }: Recording): boolean {
  if (capturedMs === null || contentType !== 'video/webm' || joinedParts === 0) return true
  return durationMs !== null && durationMs >= capturedMs - Math.max(3000, capturedMs * 0.05)
}

const HOUR_MS = 60 * 60_000
/** True while the candidate's browser can send more. The database has the same rule. */
export const takesUploads = (status: InterviewStatus, completedAt: Date | null, now: Date): boolean =>
  status === 'IN_PROGRESS' || (status === 'COMPLETED' && completedAt !== null && now.getTime() - completedAt.getTime() < RECORDING.uploadDays * 24 * HOUR_MS)

/** Worked out each time and never stored, so it cannot disagree with the files. */
export function recordingStatus(recordings: Recording[], status: InterviewStatus, completedAt: Date | null, now: Date): RecordingStatus {
  if (status === 'WITHDRAWN') return 'DELETED'
  if (recordings.length === 0) return 'NOT_STARTED'
  if (recordings.every((r) => isExpired(r, now))) return 'DELETED'
  if (status !== 'COMPLETED') return 'RECORDING'
  if (recordings.every(isComplete)) return recordings.some((r) => r.joinedParts !== 0) ? 'READY' : 'FAILED'
  // After an hour the browser has most likely gone. What comes later is still taken.
  if (recordings.some((r) => !r.closed) && completedAt !== null && now.getTime() - completedAt.getTime() < HOUR_MS) return 'UPLOADING'
  return recordings.every((r) => r.joinedParts === 0) ? 'FAILED' : 'INCOMPLETE'
}
