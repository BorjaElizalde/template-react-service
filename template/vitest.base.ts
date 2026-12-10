// From the react-service template: change the template, not this copy.
// The Vitest settings every React service shares. make gate reads them through the project's
// vitest.config.ts, which merges its own settings over these with mergeConfig: an object there
// merges key by key, and a list there adds to the list here.
// They go over the project's vite.config.*, loaded as Vitest loads it when no vitest.config.*
// exists, so that the tests run the build's plugins; a vite.config.* must not import this file,
// which would then load it again without end.
import react from '@vitejs/plugin-react';
import { loadConfigFromFile } from 'vite';
import { defineConfig, mergeConfig } from 'vitest/config';

const build = await loadConfigFromFile({ command: 'serve', mode: 'test' });

export default mergeConfig(
  build?.config ?? defineConfig({ plugins: [react()] }),
  defineConfig({
    resolve: { tsconfigPaths: true },
    test: {
      globals: true,
      environment: 'jsdom',
      include: ['tests/**/*.test.{ts,tsx}'],
      allowOnly: false,
      coverage: {
        provider: 'v8',
        // Vitest parses each file that include matches, and logs a stack for each that is not code.
        include: ['src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
      },
    },
  }),
);
