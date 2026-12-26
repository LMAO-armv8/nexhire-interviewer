import { generateKeyPairSync } from 'node:crypto'
import type { UploadLink } from '@app/contracts'
import { type Bucket, Storage } from '@google-cloud/storage'
import { GoogleAuth, JWT } from 'google-auth-library'
import { AppError } from '../common/errors.js'
import { READ_LINK_MS, type StoredFile, UPLOAD_LINK_MS } from './files.js'

/**
 * What recordings and resumes share. On Google Cloud the service account comes
 * from the environment, without a key file.
 */
export class GcsStorage {
  private readonly configured: Bucket | null

  /** `endpoint` is only for the local storage server. */
  constructor({ bucket, endpoint }: { bucket?: string; endpoint?: string }) {
    const local = endpoint === undefined ? {} : { apiEndpoint: endpoint, projectId: 'local', authClient: localAuth() }
    // The client's own retries can take minutes when storage is down, see `retry`.
    this.configured = bucket === undefined ? null : new Storage({ ...local, timeout: 10_000, retryOptions: { autoRetry: false } }).bucket(bucket)
  }

  protected get bucket(): Bucket {
    if (!this.configured) throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'File storage is not set up on this server.')
    return this.configured
  }

  protected async signUpload(path: string, contentType: string, maxBytes: number): Promise<UploadLink> {
    // Storage refuses the upload when a signed header differs, so the size limit holds.
    const size = { 'x-goog-content-length-range': `0,${maxBytes}` }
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
    return files.map((f) => ({ path: f.name, savedAt: new Date(f.metadata.timeCreated ?? 0), size: Number(f.metadata.size ?? 0) }))
  }

  /** Files that do not exist are skipped. */
  async remove(paths: string[]): Promise<void> {
    const { bucket } = this
    for (const group of chunk(paths, 25)) await Promise.all(group.map((p) => retry(() => bucket.file(p).delete({ ignoreNotFound: true }))))
  }

  async removeFolder(folder: string): Promise<void> {
    await this.remove((await this.list(folder)).map((f) => f.path))
  }
}

export const isNotFound = (error: unknown): boolean => Number((error as { code?: unknown }).code) === 404

/** Tries three times within about 2 seconds. Every call here gives the same result when repeated. */
export async function retry<T>(work: () => Promise<T>): Promise<T> {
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

export const chunk = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size))
