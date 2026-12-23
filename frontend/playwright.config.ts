import { defineConfig } from '@playwright/test'
import { tmpdir } from 'node:os'
import { existsSync } from 'node:fs'
const python =
  process.env.PYTHON || (existsSync('../.venv312/bin/python') ? '../.venv312/bin/python' : 'python')
export default defineConfig({
  testDir: 'tests',
  timeout: 45000,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:5199',
    channel:
      process.env.PW_CHANNEL ||
      (existsSync('/Applications/Google Chrome.app') ? 'chrome' : undefined),
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: python + ' -m uvicorn app.main:app --port 8199',
      cwd: '../backend',
      env: { DATABASE_URL: 'sqlite:///' + tmpdir() + '/vsp-test-' + Date.now() + '.sqlite' },
      url: 'http://127.0.0.1:8199/api/state',
    },
    {
      command: 'npm run dev -- --port 5199 --strictPort',
      env: { API_TARGET: 'http://127.0.0.1:8199' },
      url: 'http://127.0.0.1:5199',
    },
  ],
})
