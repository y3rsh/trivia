import { defineConfig, devices } from '@playwright/test'
import { testPassword } from './tests/fixture'

const port = 8790
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 60000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:' + port,
    actionTimeout: 8000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command:
      'pnpm build && pnpm exec wrangler dev --port ' +
      port +
      ' --persist-to .wrangler/e2e --var HOST_PASSWORD:' +
      testPassword +
      ' --var DEV_SIMULATION:false --var TRIVIA_LAN_IP:192.168.1.123',
    url: 'http://127.0.0.1:' + port + '/api/packs',
    reuseExistingServer: false,
    env: { WRANGLER_SEND_METRICS: 'false' },
    timeout: 90000,
  },
})
