// Creates the first platform administrator and emails a password setup link.
// Usage: npm run bootstrap:admin -w @app/api -- --email you@company.com --name "Your Name"
import { parseArgs } from 'node:util'
import { loadEnv } from '../config/env.js'
import { DatabaseService, raisedCode } from '../database/database.service.js'
import { createAdminSchema } from '../platform/platform.schemas.js'
import { SupabaseAuthService } from '../supabase/supabase-auth.service.js'

const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' } } })
const input = createAdminSchema.safeParse({ email: values.email, fullName: values.name })
if (!input.success) {
  console.error('Usage: --email you@company.com --name "Your Name"')
  process.exit(1)
}

const env = loadEnv()
const db = new DatabaseService(env)
const supabase = new SupabaseAuthService(env)
try {
  const authUserId = await supabase.invite(input.data.email)
  if (!authUserId) throw new Error('An account with this email already exists.')
  try {
    await db.system('select app_private.bootstrap_platform_admin($1, $2, $3)', [authUserId, input.data.email, input.data.fullName])
  } catch (error) {
    await supabase.deleteUser(authUserId)
    throw raisedCode(error) === 'PLATFORM_ADMIN_EXISTS'
      ? new Error('A platform admin already exists. Sign in as that admin to add more.')
      : error
  }
  console.log(`Invitation sent to ${input.data.email}. Open the email to set a password.`)
} catch (error) {
  console.error((error as Error).message)
  process.exitCode = 1
} finally {
  await db.onApplicationShutdown()
}
