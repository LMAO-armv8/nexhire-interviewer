import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../../../..')
export const API_PORT = Number(process.env.API_PORT ?? 4100)

/** Tests that need the engine start it here, see engine.ts. */
export const ENGINE = { ENGINE_URL: 'http://127.0.0.1:4200', INTERNAL_API_SECRET: 'local-secret-of-the-tests' }

export function readStackEnv(): Record<string, string> {
  const text = readFileSync(resolve(root, '.stack/env'), 'utf8')
  // Minutes are too long for a test to wait.
  const { RECORDING_QUIET_SECONDS = '3', INTERVIEWER_WAIT_SECONDS = '3' } = process.env
  return { RECORDING_QUIET_SECONDS, INTERVIEWER_WAIT_SECONDS, ...ENGINE, ...Object.fromEntries(text.trim().split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^'|'$/g, '')])) }
}

async function waitFor(ok: () => Promise<boolean> | boolean, label: string, child?: ChildProcess) {
  for (let i = 0; i < 1200; i++) {
    if (child && child.exitCode !== null) throw new Error(`${label} exited with code ${child.exitCode}`)
    try { if (await ok()) return } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150))
  }
  throw new Error(`${label} did not start`)
}

// Starts PostgreSQL, Supabase Auth and the compiled API as real processes.
export default async function setup() {
  rmSync(resolve(root, '.stack/env'), { force: true })
  const stack = spawn('node', [resolve(root, 'tools/test-stack/index.mjs')], { stdio: ['ignore', 'ignore', 'inherit'] })
  await waitFor(() => existsSync(resolve(root, '.stack/env')), 'Test stack', stack)
  const env = readStackEnv()
  const api = spawn('node', [resolve(root, 'apps/api/dist/main.js')], {
    env: { NODE_ENV: 'test', PATH: process.env.PATH, PORT: String(API_PORT), ...env, TEST_JWT_PRIVATE_JWK: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  // Kept so a test can prove that no secret is ever logged.
  const { appendFileSync, writeFileSync } = await import('node:fs')
  const log = resolve(root, '.stack/api.log')
  writeFileSync(log, '')
  for (const s of [api.stdout, api.stderr]) s.on('data', (d) => { appendFileSync(log, d); if (process.env.API_DEBUG) process.stderr.write(d) })
  await waitFor(async () => (await fetch(`http://127.0.0.1:${API_PORT}/api/v1/auth/none`)).status === 404, 'API', api)

  return async () => {
    api.kill('SIGTERM')
    const done = new Promise((r) => stack.once('exit', r))
    stack.kill('SIGTERM')
    await done
  }
}
