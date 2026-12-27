---
paths: ["tests/**"]
---

# Tests

`make gate` runs every test here. One run of ESLint, `tsc` or make in a project takes seconds, so
the number of runs sets the time of the gate.

- Add a test only when a likely mistake passes every other test.
- Add a case to a run that is already there, such as a file to one of the lists in
  `tests/render/lint.test.mjs`. Start a new run only when no other run can show the mistake.
- `tests/render/setup.mjs` installs one project before the tests start. Take a copy of it with
  `projectCopy`, instead of a new render and install.
