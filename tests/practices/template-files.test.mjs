import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

import { STOP, answer, writeCall } from './guard.mjs';

const TEMPLATE = resolve(import.meta.dirname, '../../template');
const SETTINGS = readFileSync(resolve(TEMPLATE, '../copier.yaml'), 'utf8');
const SEEDED = /^_skip_if_exists:\n((?: {2}- .+\n)+)/m.exec(SETTINGS)[1].match(/(?<=- ).+/g);

const files = execFileSync('git', ['ls-files'], { cwd: TEMPLATE, encoding: 'utf8' })
  .trim()
  .split('\n')
  .map((path) => ({
    rel: path.replace(/\.jinja$/, ''),
    content: readFileSync(join(TEMPLATE, path), 'utf8'),
  }));

function gateSkips({ content }) {
  const head = content.split('\n').slice(0, 3);
  return head.some((line) => line.includes('change the template, not this copy'));
}

test('/gate skips each file the template owns that the checks stop', () => {
  const stopped = files
    .filter(({ rel }) => !SEEDED.includes(rel))
    .filter(({ rel, content }) => answer(writeCall(rel, content)) === STOP);
  assert.notEqual(stopped.length, 0);
  assert.deepEqual(
    stopped.filter((file) => !gateSkips(file)).map(({ rel }) => rel),
    [],
  );
});

test('/gate checks each file the project owns after the first copy', () => {
  const seeded = files.filter(({ rel }) => SEEDED.includes(rel));
  assert.deepEqual(new Set(seeded.map(({ rel }) => rel)), new Set(SEEDED));
  assert.deepEqual(
    seeded.filter(gateSkips).map(({ rel }) => rel),
    [],
  );
});
