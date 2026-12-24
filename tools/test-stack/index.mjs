// Runs the real Supabase Auth server, PostgreSQL and a storage server without Docker (Linux x64/arm64).
// On Windows it runs itself inside WSL, see wsl.sh.
// Same ports and mail API as `supabase start`, so tests run against either one.
// Needs PostgreSQL 15+ binaries. Local use only: keys are generated per run.
import { spawn, spawnSync } from 'node:child_process'
import { createServer, request } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { SMTPServer } from 'smtp-server'
import PostalMime from 'postal-mime'

const AUTH_VERSION = 'v2.200.0'
const STORAGE_VERSION = '1.56.1'
const STORAGE_SHA256 = {
  x64: '0f2f9f6884417acd5cc27126a9aa237ccc627372a4aa5008b399641de6db9469',
  arm64: '89a4b887a50834ce5844f47f9938a1203a89330e660b2af7851b858fa489fa96',
}
const BUCKET = 'recordings-local'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const STATE = join(ROOT, '.stack')
const CACHE = join(STATE, 'auth')
const PORTS = { gateway: 54321, db: 54322, mail: 54324, smtp: 54325, storage: 54326, auth: 54399 }
const WEB = 'http://localhost:3000'
const DATA = `/tmp/interview-platform-pg-${process.pid}`
const isRoot = process.getuid?.() === 0
const children = []
let stopping = false

function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', ...opts })
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.error?.message ?? ''}${r.stderr ?? ''}${r.stdout ?? ''}`)
  return r.stdout
}
// PostgreSQL refuses to run as root, so drop to the postgres user in that case.
const pgUser = isRoot ? { uid: Number(sh('id', ['-u', 'postgres'])), gid: Number(sh('id', ['-g', 'postgres'])) } : {}

function pgBin() {
  if (process.env.PG_BIN) return process.env.PG_BIN
  const base = '/usr/lib/postgresql'
  const v = existsSync(base) ? readdirSync(base).map(Number).filter((n) => n >= 15).sort((a, b) => b - a)[0] : undefined
  if (!v) throw new Error('PostgreSQL 15+ not found. Set PG_BIN to its bin directory.')
  return join(base, String(v), 'bin')
}

async function ensureAuth() {
  const bin = join(CACHE, AUTH_VERSION, 'auth')
  if (existsSync(bin)) return bin
  const arch = { x64: 'x86', arm64: 'arm64' }[process.arch]
  if (process.platform !== 'linux' || !arch) throw new Error('This stack needs Linux. Use `supabase start` instead.')
  mkdirSync(dirname(bin), { recursive: true })
  const tgz = join(CACHE, 'auth.tgz')
  sh('curl', ['-fsSL', '-o', tgz, `https://github.com/supabase/auth/releases/download/${AUTH_VERSION}/auth-${AUTH_VERSION}-${arch}.tar.gz`])
  sh('tar', ['xzf', tgz, '-C', dirname(bin)])
  chmodSync(bin, 0o755)
  return bin
}

// Stands in for Google Cloud Storage. It does not check signatures or expiry.
async function ensureStorage() {
  const bin = join(STATE, 'storage', STORAGE_VERSION, 'fake-gcs-server')
  if (existsSync(bin)) return bin
  mkdirSync(dirname(bin), { recursive: true })
  const tgz = join(STATE, 'storage', 'server.tgz')
  sh('curl', ['-fsSL', '-o', tgz, `https://github.com/fsouza/fake-gcs-server/releases/download/v${STORAGE_VERSION}/fake-gcs-server_${STORAGE_VERSION}_Linux_${process.arch === 'arm64' ? 'arm64' : 'amd64'}.tar.gz`])
  if (createHash('sha256').update(readFileSync(tgz)).digest('hex') !== STORAGE_SHA256[process.arch]) throw new Error('The storage server download does not match its checksum.')
  sh('tar', ['xzf', tgz, '-C', dirname(bin), 'fake-gcs-server'])
  return bin
}

async function startStorage() {
  const url = `http://127.0.0.1:${PORTS.storage}`
  const io = process.env.STACK_DEBUG ? 'inherit' : 'ignore'
  children.push(spawn(await ensureStorage(), [
    '-scheme', 'http', '-host', '127.0.0.1', '-port', String(PORTS.storage), '-backend', 'memory', '-external-url', url,
    '-public-host', `127.0.0.1:${PORTS.storage}`, '-cors-headers', 'x-goog-content-length-range',
  ], { stdio: ['ignore', io, io] }))
  await waitFor('Storage', async () => (await fetch(`${url}/storage/v1/b?project=local`)).ok)
  const made = await fetch(`${url}/storage/v1/b?project=local`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: BUCKET }) })
  if (!made.ok) throw new Error(`Could not create the storage bucket: ${await made.text()}`)
}

async function waitFor(label, fn, ms = 30000) {
  const end = Date.now() + ms
  let last
  while (Date.now() < end) {
    try { if (await fn()) return } catch (e) { last = e }
    await new Promise((r) => setTimeout(r, 150))
  }
  throw new Error(`${label} did not start: ${last?.message ?? 'timeout'}`)
}

const portFree = (port) => new Promise((done) => {
  const probe = createNetServer().once('error', () => done(false))
  probe.listen(port, '127.0.0.1', () => probe.close(() => done(true)))
})

async function sql(user, text) {
  const c = new pg.Client({ host: '127.0.0.1', port: PORTS.db, user, database: 'postgres' })
  await c.connect()
  try { return await c.query(text) } finally { await c.end() }
}

async function startPostgres(apiPassword) {
  const bin = pgBin()
  sh(join(bin, 'initdb'), ['-D', DATA, '-U', 'supabase_admin', '--auth=trust', '-E', 'UTF8', '--locale=C'], { cwd: '/tmp', ...pgUser })
  children.push(spawn(join(bin, 'postgres'), ['-D', DATA, '-p', String(PORTS.db), '-c', 'listen_addresses=127.0.0.1', '-c', 'unix_socket_directories=/tmp', '-c', 'fsync=off'], { stdio: ['ignore', 'ignore', process.env.STACK_DEBUG ? 'inherit' : 'ignore'], cwd: '/tmp', ...pgUser }))
  await waitFor('PostgreSQL', () => sql('supabase_admin', 'select 1'))
  // Mirrors a hosted project: `postgres` is not a superuser, and new public
  // tables are open to anon/authenticated until a migration revokes that.
  await sql('supabase_admin', `
    create role anon nologin noinherit;
    create role authenticated nologin noinherit;
    create role service_role nologin noinherit bypassrls;
    create role postgres login createdb createrole bypassrls;
    create role supabase_auth_admin login noinherit createrole;
    grant anon, authenticated, service_role to postgres with admin option;
    grant create on database postgres to postgres, supabase_auth_admin;
    create schema auth authorization supabase_auth_admin;
    grant usage on schema auth to postgres with grant option;
    alter role supabase_auth_admin set search_path = 'auth';
    alter schema public owner to postgres;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
    alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
    alter default privileges for role supabase_auth_admin in schema auth grant select, references on tables to postgres;
  `)
  return apiPassword
}

function startMail() {
  // SMTP sink plus the two Mailpit endpoints the tests read.
  const messages = []
  const smtp = new SMTPServer({
    authOptional: true, disabledCommands: ['STARTTLS'], allowInsecureAuth: true, onAuth: (_a, _s, cb) => cb(null, { user: 'x' }),
    onData(stream, _s, cb) {
      const chunks = []
      stream.on('data', (c) => chunks.push(c))
      stream.on('end', () => PostalMime.parse(Buffer.concat(chunks)).then((m) => {
        messages.unshift({ ID: randomUUID(), To: (m.to ?? []).map((t) => ({ Address: t.address })), Subject: m.subject, HTML: m.html ?? '', Text: m.text ?? '' })
        cb()
      }, cb))
    },
  })
  smtp.listen(PORTS.smtp, '127.0.0.1')
  createServer((req, res) => {
    const id = req.url.match(/^\/api\/v1\/message\/([\w-]+)$/)?.[1]
    const body = id ? messages.find((m) => m.ID === id) : req.url.startsWith('/api/v1/messages') ? { messages: messages.map(({ HTML, Text, ...m }) => m) } : null
    res.writeHead(body ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(body ?? {}))
  }).listen(PORTS.mail, '127.0.0.1')
}

function startGateway() {
  createServer((req, res) => {
    const tpl = req.url.match(/^\/templates\/(\w+)\.html$/)?.[1]
    if (tpl) return res.writeHead(200, { 'content-type': 'text/html' }).end(readFileSync(join(ROOT, 'supabase/templates', `${tpl}.html`)))
    if (!req.url.startsWith('/auth/v1/')) return res.writeHead(404).end()
    const up = request({ host: '127.0.0.1', port: PORTS.auth, method: req.method, path: req.url.slice('/auth/v1'.length), headers: req.headers }, (r) => {
      res.writeHead(r.statusCode, r.headers)
      r.pipe(res)
    })
    up.on('error', () => res.writeHead(502).end())
    req.pipe(up)
  }).listen(PORTS.gateway, '127.0.0.1')
}

async function startAuth(jwk) {
  const bin = await ensureAuth()
  const tpl = (n) => `http://127.0.0.1:${PORTS.gateway}/templates/${n}.html`
  const env = {
    PATH: process.env.PATH,
    GOTRUE_DB_DRIVER: 'postgres', DB_NAMESPACE: 'auth',
    DATABASE_URL: `postgres://supabase_auth_admin@127.0.0.1:${PORTS.db}/postgres?sslmode=disable`,
    GOTRUE_DB_MIGRATIONS_PATH: join(dirname(bin), 'migrations'),
    GOTRUE_API_HOST: '127.0.0.1', PORT: String(PORTS.auth),
    API_EXTERNAL_URL: `http://127.0.0.1:${PORTS.gateway}/auth/v1`,
    GOTRUE_JWT_ISSUER: `http://127.0.0.1:${PORTS.gateway}/auth/v1`,
    GOTRUE_JWT_SECRET: randomBytes(32).toString('hex'),
    GOTRUE_JWT_KEYS: JSON.stringify([jwk]),
    GOTRUE_JWT_EXP: process.env.STACK_JWT_EXP ?? '3600', GOTRUE_JWT_AUD: 'authenticated',
    GOTRUE_JWT_ADMIN_ROLES: 'service_role', GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
    GOTRUE_SITE_URL: WEB,
    GOTRUE_URI_ALLOW_LIST: ['candidate/verify-email', 'candidate/reset-password', 'admin/reset-password', 'admin/setup-password'].map((p) => `${WEB}/${p}`).join(','),
    GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true', GOTRUE_MAILER_AUTOCONFIRM: 'false', GOTRUE_PASSWORD_MIN_LENGTH: '10',
    GOTRUE_SMTP_HOST: '127.0.0.1', GOTRUE_SMTP_PORT: String(PORTS.smtp), GOTRUE_SMTP_USER: 'x', GOTRUE_SMTP_PASS: 'x',
    GOTRUE_SMTP_ADMIN_EMAIL: 'no-reply@example.test', GOTRUE_SMTP_MAX_FREQUENCY: '1s',
    GOTRUE_MAILER_TEMPLATES_CONFIRMATION: tpl('confirmation'), GOTRUE_MAILER_TEMPLATES_INVITE: tpl('invite'), GOTRUE_MAILER_TEMPLATES_RECOVERY: tpl('recovery'),
    GOTRUE_MAILER_SUBJECTS_CONFIRMATION: 'Confirm your email', GOTRUE_MAILER_SUBJECTS_INVITE: 'Set up your account', GOTRUE_MAILER_SUBJECTS_RECOVERY: 'Reset your password',
    GOTRUE_RATE_LIMIT_EMAIL_SENT: '100000', GOTRUE_RATE_LIMIT_VERIFY: '100000', GOTRUE_RATE_LIMIT_TOKEN_REFRESH: '100000', GOTRUE_RATE_LIMIT_OTP: '100000',
    GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED: 'true', GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL: '10',
    GOTRUE_LOG_LEVEL: 'warn',
  }
  const io = process.env.STACK_DEBUG ? 'inherit' : 'ignore'
  const m = spawnSync(bin, ['migrate'], { env, cwd: dirname(bin), encoding: 'utf8' })
  if (m.status !== 0) throw new Error(`auth migrations failed: ${m.stderr}${m.stdout}`)
  children.push(spawn(bin, ['serve'], { env, cwd: dirname(bin), stdio: ['ignore', io, io] }))
  await waitFor('Supabase Auth', async () => (await fetch(`http://127.0.0.1:${PORTS.auth}/health`)).ok)
}

export async function startStack() {
  mkdirSync(STATE, { recursive: true })
  // A stack that was just stopped can need a few seconds to let go of its ports.
  for (const [name, port] of Object.entries(PORTS)) await waitFor(`Port ${port} (${name}) is in use, so the stack`, () => portFree(port), 10000)
  const { privateKey } = await generateKeyPair('ES256', { extractable: true })
  const kid = randomUUID()
  const jwk = { ...(await exportJWK(privateKey)), kid, alg: 'ES256', use: 'sig', key_ops: ['sign', 'verify'] }
  const secretKey = await new SignJWT({ role: 'service_role' }).setProtectedHeader({ alg: 'ES256', kid, typ: 'JWT' })
    .setIssuedAt().setExpirationTime('1d').setIssuer('test-stack').sign(privateKey)

  const apiPassword = await startPostgres(randomBytes(16).toString('hex'))
  startMail()
  startGateway()
  await Promise.all([startAuth(jwk), startStorage()])

  const dir = join(ROOT, 'supabase/migrations')
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    try { await sql('postgres', `begin;\n${readFileSync(join(dir, f), 'utf8')}\ncommit;`) } catch (e) { throw new Error(`${f}: ${e.message}`) }
  }
  await sql('postgres', `alter role app_api login password '${apiPassword}'`)

  const env = {
    SUPABASE_URL: `http://127.0.0.1:${PORTS.gateway}`,
    SUPABASE_SECRET_KEY: secretKey,
    DATABASE_URL: `postgres://app_api:${apiPassword}@127.0.0.1:${PORTS.db}/postgres`,
    WEB_ORIGIN: WEB,
    STORAGE_BUCKET: BUCKET,
    STORAGE_ENDPOINT: `http://127.0.0.1:${PORTS.storage}`,
  }
  const testEnv = { ...env, TEST_ADMIN_DATABASE_URL: `postgres://postgres@127.0.0.1:${PORTS.db}/postgres`, TEST_MAIL_URL: `http://127.0.0.1:${PORTS.mail}`, TEST_JWT_PRIVATE_JWK: JSON.stringify(jwk) }
  writeFileSync(join(STATE, 'env'), Object.entries(testEnv).map(([k, v]) => `${k}='${v}'`).join('\n') + '\n', { mode: 0o600 })
  return testEnv
}

export function stopStack() {
  if (stopping) return
  stopping = true
  const exits = children.map((c) => (c.exitCode !== null ? null : new Promise((r) => c.once('exit', r))))
  for (const c of children.reverse()) c.kill('SIGINT')
  Promise.race([Promise.all(exits), new Promise((r) => setTimeout(r, 5000))]).then(() => {
    rmSync(DATA, { recursive: true, force: true })
    process.exit(process.exitCode ?? 0)
  })
}

function runInWsl() {
  const wsl = spawn('wsl.exe', ['--cd', ROOT, '--exec', 'bash', 'tools/test-stack/wsl.sh'], { stdio: ['pipe', 'inherit', 'inherit'] })
  wsl.on('error', (e) => { console.error(`WSL is needed on Windows: ${e.message}`); process.exitCode = 1 })
  wsl.on('exit', (code) => process.exit(code ?? 1))
}

function run() {
  process.on('SIGINT', stopStack)
  process.on('SIGTERM', stopStack)
  // WSL sends this when its window or parent goes away. PostgreSQL would ignore it and keep running.
  process.on('SIGHUP', stopStack)
  // Windows cannot send signals into WSL, but closing the input pipe gets through.
  if (process.env.STACK_STOP_ON_STDIN_END) process.stdin.on('end', stopStack).resume()
  startStack().then(
    () => console.log(`READY  Supabase ${`http://127.0.0.1:${PORTS.gateway}`}  Postgres :${PORTS.db}  Mail http://127.0.0.1:${PORTS.mail}  Storage http://127.0.0.1:${PORTS.storage}\nSettings written to .stack/env`),
    (e) => { console.error(e.message); process.exitCode = 1; stopStack() },
  )
}

if (process.platform === 'win32') runInWsl()
else run()
