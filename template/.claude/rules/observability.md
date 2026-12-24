---
paths:
  - "src/shared/utils/sentry.ts"
  - "src/shared/utils/logger.ts"
  - "src/main.tsx"
  - "vite.config.*"
---
[//]: # (From the react-service template: change the template, not this copy.)

# Observability

- `logger.error()` is the path that reports an error. `src/shared/utils/logger.ts` owns the
  fingerprint, the classification of the cause, and what differs between the dev server and a
  build. Lint bans `console` and a direct `Sentry.captureException` in every other file
- The logger prints every level on the dev server, and nothing to the console in production,
  since nobody reads a user's browser console
- Sentry starts in `@shared/utils/sentry`, and never on the dev server, where errors show in the
  console
- A build takes the Sentry DSN from the `VITE_SENTRY_DSN` variable. CI sets the production
  project's, and a local `.env` holds another project's, so that a build made on a developer's
  machine never reports to production
- The React error hooks on `createRoot`, in `src/main.tsx`, send every rendering error to Sentry
