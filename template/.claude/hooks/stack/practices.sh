#!/usr/bin/env bash
# From the react-service template: change the template, not this copy.
# The react-service layer's practice checks, which the agentic practices guard runs on each Edit
# and Write: the edit as JSON on stdin, one JSON finding per line on stdout. They run on Node, with
# no package of their own: they read the code with the project's typescript package. Node finds
# this checkout's by itself, and NODE_PATH names the main checkout's for a worktree that has none.
HERE="$(cd "$(dirname "$0")" && pwd)"
NODE_PATH="$(bash "$HERE/main-checkout.sh" "$HERE")/node_modules" exec node "$HERE/practices/main.mjs"
