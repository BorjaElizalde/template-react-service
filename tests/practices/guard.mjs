// The agentic guard's part of each case: the edit it hands the checks, and the answer it gives.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findings } from '../../template/.claude/hooks/stack/practices/checks.mjs';

export const STOP = 'stop';
export const REMIND = 'remind';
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
  const freshLines = new Set(fresh.map((line) => line.trim()));
  return {
    rel,
    old,
    new: fresh,
    addedAt: new Set(fresh.flatMap((line, at) => (oldLines.has(line.trim()) ? [] : [at]))),
    removed: old.filter((line) => !freshLines.has(line.trim())),
  };
}

export function answer(edit) {
  const levels = new Set([...findings(edit)].map((finding) => finding.level));
  if (levels.has(STOP)) return STOP;
  return levels.has(REMIND) ? REMIND : SILENT;
}

// The text the guard answers with: the stops when there is one, else the reminds.
export function says(edit) {
  const found = [...findings(edit)];
  const stops = found.filter((finding) => finding.level === STOP);
  return (stops.length > 0 ? stops : found).map((finding) => finding.text).join('\n');
}

export function answers(edit, want) {
  assert.equal(answer(edit), want, says(edit));
}
