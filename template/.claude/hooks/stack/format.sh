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
# Only the files the gate formats: prettier formats any path it is given, even one the gate skips.
case "$FILE_PATH" in *.ts|*.tsx|*.js|*.jsx|*.mjs|*.cjs|*.css|*.json|*.md) ;; *) exit 0 ;; esac
# A path-prefix test would miss linked worktrees, where all feature work happens.
# Formatting is never worth blocking an edit; always exit 0.
FILE_DIR="$(dirname "$FILE_PATH")"
REPO="$(git -C "$PROJECT_DIR" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
FILE_REPO="$(git -C "$FILE_DIR" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
[ -n "$REPO" ] && [ "$FILE_REPO" = "$REPO" ] || exit 0
# The gate formats no file of the harness.
case "$(git -C "$FILE_DIR" rev-parse --show-prefix)" in .claude/*) exit 0 ;; esac

for checkout in "$PROJECT_DIR" "$(bash "$HOOK_DIR/main-checkout.sh" "$PROJECT_DIR")"; do
  PRETTIER="$checkout/node_modules/.bin/prettier"
  [ -x "$PRETTIER" ] || continue
  # From the file's own checkout, whose .prettierignore names what the gate leaves as written.
  ( cd "$(git -C "$FILE_DIR" rev-parse --show-toplevel)" &&
    "$PRETTIER" --ignore-path .prettierignore --write "$FILE_PATH" >/dev/null 2>&1 ) || true
  break
done
exit 0
