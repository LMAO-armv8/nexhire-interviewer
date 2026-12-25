import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import worker from '../../infra/cloudflare/worker.js'

let env
const server = createServer(async (req, res) => {
  const body = Buffer.concat(await Array.fromAsync(req)).toString()
  if (req.url === '/') return res.writeHead(307, { location: '/candidate/login' }).end()
  res.setHeader('set-cookie', ['a=1; HttpOnly', 'b=2; HttpOnly'])
  res.writeHead(201).end(JSON.stringify({ method: req.method, url: req.url, headers: req.headers, body }))
})
before(async () => {
  await once(server.listen(0, '127.0.0.1'), 'listening')
  env = { TARGET: `http://127.0.0.1:${server.address().port}`, FORWARDER_KEY: 'key' }
})
after(() => server.close())

test('passes on the whole request and names the visitor itself', async () => {
  const reply = await worker.fetch(new Request('https://own.example/api/v1/x?a=1&b=%20', {
    method: 'POST', body: '{"n":1}',
    headers: { origin: 'https://own.example', cookie: '__Host-access=t', 'cf-connecting-ip': '192.0.2.1', 'x-visitor-address': '6.6.6.6', 'x-forwarder-key': 'invented' },
  }), env)
  assert.equal(reply.status, 201)
  assert.deepEqual(reply.headers.getSetCookie(), ['a=1; HttpOnly', 'b=2; HttpOnly'])
  const seen = await reply.json()
  assert.deepEqual([seen.method, seen.url, seen.body], ['POST', '/api/v1/x?a=1&b=%20', '{"n":1}'])
  assert.equal(seen.headers.origin, 'https://own.example')
  assert.equal(seen.headers.cookie, '__Host-access=t')
  assert.equal(seen.headers['x-visitor-address'], '192.0.2.1')
  assert.equal(seen.headers['x-forwarder-key'], 'key')
})

test('cannot be sent to another server by the path', async () => {
  const reply = await worker.fetch(new Request('https://own.example//evil.example/x'), env)
  assert.equal((await reply.json()).url, '//evil.example/x')
})

test('leaves redirects to the browser', async () => {
  const reply = await worker.fetch(new Request('https://own.example/'), env)
  assert.deepEqual([reply.status, reply.headers.get('location')], [307, '/candidate/login'])
})
