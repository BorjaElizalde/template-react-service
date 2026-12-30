#!/usr/bin/env bash
# From the react-service template: change the template, not this copy.
# The agentic layer's after-edit hook point: format the file Claude edits. A file left unformatted
# fails `prettier --check` when `make gate` runs mid-turn.

set -u
HOOK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Project root holds package.json; it is three levels up from .claude/hooks/stack/.
PROJECT_DIR="$(cd "${HOOK_DIR}/../../.." && pwd)"

FILE_PATH=$(jq -r '.tool_input.file_path // ""' 2>/dev/null || true)
[ -n "$FILE_PATH" ] && [ -f "$FILE_PATH" ] || exit 0
# A path-prefix test would miss linked worktrees, where all feature work happens.
# Formatting is never worth blocking an edit; always exit 0.
FILE_DIR="$(dirname "$FILE_PATH")"
REPO="$(git -C "$PROJECT_DIR" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
FILE_REPO="$(git -C "$FILE_DIR" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
[ -n "$REPO" ] && [ "$FILE_REPO" = "$REPO" ] || exit 0
# Only the files the gate formats, as its make lists them, each name compared whole: prettier
# formats any path it is given, even one the gate leaves out.
TOP="$(git -C "$FILE_DIR" rev-parse --show-toplevel)"
REL="$(git -C "$FILE_DIR" rev-parse --show-prefix)$(basename "$FILE_PATH")"
make -s -C "$TOP" formatted-files 2>/dev/null | grep -qzxF -- "$REL" || exit 0

# A new worktree has no node_modules until its first make gate, so the main checkout's prettier
# formats there.
# git lists a submodule's git data folder as its first worktree; that folder records the checkout
# in core.worktree, which --show-toplevel reads there. A repository's .git records none.
MAIN_CHECKOUT="$(git -C "$REPO" rev-parse --show-toplevel 2>/dev/null ||
  git -C "$PROJECT_DIR" worktree list --porcelain | sed -n '1s/^worktree //p')"
for checkout in "$PROJECT_DIR" "$MAIN_CHECKOUT"; do
  PRETTIER="$checkout/node_modules/.bin/prettier"
  [ -x "$PRETTIER" ] || continue
  # From the file's own checkout, whose .prettierignore names what the gate leaves as written.
  ( cd "$TOP" &&
    "$PRETTIER" --ignore-path .prettierignore --write "$FILE_PATH" >/dev/null 2>&1 ) || true
  break
done
exit 0
