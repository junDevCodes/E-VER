import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;
const HOST = 'localhost';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  use: {
    baseURL: 'http://' + HOST + ':' + PORT,
    permissions: ['camera'],
    trace: 'on-first-retry',
    video: 'retain-on-failure',
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--allow-file-access-from-files',
      ],
    },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
      },
    },
  ],
  webServer: {
    command: 'pnpm exec next dev -p ' + PORT,
    url: 'http://' + HOST + ':' + PORT,
    reuseExistingServer: true,
    timeout: 120000,
    env: {
      NEXT_PUBLIC_E2E_MOCKS: '1',
    },
  },
});
