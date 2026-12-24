import { RESUME, type UploadLink } from '@app/contracts'
import { GcsStorage, isNotFound, retry } from '../../storage/gcs.storage.js'
import type { ResumeStorage } from '../application/ports.js'
import { PROBE_BYTES } from '../domain/resume.js'

export class GcsResumeStorage extends GcsStorage implements ResumeStorage {
  uploadLink(path: string, contentType: string): Promise<UploadLink> {
    return this.signUpload(path, contentType, RESUME.maxBytes)
  }

  async open(path: string): ReturnType<ResumeStorage['open']> {
    const { bucket } = this
    try {
      const [metadata] = await retry(() => bucket.file(path).getMetadata())
      const size = Number(metadata.size)
      // From here on, only this version of the file counts.
      const file = bucket.file(path, { generation: metadata.generation })
      const read = async (start: number, end: number) => (size === 0 ? Buffer.alloc(0) : (await retry(() => file.download({ start, end, validation: false })))[0])
      const [start, end] = await Promise.all([read(0, Math.min(size, PROBE_BYTES) - 1), read(Math.max(0, size - PROBE_BYTES), size - 1)])
      return {
        size, start, end,
        copyTo: async (target, { kind, name }) => {
          // Always a download, never a page that the browser shows.
          const contentDisposition = `attachment; filename="resume.${kind}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`
          await retry(() => file.copy(bucket.file(target), { contentType: RESUME.types[kind], contentDisposition }))
        },
      }
    } catch (error) {
      if (isNotFound(error)) return null
      throw error
    }
  }
}
