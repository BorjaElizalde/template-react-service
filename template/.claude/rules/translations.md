---
paths:
  - "src/**/*.{ts,tsx}"
---
[//]: # (From the react-service template: change the template, not this copy.)

# Translations (copy, formats)

- User-facing copy lives in the shared messages catalog or a feature's. An accessible name or
  description is user-facing copy too. `react-service/no-literal-string` checks this on each
  surface where the project's ESLint config turns it on
- Technical identifiers, URLs, format tokens, units and content a user created are not
  translated. A proper noun stays literal only when it is the same in every locale: the rule's
  `properNouns` option lists those
- A module of rich content for one locale is itself a catalog, and may hold literal JSX
- Keep a sentence whole, unless markup forces fragments. Fragments must still compose in every
  language
- Dates, numbers and currency go through `formatters.ts`, which takes the user's locale. Never
  fall back to the browser's locale for one the user reads
