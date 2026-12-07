# From the react-service template: change the template, not this copy.
# The gate, included by the project's Makefile: /gate and CI run make gate.
# The include is here, not in the project's Makefile, which an update never changes.
include .claude/agentic.mk

BIN := node_modules/.bin
# npm writes this file last in each install, so it is newer than the manifests it installed.
INSTALLED := node_modules/.package-lock.json

.PHONY: commit-hooks lint lint-check formatted-files typecheck dead-code placement duplication \
  test vulnerabilities gate

# A Copier task would install the hooks on copy, but Copier then refuses each Renovate update:
# Mend's Renovate app never passes --trust. The hook runs the Python of a uvx environment, which
# uv's cache may drop, so each start installs it again. pre-commit refuses while core.hooksPath is
# set, as husky sets it.
commit-hooks:
	uvx --quiet pre-commit install

claude: commit-hooks

package-lock.json:
	npm install --package-lock-only

# npm ci installs what the lockfile names and fails when package.json asks for anything else.
$(INSTALLED): package.json package-lock.json
	npm ci
	@touch $@

lint lint-check typecheck dead-code duplication test: $(INSTALLED)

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

# In GitHub Actions, a line that starts with ::warning:: shows as an annotation on the run.
ANNOTATION := $(if $(GITHUB_ACTIONS),::warning::)
# npm's --fetch-timeout leaves the connection to the OS, which gives up on a registry that never
# answers after 75 s or more, so Node stops the audit after 10 s.
AUDIT := node -e "require('node:child_process').spawnSync('npm', ['audit'], \
  { stdio: 'inherit', timeout: 10_000 })"

# The audit only warns: npm audit fails on a new advisory, on an advisory with no fix and on a
# registry error, and no PR causes any of them. Tried failing the gate on an advisory at
# --audit-level=moderate, but that fails a PR that changes no dependency.
vulnerabilities: package-lock.json ## Warn of each dependency with a known vulnerability.
	@summary="$$($(AUDIT) 2>/dev/null | grep -E '^(found )?[0-9]+ .*vulnerabilit')"; \
	  case "$$summary" in \
	    "found 0 vulnerabilities") echo "npm audit $$summary" ;; \
	    "") echo "$(ANNOTATION)npm audit could not run, so no dependency was checked:" \
	      "run npm audit to see why" ;; \
	    *) echo "$(ANNOTATION)npm audit found $$summary: run npm audit for the detail" ;; \
	  esac

gate: lint-check typecheck dead-code placement duplication test vulnerabilities ## Run every local check.
	@echo "All gate checks passed!"
