---
paths:
  - "tests/**"
  - "e2e/**"
  - "playwright.config.*"
---
[//]: # (From the react-service template: change the template, not this copy.)

# Testing conventions

- A test checks what a user experiences: rendered text, roles and interactions. It never checks
  an implementation detail, such as the shape of state, an internal call or a CSS class
- A test is worth its upkeep only when it protects behavior a consumer sees, or a public
  technical contract, and no other test already covers it. Drive the contract through its public
  boundary
- A util with one consumer has no public boundary of its own, so test it through that consumer. A
  unit test of the util is worth its upkeep only when its inputs combine in more ways than the
  consumer's tests can drive, such as date ranges
- A test must survive a refactor that changes no behavior. An assertion that can fail while every
  consumer sees the same behavior is tied to the implementation
- A bug fix comes with a test that fails without the fix, and that asserts the failure the user
  saw, never a stand-in for it. A made-up example: a test that checks a card's box is in the
  viewport passes while the card's body renders at zero height
- Never mock an internal function, hook or module. A Vitest test that needs the API calls the
  real backend and asserts against its seed data. `tests/globalSetup.ts` starts that backend, and
  runs only when `vitest.config.ts` names it in `globalSetup`
- No Vitest test stubs the API. In a project with Playwright end-to-end specs, a spec may stub it,
  and only with `page.route`: `e2e/fixtures.ts` holds the routes that specs share, and a spec may
  add the routes its scenario needs in its own body
- Other worktrees may run their specs at the same time as yours, so `webServer` in
  `playwright.config.ts` sets no `reuseExistingServer`: a run could then test another worktree's
  app. Each worktree also needs a port of its own, since a run fails while another server has its
  port. The config reads the port from a file that each worktree has, or takes the one that Vite
  picks: `wait: { stdout: /localhost:(?<app_port>\d+)/ }` in `webServer` reads that port, and
  `baseURL` takes it from `process.env.APP_PORT`
- In CI, each failed spec leaves a trace: `trace` in `playwright.config.ts` is
  `retain-on-failure`, or `on-first-retry` where `retries` is set. When the specs fail on a
  release, `gh run download <run id> -n playwright` gets the files that Playwright wrote there
- A fixture holds only what the scenario needs. Use the seed data: do not invent a value that
  looks real only to keep an assertion
- Find an element by its role or its label, as a user does, never by a test ID
- `tests/` mirrors the structure of `src/` and stays outside it
- Import `describe`, `it` and `expect` from `vitest`: tsc knows no test globals
- Give a matcher the type `unknown` before it goes in an expected object, as in
  `const anyNumber: unknown = expect.any(Number)`. Vitest types it as `any`, and lint reports an
  `any` in an object
