#!/usr/bin/env bash
# From the react-service template: change the template, not this copy.
# Prints the main checkout of the checkout given. The stack's hooks run the project's tools from
# node_modules, and a new worktree has none until its first make gate, so a hook then runs the main
# checkout's.
# Usage: main-checkout.sh <checkout>
set -u

# git lists a submodule's git data folder as its first worktree; that folder records the checkout
# in core.worktree, which --show-toplevel reads there. A repository's .git records none.
common="$(git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || exit 0
git -C "$common" rev-parse --show-toplevel 2>/dev/null ||
  git -C "$1" worktree list --porcelain | sed -n '1s/^worktree //p'
