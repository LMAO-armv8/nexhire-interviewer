// Runs everything on this computer for an interview by hand, with real Groq, Soniox and LiveKit
// accounts. The keys come from .env.interview in the root folder, which git ignores.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseEnv } from 'node:util'
import { RoomServiceClient } from 'livekit-server-sdk'

const ROOT = resolve(import.meta.dirname, '../..')
const KEYS = join(ROOT, '.env.interview')
const LOGS = join(ROOT, '.stack/logs')
const NAMES = ['GROQ_API_KEY', 'SONIOX_API_KEY', 'LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET']
const WINDOWS = process.platform === 'win32'
const read = (path) => parseEnv(readFileSync(path, 'utf8'))
const children = []
let stopping = false

function stop(message) {
  if (stopping) return
  stopping = true
  if (message) console.error(message)
  // Windows does not stop the programs that a stopped program has started.
  for (const { pid } of children) {
    if (WINDOWS) spawnSync('taskkill', ['/pid', String(pid), '/t', '/f'], { stdio: 'ignore' })
    else try { process.kill(-pid) } catch { /* It has already ended. */ }
  }
  process.exit(message ? 1 : 0)
}

/** Starts a program that runs until the end. Its output goes to a file. */
function start(name, command, args, cwd, env) {
  const path = join(LOGS, `${name}.log`)
  const log = openSync(path, 'w')
  const child = spawn(command, args, { cwd: join(ROOT, cwd), env: { ...process.env, ...env }, stdio: ['pipe', log, log], detached: !WINDOWS })
  children.push(child)
  child.on('error', (e) => stop(`${name} did not start: ${e.message}`))
  child.on('exit', () => stop(`${name} has stopped. The reason is at the end of ${path}`))
  return () => readFileSync(path, 'utf8')
}

async function until(what, ready, seconds = 120) {
  for (let i = 0; i < seconds * 2; i++) {
    if (await Promise.resolve().then(ready).catch(() => false)) return console.log(`  ${what} is ready`)
    await new Promise((r) => setTimeout(r, 500))
  }
  stop(`${what} did not start in time. See ${LOGS}`)
}

/** One small request to each account, so that a wrong key is found now and not in the interview. */
async function checkAccounts(keys, engine) {
  const groq = async (path, body) => {
    const response = await fetch(`${engine.OLLAMA_BASE_URL}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${keys.GROQ_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!response.ok) throw new Error(`${body.model}: ${(await response.json().catch(() => null))?.error?.message ?? response.status}`)
    const limit = (name) => response.headers.get(`x-ratelimit-limit-${name}`) ?? 'unknown'
    console.log(`  ${body.model}: works. Limits: ${limit('requests')} requests a day, ${limit('tokens')} tokens a minute`)
  }
  const chat = (model) => groq('/chat/completions', { model, max_completion_tokens: 20, messages: [{ role: 'user', content: 'Say hello.' }] })
  const checks = await Promise.allSettled([
    chat(engine.OLLAMA_MODEL),
    chat(engine.OLLAMA_MODEL_LIVE),
    groq('/audio/speech', { model: 'canopylabs/orpheus-v1-english', voice: engine.GROQ_TTS_VOICE, input: 'Hello.', response_format: 'wav' }),
    fetch('https://api.soniox.com/v1/models', { headers: { Authorization: `Bearer ${keys.SONIOX_API_KEY}` } }).then((r) => {
      if (!r.ok) throw new Error(`Soniox refused the key (${r.status})`)
      console.log('  Soniox: the key works. Credit is not checked')
    }),
    new RoomServiceClient(keys.LIVEKIT_URL.replace(/^ws/, 'http'), keys.LIVEKIT_API_KEY, keys.LIVEKIT_API_SECRET).listRooms().then(
      () => console.log('  LiveKit: works'), (e) => { throw new Error(`LiveKit: ${e.message}`) }),
  ])
  const problems = checks.filter((c) => c.status === 'rejected').map((c) => `  ${c.reason.message}`)
  if (problems.length) stop(`These accounts do not work yet:\n${problems.join('\n')}`)
}

if (!existsSync(KEYS)) writeFileSync(KEYS, NAMES.map((n) => `${n}=\n`).join(''), { mode: 0o600 })
const keys = read(KEYS)
const missing = NAMES.filter((n) => !keys[n])
if (missing.length) stop(`Fill in ${missing.join(', ')} in ${KEYS}`)
const engine = { ...read(join(ROOT, 'engine/groq.env.example')), ...keys, LOCAL_API_KEY: keys.GROQ_API_KEY }

process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
mkdirSync(LOGS, { recursive: true })
console.log('Checking your accounts')
await checkAccounts(keys, engine)

console.log('Building and starting. This takes a minute or two')
const build = spawnSync('npm run build', { cwd: ROOT, shell: true, encoding: 'utf8', env: { ...process.env, LIVEKIT_ORIGINS: 'wss://*.livekit.cloud https://*.livekit.cloud' } })
if (build.status !== 0) stop(`The build failed:\n${build.stdout}${build.stderr}`)

const stackLog = start('stack', process.execPath, ['index.mjs'], 'tools/test-stack')
await until('Database, login, mail and storage', () => stackLog().includes('READY'), 300)
const stack = read(join(ROOT, '.stack/env'))
const secret = { INTERNAL_API_SECRET: randomBytes(32).toString('hex') }
const settings = { ...engine, ...secret, AGENT_API_URL: 'http://127.0.0.1:8000', ENGINE_DATABASE_URL: stack.TEST_ENGINE_DATABASE_URL, CV_ORIGINS: stack.STORAGE_ENDPOINT, PYTHONUTF8: '1' }
const python = (...args) => ['uv', ['run', '--no-sync', 'python', '-m', ...args], 'engine/apps/agent', settings]
start('engine', ...python('deepinterview_agent.app'))
const workerLog = start('interviewer', ...python('deepinterview_agent.worker', 'dev', '--no-reload'))
start('api', process.execPath, ['dist/main.js'], 'apps/api', { ...stack, ...secret, ENGINE_URL: settings.AGENT_API_URL, LIVEKIT_URL: keys.LIVEKIT_URL, LIVEKIT_API_KEY: keys.LIVEKIT_API_KEY, LIVEKIT_API_SECRET: keys.LIVEKIT_API_SECRET })
start('web', process.execPath, [join(ROOT, 'node_modules/next/dist/bin/next'), 'start', '--port', '3000'], 'apps/web')

await Promise.all([
  until('Engine', async () => (await fetch('http://127.0.0.1:8000/health')).ok),
  until('Interviewer', () => workerLog().includes('registered worker')),
  until('Web app and API', async () => (await fetch('http://localhost:3000/api/v1/auth/none')).status === 404),
])
console.log(`\nREADY  http://localhost:3000\nEmails: ${stack.TEST_MAIL_URL}/api/v1/messages\nLogs: ${LOGS}\nPress Ctrl+C to stop. Everything in the local database is then deleted.`)
