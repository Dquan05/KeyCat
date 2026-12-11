import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './qa',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:4193', channel: 'chrome' },
  webServer: {
    command:
      process.env.KEYCAT_QA_BENCHMARK === 'once'
        ? 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4193 --strictPort'
        : 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4193 --strictPort',
    url: 'http://127.0.0.1:4193',
    reuseExistingServer: false,
  },
});
