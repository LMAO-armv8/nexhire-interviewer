import { randomUUID } from 'node:crypto'
import { RESUME, type ResumeKind, type UploadLink } from '@app/contracts'
import type { Actor, Report } from '../../common/actor.js'
import { ApplicationError } from '../domain/errors.js'
import { resumeKind, resumeName, uploadPath } from '../domain/resume.js'
import type { ResumeStorage } from './ports.js'

export interface ResumeUpload { uploadId: string; fileName: string }

/** Takes a resume from the candidate's browser. */
export class ResumeIntake {
  constructor(private readonly storage: ResumeStorage, private readonly report: Report) {}

  async uploadLink(actor: Actor, kind: ResumeKind): Promise<{ uploadId: string; upload: UploadLink }> {
    const uploadId = randomUUID()
    return { uploadId, upload: await this.storage.uploadLink(uploadPath(actor.id, uploadId), RESUME.types[kind]) }
  }

  /**
   * The upload link can still be used later, so the checked file is copied to `target`, where no link
   * reaches. The copy goes again when `store` fails.
   */
  async take<T>(actor: Actor, { uploadId, fileName }: ResumeUpload, target: string, store: (name: string) => Promise<T>): Promise<T> {
    const upload = uploadPath(actor.id, uploadId)
    const file = await this.storage.open(upload)
    if (!file) throw new ApplicationError('RESUME_MISSING')
    try {
      const kind = resumeKind(file)
      if (!kind) throw new ApplicationError('RESUME_NOT_ACCEPTED')
      const name = resumeName(fileName, kind)
      await file.copyTo(target, { kind, name })
      try {
        return await store(name)
      } catch (error) {
        await this.discard(target)
        throw error
      }
    } finally {
      await this.discard(upload)
    }
  }

  /** A file that stays goes with the folder it is in: after a day, or with the job or interview. */
  async discard(path: string): Promise<void> {
    await this.storage.remove([path]).catch((e: unknown) => this.report(`Could not delete ${path}`, e))
  }
}
