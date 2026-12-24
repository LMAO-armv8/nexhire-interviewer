import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { testTimeout: 30_000, hookTimeout: 90_000, fileParallelism: false, globalSetup: process.argv.some((a) => a.includes('integration')) ? ['test/support/global-setup.ts'] : [] },
})
