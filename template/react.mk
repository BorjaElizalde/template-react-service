# From the react-service template: change the template, not this copy.
# The gate, included by the project's Makefile: /gate and CI run make gate.
# The include is here, not in the project's Makefile, which an update never changes.
include .claude/agentic.mk

# The clone's commit hook, which its worktrees share; empty outside git.
COMMIT_HOOK := $(shell git rev-parse --git-path hooks/pre-commit 2>/dev/null)
BIN := node_modules/.bin
# npm writes this file last in each install, so it is newer than the manifests it installed.
INSTALLED := node_modules/.package-lock.json

.PHONY: lint lint-check typecheck dead-code placement duplication security test gate

# A Copier task would install the hooks on copy, but Copier then refuses each Renovate update:
# Mend's Renovate app never passes --trust.
$(COMMIT_HOOK):
	uvx --quiet pre-commit install

claude: $(COMMIT_HOOK)

package-lock.json:
	npm install --package-lock-only

# npm ci installs what the lockfile names and fails when package.json asks for anything else.
$(INSTALLED): package.json package-lock.json
	npm ci
	@touch $@

lint lint-check typecheck dead-code duplication test: $(INSTALLED)

# The template's own files at the project's root. The template's tests check them, so prettier and
# jscpd leave them out: a project whose tool is newer than the template's could not fix them.
TEMPLATE_FILES := eslint.base.js knip.base.js tsconfig.base.json .jscpd.json eslint-rules \
  scripts/placement-audit.mjs
# The files git holds or would add, of the kinds given, and that are on disk. prettier and jscpd
# take them by name: in a folder it walks, each skips a file that a .gitignore lists. No check
# reads .claude/, which holds the harness.
held = $(wildcard $(shell git ls-files --cached --others --exclude-standard -- $(1) ':!.claude' \
  $(TEMPLATE_FILES:%=':!%')))
CODE := '*.ts' '*.tsx' '*.js' '*.jsx' '*.mjs' '*.cjs'
CODE_FILES = $(call held,$(CODE))
FORMATTED_FILES = $(call held,$(CODE) '*.css' '*.json' '*.md')
# --ignore-path keeps prettier from reading .gitignore for a named file.
PRETTIER := $(BIN)/prettier --ignore-path .prettierignore --log-level warn

lint: ## Fix what ESLint can fix, and format every file.
	$(BIN)/eslint --fix .
	$(PRETTIER) --write $(FORMATTED_FILES)

lint-check: ## Check ESLint's rules and the format, and change no file.
	$(BIN)/eslint --max-warnings 0 .
	$(PRETTIER) --check $(FORMATTED_FILES)

typecheck: ## Check the types with tsc.
	$(BIN)/tsc --noEmit

dead-code: ## Fail on a file, an export or a dependency that nothing uses, with knip.
	$(BIN)/knip

placement: ## Fail on a src/shared file that fewer than two consumers reach.
	node scripts/placement-audit.mjs

# jscpd reads .jscpd.json.
duplication: ## Fail on a block of code written twice, with jscpd.
	@$(BIN)/jscpd $(CODE_FILES) || { echo "For each copy jscpd lists: delete the copy that should not exist" \
	  "first; else call the code's existing owner; extract a shared function only last. A copy" \
	  "that must stay goes between // jscpd:ignore-start and // jscpd:ignore-end, with its reason" \
	  "(.claude/rules/)."; exit 1; }

# The whole tree, not only what ships: the build tools write every byte that ships.
security: package-lock.json ## Fail on a dependency with a known vulnerability, of moderate severity or higher.
	npm audit --audit-level=moderate

# No tests/ skips Vitest. An empty tests/ still fails it: a mistake, not a choice.
test: ## Run Vitest with coverage, or skip it when there is no tests/ folder.
ifeq ($(wildcard tests),)
	@echo "vitest skipped: no tests/ folder"
else
	$(BIN)/vitest run --coverage
endif

gate: lint-check typecheck dead-code placement duplication security test ## Run every local check.
	@echo "All gate checks passed!"
