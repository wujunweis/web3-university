import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5287'

export default defineConfig({
  testDir: './tests',
  outputDir: join(tmpdir(), 'campus-check-' + randomUUID()),
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  use: { baseURL, channel: 'chrome' },
  webServer: {
    command: 'node scripts/start.mjs',
    env: { CAMPUS_PORT: '5287', CAMPUS_RPC_PORT: '8557' },
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
})
