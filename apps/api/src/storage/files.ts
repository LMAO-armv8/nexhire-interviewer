/** Upload links work for 10 minutes. */
export const UPLOAD_LINK_MS = 10 * 60_000
/** Read links work for 5 minutes. */
export const READ_LINK_MS = 5 * 60_000

export interface StoredFile { path: string; savedAt: Date; size: number }

/**
 * True until files were deleted once all upload links had stopped working. A
 * link from just before the withdrawal can still add a file after a deletion.
 */
export const needsFileDeletion = ({ withdrawnAt, filesDeletedAt }: { withdrawnAt: Date | null; filesDeletedAt: Date | null }): boolean =>
  withdrawnAt !== null && (filesDeletedAt === null || filesDeletedAt.getTime() < withdrawnAt.getTime() + UPLOAD_LINK_MS)
