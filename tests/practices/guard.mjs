// The agentic guard's part of each case: the edit it hands the checks, and the answer it gives.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findings } from '../../template/.claude/hooks/stack/practices/checks.mjs';

export const STOP = 'stop';
export const SILENT = 'silent';

export const APP = 'src/features/orders/OrderList.tsx';
export const MODULE = 'src/shared/utils/money.ts';
export const TEST_FILE = 'tests/features/orders/OrderList.test.tsx';

// A reason in the form the rules give follows the why with one of these per alternative.
export const TRIED = 'Tried the fix the rule gives, but it breaks the callers.';

// One test per case, named after it: each row is the case's name, then the values `check` takes.
export function cases(group, rows, check) {
  for (const [name, ...values] of rows) test(`${group}: ${name}`, () => check(...values));
}

// An Edit of a file that holds `file`, or exactly oldString.
export function editCall(rel, oldString, newString, file) {
  const onDisk = file ?? oldString;
  return editBetween(rel, onDisk, oldString ? onDisk.replace(oldString, newString) : newString);
}

export function writeCall(rel, content, onDisk = '') {
  return editBetween(rel, onDisk, content);
}

// A set difference on trimmed lines, as the guard computes it.
function editBetween(rel, before, after) {
  const old = before.split('\n');
  const fresh = after.split('\n');
  const oldLines = new Set(old.map((line) => line.trim()));
  return {
    rel,
    old,
    new: fresh,
    addedAt: new Set(fresh.flatMap((line, at) => (oldLines.has(line.trim()) ? [] : [at]))),
  };
}

export function answer(edit) {
  const [finding] = findings(edit);
  return finding?.level ?? SILENT;
}

export function says(edit) {
  return [...findings(edit)].map((finding) => finding.text).join('\n');
}

export function answers(edit, want) {
  assert.equal(answer(edit), want, says(edit));
}
