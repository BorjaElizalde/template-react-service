import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

import {
  DASHED,
  FORMATTED,
  NAMED_MODULES,
  UNUSED,
  assertFails,
  assertMakes,
  block,
  git,
  make,
  outcome,
  projectCopy,
  run,
  twice,
  withChanged,
  withFiles,
  withStaged,
  writeFiles,
} from './project.mjs';

// A build config as plugin-react's README gives it, with a plugin that rewrites double's code, and a
// test that passes only on the code the build ships.
const BUILD_CONFIG =
  "import react from '@vitejs/plugin-react';\nimport { defineConfig } from 'vite';\n\n" +
  'export default defineConfig({\n  plugins: [\n    react(),\n    {\n' +
  "      name: 'double-by-adding',\n      transform: (code, id) =>\n" +
  "        id.endsWith('/src/app/double.ts') ? code.replace('value * 2', 'value + value') : null,\n" +
  '    },\n  ],\n});\n';
const BUILT_TEST =
  "import { double } from '@app/double';\nimport { expect, it } from 'vitest';\n\n" +
  "it('runs double as the build ships it', () => {\n" +
  "  expect(String(double)).toContain('value + value');\n});\n";
const FOCUSED =
  "import { double } from '@app/double';\nimport { describe, expect, it } from 'vitest';\n\n" +
  "describe('double', () => {\n  it.only('doubles a number', () => {\n" +
  "    expect(double(21)).toBe(42);\n  });\n  it('doubles zero', () => {\n" +
  '    expect(double(0)).toBe(1);\n  });\n});\n';
const LINT_AND_TYPE_ERRORS = "export const local: number = 'text';\nconsole.log(local);\n";
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const PLAYWRIGHT = 'node_modules/.bin/playwright';
// Stands in for Playwright, which a new project lacks: prints its arguments and fails the specs.
const FAILING_SPECS = '#!/bin/sh\necho "playwright $*"\n[ "$1" != test ]\n';
const OWN_TARGET = 'own: ## Check what only this project checks.\n\t@echo own ran\n\ngate: own\n';

const project = projectCopy('gate');

test('a new project passes make gate, which leaves no file that git shows', () => {
  assertMakes(project, 'gate');
  assert.equal(git(project, 'status', '--porcelain'), '');
});

// setup.mjs installs the project, so only this dry run shows that make gate does. make -W takes the
// file it names as changed.
test('make gate installs the dependencies and audits them', () => {
  const recipes = run('make', ['-n', '-C', project, '-W', 'package-lock.json', 'gate']);
  assert.ok(recipes.split('\n').includes('npm ci'), recipes);
  assert.ok(recipes.includes('npm audit --audit-level=moderate'), recipes);
});

// The registry out of reach stands for any input outside the commit, such as today's advisories,
// which the audit alone reads. make -o takes the target it names as made, and runs no recipe.
test('a grown project passes every leg of make gate but the audit, with the registry out of reach', () => {
  const grown = projectCopy('grown');
  // A check of the project's own, and a build config whose plugins the tests run.
  appendFileSync(join(grown, 'Makefile'), OWN_TARGET);
  writeFiles(grown, { 'vite.config.ts': BUILD_CONFIG, 'tests/app/built.test.ts': BUILT_TEST });
  // knip fails a module that nothing imports, and the base bans a relative import: a document
  // stands for the dash at the root.
  writeFiles(grown, { ...modulesOfEachName(), '-dash.md': '# Dash\n' });
  // The gate leaves this folder to make e2e, which fails here for want of Playwright.
  writeFiles(grown, { 'e2e/README.md': '# Specs\n' });
  // Files that git holds and ESLint does not lint, on which it warns when it is given them.
  const unlinted = { 'src/assets/logo.png': PNG_SIGNATURE, 'dist/held.js': UNUSED };
  writeFiles(grown, unlinted);
  git(grown, 'add', '-f', ...Object.keys(unlinted));
  // Files that git ignores, and tsc once tsconfig.json leaves them out.
  appendFileSync(join(grown, '.gitignore'), 'build/\n');
  run('node_modules/.bin/vite', ['build', '--outDir', 'build'], { cwd: grown });
  appendFileSync(join(grown, '.git/info/exclude'), 'src/generated/\n');
  writeFiles(grown, {
    'src/generated/local.ts': LINT_AND_TYPE_ERRORS,
    'tsconfig.json': '{\n  "extends": "./tsconfig.base.json",\n  "exclude": ["src/generated"]\n}\n',
  });
  // The template's tests check its own files, with the versions of the tools it seeds.
  appendFileSync(join(grown, 'vitest.base.ts'), `export const loose: any=1\n${twice(10)}`);
  appendFileSync(join(grown, 'eslint-rules/react-service.js'), 'const unused=1;\n');
  const settings = readFileSync(join(grown, '.jscpd.json'), 'utf8');
  writeFiles(grown, { '.jscpd.json': JSON.stringify(JSON.parse(settings)) });

  const offline = { ...process.env, npm_config_registry: 'http://127.0.0.1:9/' };
  const gate = ['-s', '-C', grown, '-o', 'vulnerabilities', 'gate'];
  const printed = run('make', gate, { env: offline });
  assert.ok(printed.split('\n').includes('own ran'), printed);
});

function modulesOfEachName() {
  const modules = Object.entries(NAMED_MODULES);
  const quoted = (text) => (text.includes("'") ? `"${text}"` : `'${text}'`);
  const specifier = (file) => `@app/${relative('src/app', file).replace(/\.ts$/, '')}`;
  const imports = modules.map(
    ([file, name]) => `import { ${name} } from ${quoted(specifier(file))};\n`,
  );
  const expects = modules.map(([, name]) => `    expect(${name}).toBe(1);\n`);
  return {
    ...Object.fromEntries(modules.map(([file, name]) => [file, `export const ${name} = 1;\n`])),
    'tests/app/names.test.ts':
      `${imports.join('')}import { describe, expect, it } from 'vitest';\n\n` +
      `describe('a module of each name', () => {\n  it('loads', () => {\n${expects.join('')}` +
      '  });\n});\n',
  };
}

test('make dead-code fails on a file nothing uses', () => {
  withFiles(project, { 'src/app/case.ts': FORMATTED }, () => assertFails(project, 'dead-code'));
});

test("make dead-code passes a vitest.config.ts of the project's own, which leaves vitest.base.ts unused", () => {
  const own = () => 'export default { test: { globals: true } };\n';
  withChanged(project, 'vitest.config.ts', own, () => assertMakes(project, 'dead-code'));
});

test('make placement fails on a src/shared file that fewer than two consumers reach', () => {
  withFiles(project, { 'src/shared/utils/case.ts': FORMATTED }, () => {
    assertFails(project, 'placement');
  });
});

// Vitest refuses a focused test by itself where CI or a CI provider's own variable, such as
// GITHUB_ACTIONS, is set, so this run has none of them.
test('make test fails on a focused test beside a failing one on a developer machine', () => {
  const env = { PATH: process.env.PATH, HOME: process.env.HOME };
  const { ok, output } = withFiles(project, { 'tests/app/focused.test.ts': FOCUSED }, () =>
    outcome('make', ['-s', '-C', project, 'test'], { env }),
  );
  assert.ok(!ok, output);
});

// Vitest's coverage parses each file that coverage.include matches as code. It logs a file it
// cannot parse with a stack, and leaves the file out of the report.
test('make test covers each kind of code in src/, and parses no other file there', () => {
  const extensions = ['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs'];
  const code = extensions.map((extension) => `src/app/module.${extension}`);
  const sources = {
    ...Object.fromEntries(code.map((file) => [file, FORMATTED])),
    'src/content/notes.md': '# Notes\n',
    'src/api/user.graphql': 'query User {\n  name\n}\n',
  };
  const { ok, output } = withFiles(project, sources, () => make(project, 'test'));
  assert.ok(ok, output);
  assert.ok(!output.includes('Failed to parse'), output);
  const report = JSON.parse(readFileSync(join(project, 'coverage/coverage-final.json'), 'utf8'));
  const reported = Object.keys(report).map((file) => relative(project, file));
  assert.deepEqual(
    code.filter((file) => !reported.includes(file)),
    [],
  );
});

test('a project with no tests/ and no e2e/ passes make test and make e2e, which say what they skipped', () => {
  const tests = join(project, 'tests');
  renameSync(tests, `${tests}-away`);
  const { ok, output } = make(project, 'test', 'e2e');
  renameSync(`${tests}-away`, tests);
  assert.ok(ok, output);
  assert.ok(output.includes('vitest skipped'), output);
  assert.ok(output.includes('playwright skipped'), output);
});

test('make e2e installs the browsers, runs the specs and fails with them', () => {
  const sources = { 'e2e/home.spec.ts': FORMATTED, [PLAYWRIGHT]: FAILING_SPECS };
  withFiles(project, sources, () => {
    chmodSync(join(project, PLAYWRIGHT), 0o755);
    const specs = 'playwright test --forbid-only';
    assert.deepEqual(commandsOfE2e(''), ['playwright install', specs]);
    assert.deepEqual(commandsOfE2e('true'), ['playwright install --with-deps', specs]);
  });
});

function commandsOfE2e(githubActions) {
  const env = { ...process.env, GITHUB_ACTIONS: githubActions };
  const { ok, output } = outcome('make', ['-s', '-C', project, 'e2e'], { env });
  assert.ok(!ok, `make e2e passed\n${output}`);
  return output.split('\n').filter((line) => line.startsWith('playwright '));
}

test("a new project's vitest.config.ts gives the settings of vitest.base.ts, and none of its own", async () => {
  const [config, base] = await Promise.all(
    ['vitest.config.ts', 'vitest.base.ts'].map(
      (file) => import(pathToFileURL(join(project, file))),
    ),
  );
  assert.deepEqual(config.default, base.default);
});

test("Vitest resolves each part of React's plugin once, with or without react() in a vite.config.ts", () => {
  const without = pluginsVitestResolves();
  const withBuild = withFiles(project, { 'vite.config.ts': BUILD_CONFIG }, pluginsVitestResolves);
  const react = (names) => names.filter((name) => name.startsWith('vite:react'));
  assert.deepEqual(react(without), [...new Set(react(without))]);
  assert.deepEqual(react(withBuild), react(without));
  assert.ok(withBuild.includes('double-by-adding'), withBuild.join(' '));
});

// The names of the plugins the project's own Vitest resolves, run in the project's folder, where
// vitest.base.ts looks for vite.config.*.
function pluginsVitestResolves() {
  const script =
    "const { resolveConfig } = await import('vitest/node');\n" +
    'const { viteConfig } = await resolveConfig();\n' +
    'console.log(JSON.stringify(viteConfig.plugins.map((plugin) => plugin.name)));\n';
  const printed = run('node', ['--input-type=module', '-e', script], { cwd: project });
  return JSON.parse(printed.trim().split('\n').at(-1));
}

test('make duplication fails on a 10-line block written twice, and passes a 9-line one', () => {
  withFiles(project, { 'src/app/copies.ts': twice(10) }, () => assertFails(project, 'duplication'));
  withFiles(project, { 'src/app/copies.ts': twice(9) }, () => assertMakes(project, 'duplication'));
});

test('make duplication passes a copy between the markers, and one in tests/', () => {
  const reason = 'the totals change apart. Tried calling totalA, but its fees differ.';
  const marked =
    `${block('totalA', 10, 'totals')}\n// jscpd:ignore-start ${reason}\n` +
    `${block('totalB', 10, '[...totals]')}// jscpd:ignore-end\n`;
  const sources = { 'src/app/copies.ts': marked, 'tests/copies.ts': twice(10) };
  withFiles(project, sources, () => assertMakes(project, 'duplication'));
});

test('make duplication checks a committed file that a .gitignore lists', () => {
  withFiles(project, { 'src/app/.gitignore': 'copies.ts\n' }, () => {
    withStaged(project, 'src/app/copies.ts', twice(10), () => assertFails(project, 'duplication'));
  });
});

test('make duplication passes while git holds a file that is gone from disk', () => {
  withStaged(project, 'src/app/gone.ts', FORMATTED, () => {
    rmSync(join(project, 'src/app/gone.ts'));
    assertMakes(project, 'duplication');
  });
});

// jscpd names a file by its path from the folder that the files of the copy share, before the lines
// of the copy. A shell's syntax error repeats the command, and so the name, but not in that form.
test('make duplication fails on a copy in a file of each name, and names it', () => {
  const unnamed = [...Object.keys(NAMED_MODULES), DASHED].filter((name) =>
    withFiles(project, { [name]: twice(10) }, () => {
      const { ok, output } = make(project, 'duplication');
      return ok || !stripVTControlCharacters(output).includes(`${basename(name)} [`);
    }),
  );
  assert.deepEqual(unnamed, []);
});

// A gate run leaves node_modules/ and coverage/, a build dist/, and Playwright its two folders.
test('git ignores .env files and what the tools leave, but tracks .env.example', () => {
  const ignored = [
    '.env',
    '.env.local',
    'node_modules/react/index.js',
    'coverage/index.html',
    'dist/index.html',
    'test-results/.last-run.json',
    'playwright-report/index.html',
  ];
  const { output } = outcome('git', ['-C', project, 'check-ignore', ...ignored, '.env.example']);
  assert.deepEqual(output.trim().split('\n'), ignored);
});
