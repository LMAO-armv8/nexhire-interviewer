import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { visitorAddress } from '../../src/security/visitor-address.js'

const KEY = 'key-of-the-forwarder'

describe('visitorAddress', () => {
  const start = (key?: string) => {
    const app = express().set('trust proxy', 1).use(visitorAddress(key)).get('/', (req, res) => { res.send(req.ip) })
    const server = app.listen(0, '127.0.0.1')
    const ask = async (headers: Record<string, string>) =>
      (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, { headers: { 'x-forwarded-for': '203.0.113.9, 198.51.100.7', ...headers } })).text()
    return { server, ask }
  }
  const [withKey, without] = [start(KEY), start()]
  beforeAll(async () => { for (const { server } of [withKey, without]) if (!server.listening) await once(server, 'listening') })
  afterAll(() => { withKey.server.close(); without.server.close() })

  it('takes the visitor from the forwarder', async () => {
    expect(await withKey.ask({ 'x-forwarder-key': KEY, 'x-visitor-address': '192.0.2.1' })).toBe('192.0.2.1')
    expect(await withKey.ask({ 'x-forwarder-key': KEY, 'x-visitor-address': '2001:db8::1' })).toBe('2001:db8::1')
  })
  it.each<Record<string, string>[]>([
    [{ 'x-visitor-address': '192.0.2.1' }],
    [{ 'x-forwarder-key': 'wrong', 'x-visitor-address': '192.0.2.1' }],
    [{ 'x-forwarder-key': KEY, 'x-visitor-address': 'nobody' }],
    [{ 'x-forwarder-key': KEY }],
  ])('keeps the address that Google saw for %o', async (headers) => {
    expect(await withKey.ask(headers)).toBe('198.51.100.7')
  })
  it('ignores the headers when no key is set', async () => {
    expect(await without.ask({ 'x-forwarder-key': '', 'x-visitor-address': '192.0.2.1' })).toBe('198.51.100.7')
  })
})
