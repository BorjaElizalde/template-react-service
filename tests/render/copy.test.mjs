import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  ANSWERS,
  ROOT,
  component,
  copier,
  files,
  lines,
  newFolder,
  outcome,
  rendered,
  rulesESLintReports,
  run,
  sameBytes,
  textFiles,
  withFiles,
  writeFiles,
} from './project.mjs';

const TEMPLATE_BASES = [
  'react.mk',
  'eslint.base.js',
  'tsconfig.base.json',
  'knip.base.js',
  'vitest.base.ts',
];
const RULES = '.claude/rules';
// Each part that copier.yaml asks about, with what only its rule file names.
const PARTS = {
  'data-layer': /TanStack|queryOptions|cacheTiers/,
  'design-system': /Tailwind|design token|<Heading/,
  observability: /Sentry/,
  translations: /messages catalog|formatters/,
};
const FIRST_COPY = 'A first copy into a repository with files';

const agentic = rendered('agentic');
const versions = rendered('versions');
const project = rendered('project');
const out = newFolder('copies');

test("a copy of the newest release gives both layers' files, with one answers file", () => {
  const answersFiles = readdirSync(project).filter((name) => name.startsWith('.copier-answers.'));
  assert.deepEqual(answersFiles, [ANSWERS]);
  const answers = lines(join(project, ANSWERS));
  for (const answer of ['_commit: v1', 'issues_repo: acme/tasks', 'package_name: web-app']) {
    assert.ok(answers.includes(answer), answer);
  }
  assert.ok(sameBytes(join(project, 'renovate.json'), join(agentic, 'template/renovate.json')));
  assert.deepEqual(
    TEMPLATE_BASES.filter((name) => !existsSync(join(project, name))),
    [],
  );
});

test('a copy of a branch fails and says to copy a release', () => {
  const answers = ['--data', 'issues_repo=acme/tasks', '--data', 'package_name=web-app'];
  const copy = ['--quiet', 'copier', 'copy', '--quiet', '--defaults', '--vcs-ref', 'main'];
  const { ok, output } = outcome('uvx', [...copy, ...answers, versions, join(out, 'branch')]);
  assert.ok(!ok, output);
  assert.ok(output.includes('Copy a release tag'), output);
});

test("this template's gate_paths_ignore has the type and help of template-agentic's", () => {
  assert.deepEqual(
    typeAndHelp(join(ROOT, 'copier.yaml')),
    typeAndHelp(join(agentic, 'copier.yaml')),
  );
});

test("a new project's package.json is the template's plain JSON one, with the project's name", () => {
  const manifest = (folder) => JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  assert.deepEqual(manifest(project), { ...manifest(join(ROOT, 'template')), name: 'web-app' });
});

test('no file of a new project keeps a Jinja expression', () => {
  const written = files(join(ROOT, 'template'))
    .filter((file) => file.endsWith('.jinja'))
    .map((file) => file.slice(0, -'.jinja'.length));
  assert.deepEqual(
    written.filter((file) => /\{\{|\{%/.test(readFileSync(join(project, file), 'utf8'))),
    [],
  );
});

test("shellcheck passes this template's scripts", () => {
  const scripts = files(join(ROOT, 'template'))
    .filter((file) => file.endsWith('.sh'))
    .map((file) => join('template', file));
  const shellcheck = ['--quiet', '--from', 'shellcheck-py', 'shellcheck', '-f', 'gcc'];
  run('uvx', [...shellcheck, ...scripts], { cwd: ROOT });
});

test('every rule file a project file names is there', () => {
  const rulePath = /\.claude\/rules\/[A-Za-z0-9_/-]+\.md/g;
  const named = new Set(textFiles(project).flatMap(([, text]) => text.match(rulePath) ?? []));
  assert.deepEqual(
    [...named].filter((rule) => !existsSync(join(project, rule))),
    [],
  );
});

test('a rule file either loads in every session or names the paths it loads for', () => {
  const rules = join(ROOT, 'template', RULES);
  const pathless = files(rules).filter((rule) => frontMatterPaths(join(rules, rule)).length === 0);
  assert.deepEqual(pathless, ['react-conventions.md']);
});

test("no rule of the template names what another part's rule is about", () => {
  const rules = join(ROOT, 'template', RULES);
  const naming = files(rules).flatMap((rule) => {
    const text = readFileSync(join(rules, rule), 'utf8');
    return Object.entries(PARTS)
      .filter(([part, words]) => rule !== `${part}.md` && words.test(text))
      .map(([part]) => `${rule}: ${part}`);
  });
  assert.deepEqual(naming, []);
});

const noPart = join(out, 'no-part');
copier('copy', '--data', 'parts=[]', versions, noPart);
symlinkSync(join(project, 'node_modules'), join(noPart, 'node_modules'));

test('a copy gets the rules of the parts it picked', () => {
  const parts = Object.keys(PARTS).map((part) => `${part}.md`);
  const partsOf = (copy) => parts.filter((rule) => existsSync(join(copy, RULES, rule)));
  assert.deepEqual([partsOf(noPart), partsOf(project)], [[], parts]);
});

test("ESLint passes a heading and another library's class names in a project with no part", () => {
  const sources = {
    'src/app/Title.tsx': component('Title', '<h1>Orders</h1>'),
    'src/app/Card.tsx': component('Card', "<p className='rounded bg-white' />"),
  };
  const reported = withFiles(noPart, sources, () => rulesESLintReports(noPart, 'src'));
  assert.deepEqual(reported, { 'src/app/Title.tsx': [], 'src/app/Card.tsx': [] });
});

test("this repository's scripts and settings have the format of a project's Prettier settings", () => {
  const scripts = files(ROOT, '.git', 'node_modules', '.claude')
    .concat(files(join(ROOT, 'template/.claude')).map((file) => join('template/.claude', file)))
    .filter((file) => /\.(m?js|ts|json)$/.test(file));
  const rendersOfTheJinjaFile = [project, noPart].map((copy) => join(copy, 'eslint.base.js'));
  const settings = ['--config', join(project, '.prettierrc.yaml'), '--ignore-path', '/dev/null'];
  const checked = ['--check', ...scripts, ...rendersOfTheJinjaFile];
  run(join(project, 'node_modules/.bin/prettier'), [...settings, ...checked], { cwd: ROOT });
});

const existing = join(out, 'existing');
const seeded = {
  Makefile: 'run:\n\t@echo run\n',
  'package.json': '{ "name": "svc" }\n',
  '.gitignore': '.idea/\n',
  'tsconfig.json': '{ "include": ["src"] }\n',
  'eslint.config.js': 'export default [];\n',
  'knip.js': 'export default {};\n',
  'vitest.config.ts': 'export default {};\n',
};
const replaced = `${RULES}/testing.md`;
writeFiles(existing, { ...seeded, [replaced]: "# Testing\n\nThe project's own rule.\n" });
const firstCopy = copyWithNoTerminal(existing);

test('a first copy keeps the files the template writes once, and replaces the others', () => {
  assert.ok(firstCopy.ok, firstCopy.output);
  const kept = Object.keys(seeded).map((name) => [
    name,
    readFileSync(join(existing, name), 'utf8'),
  ]);
  assert.deepEqual(Object.fromEntries(kept), seeded);
  assert.ok(sameBytes(join(existing, replaced), join(ROOT, 'template', replaced)));
  assert.deepEqual(
    TEMPLATE_BASES.filter((name) => !existsSync(join(existing, name))),
    [],
  );
});

test("a first copy names the README's section on the merge by hand", () => {
  assert.ok(firstCopy.output.includes(`"${FIRST_COPY}"`), firstCopy.output);
  assert.ok(lines(join(ROOT, 'README.md')).includes(`### ${FIRST_COPY}`));
});

test("make takes the agentic version from the answers or its command line, never from a session's environment", () => {
  const stale = { ...process.env, AGENTIC_SRC: 'stale', AGENTIC_REF: 'stale' };
  const printing = 'agentic-version: ; @echo $(AGENTIC_SRC) $(AGENTIC_REF)\n';
  const command = ['-s', '-C', ROOT, '-f', 'Makefile', '-f', '-', 'agentic-version'];
  const printed = run('make', command, { env: stale, input: printing });
  assert.equal(printed.trim(), `${process.env.AGENTIC_SRC} ${process.env.AGENTIC_REF}`);
});

test("this repository's harness matches a render of its agentic answers", () => {
  // Every recorded answer goes in, so a question a release adds renders as answered.
  const recorded = lines(join(ROOT, '.copier-answers.agentic.yaml'));
  const answers = join(out, 'self-answers.yaml');
  writeFileSync(answers, recorded.filter((line) => !line.startsWith('_')).join('\n'));
  const render = join(out, 'self');
  const copy = ['--quiet', 'copier', 'copy', '--quiet', '--defaults', '--vcs-ref', 'HEAD'];
  run('uvx', [...copy, '--data-file', answers, agentic, render]);
  // template-agentic seeds renovate.json once (_skip_if_exists), so it is the project's.
  const owned = files(render, '.copier-answers.agentic.yaml', 'renovate.json');
  assert.deepEqual(
    owned.filter((file) => !sameBytes(join(render, file), join(ROOT, file))),
    [],
  );
});

// The copy as the README gives it to a session, which has no terminal: Copier prints its log and
// its message after the copy, which --quiet would hide.
function copyWithNoTerminal(folder) {
  const answers = ['--data', 'issues_repo=acme/tasks', '--data', 'package_name=svc'];
  const copy = ['--quiet', 'copier', 'copy', '--defaults', '--overwrite', ...answers];
  return outcome('uvx', [...copy, versions, folder]);
}

function typeAndHelp(copierYaml) {
  const all = lines(copierYaml);
  const start = all.indexOf('gate_paths_ignore:');
  const end = all.findIndex((line, at) => at > start && line.startsWith('  help:'));
  return all.slice(start, end + 1);
}

function frontMatterPaths(rule) {
  const all = lines(rule);
  if (all[0] !== '---') return [];
  return all
    .slice(1, all.indexOf('---', 1))
    .flatMap((line) => /^ {2}- "(.*)"$/.exec(line)?.[1] ?? []);
}
