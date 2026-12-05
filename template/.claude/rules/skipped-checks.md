---
paths:
  - "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"
  - "**/tsconfig*.json"
  - "**/knip.json"
  - ".prettierignore"
  - ".gitleaksignore"
  - ".gitleaks.toml"
---

# Skipped checks

- TypeScript's skipped checks are an ESLint directive (`eslint-disable`,
  `eslint-disable-next-line`, `eslint-disable-line`, or a rule set in an `/* eslint ... */`
  comment), `@ts-expect-error`, `@ts-nocheck`, `// prettier-ignore`, a coverage hint
  (`/* v8 ignore ... */`, or the same with `istanbul` or `c8`), a skipped test (`.skip`, `.skipIf`,
  `.runIf`, `.todo`, `.fails` or `.only` on `it`, `test` or `describe`, or Playwright's `.fixme`),
  and `// jscpd:ignore-start` through `// jscpd:ignore-end` around a copy. The docs to read first
  are those of ESLint, typescript-eslint, TypeScript, Prettier, Vitest, knip and jscpd
- Never write `@ts-ignore`: TypeScript reports an `@ts-expect-error` that hides no error, and
  never an `@ts-ignore`, which then stays after its reason is gone
- An ESLint directive names its rules, and ESLint reads the reason after ` -- `. TypeScript, the
  coverage hints and jscpd read their directive with the reason after it; write a coverage hint's
  reason after ` -- ` too. Prettier reads `// prettier-ignore` only when it stands alone, so its
  reason goes on the comment lines above. A test call takes no reason, so a skipped test's reason
  goes on the comment lines above it, and says the outside condition that makes the test
  impossible here
- The line length is 100 columns. For example, a reason too long for its line:
  ```typescript
  // The boot banner prints before the logger module loads.
  // Tried logger.info, the rule's fix, but the logger reads the config this banner reports on.
  // eslint-disable-next-line no-console
  console.log(`config loaded from ${source}`);
  ```
- A loosened config is an entry a project adds to `eslint.config.js` (a rule set to `off` or
  `warn`, or a path under `ignores`), `tsconfig.json` (a strict option set to `false`, an option
  such as `skipLibCheck` set to `true`, or a path under `exclude`), `knip.js` (an `ignore` list),
  `vitest.config.ts` (a path under `exclude`, a lower coverage threshold, or `passWithNoTests`),
  or `.prettierignore` (any path); and the same done by taking away: the spread of the base, an
  `extends`, a rule, a threshold, or a folder under `include`
- knip reads a `knip.json` before `knip.js`, so a `knip.json` replaces the seeded settings whole:
  never add one
- The secret scan, gitleaks, skips a finding whose line holds `gitleaks:allow`, in a file of any
  type, and one whose fingerprint `.gitleaksignore` lists. In `.gitleaks.toml`, an entry under
  `commits`, `paths`, `regexes` or `stopwords` skips the findings it matches, one under
  `disabledRules` skips a rule, and a file without `useDefault = true` under `[extend]` drops
  gitleaks's own rules. The docs to read first are gitleaks's. Skip only a value that is not a
  secret: revoke a real secret and take it out of the code
- gitleaks reads `gitleaks:allow` only on the finding's own line, so its reason goes after it
  there, or on the comment lines above when that line would pass 100 columns. gitleaks reads a
  whole `.gitleaksignore` line as the fingerprint, so a fingerprint's reason goes on the comment
  lines above it
