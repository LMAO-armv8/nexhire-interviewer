import type { InterviewStatus } from '@app/contracts'

/** Upload links work for 10 minutes. */
export const UPLOAD_LINK_MS = 10 * 60_000
/** Read links work for 5 minutes. */
export const READ_LINK_MS = 5 * 60_000

export interface InterviewRecord {
  id: string
  status: InterviewStatus
  organizationName: string
  consent: { version: string; givenAt: Date } | null
  withdrawnAt: Date | null
  filesDeletedAt: Date | null
}

/**
 * True until files were deleted once all upload links had stopped working. A
 * link from just before the withdrawal can still add a file after a deletion.
 */
export const needsFileDeletion = ({ withdrawnAt, filesDeletedAt }: InterviewRecord): boolean =>
  withdrawnAt !== null && (filesDeletedAt === null || filesDeletedAt.getTime() < withdrawnAt.getTime() + UPLOAD_LINK_MS)
