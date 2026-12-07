import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';

const SCRIPT = resolve(import.meta.dirname, '../template/scripts/held-files.mjs');

// A repository whose first file, bin/run.sh, leaves a mark when it runs.
const repository = mkdtempSync(join(tmpdir(), 'held-files-'));
after(() => rmSync(repository, { recursive: true, force: true }));
spawnSync('git', ['init', '-q', repository]);
mkdirSync(join(repository, 'bin'));
writeFileSync(join(repository, 'bin/run.sh'), '#!/bin/sh\ntouch ran\n');
chmodSync(join(repository, 'bin/run.sh'), 0o755);
for (const file of ['a.ts', '-dash.ts', 'notes.md']) writeFileSync(join(repository, file), '');

function heldFiles(...args) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: repository,
    encoding: 'utf8',
  });
  const ran = existsSync(join(repository, 'ran'));
  rmSync(join(repository, 'ran'), { force: true });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, ran };
}

// git lists every file for no pathspec, and every file but those excluded for exclusions alone.
for (const [name, args] of [
  ['no --', ['*.sh', 'true']],
  ['no pathspec before --', ['--', 'echo']],
  ['exclusions alone before --', [':!a.ts', ':(exclude)notes.md', '--']],
]) {
  test(`a call with ${name} runs and lists nothing, and says how to call the script`, () => {
    const { status, stdout, stderr, ran } = heldFiles(...args);
    assert.deepEqual({ status, stdout, ran }, { status: 2, stdout: '', ran: false });
    assert.match(stderr, /^Usage: node scripts\/held-files\.mjs <pathspec>\.\.\. -- /);
  });
}

test('a pathspec that starts with a dash is a pathspec, not an option', () => {
  assert.deepEqual(heldFiles('-dash.ts', '--').stdout, '-dash.ts\0');
});

test('a command runs on the files of the kinds given, after a --', () => {
  assert.deepEqual(heldFiles('*.ts', ':!a.ts', '--', 'echo').stdout, '-- -dash.ts\n');
});
