[//]: # (From the react-service template: change the template, not this copy.)

# React service conventions

These conventions load in every session. The rules beside this one give the detail, and each loads
when a session reads or writes a file it governs.

ESLint owns each check it can decide from syntax, paths, imports or an exact list of class names.
Architecture, cohesion, the meaning of copy and accessibility need judgment, so they stay in these
rules and in review: never approximate one with a lint rule that guesses.

- `src/features/{feature}/` holds a feature, `src/shared/` holds what two or more consumers use,
  and `src/app/` with `src/main.tsx` is the composition root. The layout inside a feature is not
  uniform: read the feature you change, and never infer its layout from another feature
- Imports are absolute, through the `@app/`, `@shared/` and `@features/` aliases, and name the
  module that defines the symbol. Lint bans a relative import, a barrel file
  (`react-service/no-barrel-files`) and an import that crosses a boundary
  (`react-service/feature-boundaries`)
- Code that one feature uses lives in that feature, and code that only the composition root uses
  lives in `src/app/`. `make placement` fails a `src/shared/` file that fewer than two consumers
  reach
- These rules name a module by its file name, such as `logger.ts`, since its place follows its
  consumers too. Search for that name. When the project has no such module, write it beside its
  first consumer
- Components are function declarations with typed props. Lint bans `React.FC`. Before you build a
  component, look for one in `src/shared/`
- Every interactive control has an accessible name: visible text first, and for an icon-only
  control an `aria-label`
- A date, a number or a currency is formatted with a locale that one place in the app holds: the
  user's locale, or a constant when the app has one language. Lint bans a locale written in the
  call and a `toLocale*` call with no locale
- Do not add `useMemo` or `useCallback` for speed. Keep one only where stable identity is a
  contract, and say the contract beside it
- Responsive design takes the lightest technique that works: mobile-first CSS, then a container
  query, then one render branch. Read the viewport only in a seam, with `useIsMobile()`, and name
  a mobile-only composition `*Mobile.tsx` (`react-service/mobile-import-discipline`). Never mount
  both variants and hide one with CSS
- Tests are behavioral: they drive the public boundary and check what a user sees. Never mock an
  internal module
- Report through `logger.*` only: lint bans `console` outside `logger.ts`
- No defensive code for a case that cannot happen: not for input a type or a schema already
  guarantees, nor for a value our own code never produces
- `make gate` runs every check but the end-to-end specs in `e2e/`, and `make lint` fixes what
  ESLint and Prettier can fix
- `make e2e` runs the specs, and CI runs them only on the PR into `staging`. In a project that
  has them, run it once for each PR into `develop`: during `/pull-request`, after you merge
  `develop` into your branch and before you open the PR. When a spec fails, do not open the PR:
  fix the fault and start `/pull-request` again. When the spec fails on `develop` too, your task
  did not cause it: name it in the PR's text, report it to the session that started yours, and go
  on
