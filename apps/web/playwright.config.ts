import { defineConfig, devices } from '@playwright/test'

process.env.API_PORT = '4000'
// Longer than one part, so a running recording never counts as over.
process.env.RECORDING_QUIET_SECONDS = '25'
process.env.INTERVIEWER_WAIT_SECONDS = '15'

// Needs `npm run build` first: the tests use the production build of both apps.
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 60_000,
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: 'http://localhost:3000',
    ...devices['Desktop Chrome'],
    channel: process.env.CI_CHROMIUM ? undefined : 'chrome',
    launchOptions: { args: process.getuid?.() === 0 ? ['--no-sandbox'] : [] },
    screenshot: 'only-on-failure',
  },
})
