import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer, type RequestListener } from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { EngineClient, prepareAnswer, prepareRequest, type PrepareRequest, scoreAnswer, scoreRequest } from '../src/index.js'

interface Schema { type?: string; properties?: Record<string, Schema>; required?: string[]; items?: Schema; enum?: string[] }
const engineSchema = (name: string) =>
  JSON.parse(readFileSync(resolve(import.meta.dirname, `../../../engine/packages/shared/schema/${name}.json`), 'utf8')) as Schema

/** Every field of `ours` exists in `theirs` with the same type. */
function expectKnown(ours: Schema, theirs: Schema | undefined, path: string): void {
  expect(theirs?.type, path).toBe(ours.type)
  if (ours.items) expectKnown(ours.items, theirs?.items, `${path}[]`)
  for (const [name, field] of Object.entries(ours.properties ?? {})) expectKnown(field, theirs?.properties?.[name], `${path}.${name}`)
}

describe('The engine\'s own schemas', () => {
  it.each([['PrepRequest', prepareRequest], ['ScoreRequest', scoreRequest]])('%s accepts what we send', (name, ours) => {
    const sent = z.toJSONSchema(ours) as Schema
    expectKnown(sent, engineSchema(name), name)
    expect(sent.required).toEqual(expect.arrayContaining(engineSchema(name).required ?? []))
  })
  it.each([['PrepResponse', prepareAnswer], ['ScoreResponse', scoreAnswer]])('%s has what we read', (name, ours) => {
    const read = z.toJSONSchema(ours) as Schema
    expectKnown(read, engineSchema(name), name)
    expect(engineSchema(name).required).toEqual(expect.arrayContaining(read.required ?? []))
  })
  it('knows every status', () => {
    expect(prepareAnswer.shape.status.options).toEqual(engineSchema('PrepResponse').properties?.status?.enum)
  })
})

const id = randomUUID()
const request: PrepareRequest = {
  session_id: id, cv_url: 'https://storage.example/cv', candidate_name: 'Asha Rao', company: 'Acme', job_title: 'Backend engineer',
  jd_text: 'Build our services.', language_mode: { primary: 'en', mixed: true }, skills: ['SQL'], questions_per_skill: 4,
}
const servers: { close: () => void }[] = []
afterEach(() => { for (const s of servers.splice(0)) s.close() })

async function client(answer: RequestListener, limitMs?: number): Promise<EngineClient> {
  const server = createServer(answer)
  servers.push({ close: () => { server.closeAllConnections(); server.close() } })
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done) })
  return new EngineClient({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, secret: 'internal', limitMs })
}
const json = (status: number, body: unknown): RequestListener => (_req, res) => { res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body)) }

describe('Answers', () => {
  it('sends the secret and returns the status', async () => {
    const seen: unknown[] = []
    const engine = await client((req, res) => { seen.push(req.method, req.url, req.headers['x-internal-secret']); json(200, { session_id: id, status: 'ready' })(req, res) })
    expect(await engine.prepare(request)).toBe('ready')
    expect(seen).toEqual(['POST', '/api/prep', 'internal'])
  })
  it.each([
    ['a session that may not be stored', json(409, { detail: 'x' }), 'REFUSED'],
    ['a wrong secret', json(401, { detail: 'x' }), 'FAILED'],
    ['an unknown status', json(200, { session_id: id, status: 'maybe' }), 'FAILED'],
    ['a page instead of data', ((_req, res) => res.end('<html>')), 'FAILED'],
    ['no answer in time', (() => undefined), 'FAILED'],
  ])('turns %s into one kind of error', async (_, answer, code) => {
    await expect((await client(answer, 300)).prepare(request)).rejects.toMatchObject({ code })
  })
  it('reports an engine that is not there, and names no personal data', async () => {
    const engine = new EngineClient({ url: 'http://127.0.0.1:9', secret: 'internal' })
    await expect(engine.score(id)).rejects.toMatchObject({ code: 'FAILED' })
    await expect(engine.prepare({ ...request, session_id: 'Asha Rao' })).rejects.toThrow(/^\/api\/prep failed with \w+$/)
  })
})
