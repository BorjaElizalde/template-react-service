# The template-agentic version this repository applies to itself and a release bundles: the one its
# answers record, or AGENTIC_SRC at AGENTIC_REF on make's command line, to test an unreleased change
# from a local clone. Not ?=: export puts both in the environment of every session make claude
# starts, which would then render the version current at its start.
answer = $(shell sed -n "s/^$(1): '\{0,1\}\([^']*\)'\{0,1\}$$/\1/p" .copier-answers.agentic.yaml)
export AGENTIC_SRC := $(call answer,_src_path)
export AGENTIC_REF := $(call answer,_commit)

include .claude/agentic.mk

# npm writes this file last in each install, so it is newer than the manifests it installed.
INSTALLED := node_modules/.package-lock.json

$(INSTALLED): package.json package-lock.json
	npm ci
	@touch $@

.PHONY: gate release-tag
# Needs uv, git 2.54 or later and jq beside Node: the render test copies a release into a project
# and runs its gate. That gate opens a browser, so on Linux it also needs what
# npx playwright install-deps installs.
gate: $(INSTALLED) ## Test this template.
	@node --test "tests/**/*.test.mjs"

release-tag: ## Push TAG, a release of this tree with template-agentic bundled in.
	@clone="$$(mktemp -d)" && trap 'rm -rf "$$clone"' EXIT && \
	  git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$$AGENTIC_REF" "$$AGENTIC_SRC" "$$clone" && \
	  bash "$$clone/release.sh" "$(TAG)"
