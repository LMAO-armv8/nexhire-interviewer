import { RESUME, type ResumeKind } from '@app/contracts'

/** Files here were not submitted yet. The bucket deletes them after a day. */
export const uploadPath = (userId: string, uploadId: string) => `resume-uploads/${userId}/${uploadId}`
export const jobResumeFolder = (jobId: string) => `resumes/${jobId}/`
export const resumePath = (jobId: string, applicationId: string) => `${jobResumeFolder(jobId)}${applicationId}`
/** The resume of an interview without a job. */
export const openResumeFolder = (interviewId: string) => `resumes/open/${interviewId}/`
export const openResumePath = (interviewId: string, resumeId: string) => `${openResumeFolder(interviewId)}${resumeId}`

export interface UploadedFile {
  size: number
  /** The first and last bytes, up to PROBE_BYTES each. */
  start: Buffer
  end: Buffer
}
export const PROBE_BYTES = 64 * 1024

/** Decides by content, because the name and type come from the browser. Null when it is not accepted. */
export function resumeKind({ size, start, end }: UploadedFile): ResumeKind | null {
  if (size === 0 || size > RESUME.maxBytes) return null
  if (start.subarray(0, 1024).includes('%PDF-')) return 'pdf'
  // A Word file is a ZIP archive. Its list of contents is at the end.
  if (start.subarray(0, 4).equals(Buffer.from('PK\x03\x04')) && end.includes('word/document')) return 'docx'
  return null
}

/** A name that is safe to show and to save, with the extension of the real type. */
export function resumeName(original: string, kind: ResumeKind): string {
  const base = original.normalize('NFC').replace(/\.(pdf|docx)$/i, '').replace(/[\p{C}<>:"/\\|?*]/gu, ' ').replace(/\s+/g, ' ').trim()
  return `${Array.from(base).slice(0, 100).join('') || 'resume'}.${kind}`
}
