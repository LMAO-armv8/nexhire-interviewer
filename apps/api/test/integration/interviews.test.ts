import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CURRENT_CONSENT } from '@app/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, Client, env, newCandidate } from '../support/helpers.js'
import { newInterview, newOrganization, newRecruiter, otherApi, setUpStaff, stored as files, through } from '../support/interviews.js'

type Signed = Awaited<ReturnType<typeof newCandidate>>
const root = resolve(import.meta.dirname, '../../../..')
const version = CURRENT_CONSENT.version
let asha: Signed, other: Signed, recA: Signed, recB: Signed, boss: Signed
let orgA: string, orgB: string

const consented = async () => {
  const id = await newInterview(asha.id, orgA)
  expect((await asha.client.post(`/interviews/${id}/consent`, { version })).status).toBe(200)
  return id
}
const start = async (id: string, client = asha.client) => client.post(`/interviews/${id}/recording/segments`, { contentType: 'video/webm' })
const link = (id: string, segment: number, part: number, client = asha.client) => client.post(`/interviews/${id}/recording/segments/${segment}/parts/${part}`)
async function upload(id: string, segment: number, parts: number[]) {
  for (const part of parts) {
    const r = await link(id, segment, part)
    expect(r.status).toBe(200)
    expect((await fetch(r.body.url, { method: 'PUT', headers: r.body.headers, body: `${segment}.${part};` })).status).toBe(200)
  }
}
const end = (id: string, segment: number, sizes: number[], more = {}, client = asha.client) =>
  client.post(`/interviews/${id}/recording/segments/${segment}/end`, { sizes, milliseconds: 0, cutOff: false, ...more })
const status = async (id: string, client = recA.client) => (await client.get(`/interviews/${id}/recording`)).body.status
const finish = (id: string, segment: number, parts: number | null) => asha.client.post(`/interviews/${id}/recording/finish`, { segment, parts })
const open = (id: string, client = recA.client) => client.post(`/interviews/${id}/recording/open`)
const text = async (url: string) => (await fetch(url)).text()
const stored = (id: string) => files(`recordings/${id}/`)
const opened = async (id: string) => (await admin.query(`select actor_user_id, ip, created_at from public.audit_logs where action = 'interview.recording_opened' and metadata ->> 'interviewId' = $1`, [id])).rows

beforeAll(async () => {
  boss = await setUpStaff()
  orgA = await newOrganization(boss, 'Acme')
  orgB = await newOrganization(boss, 'Globex')
  ;[recA, recB, asha, other] = await Promise.all([newRecruiter(boss, orgA), newRecruiter(boss, orgB), newCandidate(), newCandidate()])
})
afterAll(() => admin.end())

describe('Consent', () => {
  it('shows the current text, then stores version, user and time', async () => {
    const id = await newInterview(asha.id, orgA)
    const before = (await asha.client.get(`/interviews/${id}`)).body
    expect(before).toMatchObject({ status: 'PENDING', organizationName: expect.stringContaining('Acme'), consent: null, consentText: { version } })
    const given = await asha.client.post(`/interviews/${id}/consent`, { version })
    expect(given.body).toMatchObject({ status: 'PENDING', consent: { version }, consentText: null })
    const { rows } = await admin.query('select * from public.interview_consents where interview_id = $1', [id])
    expect(rows).toEqual([{ interview_id: id, user_id: asha.id, text_version: version, given_at: expect.any(Date) }])
    // Agreeing twice changes nothing.
    expect((await asha.client.post(`/interviews/${id}/consent`, { version })).body.consent).toEqual(given.body.consent)
  })
  it('refuses an outdated version', async () => {
    const id = await newInterview(asha.id, orgA)
    const r = await asha.client.post(`/interviews/${id}/consent`, { version: '2020-01-01' })
    expect([r.status, r.body.error.code]).toEqual([409, 'CONSENT_OUTDATED'])
    expect((await asha.client.get(`/interviews/${id}`)).body.consent).toBeNull()
  })
  it('without consent nothing can be recorded', async () => {
    const id = await newInterview(asha.id, orgA)
    const r = await start(id)
    expect([r.status, r.body.error.code]).toEqual([409, 'CONSENT_REQUIRED'])
    expect((await link(id, 1, 1)).status).toBe(409)
    expect((await admin.query('select 1 from public.interview_recordings where interview_id = $1', [id])).rowCount).toBe(0)
    expect(await stored(id)).toEqual([])
  })
  it('recruiters of the organization can read the status but not give or withdraw consent', async () => {
    const id = await consented()
    expect((await recA.client.get(`/interviews/${id}`)).body).toMatchObject({ status: 'PENDING', consent: { version } })
    for (const path of ['consent', 'withdrawal']) expect((await recA.client.post(`/interviews/${id}/${path}`, { version })).status).toBe(403)
  })
  it('answers other people as if the interview did not exist', async () => {
    const id = await consented()
    const missing = await asha.client.get(`/interviews/${randomUUID()}`)
    expect(missing.status).toBe(404)
    for (const r of [
      await other.client.get(`/interviews/${id}`), await recB.client.get(`/interviews/${id}`), await asha.client.get('/interviews/nonsense'),
      await other.client.post(`/interviews/${id}/consent`, { version }), await other.client.post(`/interviews/${id}/withdrawal`),
      await start(id, other.client), await link(id, 1, 1, other.client), await other.client.post(`/interviews/${id}/recording/finish`, { segment: 1, parts: 1 }),
    ]) expect([r.status, r.body]).toEqual([404, missing.body])
    expect((await boss.client.get(`/interviews/${id}`)).status).toBe(403)
    expect((await new Client().get(`/interviews/${id}`)).status).toBe(401)
  })
})

describe('Withdrawing consent', () => {
  it('deletes the files, blocks new ones and closes the interview', async () => {
    const id = await consented()
    await start(id)
    await upload(id, 1, [1, 2])
    await finish(id, 1, 2)
    expect((await open(id)).body[0].state).toBe('READY')
    const r = await asha.client.post(`/interviews/${id}/withdrawal`)
    expect([r.status, r.body.status, r.body.deletionPending]).toEqual([200, 'WITHDRAWN', false])
    expect(r.body.withdrawnAt).toEqual(expect.any(String))
    expect(await stored(id)).toEqual([])
    expect((await open(id)).body).toMatchObject([{ state: 'DELETED', url: null }])
    for (const refused of [await start(id), await link(id, 1, 3), await finish(id, 1, 2), await asha.client.post(`/interviews/${id}/consent`, { version })]) {
      expect([refused.status, refused.body.error.code]).toEqual([409, 'INTERVIEW_CLOSED'])
    }
  })
  it('needs a consent to withdraw', async () => {
    const r = await asha.client.post(`/interviews/${await newInterview(asha.id, orgA)}/withdrawal`)
    expect([r.status, r.body.error.code]).toEqual([409, 'CONSENT_REQUIRED'])
  })
  it('blocks access at once when storage is down, and deletes on the next request', async () => {
    const id = await consented()
    await start(id)
    await upload(id, 1, [1])
    await otherApi(4101, { STORAGE_ENDPOINT: 'http://127.0.0.1:9' }, async (base) => {
      const r = await through(asha.client, base).post(`/interviews/${id}/withdrawal`)
      expect([r.status, r.body.status, r.body.deletionPending]).toEqual([200, 'WITHDRAWN', true])
    })
    expect(await stored(id)).toHaveLength(1)
    expect((await link(id, 1, 2)).status).toBe(409)
    expect((await asha.client.get(`/interviews/${id}`)).body.deletionPending).toBe(false)
    expect(await stored(id)).toEqual([])
  })
  it('also deletes a file that arrives late through an earlier link', async () => {
    const id = await consented()
    await start(id)
    const late = (await link(id, 1, 1)).body
    await asha.client.post(`/interviews/${id}/withdrawal`)
    expect((await fetch(late.url, { method: 'PUT', headers: late.headers, body: 'late' })).status).toBe(200)
    await asha.client.get(`/interviews/${id}`)
    expect(await stored(id)).toEqual([])
  })
})

describe('Uploading', () => {
  it('accepts only the listed video types', async () => {
    expect((await asha.client.post(`/interviews/${await consented()}/recording/segments`, { contentType: 'text/html' })).status).toBe(400)
  })
  it('refuses parts beyond the limit and unknown segments', async () => {
    const id = await consented()
    expect((await start(id)).body).toEqual({ segment: 1 })
    expect((await link(id, 1, 720)).status).toBe(200)
    for (const [segment, part] of [[1, 721], [1, 0], [11, 1]] as const) expect((await link(id, segment, part)).status).toBe(400)
    expect((await link(id, 2, 1)).status).toBe(404)
  })
  it('allows ten segments', async () => {
    const id = await consented()
    for (let n = 1; n <= 10; n++) expect((await start(id)).body).toEqual({ segment: n })
    const next = await start(id)
    expect([next.status, next.body.error.code]).toEqual([409, 'SEGMENT_LIMIT'])
  })
  it('starts nothing new after the interview, and finishing twice is harmless', async () => {
    const id = await consented()
    await start(id)
    await upload(id, 1, [1])
    expect((await finish(id, 1, 1)).status).toBe(204)
    expect((await finish(id, 1, 1)).status).toBe(204)
    const r = await start(id)
    expect([r.status, r.body.error.code]).toEqual([409, 'INTERVIEW_CLOSED'])
    // What is missing can still arrive, for 2 days.
    expect((await link(id, 1, 2)).status).toBe(200)
    await admin.query(`update public.interviews set completed_at = completed_at - interval '2 days' where id = $1`, [id])
    for (const late of [await link(id, 1, 2), await end(id, 1, [4])]) expect([late.status, late.body.error.code]).toEqual([409, 'INTERVIEW_CLOSED'])
  })
  it('explains when storage is not set up', async () => {
    const id = await consented()
    await start(id)
    await otherApi(4102, { STORAGE_BUCKET: '' }, async (base) => {
      const r = await link(id, 1, 1, through(asha.client, base))
      expect([r.status, r.body.error.code]).toEqual([503, 'STORAGE_NOT_CONFIGURED'])
    })
  })
})

describe('A complete recording', () => {
  /** A small but real file: 12 seconds of blocks in 3 clusters, cut into parts at any byte. */
  const webm = () => {
    const element = (id: string, content: Buffer) => Buffer.concat([Buffer.from(id, 'hex'), Buffer.from([0x10 | (content.length >> 24), content.length >> 16, content.length >> 8, content.length]), content])
    const cluster = (at: number) => Buffer.concat([Buffer.from('1f43b67501ffffffffffffff', 'hex'), element('e7', Buffer.from([at >> 8, at])),
      ...Array.from({ length: 41 }, (_, i) => element('a3', Buffer.concat([Buffer.from([0x81, (i * 100) >> 8, i * 100, 0x80]), randomBytes(200)])))])
    return Buffer.concat([element('1a45dfa3', element('4282', Buffer.from('webm'))), Buffer.from('1853806701ffffffffffffff', 'hex'),
      element('1549a966', element('2ad7b1', Buffer.from([0x0f, 0x42, 0x40]))), element('1654ae6b', randomBytes(50)), cluster(0), cluster(4000), cluster(8000)])
  }
  const send = async (id: string, part: number, data: Buffer) => {
    const { url, headers } = (await link(id, 1, part)).body
    expect((await fetch(url, { method: 'PUT', headers, body: new Uint8Array(data) })).status).toBe(200)
  }
  const pieces = (file: Buffer) => [file.subarray(0, 9000), file.subarray(9000, 17_001), file.subarray(17_001)]

  it('takes parts after the interview, says which are missing, and checks the joined file', async () => {
    const id = await consented()
    expect(await status(id)).toBe('NOT_STARTED')
    await start(id)
    const file = webm()
    const parts = pieces(file)
    const sizes = parts.map((p) => p.length)
    await send(id, 1, parts[0]!)
    expect(await status(id)).toBe('RECORDING')
    await finish(id, 1, 3)
    expect(await status(id)).toBe('UPLOADING')
    // A damaged upload has the wrong size, so it counts as missing.
    await send(id, 3, parts[2]!.subarray(1))
    expect((await end(id, 1, sizes, { milliseconds: 12_000 })).body).toEqual({ saved: false, missing: [2, 3] })
    // A recruiter who looks now gets the start, and that does not close it.
    expect((await open(id)).body).toMatchObject([{ state: 'READY', complete: false, moreMayCome: true }])
    await send(id, 2, parts[1]!)
    await send(id, 3, parts[2]!)
    const both = await Promise.all([end(id, 1, sizes, { milliseconds: 12_000 }), end(id, 1, sizes, { milliseconds: 12_000 })])
    expect(both.map((r) => r.status)).toEqual([200, 200])
    expect((await end(id, 1, sizes, { milliseconds: 12_000 })).body).toEqual({ saved: true, missing: [] })
    expect(await status(id)).toBe('READY')
    const [segment] = (await open(id)).body
    expect(segment).toMatchObject({ state: 'READY', complete: true, moreMayCome: false })
    const video = Buffer.from(await (await fetch(segment.url)).arrayBuffer())
    // Everything after the header is untouched, and the header now has the length.
    expect(video.subarray(-(file.length - 200)).equals(file.subarray(-(file.length - 200)))).toBe(true)
    expect(video.readDoubleBE(video.indexOf(Buffer.from('448988', 'hex')) + 3)).toBe(12_000)
    const { rows: [row] } = await admin.query('select size_bytes, duration_ms, captured_ms, closed_at from public.interview_recordings where interview_id = $1', [id])
    expect(row).toEqual({ size_bytes: String(video.length), duration_ms: 12_000, captured_ms: 12_000, closed_at: expect.any(Date) })
    expect(await stored(id)).toEqual([`recordings/${id}/1/video`])
  })
  it.each([['too short', 60_000, webm()], ['damaged', 12_000, Buffer.concat([webm().subarray(0, 9000), randomBytes(16_000)])]])('says so when the file is %s', async (_, milliseconds, file) => {
    const id = await consented()
    await start(id)
    const parts = pieces(file)
    for (const [i, part] of parts.entries()) await send(id, i + 1, part)
    expect((await end(id, 1, parts.map((p) => p.length), { milliseconds })).body.saved).toBe(true)
    await finish(id, 1, 3)
    expect(await status(id)).toBe('INCOMPLETE')
    expect((await open(id)).body).toMatchObject([{ state: 'READY', complete: false, moreMayCome: false }])
  })
  it('has failed when nothing arrived within an hour', async () => {
    const id = await consented()
    await start(id)
    await finish(id, 1, 3)
    await admin.query(`update public.interviews set completed_at = completed_at - interval '61 minutes' where id = $1`, [id])
    expect(await status(id)).toBe('FAILED')
  })
  it('counts a part that the closed page did not remember', async () => {
    const id = await consented()
    await start(id)
    await upload(id, 1, [1, 2, 3])
    expect((await end(id, 1, [4, 4], { cutOff: true })).body).toEqual({ saved: true, missing: [] })
    const [segment] = (await open(id)).body
    expect([await text(segment.url), segment.complete]).toEqual(['1.1;1.2;1.3;', false])
  })
  it('is ended only by its candidate, and its status is only for recruiters of the organization', async () => {
    const id = await consented()
    await start(id)
    expect((await end(id, 1, [], {}, other.client)).status).toBe(404)
    expect((await end(id, 1, [], {}, recA.client)).status).toBe(403)
    expect((await end(id, 2, [])).status).toBe(404)
    const read = (c: Client) => c.get(`/interviews/${id}/recording`)
    expect((await read(recB.client)).status).toBe(404)
    for (const c of [asha.client, other.client]) expect((await read(c)).status).toBe(403)
    expect((await read(new Client())).status).toBe(401)
    expect(await opened(id)).toEqual([])
  })
})

describe('Opening a recording', () => {
  it('gives every segment in order, and logs the opening first', async () => {
    const id = await consented()
    await start(id)
    await upload(id, 1, [1, 2])
    await start(id)
    await upload(id, 2, [1])
    await finish(id, 2, 1)
    const { body } = await open(id)
    // Segment 1 ended with a reload, so its end may be missing.
    expect(body).toMatchObject([{ segment: 1, state: 'READY', complete: false }, { segment: 2, state: 'READY', complete: true }])
    expect([await text(body[0].url), await text(body[1].url)]).toEqual(['1.1;1.2;', '2.1;'])
    expect(new URL(body[0].url).searchParams.get('X-Goog-Expires')).toBe('300')
    expect(await opened(id)).toEqual([{ actor_user_id: recA.id, ip: recA.client.ip, created_at: expect.any(Date) }])
  })
  it('is refused for everyone else, with no link and no log entry', async () => {
    const id = await consented()
    await start(id)
    await upload(id, 1, [1])
    await finish(id, 1, 1)
    expect((await open(id, recB.client)).status).toBe(404)
    for (const c of [asha.client, other.client, boss.client]) expect((await open(id, c)).status).toBe(403)
    expect((await open(id, new Client())).status).toBe(401)
    expect(await opened(id)).toEqual([])
  })
  it('waits while parts still arrive, then joins what is there', async () => {
    const id = await consented()
    await start(id)
    await upload(id, 1, [1, 2, 4])
    expect((await open(id)).body).toMatchObject([{ state: 'PROCESSING', url: null }])
    expect(await opened(id)).toEqual([])
    await new Promise((r) => setTimeout(r, 1000 * (Number(env.RECORDING_QUIET_SECONDS) + 1)))
    // Two recruiters at the same moment must not break the join.
    const both = await Promise.all([open(id), open(id)])
    expect(both.map((r) => r.status)).toEqual([200, 200])
    const { body } = await open(id)
    expect(body).toMatchObject([{ state: 'READY', complete: false }])
    expect(await text(body[0].url)).toBe('1.1;1.2;')
    // Opening it does not stop the candidate. The missing part arrives, and the next opening has everything.
    await upload(id, 1, [3])
    const [all] = (await open(id)).body
    expect([await text(all.url), all.complete, all.moreMayCome]).toEqual(['1.1;1.2;1.3;1.4;', false, true])
    expect((await end(id, 1, [4, 4, 4, 4])).body).toEqual({ saved: true, missing: [] })
    expect(await stored(id)).toEqual([`recordings/${id}/1/video`])
    expect((await link(id, 1, 5)).body.error.code).toBe('SEGMENT_CLOSED')
    expect((await start(id)).body).toEqual({ segment: 2 })
  })
  it('marks a missing part, an early stop and an empty segment', async () => {
    const results = []
    for (const [parts, reported] of [[[1, 3], 3], [[1], null], [[], 0]] as const) {
      const id = await consented()
      await start(id)
      await upload(id, 1, [...parts])
      await finish(id, 1, reported)
      const [s] = (await open(id)).body
      results.push([s.state, s.complete])
    }
    expect(results).toEqual([['READY', false], ['READY', false], ['EMPTY', true]])
  })
  it('gives no link on day 91', async () => {
    const id = await consented()
    await start(id)
    await upload(id, 1, [1])
    await finish(id, 1, 1)
    const { rows: [span] } = await admin.query(`select expires_at - started_at = interval '90 days' as ok from public.interview_recordings where interview_id = $1`, [id])
    expect(span.ok).toBe(true)
    await admin.query(`update public.interview_recordings set started_at = started_at - interval '91 days', expires_at = expires_at - interval '91 days' where interview_id = $1`, [id])
    expect((await open(id)).body).toMatchObject([{ state: 'DELETED', url: null }])
    expect(await opened(id)).toEqual([])
  })
  it('gives no link when the opening cannot be logged', async () => {
    const id = await consented()
    await start(id)
    await upload(id, 1, [1])
    await finish(id, 1, 1)
    await admin.query(`alter table public.audit_logs add constraint block_test check (action <> 'interview.recording_opened') not valid`)
    try {
      const r = await open(id)
      expect([r.status, r.body.error.code]).toEqual([500, 'INTERNAL_ERROR'])
    } finally { await admin.query('alter table public.audit_logs drop constraint block_test') }
  })
  it('no signed link reaches the server log', () => {
    expect(readFileSync(resolve(root, '.stack/api.log'), 'utf8')).not.toContain('X-Goog-Signature')
  })
})
