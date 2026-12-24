---
paths:
  - "src/**"
  - "tests/**"
---

# TypeScript conventions

## Memoization and identity

- Do not add `useMemo` or `useCallback` for speed: in a project that builds with React Compiler,
  the compiler memoizes, and in any project a measured slow render comes before a manual fix
- Keep manual memoization when stable identity is part of a contract a reader can observe: an
  effect dependency, a subscription, an imperative library, or a consumer that requires it. Say
  that contract in a comment beside the hook
- Correctness must not depend on memoization otherwise. A callback that needs stable identity
  only to stop an effect from looping shows that the effect has the wrong dependency or the wrong
  task
- A `useState` initializer only reads: a step that changes something outside, such as clearing
  the storage it read, goes in an effect. React can call the initializer again for the same mount,
  under `<StrictMode>` or when a child suspends during the first render, and keep the result of
  any call

## Comments and doc comments

- The comment rules in `.claude/rules/` hold for TypeScript: a comment says only what the code
  cannot show, and never restates a signature
- No `@param`, `@returns` or `@return` tag (`react-service/comment-discipline`): the signature
  already gives the names and types. What a tag would add, such as a unit or an edge case, goes in
  the description
- A doc comment is one line, unless the edge cases need more
- Never leave commented-out code: git keeps the history

## Components and structure

- Components are function declarations with typed props
- Define a named function at module level, in `src/` and in `tests/`, and pass it the values it
  needs. Only a component or a hook holds named functions of its own, and only those that read its
  props, state or other local values, such as an event handler. Lint reports one inside any other
  function (`no-restricted-syntax`)
- A feature is flat: no `ui/` or `layouts/` folder inside it
- A `*Base` component exists only while two or more sibling variants wrap it. The Base holds what
  the variants share, and each variant gives what differs. When the last sibling leaves, fold the
  Base into the variant that remains, in the same change
- `<Heading level={1|2|3}>` owns headings. Pick the level the document outline needs and let the
  size follow. When a surface needs another size, override it with a typography utility and keep
  the level

## Ownership and placement

- A feature owns the code that only it uses. Code with two or more consumers moves to `@shared`,
  where each feature counts as one consumer and the composition root as one
- Placement runs both ways: when a change leaves a `@shared` file with one consumer, that change
  moves the file to the consumer. `make placement` checks the whole graph
- `src/app` is the composition root: `App.tsx`, `routes.tsx`, and the chrome and boot modules
  that only they and `src/main.tsx` use. It imports any feature and `@shared`, and nothing imports
  `@app` back
- Work that spans features belongs in the composition root. Never skip the boundary rule to avoid
  placing code where it belongs
- Two implementations that look alike do not yet prove a shared abstraction. Extract the common
  concept only when its consumers share a real contract and must change together

## Complexity and extraction

- Judge complexity by concepts and responsibilities, never by line count, nesting depth or a
  number of helpers
- Split code where a responsibility has a name. Keep a long linear operation whole when a split
  would spread its invariants over several functions

## Duplicated code

- Fix each copy jscpd lists in this order: first delete the copy that should not exist; else call
  the code's existing owner; extract a shared function only last. Never extract a helper only to
  pass jscpd
- When you extract a shared function, move only the identical lines into it. Keep each copy's
  named function as an entry point that holds what differs and calls the shared one: a reader
  finds each behavior by its name
- Keep both copies only when they look alike but change for different reasons. Then the copy goes
  between `// jscpd:ignore-start` and `// jscpd:ignore-end`, with its reason in the form a skipped
  check's reason takes
