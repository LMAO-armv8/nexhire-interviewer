import { RECORDING, type RecordingContentType, type UploadLink } from '@app/contracts'
import { chunk, GcsStorage, retry } from '../../storage/gcs.storage.js'
import type { RecordingStorage } from '../application/ports.js'

/** Google Cloud Storage joins at most this many files in one request. */
const JOIN_LIMIT = 32
const PIECE_BYTES = 8 * 1024 * 1024

export class GcsRecordingStorage extends GcsStorage implements RecordingStorage {
  uploadLink(path: string, contentType: RecordingContentType): Promise<UploadLink> {
    return this.signUpload(path, contentType, RECORDING.maxPartBytes)
  }

  async join(parts: string[], target: string, { contentType, recordedAt, size }: { contentType: RecordingContentType; recordedAt: Date; size: number }): Promise<void> {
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
    const [stored] = await retry(() => bucket.file(target).getMetadata())
    if (Number(stored.size) !== size || stored.contentType !== contentType) throw new Error(`${target} has ${stored.size} bytes of ${stored.contentType}, not ${size} of ${contentType}`)
  }

  async *read(path: string, size: number): AsyncIterable<Buffer> {
    const file = this.bucket.file(path)
    // Each piece is a request of its own, so a long video neither fills the memory nor runs into the time limit.
    for (let start = 0; start < size; start += PIECE_BYTES) {
      const [piece] = await retry(() => file.download({ start, end: Math.min(start + PIECE_BYTES, size) - 1 }))
      yield piece
    }
  }

  async write(path: string, data: Buffer, contentType: RecordingContentType): Promise<void> {
    await retry(() => this.bucket.file(path).save(data, { contentType, resumable: false }))
  }

  private typed(path: string, contentType: string) {
    const file = this.bucket.file(path)
    file.metadata.contentType = contentType
    return file
  }
}
