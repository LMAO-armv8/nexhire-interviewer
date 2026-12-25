// Builds the committed version and puts it on Cloud Run, or goes back to the version before.
//   npm run deploy            both services
//   npm run deploy -- engine  only the engine
//   npm run deploy -- check   shows whether Google accepts the settings, and changes nothing
//   npm run deploy -- back    the version before, for both services
//   npm run deploy -- interviewer  the interviewer on LiveKit Cloud, with its keys. Needs the LiveKit CLI (lk)
//   npm run deploy -- address  our own web address on Cloudflare, with its key
//   npm run deploy -- landing  the landing page on Cloudflare
//   npm run deploy -- all     everything of the app that changed since the live version, database first. GitHub runs this
//   npm run deploy -- keys    puts the keys of .env.interview and .env.hosting into Google Secret Manager
//   npm run deploy -- github  lets our GitHub repository deploy. Once, before keys
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseEnv } from 'node:util'

const PROJECT = 'nexhire-518803'
const NUMBER = '226213254557'
const REGION = 'asia-south1'
const IMAGES = `${REGION}-docker.pkg.dev/${PROJECT}/interview`
const ROOT = resolve(import.meta.dirname, '../..')
/** The engine first: the app calls it. */
const SERVICES = { 'interview-engine': 'engine.yaml', 'interview-platform': 'app.yaml' }

const WRANGLER = 'wrangler@4.177.0'
const SUPABASE_CLI = 'supabase@3.8.0'
const SUPABASE = 'nyucrppuydwqprhphpox'
const APP = 'interview-app'
const ENGINE = 'interview-engine'
const DEPLOYER = 'deployer'
/** The owner's number stays the same when someone else takes the name. */
const GITHUB = { repository: 'LMAO-armv8/nexhire-interviewer', owner: '82850873' }
const member = (account) => `serviceAccount:${account}@${PROJECT}.iam.gserviceaccount.com`

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...options })
  if (result.status !== 0) throw new Error(`${command} ${args.slice(0, 3).join(' ')} failed`)
  return result.stdout?.trim() ?? ''
}
// gcloud is a script on Windows, which only a shell can start. No argument here has a space.
const gcloud = (...args) => run('gcloud', [...args, `--project=${PROJECT}`, '--quiet'], { shell: process.platform === 'win32' })
const secret = (name) => gcloud('secrets', 'versions', 'access', 'latest', `--secret=${name}`)
const inRegion = (...args) => gcloud('run', ...args, `--region=${REGION}`)

function apply(folder, file, version, ...flags) {
  const values = { PROJECT, NUMBER, IMAGES, VERSION: version }
  const text = readFileSync(join(ROOT, 'infra/cloud-run', file), 'utf8').replace(/^#.*\n/gm, '').replace(/\b(PROJECT|NUMBER|IMAGES|VERSION)\b/g, (name) => values[name])
  writeFileSync(join(folder, file), text)
  inRegion('services', 'replace', join(folder, file), ...flags)
}

function committed() {
  if (run('git', ['status', '--porcelain'])) throw new Error('Commit your changes first: a version is a commit')
  return run('git', ['rev-parse', '--short=12', 'HEAD'])
}

function build(folder, version) {
  // The login to the image store lasts an hour and stays out of the owner's Docker settings.
  const store = ['--config', join(folder, 'docker')]
  run('docker', [...store, 'login', '--username=oauth2accesstoken', '--password-stdin', IMAGES.split('/')[0]], { input: gcloud('auth', 'print-access-token'), stdio: ['pipe', 'ignore', 'inherit'] })
  for (const [name, context, target] of [['engine', 'engine', 'api'], ['api', '.', 'api'], ['web', '.', 'web']]) {
    console.log(`Building ${name}`)
    run('docker', ['build', '--platform=linux/amd64', '--provenance=false', '--target', target, '-t', `${IMAGES}/${name}:${version}`, context], { stdio: 'inherit' })
    run('docker', [...store, 'push', '--quiet', `${IMAGES}/${name}:${version}`])
  }
}

/** Cloud Run moves visitors only when the new version has started, so a failure leaves them where they are. */
function deploy(folder, services) {
  const version = committed()
  build(folder, version)
  for (const service of services) {
    console.log(`Deploying ${service}`)
    apply(folder, SERVICES[service], version)
    console.log(`Version ${version} is live: https://${service}-${NUMBER}.${REGION}.run.app`)
  }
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

/** Every secret goes only to the accounts that need it. Nothing is printed. */
function keys() {
  const typed = parseEnv(readFileSync(join(ROOT, '.env.interview'), 'utf8'))
  const file = join(ROOT, '.env.hosting')
  for (const name of ['INTERNAL_API_SECRET', 'FORWARDER_KEY']) if (!parseEnv(readFileSync(file, 'utf8'))[name]) appendFileSync(file, `${name}=${randomBytes(32).toString('hex')}\n`)
  const made = parseEnv(readFileSync(file, 'utf8'))
  // The API's address of the database, with the login that may change tables.
  const migrations = Object.assign(new URL(made.API_DATABASE_URL), { username: `postgres.${SUPABASE}`, password: encodeURIComponent(made.SUPABASE_DB_PASSWORD), port: '5432' }).href
  const { keys: supabase } = JSON.parse(run('npx', ['supabase', 'projects', 'api-keys', `--remote=${SUPABASE}`, '--reveal', '--output-format=json'], { shell: process.platform === 'win32' }))
  const secrets = {
    'supabase-url': [`https://${SUPABASE}.supabase.co`, APP],
    'supabase-secret-key': [supabase.find((k) => k.type === 'secret')?.api_key, APP],
    'api-database-url': [made.API_DATABASE_URL, APP],
    'livekit-url': [typed.LIVEKIT_URL, APP, DEPLOYER],
    'livekit-api-key': [typed.LIVEKIT_API_KEY, APP, DEPLOYER],
    'livekit-api-secret': [typed.LIVEKIT_API_SECRET, APP, DEPLOYER],
    'internal-api-secret': [made.INTERNAL_API_SECRET, APP, ENGINE, DEPLOYER],
    'forwarder-key': [made.FORWARDER_KEY, APP, DEPLOYER],
    'resend-api-key': [made.RESEND_API_KEY, APP],
    'razorpay-key-id': [made.RAZORPAY_KEY_ID, APP],
    'razorpay-key-secret': [made.RAZORPAY_KEY_SECRET, APP],
    'razorpay-webhook-secret': [made.RAZORPAY_WEBHOOK_SECRET, APP],
    'engine-database-url': [made.ENGINE_DATABASE_URL, ENGINE],
    'groq-api-key': [typed.GROQ_API_KEY, ENGINE, DEPLOYER],
    'soniox-api-key': [typed.SONIOX_API_KEY, DEPLOYER],
    'migration-database-url': [migrations, DEPLOYER],
    'cloudflare-api-token': [made.CLOUDFLARE_API_TOKEN, DEPLOYER],
  }
  const missing = Object.keys(secrets).filter((name) => !secrets[name][0])
  if (missing.length) throw new Error(`No value for ${missing.join(', ')}`)
  const existing = JSON.parse(gcloud('secrets', 'list', '--format=json')).map((s) => s.name.split('/').at(-1))
  for (const [name, [value, ...accounts]] of Object.entries(secrets)) {
    if (!existing.includes(name)) gcloud('secrets', 'create', name, '--replication-policy=user-managed', `--locations=${REGION}`)
    for (const account of accounts) gcloud('secrets', 'add-iam-policy-binding', name, `--member=${member(account)}`, '--role=roles/secretmanager.secretAccessor', '--format=none')
    // Google charges for every version that stays, so an unchanged value is not stored again.
    const stored = gcloud('secrets', 'versions', 'list', name, '--filter=state:enabled', '--format=value(name)') && secret(name)
    if (stored === value) { console.log(`${name}: unchanged`); continue }
    run('gcloud', ['secrets', 'versions', 'add', name, '--data-file=-', `--project=${PROJECT}`, '--quiet'], { shell: process.platform === 'win32', input: value, stdio: ['pipe', 'pipe', 'inherit'] })
    console.log(`${name}: stored for ${accounts.join(' and ')}`)
  }
}

/**
 * LiveKit builds the image. It takes the engine for a Node.js project because of its package.json, so it gets
 * only the files the image needs, with the Python project at the top. The interviewer gets no database login: it talks to the engine.
 */
function interviewer(folder) {
  const [LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, GROQ_API_KEY] = ['livekit-url', 'livekit-api-key', 'livekit-api-secret', 'groq-api-key'].map(secret)
  const settings = {
    ...parseEnv(readFileSync(join(ROOT, 'engine/groq.env.example'), 'utf8')),
    GROQ_API_KEY, SONIOX_API_KEY: secret('soniox-api-key'), INTERNAL_API_SECRET: secret('internal-api-secret'), LOCAL_API_KEY: GROQ_API_KEY,
    AGENT_API_URL: `https://interview-engine-${NUMBER}.${REGION}.run.app`,
  }
  // LiveKit sets its own three.
  const lines = Object.entries(settings).filter(([name]) => !/^(LIVEKIT_|ENGINE_DATABASE_URL$|CV_ORIGINS$)/.test(name))
  const missing = lines.filter(([, value]) => !value).map(([name]) => name)
  if (missing.length) throw new Error(`No value for ${missing.join(', ')}`)
  const file = join(folder, 'interviewer.env')
  writeFileSync(file, lines.map(([name, value]) => `${name}=${value}\n`).join(''), { mode: 0o600 })
  committed()
  const source = join(folder, 'interviewer')
  const config = join(ROOT, 'engine/livekit.toml')
  const exists = existsSync(config)
  const files = ['Dockerfile', '.dockerignore', 'supabase-ca.crt', 'apps/agent/src', 'apps/agent/pyproject.toml', 'apps/agent/uv.lock']
  for (const name of files) cpSync(join(ROOT, 'engine', name), join(source, name), { recursive: true })
  for (const name of ['pyproject.toml', 'uv.lock']) cpSync(join(ROOT, 'engine/apps/agent', name), join(source, name))
  if (exists) cpSync(config, join(source, 'livekit.toml'))
  try {
    run('lk', ['agent', ...(exists ? ['deploy'] : ['create', '--region=ap-south']), `--secrets-file=${file}`], { cwd: source, env: { ...process.env, LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, LIVEKIT_LEGACY_AUTH: '1' }, stdio: ['ignore', 'inherit', 'inherit'] })
  } finally {
    // LiveKit names the agent before it builds, so the name is kept even if the build fails.
    if (!exists && existsSync(join(source, 'livekit.toml'))) cpSync(join(source, 'livekit.toml'), config)
  }
}

/** The key goes in first: without it the API counts all visitors as one. */
function address() {
  committed()
  wrangler('infra/cloudflare/wrangler.json', secret('forwarder-key'), 'secret', 'put', 'FORWARDER_KEY')
  wrangler('infra/cloudflare/wrangler.json', '', 'deploy')
}

function wrangler(config, input, ...args) {
  const env = { ...process.env, CLOUDFLARE_API_TOKEN: secret('cloudflare-api-token'), WRANGLER_SEND_METRICS: 'false' }
  run('npx', ['--yes', WRANGLER, ...args, `--config=${config}`], { shell: process.platform === 'win32', env, input, stdio: ['pipe', 'inherit', 'inherit'] })
}

function landing() {
  committed()
  run('npm', ['run', 'check', '-w', '@app/landing'], { shell: process.platform === 'win32', stdio: 'inherit' })
  wrangler('apps/landing/wrangler.json', '', 'deploy')
}

/**
 * The live version is the baseline, not the last push: what a failed run left out comes with the next one.
 * The interviewer goes before the services, because they set the live version.
 */
function all(folder) {
  const { spec } = JSON.parse(inRegion('services', 'describe', 'interview-engine', '--format=json'))
  const live = spec.template.spec.containers[0].image.split(':').at(-1)
  // An unknown version also counts as changed.
  const changed = (path) => spawnSync('git', ['diff', '--quiet', live, 'HEAD', '--', path], { cwd: ROOT }).status !== 0
  committed()
  console.log(`Live version: ${live}`)
  run('npx', ['--yes', SUPABASE_CLI, 'db', 'push', '--yes', `--remote=${secret('migration-database-url')}`], { shell: process.platform === 'win32', stdio: ['ignore', 'inherit', 'inherit'] })
  if (changed('engine')) interviewer(folder)
  if (changed('infra/cloudflare')) address()
  deploy(folder, Object.keys(SERVICES))
}

/** GitHub proves who it is and gets a login for an hour. No key is made. Safe to run again. */
function github(folder) {
  const pool = ['--location=global', '--workload-identity-pool=github']
  gcloud('services', 'enable', 'iamcredentials.googleapis.com', 'sts.googleapis.com')
  const has = (name, ...list) => JSON.parse(gcloud(...list, '--format=json')).some((x) => (x.email ?? x.name).split('/').at(-1).split('@')[0] === name)
  if (!has(DEPLOYER, 'iam', 'service-accounts', 'list')) gcloud('iam', 'service-accounts', 'create', DEPLOYER)
  if (!has('github', 'iam', 'workload-identity-pools', 'list', '--location=global')) gcloud('iam', 'workload-identity-pools', 'create', 'github', '--location=global')
  // In a file, because a shell would read the signs of the condition.
  const file = join(folder, 'provider.json')
  writeFileSync(file, JSON.stringify({
    '--issuer-uri': 'https://token.actions.githubusercontent.com',
    '--attribute-mapping': 'google.subject=assertion.sub,attribute.repository=assertion.repository',
    '--attribute-condition': condition(),
  }))
  const exists = has('github', 'iam', 'workload-identity-pools', 'providers', 'list', ...pool)
  gcloud('iam', 'workload-identity-pools', 'providers', exists ? 'update-oidc' : 'create-oidc', 'github', ...pool, `--flags-file=${file}`)
  const us = `principalSet://iam.googleapis.com/projects/${NUMBER}/locations/global/workloadIdentityPools/github/attribute.repository/${GITHUB.repository}`
  const allow = (who, role, ...where) => gcloud(...where, `--member=${who}`, `--role=${role}`, '--format=none')
  const account = (name) => ['iam', 'service-accounts', 'add-iam-policy-binding', `${name}@${PROJECT}.iam.gserviceaccount.com`]
  allow(us, 'roles/iam.workloadIdentityUser', ...account(DEPLOYER))
  for (const name of [APP, ENGINE]) allow(member(DEPLOYER), 'roles/iam.serviceAccountUser', ...account(name))
  allow(member(DEPLOYER), 'roles/artifactregistry.writer', 'artifacts', 'repositories', 'add-iam-policy-binding', 'interview', `--location=${REGION}`)
  gcloud('projects', 'add-iam-policy-binding', PROJECT, `--member=${member(DEPLOYER)}`, '--role=roles/run.admin', '--condition=None', '--format=none')
}

/** Only this repository of this owner, only main, and never a pull request. */
function condition() {
  return `assertion.repository=='${GITHUB.repository}' && assertion.repository_owner_id=='${GITHUB.owner}' && assertion.ref=='refs/heads/main' && assertion.event_name in ['push','workflow_dispatch']`
}

const folder = mkdtempSync(join(tmpdir(), 'deploy-'))
try {
  const [command = 'deploy'] = process.argv.slice(2)
  if (command === 'deploy') deploy(folder, Object.keys(SERVICES))
  else if (command === 'engine') deploy(folder, ['interview-engine'])
  else if (command === 'check') for (const file of Object.values(SERVICES)) apply(folder, file, 'check', '--dry-run')
  else if (command === 'back') back()
  else if (command === 'keys') keys()
  else if (command === 'address') address()
  else if (command === 'interviewer') interviewer(folder)
  else if (command === 'landing') landing()
  else if (command === 'all') all(folder)
  else if (command === 'github') github(folder)
  else throw new Error('Use: npm run deploy, or npm run deploy -- followed by engine, check, back, interviewer, address, landing, all, keys or github')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  rmSync(folder, { recursive: true, force: true })
}
