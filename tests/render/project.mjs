// What the render tests share: the project that setup.mjs builds, the commands they run in it, and
// ways to change its files for the time of one check.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '../..');
export const ANSWERS = '.copier-answers.react-service.yaml';
// The target of the install that make gate runs first.
export const INSTALLED = 'node_modules/.package-lock.json';

// Each part that copier.yaml asks about, with what only its rule file names.
export const PARTS = {
  'data-layer': /TanStack|queryOptions|cacheTiers/,
  'design-system': /Tailwind|design token|<Heading/,
  observability: /Sentry/,
  translations: /messages catalog|formatters/,
};
// A commit hook that a project adds after the template's.
export const OWN_HOOK =
  '  - repo: local\n    hooks:\n      - id: no-forbidden-word\n        name: no forbidden word\n' +
  '        entry: forbidden\n        language: pygrep\n        types: [ts]\n';

export const APP = {
  'index.html':
    '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n' +
    '    <title>web-app</title>\n  </head>\n  <body>\n    <div id="root"></div>\n' +
    '    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n',
  'src/main.tsx':
    "import { App } from '@app/App';\nimport { StrictMode } from 'react';\n" +
    "import { createRoot } from 'react-dom/client';\n\n" +
    "const root = document.getElementById('root');\nif (root) {\n" +
    '  createRoot(root).render(\n    <StrictMode>\n      <App />\n    </StrictMode>,\n  );\n}\n',
  'src/app/App.tsx':
    "import { double } from '@app/double';\n\n" +
    'export function App() {\n  return <p>{double(21)}</p>;\n}\n',
  'src/app/double.ts': 'export function double(value: number): number {\n  return value * 2;\n}\n',
  'tests/app/double.test.ts':
    "import { double } from '@app/double';\nimport { describe, expect, it } from 'vitest';\n\n" +
    "describe('double', () => {\n  it('doubles a number', () => {\n" +
    '    expect(double(21)).toBe(42);\n  });\n});\n',
};
export const UNFORMATTED = 'export const x=1\n';
export const FORMATTED = 'export const x = 1;\n';
export const UNUSED = 'const unused = 1;\n';
export const component = (name, markup) => `export function ${name}() {\n  return ${markup};\n}\n`;

// A module of each name that make or a shell splits, drops, or reads as code: a space, a letter
// outside ASCII, a $, parentheses, brackets and a quote; and of each TypeScript extension. Each
// exports the name it maps to.
export const NAMED_MODULES = {
  'src/app/Order List.ts': 'orderList',
  'src/app/guía.ts': 'guide',
  'src/app/posts.$postId.ts': 'post',
  'src/app/(auth)/login.ts': 'login',
  'src/app/[id].ts': 'id',
  "src/app/it's.ts": 'its',
  'src/app/total.mts': 'total',
  'src/app/count.cts': 'count',
};
// At the root, where a tool reads a word that starts with a dash as an option.
export const DASHED = '-dash.ts';

// Vite's scaffold keeps a tsconfig.json that only references the tsconfig of each folder.
export const SPLIT_TSCONFIG = {
  'tsconfig.json': JSON.stringify({
    files: [],
    references: [{ path: './tsconfig.app.json' }, { path: './tsconfig.test.json' }],
  }),
  'tsconfig.app.json': JSON.stringify({ extends: './tsconfig.base.json', include: ['src'] }),
  'tsconfig.test.json': JSON.stringify({ extends: './tsconfig.base.json', include: ['tests'] }),
};

// What setup.mjs built, which a test file reads and never changes.
export const rendered = (name) => join(process.env.RENDERED, name);

export const newFolder = (name) => mkdtempSync(rendered(`${name}-`));

// A copy of the installed project, for the caller to change. It keeps each file's time, which tells
// make that the install is newer than the manifests.
export function projectCopy(name) {
  const copy = join(newFolder(name), 'project');
  cpSync(rendered('project'), copy, {
    recursive: true,
    verbatimSymlinks: true,
    preserveTimestamps: true,
  });
  return copy;
}

// What the Build workflow does on a merge to main.
export function build(versions, tag, ...makeVariables) {
  const clone = join(newFolder('build'), tag);
  git(
    versions,
    'clone',
    '--quiet',
    '--depth',
    '1',
    '--branch',
    'main',
    `file://${versions}`,
    clone,
  );
  run('make', ['-s', '-C', clone, 'release-tag', `TAG=${tag}`, ...makeVariables]);
}

export function outcome(command, args, options = {}) {
  const { status, stdout, stderr } = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
  return { ok: status === 0, stdout, output: `${stdout}${stderr}` };
}

export function run(command, args, options) {
  const { ok, stdout, output } = outcome(command, args, options);
  assert.ok(ok, `${command} ${args.join(' ')}\n${output}`);
  return stdout;
}

export const make = (project, ...args) => outcome('make', ['-s', '-C', project, ...args]);

export function assertMakes(project, target) {
  const { ok, output } = make(project, target);
  assert.ok(ok, `make ${target} failed\n${output}`);
}

export function assertFails(project, target) {
  const { ok, output } = make(project, target);
  assert.ok(!ok, `make ${target} passed\n${output}`);
}

export function git(repository, ...args) {
  return run('git', ['-C', repository, ...args]);
}

export function commit(repository, message) {
  git(repository, 'add', '-A');
  git(repository, 'commit', '-qm', message);
}

// A copy or an update with each answer that has no default.
export function copier(command, ...args) {
  const options = typeof args.at(-1) === 'object' ? args.pop() : {};
  const answers = ['--data', 'issues_repo=acme/tasks', '--data', 'package_name=web-app'];
  const asked = command === 'copy' ? answers : [];
  run('uvx', ['--quiet', 'copier', command, '--quiet', '--defaults', ...asked, ...args], options);
}

// What the project's ESLint reports: the rule ids by file.
export function rulesESLintReports(project, ...args) {
  const { stdout } = outcome('node_modules/.bin/eslint', ['--format', 'json', ...args], {
    cwd: project,
  });
  return Object.fromEntries(
    JSON.parse(stdout).map((result) => [
      relative(project, result.filePath),
      result.messages.map((message) => message.ruleId),
    ]),
  );
}

// A function whose copy spans `lines` lines: the names and the returns differ, so jscpd's copy
// starts after the name and ends in the return line.
export function block(name, lines, returned) {
  const adds = ['amount', 'tax', 'fee', 'tip'].slice(0, lines - 7);
  const code = [
    `export function ${name}(orders: Record<string, number>[]): number[] {`,
    '  const totals: number[] = [];',
    '  for (const order of orders) {',
    '    const key = order.customer ?? 0;',
    '    totals[key] = totals[key] ?? 0;',
    ...adds.map((add) => `    totals[key] += order.${add} ?? 0;`),
    '  }',
    `  return ${returned};`,
    '}',
  ];
  return code.map((line) => `${line}\n`).join('');
}

export function twice(lines) {
  return `${block('totalA', lines, 'totals')}\n${block('totalB', lines, '[...totals]')}`;
}

export function lines(file) {
  return readFileSync(file, 'utf8').split('\n');
}

export function writeFiles(folder, sources) {
  for (const [file, content] of Object.entries(sources)) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), content);
  }
}

// Runs `check` while the project holds the files, then takes them, and each folder they made, away.
export function withFiles(project, sources, check) {
  const made = [];
  for (const file of Object.keys(sources)) {
    let folder = dirname(join(project, file));
    while (!existsSync(folder)) {
      made.push(folder);
      folder = dirname(folder);
    }
  }
  writeFiles(project, sources);
  try {
    return check();
  } finally {
    for (const file of Object.keys(sources)) rmSync(join(project, file), { force: true });
    for (const folder of made) rmSync(folder, { recursive: true, force: true });
  }
}

// Runs `check` while the file holds what `change` makes of its text, then writes the text back.
export function withChanged(project, file, change, check) {
  const path = join(project, file);
  const text = readFileSync(path, 'utf8');
  writeFileSync(path, change(text));
  try {
    return check();
  } finally {
    writeFileSync(path, text);
  }
}

// Runs `check` while the project holds the files, with the tsconfig.json among them in place of its
// own.
export function withTsconfig(project, { 'tsconfig.json': tsconfig, ...sources }, check) {
  return withChanged(
    project,
    'tsconfig.json',
    () => tsconfig,
    () => withFiles(project, sources, check),
  );
}

// git's index holds the file even when a .gitignore lists it.
export function withStaged(project, file, content, check) {
  writeFiles(project, { [file]: content });
  git(project, 'add', '-f', file);
  try {
    return check();
  } finally {
    git(project, 'rm', '-qf', file);
  }
}

export function withWorktree(repository, check) {
  const checkout = join(newFolder('worktree'), 'checkout');
  git(repository, 'worktree', 'add', '-q', '--detach', checkout);
  try {
    return check(checkout);
  } finally {
    git(repository, 'worktree', 'remove', '--force', checkout);
  }
}

// The files under root, as paths from it, but for those in a folder or of a name that is excluded.
export function files(root, ...excluded) {
  const entries = readdirSync(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .filter((file) => !file.split('/').some((part) => excluded.includes(part)))
    .sort();
}

export function sameBytes(left, right) {
  return existsSync(left) && existsSync(right) && readFileSync(left).equals(readFileSync(right));
}

// A NUL byte marks a binary file, which grep -I, and so each text check, skips.
export function textFiles(root) {
  return files(root, '.git', 'node_modules')
    .map((file) => [file, readFileSync(join(root, file))])
    .filter(([, data]) => !data.includes(0))
    .map(([file, data]) => [file, data.toString('utf8')]);
}
