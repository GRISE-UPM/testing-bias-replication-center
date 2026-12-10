import { defineConfig, devices } from '@playwright/test';
import {
  BACKEND_DIR,
  BACKEND_PORT,
  COGNITO,
  DATABASE_URL,
  FRONTEND_DIR,
  FRONTEND_PORT,
  PYTHON,
} from './environment';

export default defineConfig({
  testDir: './tests',
  // All tests share one database, so they run one at a time.
  workers: 1,
  forbidOnly: !!process.env['CI'],
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${FRONTEND_PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `"${PYTHON}" e2e_server.py ${BACKEND_PORT}`,
      cwd: __dirname,
      env: {
        DATABASE_URL,
        PYTHONPATH: BACKEND_DIR,
        AUTH_MODE: 'cognito',
        PUBLIC_URL: `http://localhost:${FRONTEND_PORT}`,
        TOKEN_SECRET: 'e2e-secret',
        COGNITO_REGION: COGNITO.region,
        COGNITO_USER_POOL_ID: COGNITO.userPoolId,
        COGNITO_CLIENT_ID: COGNITO.clientId,
        COGNITO_DOMAIN: COGNITO.domain,
      },
      url: `http://localhost:${BACKEND_PORT}/api/health`,
      reuseExistingServer: false,
    },
    {
      command: `npm start -- --port ${FRONTEND_PORT} --proxy-config proxy.e2e.conf.json`,
      cwd: FRONTEND_DIR,
      url: `http://localhost:${FRONTEND_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
