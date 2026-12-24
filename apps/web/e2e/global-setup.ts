import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import startBackend from '../../api/test/support/global-setup.js'

export default async function setup() {
  const stopBackend = await startBackend()
  const web = spawn('node', [resolve(import.meta.dirname, '../../../node_modules/next/dist/bin/next'), 'start', '--port', '3000'], { cwd: resolve(import.meta.dirname, '..'), stdio: ['ignore', 'ignore', 'inherit'] })
  for (let i = 0; ; i++) {
    if (web.exitCode !== null || i > 200) {
      web.kill('SIGTERM')
      await stopBackend()
      throw new Error('Web app did not start. Run `npm run build` first.')
    }
    if (await fetch('http://localhost:3000/candidate/login').then((r) => r.ok, () => false)) break
    await new Promise((r) => setTimeout(r, 150))
  }
  return async () => {
    web.kill('SIGTERM')
    await stopBackend()
  }
}
