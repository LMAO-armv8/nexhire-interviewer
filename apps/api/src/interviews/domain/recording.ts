import type { InterviewStatus, RecordingContentType } from '@app/contracts'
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
}

/** A recording with what says whether more can arrive. */
export interface OpenedRecording { recording: Recording; status: InterviewStatus; uploadsUntil: Date | null }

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

/** True when nothing arrived for a while, so the browser has most likely gone. */
export function isQuiet(files: StoredFile[], startedAt: Date, now: Date, quietMs: number): boolean {
  const last = Math.max(startedAt.getTime(), ...files.map((f) => f.savedAt.getTime()))
  return now.getTime() - last >= quietMs
}

export const isExpired = (recording: Recording, now: Date): boolean => now >= recording.expiresAt
export const isComplete = ({ expectedParts, joinedParts }: Recording): boolean => joinedParts !== null && joinedParts === expectedParts
