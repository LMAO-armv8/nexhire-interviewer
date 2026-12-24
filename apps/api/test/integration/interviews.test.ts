import { type ChildProcess, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CURRENT_CONSENT } from '@app/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, Client, env, newCandidate } from '../support/helpers.js'
import { newInterview, newOrganization, newRecruiter, setUpStaff } from '../support/interviews.js'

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
const finish = (id: string, segment: number, parts: number | null) => asha.client.post(`/interviews/${id}/recording/finish`, { segment, parts })
const open = (id: string, client = recA.client) => client.post(`/interviews/${id}/recording/open`)
const text = async (url: string) => (await fetch(url)).text()
const stored = async (id: string) => ((await (await fetch(`${env.STORAGE_ENDPOINT}/storage/v1/b/${env.STORAGE_BUCKET}/o?prefix=recordings/${id}/`)).json()).items ?? []).map((o: { name: string }) => o.name)
const opened = async (id: string) => (await admin.query(`select actor_user_id, ip, created_at from public.audit_logs where action = 'interview.recording_opened' and metadata ->> 'interviewId' = $1`, [id])).rows

/** A second API process on the same database, with other settings. */
async function otherApi<T>(port: number, settings: Record<string, string>, work: (base: string) => Promise<T>): Promise<T> {
  const api: ChildProcess = spawn('node', [resolve(root, 'apps/api/dist/main.js')], {
    env: { NODE_ENV: 'test', PATH: process.env.PATH, ...env, PORT: String(port), ...settings }, stdio: 'ignore',
  })
  try {
    const base = `http://127.0.0.1:${port}/api/v1`
    for (let i = 0; !(await fetch(`${base}/auth/none`).then(() => true, () => false)); i++) {
      if (i > 100) throw new Error('The second API did not start')
      await new Promise((r) => setTimeout(r, 100))
    }
    return await work(base)
  } finally { api.kill() }
}
const through = (client: Client, base: string) => {
  const c = new Client(base)
  for (const [k, v] of client.cookies) c.cookies.set(k, v)
  return c
}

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
    expect((await link(id, 1, 150)).status).toBe(200)
    for (const [segment, part] of [[1, 151], [1, 0], [6, 1]] as const) expect((await link(id, segment, part)).status).toBe(400)
    expect((await link(id, 2, 1)).status).toBe(404)
  })
  it('allows five segments', async () => {
    const id = await consented()
    for (let n = 1; n <= 5; n++) expect((await start(id)).body).toEqual({ segment: n })
    const sixth = await start(id)
    expect([sixth.status, sixth.body.error.code]).toEqual([409, 'SEGMENT_LIMIT'])
  })
  it('closes with the interview, and finishing twice is harmless', async () => {
    const id = await consented()
    await start(id)
    await upload(id, 1, [1])
    expect((await finish(id, 1, 1)).status).toBe(204)
    expect((await finish(id, 1, 1)).status).toBe(204)
    for (const r of [await link(id, 1, 2), await start(id)]) expect([r.status, r.body.error.code]).toEqual([409, 'INTERVIEW_CLOSED'])
    expect(await stored(id)).toEqual([`recordings/${id}/1/video`])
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
    expect(await stored(id)).toEqual([`recordings/${id}/1/video`])
    expect((await link(id, 1, 3)).body.error.code).toBe('SEGMENT_CLOSED')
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
