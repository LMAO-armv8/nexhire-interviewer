import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { playableParts, partPath, segmentFolder, videoPath } from '../../src/interviews/domain/recording.js'
import { GcsRecordingStorage } from '../../src/interviews/infrastructure/gcs-recording.storage.js'
import { env } from '../support/helpers.js'

const storage = new GcsRecordingStorage({ bucket: env.STORAGE_BUCKET!, endpoint: env.STORAGE_ENDPOINT! })
const text = (part: number) => `part ${part};`

async function upload(id: string, parts: number[]) {
  await Promise.all(parts.map(async (part) => {
    const { url, headers } = await storage.uploadLink(partPath(id, 1, part), 'video/webm')
    const res = await fetch(url, { method: 'PUT', headers, body: text(part) })
    expect(res.status).toBe(200)
  }))
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const metadata = async (path: string) => (await fetch(`${env.STORAGE_ENDPOINT}/storage/v1/b/${env.STORAGE_BUCKET}/o/${encodeURIComponent(path)}`)).json()

describe('Recording storage', () => {
  it('signs links for one file, one type and a size limit', async () => {
    const { url, headers } = await storage.uploadLink(partPath('x', 1, 1), 'video/webm')
    const q = new URL(url).searchParams
    expect(q.get('X-Goog-Expires')).toBe('600')
    expect(q.get('X-Goog-SignedHeaders')).toBe('content-type;host;x-goog-content-length-range')
    expect(headers).toEqual({ 'content-type': 'video/webm', 'x-goog-content-length-range': '0,5242880' })
    expect(new URL(await storage.readLink('x')).searchParams.get('X-Goog-Expires')).toBe('300')
  })

  it.each([1, 33, 720])('joins %i parts in order, keeps the type and the recording time', async (count) => {
    const id = randomUUID()
    await upload(id, range(count))
    const files = await storage.list(segmentFolder(id, 1))
    expect(files).toHaveLength(count)
    expect(Math.abs(Date.now() - files[0]!.savedAt.getTime())).toBeLessThan(60_000)
    const recordedAt = new Date('2026-12-01T10:00:00Z')
    await storage.join(playableParts(files, id, 1), videoPath(id, 1), { contentType: 'video/webm', recordedAt, size: files.reduce((sum, f) => sum + f.size, 0) })
    const res = await fetch(await storage.readLink(videoPath(id, 1)))
    expect(res.headers.get('content-type')).toBe('video/webm')
    expect(await res.text()).toBe(range(count).map(text).join(''))
    expect(new Date((await metadata(videoPath(id, 1))).customTime)).toEqual(recordedAt)
    // No helper files are left, and the parts are untouched.
    expect(await storage.list(segmentFolder(id, 1))).toHaveLength(count + 1)
  })

  it('refuses a joined file of the wrong size', async () => {
    const id = randomUUID()
    await upload(id, [1])
    await expect(storage.join([partPath(id, 1, 1)], videoPath(id, 1), { contentType: 'video/webm', recordedAt: new Date(), size: 1 })).rejects.toThrow('bytes')
  })

  it('stops at a missing part', async () => {
    const id = randomUUID()
    await upload(id, [1, 2, 4, 5])
    expect(playableParts(await storage.list(segmentFolder(id, 1)), id, 1)).toEqual([partPath(id, 1, 1), partPath(id, 1, 2)])
  })

  it('deletes files and ignores missing ones', async () => {
    const id = randomUUID()
    await upload(id, range(3))
    await storage.remove([partPath(id, 1, 1), partPath(id, 1, 2), partPath(id, 1, 99)])
    expect((await storage.list(segmentFolder(id, 1))).map((f) => f.path)).toEqual([partPath(id, 1, 3)])
    expect((await fetch(await storage.readLink(partPath(id, 1, 1)))).status).toBe(404)
  })
})
