import { RECORDING, type RecordingContentType, type UploadLink } from '@app/contracts'
import { chunk, GcsStorage, retry } from '../../storage/gcs.storage.js'
import type { RecordingStorage } from '../application/ports.js'

/** Google Cloud Storage joins at most this many files in one request. */
const JOIN_LIMIT = 32

export class GcsRecordingStorage extends GcsStorage implements RecordingStorage {
  uploadLink(path: string, contentType: RecordingContentType): Promise<UploadLink> {
    return this.signUpload(path, contentType, RECORDING.maxPartBytes)
  }

  async join(parts: string[], target: string, { contentType, recordedAt }: { contentType: RecordingContentType; recordedAt: Date }): Promise<void> {
    const { bucket } = this
    const groups = chunk(parts, JOIN_LIMIT)
    const [only] = groups
    const middle = groups.length === 1 && only ? only : await Promise.all(groups.map(async (group, i) => {
      const name = `${target}-join-${i}`
      await retry(() => bucket.combine(group, this.typed(name, contentType)))
      return name
    }))
    await retry(() => bucket.combine(middle, this.typed(target, contentType)))
    // The bucket deletes by this time, so a late join does not make a file live longer.
    await retry(() => bucket.file(target).setMetadata({ customTime: recordedAt.toISOString() }))
    if (middle !== only) await this.remove(middle)
  }

  private typed(path: string, contentType: string) {
    const file = this.bucket.file(path)
    file.metadata.contentType = contentType
    return file
  }
}
