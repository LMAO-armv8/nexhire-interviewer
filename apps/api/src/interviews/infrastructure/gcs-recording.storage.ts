import { generateKeyPairSync } from 'node:crypto'
import { RECORDING, type RecordingContentType, type UploadLink } from '@app/contracts'
import { type Bucket, Storage } from '@google-cloud/storage'
import { GoogleAuth, JWT } from 'google-auth-library'
import type { RecordingStorage } from '../application/ports.js'
import { InterviewError } from '../domain/errors.js'
import { READ_LINK_MS, UPLOAD_LINK_MS } from '../domain/interview.js'
import type { StoredFile } from '../domain/recording.js'

/** Google Cloud Storage joins at most this many files in one request. */
const JOIN_LIMIT = 32

/** On Google Cloud the service account comes from the environment, without a key file. */
export class GcsRecordingStorage implements RecordingStorage {
  private readonly configured: Bucket | null

  /** `endpoint` is only for the local storage server. */
  constructor({ bucket, endpoint }: { bucket?: string; endpoint?: string }) {
    const local = endpoint === undefined ? {} : { apiEndpoint: endpoint, projectId: 'local', authClient: localAuth() }
    // The client's own retries can take minutes when storage is down, see `retry`.
    this.configured = bucket === undefined ? null : new Storage({ ...local, timeout: 10_000, retryOptions: { autoRetry: false } }).bucket(bucket)
  }

  private get bucket(): Bucket {
    if (!this.configured) throw new InterviewError('STORAGE_NOT_CONFIGURED')
    return this.configured
  }

  async uploadLink(path: string, contentType: RecordingContentType): Promise<UploadLink> {
    // Storage refuses the upload when a signed header differs, so the size limit holds.
    const size = { 'x-goog-content-length-range': `0,${RECORDING.maxPartBytes}` }
    const [url] = await this.bucket.file(path).getSignedUrl({
      version: 'v4', action: 'write', expires: Date.now() + UPLOAD_LINK_MS, contentType, extensionHeaders: size,
    })
    return { url, headers: { 'content-type': contentType, ...size } }
  }

  async readLink(path: string): Promise<string> {
    const [url] = await this.bucket.file(path).getSignedUrl({ version: 'v4', action: 'read', expires: Date.now() + READ_LINK_MS })
    return url
  }

  async list(folder: string): Promise<StoredFile[]> {
    const { bucket } = this
    const [files] = await retry(() => bucket.getFiles({ prefix: folder }))
    return files.map((f) => ({ path: f.name, savedAt: new Date(f.metadata.timeCreated ?? 0) }))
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

  async remove(paths: string[]): Promise<void> {
    const { bucket } = this
    for (const group of chunk(paths, 25)) await Promise.all(group.map((p) => retry(() => bucket.file(p).delete({ ignoreNotFound: true }))))
  }

  private typed(path: string, contentType: string) {
    const file = this.bucket.file(path)
    file.metadata.contentType = contentType
    return file
  }
}

/** Tries three times within about 2 seconds. Every call here gives the same result when repeated. */
async function retry<T>(work: () => Promise<T>): Promise<T> {
  for (const delay of [300, 1200]) {
    try {
      return await work()
    } catch (error) {
      const status = Number((error as { code?: unknown }).code)
      if (status >= 400 && status < 500 && status !== 429) throw error
      await new Promise((done) => setTimeout(done, delay))
    }
  }
  return work()
}

/** Signs links with a throwaway key and never contacts Google. */
function localAuth(): GoogleAuth {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const key = { client_email: 'local@example.test', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() }
  const client = new JWT({ email: key.client_email, key: key.private_key })
  client.setCredentials({ access_token: 'local', expiry_date: Number.MAX_SAFE_INTEGER })
  const auth = new GoogleAuth({ projectId: 'local' })
  auth.jsonContent = key
  auth.cachedCredential = client
  return auth
}

const chunk = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size))
