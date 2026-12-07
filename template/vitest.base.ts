// From the react-service template: change the template, not this copy.
// The Vitest settings every React service shares. make gate reads them through the project's
// vitest.config.ts, which merges its own settings over these with mergeConfig: an object there
// merges key by key, and a list there adds to the list here.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    allowOnly: false,
    coverage: {
      provider: 'v8',
      include: ['src/**'],
    },
  },
});
