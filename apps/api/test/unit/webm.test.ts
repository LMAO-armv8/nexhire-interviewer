import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { InterviewStatus } from '@app/contracts'
import { type Recording, recordingStatus } from '../../src/interviews/domain/recording.js'
import { WebmReader, withDuration } from '../../src/interviews/domain/webm.js'

const element = (id: string, content: Buffer) => Buffer.concat([Buffer.from(id, 'hex'), Buffer.from([0x10, 0, content.length >> 8, content.length]), content])
const block = (at: number) => element('a3', Buffer.concat([Buffer.from([0x81, at >> 8, at, 0x80]), randomBytes(300)]))
const head = Buffer.concat([element('1a45dfa3', randomBytes(20)), Buffer.from('1853806701ffffffffffffff', 'hex'), element('1549a966', element('2ad7b1', Buffer.from([0x0f, 0x42, 0x40])))])
const file = Buffer.concat([head, Buffer.from('1f43b67501ffffffffffffff', 'hex'), element('e7', Buffer.from([0])), block(20), block(5000),
  Buffer.from('1f43b67501ffffffffffffff', 'hex'), element('e7', Buffer.from([0x17, 0x70])), block(0), block(1020)])
const length = (data: Buffer, piece: number) => {
  const reader = new WebmReader()
  for (let i = 0; i < data.length; i += piece) reader.push(data.subarray(i, i + piece))
  return reader.durationMs
}

describe('Reading WebM files', () => {
  it('finds the length, wherever the pieces are cut', () => {
    for (const piece of [1, 7, 313, file.length]) expect(length(file, piece)).toBe(7000)
  })
  it('refuses other files, damaged ones and a file without the start', () => {
    const hole = Buffer.concat([file.subarray(0, 200), file.subarray(260)])
    for (const data of [Buffer.from('not a video'), Buffer.alloc(0), head, hole, file.subarray(100)]) expect(length(data, 100)).toBeNull()
  })
  it('writes the length into the header once', () => {
    const better = withDuration(file, 7000)!
    expect(length(better, 50)).toBe(7000)
    expect(better.length).toBe(file.length + 11 + 4)
    expect(withDuration(better, 7000)).toBeNull()
    expect(withDuration(Buffer.from('not a video'), 7000)).toBeNull()
  })
})

describe('Status of a recording', () => {
  const now = new Date('2027-01-01T12:00:00Z')
  const minutesAgo = (n: number) => new Date(now.getTime() - n * 60_000)
  const whole: Recording = { id: 'r', interviewId: 'i', segment: 1, contentType: 'video/webm', startedAt: minutesAgo(90), expiresAt: minutesAgo(-1), expectedParts: 3, joinedParts: 3, closed: true, cutOff: false, capturedMs: 100_000, durationMs: 99_000 }
  const open = { ...whole, joinedParts: null, durationMs: null, closed: false }
  it.each<[string, Partial<Recording>[], InterviewStatus, number, string]>([
    ['nothing recorded', [], 'PENDING', 0, 'NOT_STARTED'],
    ['interview goes on', [open], 'IN_PROGRESS', 0, 'RECORDING'],
    ['browser is sending', [whole, open], 'COMPLETED', 59, 'UPLOADING'],
    ['browser has gone', [whole, open], 'COMPLETED', 61, 'INCOMPLETE'],
    ['nothing arrived', [{ ...open, joinedParts: 0 }], 'COMPLETED', 61, 'FAILED'],
    ['all there', [whole, whole], 'COMPLETED', 1, 'READY'],
    ['a little shorter', [{ ...whole, durationMs: 95_000 }], 'COMPLETED', 1, 'READY'],
    ['too short', [{ ...whole, durationMs: 94_999 }], 'COMPLETED', 1, 'INCOMPLETE'],
    ['damaged', [{ ...whole, durationMs: null }], 'COMPLETED', 1, 'INCOMPLETE'],
    ['camera was lost', [{ ...whole, cutOff: true }], 'COMPLETED', 1, 'INCOMPLETE'],
    ['MP4 is not measured', [{ ...whole, contentType: 'video/mp4', durationMs: null }], 'COMPLETED', 1, 'READY'],
    ['from before the check', [{ ...whole, capturedMs: null, durationMs: null }], 'COMPLETED', 9999, 'READY'],
    ['90 days over', [{ ...whole, expiresAt: now }], 'COMPLETED', 1, 'DELETED'],
    ['withdrawn', [whole], 'WITHDRAWN', 1, 'DELETED'],
  ])('%s', (_, recordings, status, minutes, expected) => {
    expect(recordingStatus(recordings as Recording[], status, status === 'COMPLETED' ? minutesAgo(minutes) : null, now)).toBe(expected)
  })
})
