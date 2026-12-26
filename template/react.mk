# From the react-service template: change the template, not this copy.
# The gate, included by the project's Makefile: /gate and CI run make gate.
# The include is here, not in the project's Makefile, which an update never changes.
# A clone runs nothing extra for its setup. Each setup step it needs, such as the commit hooks, is
# a prerequisite of the target that runs when the need arises, here claude, so nobody has to
# remember to run it. The gate runs no setup step: there it would repeat at each run, and run in
# CI too, which needs none of it.
include .claude/agentic.mk

BIN := node_modules/.bin
# npm writes this file last in each install, so it is newer than the manifests it installed.
INSTALLED := node_modules/.package-lock.json

.PHONY: commit-hooks lint lint-check formatted-files typecheck dead-code placement duplication \
  test e2e vulnerabilities gate

# A Copier task would install the hooks on copy, but Copier then refuses each Renovate update:
# Mend's Renovate app never passes --trust. The hook runs the Python of a uvx environment, which
# uv's cache may drop, so each start installs it again. pre-commit refuses while core.hooksPath is
# set, as husky sets it.
# The npm install of an old branch that still has husky sets it for the whole clone, and git then
# skips the hook that pre-commit installed. Git 2.54 or later also runs a hook that its config
# names, whatever core.hooksPath says. While it is not set, the installed hook runs, and a second
# run would repeat every check. A branch without the template has no pre-commit config, so
# pre-commit would fail each commit there. The config's lines come first, since the install stops
# the target while core.hooksPath is set.
HOOK_WHILE_HOOKS_PATH_IS_SET := if git config core.hooksPath >/dev/null && \
  [ -f pre-commit.base.yaml ]; then uvx --quiet pre-commit run; fi
commit-hooks:
	git config hook.commit-hooks.command '$(HOOK_WHILE_HOOKS_PATH_IS_SET)'
	git config hook.commit-hooks.event pre-commit
	uvx --quiet pre-commit install

claude: commit-hooks

package-lock.json:
	npm install --package-lock-only

# npm ci installs what the lockfile names and fails when package.json asks for anything else.
$(INSTALLED): package.json package-lock.json
	npm ci
	@touch $@

lint lint-check typecheck dead-code duplication test e2e: $(INSTALLED)

# The template's own files at the project's root. The template's tests check them, so ESLint,
# prettier and jscpd leave them out: a project whose tool is newer than the template's could not
# fix them.
TEMPLATE_FILES := eslint.base.js knip.base.js vitest.base.ts tsconfig.base.json .jscpd.json \
  eslint-rules scripts/placement-audit.mjs scripts/held-files.mjs
# Runs the command after the pathspecs and `--` on the files git holds or would add that they
# match, each name an argument of its own. ESLint, prettier and jscpd take the files by name: in a
# folder it walks, ESLint reads a file that git ignores, and prettier and jscpd skip a committed
# file that a .gitignore lists. No check reads .claude/, which holds the harness.
HELD = node scripts/held-files.mjs ':!.claude' $(TEMPLATE_FILES:%=':!%')
CODE := '*.ts' '*.tsx' '*.mts' '*.cts' '*.js' '*.jsx' '*.mjs' '*.cjs'
FORMATTED = $(CODE) '*.css' '*.json' '*.md'
# --ignore-path keeps prettier from reading .gitignore for a named file.
PRETTIER := $(BIN)/prettier --ignore-path .prettierignore --log-level warn
# ESLint takes every file, and its config says which kinds it lints. --no-warn-ignored keeps it
# from warning on a named file that its config ignores or has no entry for, such as an image.
ESLINT := $(BIN)/eslint --no-warn-ignored

lint: ## Fix what ESLint can fix, and format every file.
	$(HELD) . -- $(ESLINT) --fix
	$(HELD) $(FORMATTED) -- $(PRETTIER) --write

lint-check: ## Check ESLint's rules and the format, and change no file.
	$(HELD) . -- $(ESLINT) --max-warnings 0
	$(HELD) $(FORMATTED) -- $(PRETTIER) --check

# The after-edit format hook formats a file only when this lists it: each file lint formats, ended
# by a NUL. It installs nothing, since the hook runs it on each edit.
formatted-files:
	@$(HELD) $(FORMATTED) --

# --force: tsc --build passes a program it checked before, though a dependency's types changed.
typecheck: ## Check the types of tsconfig.json and of each tsconfig it references, with tsc.
	$(BIN)/tsc --build --force --noEmit

dead-code: ## Fail on a file, an export or a dependency that nothing uses, with knip.
	$(BIN)/knip

placement: ## Fail on a src/shared file that fewer than two consumers reach.
	node scripts/placement-audit.mjs

# jscpd reads .jscpd.json.
duplication: ## Fail on a block of code written twice, with jscpd.
	@$(HELD) $(CODE) -- $(BIN)/jscpd || { echo "For each copy jscpd lists: delete the copy that should not exist" \
	  "first; else call the code's existing owner; extract a shared function only last. A copy" \
	  "that must stay goes between // jscpd:ignore-start and // jscpd:ignore-end, with its reason" \
	  "(.claude/rules/)."; exit 1; }

# No tests/ skips Vitest. An empty tests/ still fails it: a mistake, not a choice.
test: ## Run Vitest with coverage, or skip it when there is no tests/ folder.
ifeq ($(wildcard tests),)
	@echo "vitest skipped: no tests/ folder"
else
	$(BIN)/vitest run --coverage
endif

# --with-deps adds the browsers' system libraries with sudo, so only GitHub Actions runs it.
e2e: ## Run the end-to-end specs with Playwright, or skip them when there is no e2e/ folder.
ifeq ($(wildcard e2e),)
	@echo "playwright skipped: no e2e/ folder"
else
	$(BIN)/playwright install $(if $(GITHUB_ACTIONS),--with-deps)
	$(BIN)/playwright test --forbid-only
endif

# In GitHub Actions, a line that starts with ::error:: shows as an annotation on the run.
ANNOTATION := $(if $(GITHUB_ACTIONS),::error::)
# Runs the command after it, and fails it after 10 s. npm's --fetch-timeout leaves the connection
# to the OS, which gives up on a registry that never answers after 75 s or more.
WITHIN_10_S := node -e "const [command, ...args] = process.argv.slice(1); \
  process.exitCode = require('node:child_process').spawnSync(command, args, \
  { stdio: 'inherit', timeout: 10_000 }).status ?? 1"

# The audit reads the advisories of the day, so a new one fails the next PR, whatever it changes.
# A registry error fails it too: an audit that could not run checked no dependency.
vulnerabilities: package-lock.json ## Fail on a dependency with a known vulnerability of moderate severity or above, with npm audit.
	@$(WITHIN_10_S) npm audit --audit-level=moderate || { echo "$(ANNOTATION)npm audit failed." \
	  "For each vulnerability it lists: run npm audit fix, which installs a fixed version that" \
	  "package.json allows; else write a fixed version in package.json, in overrides for a package" \
	  "that only another one brings; else remove or replace the package that brings it. On a" \
	  "registry error or a timeout, run make vulnerabilities again."; exit 1; }

# In GitHub Actions, the Release checks workflow runs the specs once for each release, and the gate
# leaves them out: each merge into develop makes every open PR run its gate again. Tried caching the
# browsers, but restoring them takes about as long as the download. Tried only the specs a PR
# affects, with --only-changed, but it can miss one.
SPECS_LEFT_OUT := $(and $(GITHUB_ACTIONS),$(wildcard e2e))
gate: lint-check typecheck dead-code placement duplication test $(if $(SPECS_LEFT_OUT),,e2e) vulnerabilities ## Run every local check.
	@$(if $(SPECS_LEFT_OUT),echo "::notice::The end-to-end specs did not run: make e2e runs them.")
	@echo "All gate checks passed!"
