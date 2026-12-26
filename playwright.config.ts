import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  webServer: {
    command: 'node_modules/.bin/vite',
    wait: { stdout: /localhost:(?<app_port>\d+)/ },
  },
  use: { baseURL: `http://localhost:${process.env.APP_PORT}` },
});
