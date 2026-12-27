import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  DASHED,
  FORMATTED,
  UNFORMATTED,
  git,
  newFolder,
  projectCopy,
  rendered,
  run,
  withWorktree,
  writeFiles,
} from './project.mjs';

const FORMAT_HOOK = '.claude/hooks/stack/format.sh';
const project = projectCopy('edit-hooks');

// Claude Code gives an after-edit hook the edit's input as JSON on stdin.
function afterAnEdit(hook, folder, file, content) {
  writeFiles(folder, { [file]: content });
  const input = JSON.stringify({ tool_input: { file_path: join(folder, file) } });
  run('bash', [hook], { input });
  return readFileSync(join(folder, file), 'utf8');
}

for (const [name, file, content, formatted] of [
  ['a TypeScript file', 'src/app/case.ts', UNFORMATTED, FORMATTED],
  ['a JSON file', 'case.json', '{"a":1}\n', '{ "a": 1 }\n'],
  ['a name that starts with a dash', DASHED, UNFORMATTED, FORMATTED],
  [
    'a name that a shell splits or a pattern reads',
    'src/app/[id] of $x.ts',
    UNFORMATTED,
    FORMATTED,
  ],
]) {
  test(`the format hook formats a file the gate formats: ${name}`, () => {
    const hook = join(project, FORMAT_HOOK);
    assert.equal(afterAnEdit(hook, project, file, content), formatted);
  });
}

test("the format hook of the main checkout and a worktree's own format a file in the worktree", () => {
  withWorktree(project, (checkout) => {
    for (const hooksOf of [project, checkout]) {
      const hook = join(hooksOf, FORMAT_HOOK);
      assert.equal(afterAnEdit(hook, checkout, 'src/app/case.ts', UNFORMATTED), FORMATTED);
    }
  });
});

// Another repository, whose Makefile lists its files too. A clone is its own main checkout: no
// checkout it reaches has node_modules.
const clone = newFolder('clone');
git(rendered('project'), 'clone', '--quiet', '.', clone);
writeFiles(project, { '.prettierignore': 'ignored.ts\n' });
for (const [name, folder, file, content] of [
  ['one the gate leaves out', project, '.claude/case.ts', UNFORMATTED],
  ['one .prettierignore lists', project, 'ignored.ts', UNFORMATTED],
  ['one in another repository', clone, 'case.ts', UNFORMATTED],
  ['one Prettier cannot parse', project, 'src/app/broken.ts', 'export const x = (;\n'],
]) {
  test(`the format hook leaves any other file as written: ${name}`, () => {
    assert.equal(afterAnEdit(join(project, FORMAT_HOOK), folder, file, content), content);
  });
}

// The hook asks make on each edit, also before the first install.
test('make formatted-files runs the listing alone, with no install or build', () => {
  const recipe = run('make', ['-n', '-s', '-C', project, 'formatted-files']);
  assert.match(recipe, /^node scripts\/held-files\.mjs [^\n]*--\n$/);
});

const SKIP = "// @ts-ignore\nexport const count: number = 'three';\n";

test('the practices guard refuses an edit that skips a check with no reason', () => {
  assert.equal(decisionOnAWrite(project, 'src/app/skip.ts', SKIP), 'deny');
  assert.equal(decisionOnAWrite(project, 'src/app/plain.ts', FORMATTED), 'none');
});

test("in a worktree with no node_modules, the guard reads with the main checkout's", () => {
  withWorktree(project, (checkout) => {
    assert.equal(decisionOnAWrite(checkout, 'src/app/skip.ts', SKIP), 'deny');
    assert.ok(!existsSync(join(checkout, 'node_modules')));
  });
});

test('in a clone with no node_modules, the guard installs them to check a script, and not a Makefile', () => {
  const commented = '# The dev server.\ndev:\n\tvite\n';
  assert.equal(decisionOnAWrite(clone, 'Makefile', commented), 'remind');
  assert.ok(!existsSync(join(clone, 'node_modules')));
  assert.equal(decisionOnAWrite(clone, 'src/app/skip.ts', SKIP), 'deny');
  assert.ok(existsSync(join(clone, 'node_modules/.package-lock.json')));
});

// The answer of the guard settings.json runs before a Write, as Claude Code runs it.
function decisionOnAWrite(checkout, file, content) {
  const settings = JSON.parse(readFileSync(join(checkout, '.claude/settings.json'), 'utf8'));
  const commands = settings.hooks.PreToolUse.flatMap((entry) => entry.hooks).map(
    (hook) => hook.command,
  );
  const guard = commands.find((command) => command.includes('practices/guard.sh'));
  const write = { tool_input: { file_path: join(checkout, file), content } };
  const env = { ...process.env, CLAUDE_PROJECT_DIR: checkout };
  const answer = run('sh', ['-c', guard], { input: JSON.stringify(write), env });
  if (!answer.trim()) return 'none';
  return JSON.parse(answer).hookSpecificOutput.permissionDecision ?? 'remind';
}
