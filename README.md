<!-- This README says only what a person runs, edits and deletes to use the template. How a
template file works inside goes in that file's header comment. -->
# template-react-service

A [Copier](https://copier.readthedocs.io/) template that sets up agentic coding in a React
service. Each release bundles the Claude Code harness of `template-agentic` and adds the React
layer: the React and TypeScript rules and practice checks, a Prettier format hook, `make gate`,
which CI runs, commit hooks, and the ESLint, TypeScript, Prettier, knip and jscpd settings every
React service shares.

## Set up the machine

Set up each machine once, before the first copy. Windows works through WSL2 only.

On a Mac, install [Homebrew](https://brew.sh), which also installs Apple's command line tools with
git and make, then:

```bash
brew install jq gh tmux
```

On Windows, install WSL2 with Ubuntu from a PowerShell run as administrator, then restart:

```powershell
wsl --install
```

On Ubuntu, or in WSL2's Ubuntu, install these, with tmux 3.2 or later, then gh from
[GitHub's apt repository](https://github.com/cli/cli/blob/trunk/docs/install_linux.md#debian):
Ubuntu's own `gh` package is too old.

```bash
sudo apt update && sudo apt install -y git make jq tmux
```

In WSL2, keep repositories in the Linux home folder, such as `~/projects`: under `/mnt/c` every
tool is slow. Keep Windows awake while sessions run: in Settings > System > Power & battery >
Screen, sleep & hibernate timeouts, set it never to sleep when plugged in, or use
[PowerToys Awake](https://learn.microsoft.com/windows/powertoys/awake).

Then, on every machine, install [Node.js 24](https://nodejs.org/en/download), which brings npm,
then uv and Claude Code. Give git your name and email, and sign in to GitHub:

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
curl -fsSL https://claude.ai/install.sh | bash
git config --global user.name "Your Name"
git config --global user.email you@example.com
gh auth login
```

## Apply and update

Apply this template alone, never `template-agentic` beside it. In a repository that already has
files, read [A first copy into a repository with files](#a-first-copy-into-a-repository-with-files)
first. Copy the newest release, then update to each new one:

```bash
uvx copier copy https://github.com/BorjaElizalde/template-react-service.git .
uvx copier update -a .copier-answers.react-service.yaml
```

With Renovate, each release comes as an update PR.

The copy asks which parts the app has: a design system with Tailwind, server data with TanStack
Query, copy in a messages catalog, and error reports to Sentry. Each part brings its rule file in
`.claude/rules/`, and `design-system` also makes lint ban a raw heading and Tailwind's own colors
and sizes. No part brings a library or a component. Every part is picked at first, so take off the
ones the app does not have. To change the answer later, name every part the app has then:

```bash
uvx copier update -a .copier-answers.react-service.yaml --data 'parts=[data-layer, observability]'
```

The template brings the checks, not the app. The checks expect a Vite app with its code in `src/`,
its tests in `tests/` and its Playwright specs, if it has any, in `e2e/`: `src/app/` and
`src/main.tsx` start the app, `src/features/` holds the features, and `src/shared/` holds what two
or more of them use. The first install of the dependencies writes `package-lock.json`, whether
`make gate`, a commit or a Claude session runs it: commit it.

The template writes these files once and never updates them, so they are the project's: `Makefile`,
`package.json`, `tsconfig.json`, `eslint.config.js`, `knip.js`, `vitest.config.ts`, `.gitignore`,
`renovate.json` and `.claude/settings.project.json`. A first copy keeps the ones the repository
already has. When an update brings a target that the `Makefile` already has, delete the
`Makefile`'s. A `vitest.config.ts` that does not import `vitest.base.ts` gets no later change to
the Vitest settings the template shares: write it as the template's `vitest.config.ts`, with the
project's own settings in the second argument of `mergeConfig`.

Once per repository, make the settings on GitHub that `template-agentic`'s README lists in
[Set up the repository on GitHub](https://github.com/BorjaElizalde/template-agentic#set-up-the-repository-on-github).

### A first copy into a repository with files

A first copy into a repository that already has files replaces some of them, keeps others and adds
files beside them, and `make gate` runs only after a merge by hand. Commit the repository's files
before the copy, so that `git status` and `git diff` then show what the copy changed.

Run the copy at a terminal. Copier asks before it replaces each file that the template writes and
the repository has, such as `.claude/settings.json`, a rule in `.claude/rules/` or
`.github/workflows/gate.yaml`: answer yes, since the template owns these files and each update
changes them. With no terminal, as in a Claude session, Copier stops at its first question. Give
such a copy `--defaults --overwrite`, and `--data` for `issues_repo` and `package_name`, which have
no default, and for `parts`, whose default is every part. With `--defaults` alone, Copier stops at
the first file it would replace and leaves the repository half copied.

Then merge by hand, in three parts. `make claude` and `make gate` run once the `Makefile` includes
`react.mk`, and the merge is done when `make gate` passes.

- **The files the template writes once**: merge the template's copy into each one the copy kept,
  from `template/` at the release's tag. The `Makefile` gets `include react.mk`, and
  `package.json` each package of the template's `devDependencies`, such as `jscpd`, since
  `make gate` runs them. The `.gitignore` gets `*.tsbuildinfo`, since `make typecheck` writes these
  files, and `test-results/` and `playwright-report/`, since Playwright writes them. A
  `tsconfig.json` that holds only `references` keeps only them, and each tsconfig it references
  extends `tsconfig.base.json` instead, since `make typecheck` fails a tsconfig that has both files
  of its own and `references`.
- **The replaced files**: put what the project still needs from each, as `git diff` shows it, in
  the project's own files, as [Extend](#extend) says. A rule's text goes in a rule under another
  name, Claude Code settings and hooks in `.claude/settings.project.json`, and a CI job or step in
  a workflow of the project's own. The Gate action runs `make gate` with the job's token in
  `NODE_AUTH_TOKEN`, so a token that the replaced Gate workflow gave the install or the tests needs
  no workflow of the project's own: the install needs the `.npmrc` lines of **Dependencies** in
  [Extend](#extend), and a test reads `NODE_AUTH_TOKEN` in place of the variable that the replaced
  workflow set. A `paths-ignore` entry of the Gate workflow is an answer to
  `gate_paths_ignore`. The copy writes the template's `.pre-commit-config.yaml`: put the
  repository's own commit hooks back after `template-hooks`, and leave out those it already runs.
  Move the hooks of a tool that sets `core.hooksPath`, such as husky, there too, then remove the
  tool and unset `core.hooksPath` in each clone, since `make claude` stops while it is set. The
  install of an old branch that still has the tool sets it again, for every worktree of the clone.
  With git 2.54 or later, a commit then still runs the `pre-commit` hooks, but none of another
  stage, such as `commit-msg`. With an older git it runs no hook, and nothing says so. Ubuntu 26.04
  and earlier ship an older one: install git from
  [git's archive for Ubuntu](https://launchpad.net/~git-core/+archive/ubuntu/ppa) there.
- **The duplicates**: delete each file, target, npm script, setting and rule of the project's that
  does what one of the template's does, once what the project still needs from it is in the
  project's own files. Of two config files for one tool, the tool reads one and ignores the other:
  knip reads `knip.json` before `knip.js`, Prettier `.prettierrc.json` before `.prettierrc.yaml`,
  and Renovate `renovate.json` before `.github/renovate.json`. In `.claude/`, the skills, agents,
  rules and hooks of an older harness that do what the template's do under other names are
  duplicates too.

## Run the sessions

Start the main session with `make claude` in the repository. It runs in the repository's own tmux,
and each task's session runs in another window of it. Press `Ctrl-b`, then `w` to pick any window
from a list, or `n` and `p` for the next and the previous one.

In a git submodule of a parent repository that holds `.claude/workspace.conf`, the sessions run in
the parent's tmux instead, which every submodule of the parent shares. Each window's name there
ends with its repository's folder.

Closing the terminal stops no session: `make claude` in the repository brings them back. On WSL2,
if they stop anyway, set `instanceIdleTimeout=-1` under `[general]` in `%UserProfile%\.wslconfig`.
If the main session exits while task windows remain, open a window with `Ctrl-b`, then `c`, and
run `make claude` in the repository. If a commit fails with `` `pre-commit` not found ``, run
`make claude` in the repository: it installs the commit hooks again.

## Extend

Apart from the files it writes once and the project's hooks in `.pre-commit-config.yaml`, every file
the template writes is the template's: change it there, not in the project. A file the project adds
under a name the template doesn't use is the project's, and an update keeps it.

- **ESLint**: the project's entries go in `eslint.config.js`, after `...base`. An entry that sets
  `no-restricted-syntax`, `no-restricted-properties` or `no-restricted-imports` replaces the
  template's list, so start it from the list `eslint.base.js` exports: `restrictedSyntax`,
  `restrictedProperties` or `restrictedImports`. These lists and the base's other rules for the
  app, such as the React rules and `no-console`, reach only `src/` and `tests/`, so an entry that
  sets one of them gives `files: ['src/**', 'tests/**']`. An entry that sets `no-restricted-globals`
  for `src/` replaces the template's ban on Node's globals there, such as `Buffer` and `process`.
  `react-service/no-literal-string` is off until the project turns it on, for the folders whose copy
  is in a messages catalog.
- **TypeScript**, **knip** and **Vitest**: their settings go in `tsconfig.json`, `knip.js` and
  `vitest.config.ts`. `make typecheck` checks each file that `include` matches, whether git holds
  it or not, so a TypeScript file that git ignores and no file imports, such as a scratch file,
  goes in `exclude` in `tsconfig.json`.
- **Vite**: the build's plugins go in a `vite.config.ts` of the project's own, after `react()`, as
  `@vitejs/plugin-react`'s README shows, and `make test` runs them too. That file imports neither
  `vitest.base.ts` nor `vitest.config.ts`.
- **Playwright**: `make gate` leaves out the end-to-end specs in `e2e/`, so that it stays quick.
  `make e2e` runs them, and `make gate e2e` runs both. A session runs them once for each PR, just
  before it marks the PR ready, and CI once for each release: the `Release checks` workflow runs
  `make e2e` on the PR from `develop` into `staging`, and `/release` stops when it fails. Delete a
  `gate: e2e` line in the project's `Makefile`, since it would put the specs back in the gate.

  To have specs, add `@playwright/test` to `devDependencies`, and `@types/node` for the
  `process.env` that the config reads the app's port from. Write a `playwright.config.ts` with
  `testDir: 'e2e'`: without it, Playwright runs Vitest's tests in `tests/` too. The first run for
  each Playwright version downloads its browsers, about 500 MB. On Linux, run
  `npx playwright install-deps` once, for the system libraries the browsers need. The `.gitignore`
  lists `test-results/` and `playwright-report/`: add both to one that an older release wrote.

  A project that already runs its specs in a workflow of its own keeps one of the two, or they run
  twice for each release. When `make e2e` is all they need in CI, delete the project's. When they
  need more, such as a secret, delete `.github/workflows/release-checks.yaml`: an update does not
  bring it back.

  When the specs fail in CI, the run keeps `test-results/` and `playwright-report/` as the artifact
  `playwright`, for 90 days unless the repository's settings give another number. The files can
  hold what the app showed and sent during the run. Anyone who can read the repository can download
  them: in a public one, anyone signed in to GitHub.

  A person can still merge a PR whose check failed, unless a ruleset requires the check. Where
  `staging` has a ruleset, add `End-to-end specs` to its required checks.

- **Prettier**: a file it must leave as written goes in `.prettierignore`, with the reason the
  rules in `.claude/rules/` ask for.
- **jscpd**: a copy that must stay goes between `// jscpd:ignore-start` and `// jscpd:ignore-end`,
  with the reason the rules in `.claude/rules/` ask for.
- **gitleaks**: a finding that holds no secret goes in `.gitleaksignore` as the fingerprint gitleaks
  prints, with the reason the rules in `.claude/rules/` ask for.
- **npm audit**: `make gate` fails on a dependency with a known vulnerability of moderate severity
  or above. `npm audit fix` installs each fixed version that `package.json` allows. A fixed version
  outside that goes in `package.json`, in `overrides` for a package that only another one brings.
  npm has no list of advisories to accept, so a vulnerability that no version fixes fails the gate
  until the project removes or replaces the package that brings it.
- **Dependencies**, in `package.json`: the project's, with the versions of the template's tools.
  Renovate updates them in the project. A package from GitHub Packages needs these two lines in the
  project's `.npmrc`, with the package's scope in place of `@example`, since the Gate runs
  `make gate`, and so its install, with the job's token in `NODE_AUTH_TOKEN`:

  ```ini
  @example:registry=https://npm.pkg.github.com
  //npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
  ```

  A test that needs the token, such as one that pulls a private image from GitHub's container
  registry, reads it from `NODE_AUTH_TOKEN` too. A private package or image gives this repository
  the Read role under "Manage Actions access" in its settings, unless it is linked to this
  repository and inherits its access. On a developer's machine, the install and the tests read the
  same variable, and not a token in `~/.npmrc`: set it to a personal access token (classic) with the
  `read:packages` scope.

  ```bash
  export NODE_AUTH_TOKEN=<token>
  ```

  A registry that needs a secret of the project's own, such as a private package on npmjs.com, is
  not covered, since the Gate workflow passes the Gate action nothing.

- **The gate**, in the `Makefile`: add a check as one more prerequisite, `gate: my-check`, without
  redefining `gate`. When the check reads a file that a pattern of the `gate_paths_ignore` answer
  matches, take that pattern off: answer the question again on `uvx copier update`.
- **Commit hooks**, in `.pre-commit-config.yaml`: add the project's hooks after `template-hooks`.
- **Agents, skills and rules**: add the project's own in `.claude/agents/`, `.claude/skills/` and
  `.claude/rules/`. The main session and each task session load them. A step of the project's own
  in the task flow, such as one more reviewer, is an agent and a rule without `paths:` that tells a
  task session when to run it.
- **`CLAUDE.md`**: the project's. The template writes none.
- **Claude Code settings and hooks**, in `.claude/settings.project.json`: its permissions and hooks
  add to the template's. `make claude` and the task sessions load it. A session started with plain
  `claude` or from an IDE does not, and `.claude/settings.local.json` can't override its values. A
  hook that must run in every session, however it starts, goes in a plugin of the project's own: a
  folder under `.claude/skills/` with `.claude-plugin/plugin.json` and `hooks/hooks.json`.
- **Practice checks**: a project can't add its own yet. Ask for it in the template.
