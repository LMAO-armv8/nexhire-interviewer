// Builds the committed version and puts it on Cloud Run, or goes back to the version before.
//   npm run deploy            both services
//   npm run deploy -- check   shows whether Google accepts the settings, and changes nothing
//   npm run deploy -- back    the version before, for both services
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const PROJECT = 'nexhire-518803'
const NUMBER = '226213254557'
const REGION = 'asia-south1'
const IMAGES = `${REGION}-docker.pkg.dev/${PROJECT}/interview`
const ROOT = resolve(import.meta.dirname, '../..')
/** The engine first: the app calls it. */
const SERVICES = { 'interview-engine': 'engine.yaml', 'interview-platform': 'app.yaml' }

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...options })
  if (result.status !== 0) throw new Error(`${command} ${args.slice(0, 3).join(' ')} failed`)
  return result.stdout.trim()
}
// gcloud is a script on Windows, which only a shell can start. No argument here has a space.
const gcloud = (...args) => run('gcloud', [...args, `--project=${PROJECT}`, '--quiet'], { shell: process.platform === 'win32' })
const inRegion = (...args) => gcloud('run', ...args, `--region=${REGION}`)

function apply(folder, file, version, ...flags) {
  const values = { PROJECT, NUMBER, IMAGES, VERSION: version }
  const text = readFileSync(join(ROOT, 'infra/cloud-run', file), 'utf8').replace(/^#.*\n/gm, '').replace(/\b(PROJECT|NUMBER|IMAGES|VERSION)\b/g, (name) => values[name])
  writeFileSync(join(folder, file), text)
  inRegion('services', 'replace', join(folder, file), ...flags)
}

function build(version) {
  if (run('git', ['status', '--porcelain'])) throw new Error('Commit your changes first: a version is a commit')
  for (const [name, context, target] of [['engine', 'engine', 'api'], ['api', '.', 'api'], ['web', '.', 'web']]) {
    console.log(`Building ${name}`)
    run('docker', ['build', '--platform=linux/amd64', '--provenance=false', '--target', target, '-t', `${IMAGES}/${name}:${version}`, context], { stdio: 'inherit' })
    run('docker', ['push', '--quiet', `${IMAGES}/${name}:${version}`])
  }
}

/** Cloud Run moves visitors only when the new version has started, so a failure leaves them where they are. */
function deploy(folder) {
  const version = run('git', ['rev-parse', '--short=12', 'HEAD'])
  build(version)
  for (const [service, file] of Object.entries(SERVICES)) {
    console.log(`Deploying ${service}`)
    apply(folder, file, version)
  }
  console.log(`Version ${version} is live: https://interview-platform-${NUMBER}.${REGION}.run.app`)
}

function back() {
  for (const service of Object.keys(SERVICES)) {
    const { status } = JSON.parse(inRegion('services', 'describe', service, '--format=json'))
    const current = status.traffic.find((t) => t.percent === 100)?.revisionName
    // Newest first. A version that never started cannot take visitors.
    const ready = JSON.parse(inRegion('revisions', 'list', `--service=${service}`, '--format=json'))
      .filter((r) => r.status.conditions.some((c) => c.type === 'Ready' && c.status === 'True')).map((r) => r.metadata.name).sort().reverse()
    const before = ready[ready.indexOf(current) + 1]
    if (!current || !before) throw new Error(`${service} has no version before this one`)
    inRegion('services', 'update-traffic', service, `--to-revisions=${before}=100`)
    console.log(`${service}: ${current} -> ${before}`)
  }
}

const folder = mkdtempSync(join(tmpdir(), 'deploy-'))
try {
  const [command = 'deploy'] = process.argv.slice(2)
  if (command === 'deploy') deploy(folder)
  else if (command === 'check') for (const file of Object.values(SERVICES)) apply(folder, file, 'check', '--dry-run')
  else if (command === 'back') back()
  else throw new Error('Use: npm run deploy, npm run deploy -- check, or npm run deploy -- back')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  rmSync(folder, { recursive: true, force: true })
}
