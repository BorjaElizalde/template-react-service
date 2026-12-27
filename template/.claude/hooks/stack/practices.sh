#!/usr/bin/env bash
# From the react-service template: change the template, not this copy.
# The react-service layer's practice checks, which the agentic layer runs on each Edit and Write,
# and in /gate on each file that the branch changes: the edit as JSON on stdin, one JSON finding per
# line on stdout. They run on Node, with no package of their own: they read a script or a tsconfig
# with the project's typescript package, and every other file with none. Node finds this checkout's
# by itself, and NODE_PATH names the main checkout's for a worktree that has none. A checkout that
# reaches neither installs its own dependencies on the first edit that needs typescript, as its
# first commit would.
HERE="$(cd "$(dirname "$0")" && pwd)"
NODE_PATH="$(bash "$HERE/main-checkout.sh" "$HERE")/node_modules" exec node "$HERE/practices/main.mjs"
