# React service conventions

These conventions load in every session, since a rule with paths cannot load for a file that does
not exist yet. The rules beside this one give the detail, and each loads for the files it governs.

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
- Components are function declarations with typed props. Lint bans `React.FC` and a raw `<h1>`,
  `<h2>` or `<h3>`: `<Heading>` from `@shared/components/Heading` owns headings
- Styles use the project's semantic tokens and typography utilities only
  (`react-service/design-tokens`). Reuse `@shared/components` and `@shared/icons` before you build
  a component or import an icon
- Every interactive control has an accessible name: visible text first, and for an icon-only
  control an `aria-label` from the messages catalog
- User-facing copy lives in a messages catalog, and dates, numbers and currency go through
  `@shared/utils/formatters` with the user's locale. Lint bans a hardcoded locale and a
  `toLocale*` call with no locale
- Server data goes through `queryOptions` factories, each with a cache tier from
  `src/shared/api/cacheTiers.ts`. A page with several queries shows one skeleton until all of
  them load
- Do not add `useMemo` or `useCallback` for speed. Keep one only where stable identity is a
  contract, and say the contract beside it
- Responsive design takes the lightest technique that works: mobile-first CSS, then a container
  query, then one render branch. Read the viewport only in a seam, with `useIsMobile()`, and name
  a mobile-only composition `*Mobile.tsx` (`react-service/mobile-import-discipline`). Never mount
  both variants and hide one with CSS
- Tests are behavioral: they drive the public boundary and check what a user sees. Never mock an
  internal module
- Report through `logger.*` only: lint bans `console` and a direct `Sentry.captureException`
  outside `src/shared/utils/logger.ts`
- No defensive code for a case that cannot happen: not for input a type or a schema already
  guarantees, nor for a value our own code never produces
- `make gate` runs every check: ESLint and Prettier, `tsc`, knip, the placement audit, jscpd and
  Vitest. It also warns of each dependency with a known vulnerability, and never fails on one:
  `npm audit` shows the detail. `make lint` fixes what ESLint and Prettier can fix
