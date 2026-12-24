import { RESUME, type ResumeKind, type UploadLink } from '@app/contracts'
import { api, ApiError } from './api'

const MB = RESUME.maxBytes / 1024 / 1024
export const ACCEPTED = `PDF or Word (.docx), up to ${MB} MB.`

const kindOf = (name: string): ResumeKind | null => /\.pdf$/i.test(name) ? 'pdf' : /\.docx$/i.test(name) ? 'docx' : null

/** Quick feedback before the upload. The API checks the content. */
export function resumeProblem(file: File | undefined): string | null {
  if (!file) return 'Choose your resume.'
  if (!kindOf(file.name)) return `This file type is not accepted. Use ${ACCEPTED}`
  if (file.size === 0) return 'This file is empty.'
  return file.size > RESUME.maxBytes ? `This file is larger than ${MB} MB.` : null
}

/** The file goes straight to storage, not through our servers. */
export async function applyWithResume(jobId: string, file: File): Promise<void> {
  const { uploadId, upload } = await api<{ uploadId: string; upload: UploadLink }>('POST', '/candidate/resume-uploads', { kind: kindOf(file.name) })
  const stored = await fetch(upload.url, { method: 'PUT', headers: upload.headers, body: file }).then((r) => r.ok, () => false)
  if (!stored) throw new ApiError(0, 'UPLOAD_FAILED', 'We could not upload your file. Check your connection and try again.')
  await api('POST', `/jobs/${jobId}/applications`, { uploadId, fileName: file.name })
}
