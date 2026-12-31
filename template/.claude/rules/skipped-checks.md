---
paths:
  - "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"
  - "**/knip.json"
  - "**/knip.jsonc"
  - "**/.knip.json"
  - "**/.knip.jsonc"
  - "**/.jscpd.json"
  - ".prettierignore"
  - ".gitleaksignore"
  - ".gitleaks.toml"
---
[//]: # (From the react-service template: change the template, not this copy.)

# Skipped checks

- TypeScript's skipped checks are an ESLint directive (`eslint-disable-next-line`,
  `eslint-disable-line`, `/* eslint-disable */`, or a rule set in `/* eslint ... */`; ESLint reads
  the last two only in a `/* */` comment), `@ts-expect-error`, `@ts-nocheck`,
  `// prettier-ignore`, a coverage hint (`/* v8 ignore next */`, with `if`, `else`, `file`, or
  `start` through `stop` in place of `next`, and `c8`, `istanbul` or `node:coverage` in place of
  `v8`), a test that Vitest or Playwright skips, runs alone or expects to fail, and
  `// jscpd:ignore-start` through `// jscpd:ignore-end` around a copy. The docs to read first are
  those of ESLint, typescript-eslint, TypeScript, Prettier, Vitest, Playwright, knip and jscpd
- Lint refuses each of these comments whose reason is missing or in another form, and an ESLint
  directive that names no rule (`react-service/skipped-checks`). It cannot tell whether a reason
  holds, and it reads no skipped test, no coverage hint outside a comment, no `gitleaks:allow` and
  no config file. Never set `react-service/skipped-checks` in a `/* eslint ... */` comment: lint
  cannot report the comment that switches it off
- Vitest's `ignore next` skips the one node of code after it, whatever number follows it. Vitest
  reads no `ignore end`: an `ignore start` skips up to the next `ignore stop`, else to the end of
  the file. It reads `ignore start` anywhere on a line, in a string too, and the reason for one
  outside a comment goes on the comment lines above
- Lint bans `@ts-ignore`: TypeScript reports an `@ts-expect-error` that hides no error, and never
  an `@ts-ignore`, which then stays after its reason is gone
- An ESLint directive names its rules, and ESLint reads the reason after ` -- `. TypeScript, the
  coverage hints and jscpd read their directive with the reason after it; write a coverage hint's
  reason after ` -- ` too. Prettier reads `// prettier-ignore` only when it stands alone, so its
  reason goes on the comment lines above. A skipped test's reason says the outside condition that
  makes the test impossible here. It goes in the description where the tool reads one, as in
  Playwright's `test.skip(condition, description)`, else on the comment lines above. In JSX, a
  comment line is `{/* <reason> */}`
- The line length is 100 columns. For example, a reason too long for its line:
  ```typescript
  // The boot banner prints before the logger module loads.
  // Tried logger.info, the rule's fix, but the logger reads the config this banner reports on.
  // eslint-disable-next-line no-console
  console.log(`config loaded from ${source}`);
  ```
- knip reads a `knip.json` before `knip.js`, so a `knip.json` replaces the seeded settings whole:
  never add one
- jscpd reads `.jscpd.json` only as plain JSON. With a comment in it, `make duplication` checks no
  copy: jscpd passes any copy or fails every run, by its version. So the reason for a setting there
  goes in an item added to its `"//"` list
- The secret scan, gitleaks, skips a finding whose line holds `gitleaks:allow`, in a file of any
  type, and one whose fingerprint `.gitleaksignore` lists. In `.gitleaks.toml`, an entry under
  `commits`, `paths`, `regexes` or `stopwords` skips the findings it matches, one under
  `disabledRules` skips a rule, and a file without `useDefault = true` under `[extend]` drops
  gitleaks's own rules. The docs to read first are gitleaks's. Skip only a value that is not a
  secret: revoke a real secret and take it out of the code
- gitleaks reads `gitleaks:allow` only on the finding's own line, so its reason goes after it
  there, or on the comment lines above when that line would pass 100 columns
- gitleaks reads a whole line of `.gitleaksignore` as the fingerprint, and Prettier a whole line of
  `.prettierignore` as the path, so the reason for either goes on the comment lines above it
