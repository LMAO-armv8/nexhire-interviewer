import { RECORDING } from '@app/contracts'

/**
 * A copy of the recording in this browser, until the server has confirmed all of it. After a reload, a crash
 * or a long loss of connection the rest is sent from here. Some private windows do not allow it. The recording
 * then works as before, but does not survive a reload, so no function here ever fails.
 */
export interface LocalSegment {
  interviewId: string
  segment: number
  milliseconds: number
  /** False when the page was closed while it recorded. */
  ended: boolean
  cutOff: boolean
  savedAt: number
}

const KEEP_MS = RECORDING.uploadDays * 24 * 60 * 60_000
type Key = [interviewId: string, segment: number]
const partsOf = (key: Key) => IDBKeyRange.bound([...key, 0], [...key, Infinity])

let opened: Promise<IDBDatabase> | null = null
const open = () => (opened ??= new Promise<IDBDatabase>((done, fail) => {
  const request = indexedDB.open('recordings', 1)
  request.onupgradeneeded = () => {
    request.result.createObjectStore('segments', { keyPath: ['interviewId', 'segment'] })
    request.result.createObjectStore('parts')
  }
  request.onsuccess = () => done(request.result)
  request.onerror = () => fail(request.error ?? new Error('IndexedDB'))
}))

/** Undefined when it failed. */
async function use<T>(mode: IDBTransactionMode, work: (segments: IDBObjectStore, parts: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const transaction = (await open()).transaction(['segments', 'parts'], mode)
    return await new Promise<T>((done, fail) => {
      const request = work(transaction.objectStore('segments'), transaction.objectStore('parts'))
      transaction.oncomplete = () => done(request.result)
      transaction.onabort = () => fail(transaction.error ?? new Error('IndexedDB'))
    })
  } catch { return undefined }
}

/** False when the copy could not be kept. */
export const keepPart = (info: LocalSegment, part: number, data: Blob): Promise<boolean> =>
  use('readwrite', (segments, parts) => {
    parts.put(data, [info.interviewId, info.segment, part])
    return segments.put(info)
  }).then((key) => key !== undefined)

export const keepInfo = (info: LocalSegment): Promise<unknown> => use('readwrite', (segments) => segments.put(info))

export const readParts = async (interviewId: string, segment: number): Promise<Blob[]> =>
  (await use('readonly', (_, parts) => parts.getAll(partsOf([interviewId, segment])) as IDBRequest<Blob[]>)) ?? []

export const forgetSegment = (interviewId: string, segment: number): Promise<unknown> => use('readwrite', (segments, parts) => {
  segments.delete([interviewId, segment])
  return parts.delete(partsOf([interviewId, segment]))
})

/** What the server has not confirmed. Copies that it would no longer take are deleted. */
export async function unsent(): Promise<LocalSegment[]> {
  const all = (await use('readonly', (segments) => segments.getAll() as IDBRequest<LocalSegment[]>)) ?? []
  const old = all.filter((s) => Date.now() - s.savedAt > KEEP_MS)
  await Promise.all(old.map((s) => forgetSegment(s.interviewId, s.segment)))
  return all.filter((s) => !old.includes(s))
}

export async function forgetInterview(interviewId: string): Promise<void> {
  await Promise.all((await unsent()).filter((s) => s.interviewId === interviewId).map((s) => forgetSegment(interviewId, s.segment)))
}
