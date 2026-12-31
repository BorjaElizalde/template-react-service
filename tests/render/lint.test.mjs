import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

import {
  DASHED,
  NAMED_MODULES,
  SPLIT_TSCONFIG,
  UNFORMATTED,
  UNUSED,
  assertFails,
  assertMakes,
  component,
  make,
  projectCopy,
  rulesESLintReports,
  withFiles,
  withStaged,
  withTsconfig,
} from './project.mjs';

// Each file breaks one rule of eslint.base.js, which ESLint must report under this id.
const VIOLATIONS = {
  'src/app/relative.ts': [
    'no-restricted-imports',
    "import { double } from './double';\n\nexport const four = double(2);\n",
  ],
  'src/app/shout.ts': [
    'no-console',
    "export function shout(): void {\n  console.log('ready');\n}\n",
  ],
  'src/app/encoded.ts': [
    'no-restricted-globals',
    "export const encoded = (text: string) => Buffer.from(text).toString('base64');\n",
  ],
  'src/app/folder.ts': [
    'no-restricted-globals',
    'export const folder = () => globalThis.process.cwd();\n',
  ],
  'src/app/here.ts': [
    'no-restricted-imports',
    "import here from '.';\n\nexport const value = here;\n",
  ],
  'src/app/up.ts': ['no-restricted-imports', "import up from '..';\n\nexport const value = up;\n"],
  'src/app/Lazy.tsx': [
    'no-restricted-syntax',
    "import { lazy } from 'react';\n\nexport const Lazy = lazy(() => import('./Typed'));\n",
  ],
  'src/app/Typed.tsx': [
    'no-restricted-syntax',
    "import type { FC } from 'react';\n\nexport const Typed: FC = () => null;\n",
  ],
  'src/app/Named.tsx': [
    'no-restricted-syntax',
    "import type { FunctionComponent } from 'react';\n\n" +
      'export const Named: FunctionComponent = () => null;\n',
  ],
  'src/app/Qualified.tsx': [
    'no-restricted-syntax',
    "import type * as React from 'react';\n\n" +
      'export const Qualified: React.FunctionComponent = () => null;\n',
  ],
  'src/app/Title.tsx': ['no-restricted-syntax', component('Title', '<h1 />')],
  'src/app/when.ts': [
    'no-restricted-syntax',
    'export const when = (date: Date) => date.toLocaleDateString();\n',
  ],
  'src/app/day.ts': [
    'no-restricted-syntax',
    'export const day = (date: Date) => date.toLocaleDateString(`en-US`);\n',
  ],
  'src/app/supported.ts': [
    'no-restricted-syntax',
    "export const supported = Intl.NumberFormat.supportedLocalesOf('en');\n",
  ],
  'src/app/cache.ts': ['no-restricted-syntax', "export const cache = { 'cacheTime': 1000 };\n"],
  'src/app/Page.tsx': [
    '@eslint-react/no-nested-component-definitions',
    "import type { ComponentType } from 'react';\n\n" +
      'function List({ Row }: { Row: ComponentType }) {\n  return <Row />;\n}\n\n' +
      'export function Page() {\n  function Row() {\n    return <li />;\n  }\n' +
      '  return <List Row={Row} />;\n}\n',
  ],
  'src/app/loose.ts': [
    '@typescript-eslint/no-explicit-any',
    'export const loose = (value: any): unknown => value;\n',
  ],
  'src/app/role.ts': [
    '@typescript-eslint/switch-exhaustiveness-check',
    "type Role = 'admin' | 'editor' | 'viewer';\n\n" +
      'export function roleLabel(role: Role) {\n  switch (role) {\n' +
      "    case 'admin':\n      return 'Admin';\n    case 'editor':\n      return 'Editor';\n" +
      '  }\n}\n',
  ],
  'src/app/plan.ts': [
    '@typescript-eslint/switch-exhaustiveness-check',
    "type Plan = 'free' | 'paid';\n\n" +
      'export function planLabel(plan: Plan) {\n  switch (plan) {\n' +
      "    case 'free':\n      return 'Free';\n    // no default\n  }\n}\n",
  ],
  'src/app/initials.ts': [
    '@typescript-eslint/no-deprecated',
    'export const initials = (name: string): string => name.substr(0, 2);\n',
  ],
  'src/app/user.ts': [
    '@typescript-eslint/no-unsafe-type-assertion',
    'type User = { name: string };\n\n' +
      'export const userOf = (id: number): User => id as unknown as User;\n',
  ],
  'src/app/author.ts': [
    '@typescript-eslint/consistent-type-assertions',
    'type Author = { name: string };\n\n' +
      "export const author = { name: 'Ada', nmae: 'Ada' } as Author;\n",
  ],
  'src/app/params.ts': [
    '@typescript-eslint/no-non-null-assertion',
    'export const idOf = (params: { id?: string }): string => params.id!;\n',
  ],
  'src/app/received.ts': [
    '@typescript-eslint/no-unsafe-assignment',
    'type User = { name: string };\n\n' +
      'export function receivedUser(event: MessageEvent): User {\n' +
      '  const user: User = event.data;\n  return user;\n}\n',
  ],
  'src/app/message.ts': [
    '@typescript-eslint/no-unsafe-return',
    'export const messageOf = (event: MessageEvent): string => event.data;\n',
  ],
  'src/app/distance.ts': [
    '@typescript-eslint/no-unsafe-argument',
    'export const distanceIn = (event: MessageEvent): number => Math.abs(event.data);\n',
  ],
  'src/app/sender.ts': [
    '@typescript-eslint/no-unsafe-member-access',
    'export const senderOf = (event: MessageEvent): unknown => event.data.sender;\n',
  ],
  'src/app/failure.ts': [
    '@typescript-eslint/use-unknown-in-catch-callback-variable',
    'type Failure = { code: string };\n\n' +
      'export const codeOf = (loading: Promise<string>): Promise<string> =>\n' +
      '  loading.catch((failure: Failure) => failure.code);\n',
  ],
  'src/app/tagged.ts': [
    'react-service/comment-discipline',
    '/**\n * Doubles.\n * @param value the value\n */\n' +
      'export function twice(value: number): number {\n  return value * 2;\n}\n',
  ],
  'src/app/ignored.ts': [
    '@typescript-eslint/ban-ts-comment',
    "// @ts-ignore\nexport const count: number = 'three';\n",
  ],
  'src/app/ready.ts': [
    'react-service/skipped-checks',
    '/* eslint-disable */\nexport function ready(): void {\n  console.log(1);\n}\n',
  ],
  'src/app/Small.tsx': [
    'react-service/design-tokens',
    component('Small', "<p className='text-sm' />"),
  ],
  'src/features/a/First.tsx': [
    'react-service/feature-boundaries',
    `import { Second } from '@features/b/Second';\n\n${component('First', '<Second />')}`,
  ],
  'src/features/b/Second.tsx': [null, component('Second', '<p />')],
  'src/features/a/index.ts': [
    'react-service/no-barrel-files',
    "export * from '@features/a/First';\n",
  ],
  'src/features/a/Parent.tsx': [
    'react-service/mobile-import-discipline',
    `import { ChildMobile } from '@features/a/ChildMobile';\n\n${component('Parent', '<ChildMobile />')}`,
  ],
  'src/features/a/ChildMobile.tsx': [null, component('ChildMobile', '<p />')],
};
// Correct code that ESLint must pass.
const CORRECT = {
  // Lines that look like what a rule of eslint.base.js reports.
  'src/app/context.ts':
    "import * as React from 'react';\n\nexport const Context = React.createContext(0);\n",
  'src/app/digits.ts':
    "export const digits = new Intl.NumberFormat(undefined, { numberingSystem: 'ar' });\n",
  'src/app/access.ts':
    "type Role = 'admin' | 'editor' | 'viewer';\n\n" +
    'export function canEdit(role: Role): boolean {\n  switch (role) {\n' +
    "    case 'viewer':\n      return false;\n    default:\n      return true;\n  }\n}\n",
  'src/app/selection.ts': 'export const selection = { id: null as string | null };\n',
  'src/app/names.ts':
    'const areNames = (value: unknown): value is string[] =>\n' +
    "  Array.isArray(value) && value.every((name) => typeof name === 'string');\n\n" +
    'export async function loadNames(url: string): Promise<string[]> {\n' +
    '  const response = await fetch(url);\n  const body = await response.json();\n' +
    '  return areNames(body) ? body : [];\n}\n',
  // A global that a .d.ts declares, and a value and a type that share a name.
  'src/globals.d.ts': 'declare const __APP_VERSION__: string;\n',
  'src/app/version.ts': 'export const version = __APP_VERSION__;\n',
  'src/app/person.ts':
    "export const Person = { name: 'Ada' };\nexport type Person = typeof Person;\n",
  // Modules that the rules name, each beside its one consumer, as a new project first writes them.
  'src/app/Heading.tsx':
    "import type { ReactNode } from 'react';\n\n" +
    'type Props = { level: 1 | 2 | 3; children: ReactNode };\n\n' +
    'export function Heading({ level, children }: Props) {\n' +
    '  const Tag = `h${level}` as const;\n  return <Tag>{children}</Tag>;\n}\n',
  'src/app/logger.ts':
    'export const logger = {\n  error(message: string): void {\n    console.error(message);\n' +
    '  },\n};\n',
  'src/features/c/useIsMobile.ts':
    "import { useState } from 'react';\n\nexport function useIsMobile(): boolean {\n" +
    '  const [isMobile] = useState(() => window.innerWidth < 768);\n  return isMobile;\n}\n',
  'src/features/c/ChildMobile.tsx': component('ChildMobile', '<p />'),
  'src/features/c/Parent.tsx':
    "import { ChildMobile } from '@features/c/ChildMobile';\n" +
    "import { useIsMobile } from '@features/c/useIsMobile';\n\n" +
    component('Parent', 'useIsMobile() ? <ChildMobile /> : <p />'),
};
// Each React rule that eslint.base.js turns off as a duplicate, with a file it reports and the
// rule that reports that file in its place.
const DUPLICATES = {
  'src/app/PageTitle.tsx': [
    '@eslint-react/exhaustive-deps',
    'react-hooks/exhaustive-deps',
    "import { useEffect } from 'react';\n\n" +
      'export function PageTitle({ title }: { title: string }) {\n' +
      '  useEffect(() => {\n    document.title = title;\n  }, []);\n  return null;\n}\n',
  ],
  'src/app/Toggle.tsx': [
    '@eslint-react/rules-of-hooks',
    'react-hooks/rules-of-hooks',
    "import { useState } from 'react';\n\n" +
      'export function Toggle({ on }: { on: boolean }) {\n  if (on) {\n' +
      '    const [count, setCount] = useState(0);\n' +
      '    return <button onClick={() => setCount(count + 1)}>{count}</button>;\n' +
      '  }\n  return null;\n}\n',
  ],
  'src/app/Counter.tsx': [
    '@eslint-react/set-state-in-render',
    'react-hooks/set-state-in-render',
    "import { useState } from 'react';\n\n" +
      'export function Counter() {\n  const [count, setCount] = useState(0);\n' +
      '  setCount(count + 1);\n  return <p>{count}</p>;\n}\n',
  ],
  'src/app/Loaded.tsx': [
    '@eslint-react/set-state-in-effect',
    'react-hooks/set-state-in-effect',
    "import { useEffect, useState } from 'react';\n\n" +
      'export function Loaded() {\n  const [ready, setReady] = useState(false);\n' +
      '  useEffect(() => {\n    setReady(true);\n  }, []);\n  return <p>{String(ready)}</p>;\n}\n',
  ],
  'src/app/Safe.tsx': [
    '@eslint-react/error-boundaries',
    'react-hooks/error-boundaries',
    'function Child({ label }: { label: string }) {\n  return <p>{label}</p>;\n}\n\n' +
      'export function Safe({ label }: { label: string }) {\n  try {\n' +
      '    return <Child label={label.trim()} />;\n  } catch {\n    return null;\n  }\n}\n',
  ],
  'src/app/Evaluated.tsx': [
    '@eslint-react/unsupported-syntax',
    'react-hooks/unsupported-syntax',
    component('Evaluated', '<p>{String(eval("1"))}</p>'),
  ],
  'src/app/Total.tsx': [
    '@eslint-react/use-memo',
    'react-hooks/void-use-memo',
    "import { useMemo } from 'react';\n\n" +
      'export function Total({ items }: { items: number[] }) {\n' +
      '  const total = useMemo(() => {\n    items.reduce((sum, item) => sum + item, 0);\n' +
      '  }, [items]);\n  return <p>{String(total)}</p>;\n}\n',
  ],
  'src/app/Count.tsx': [
    '@eslint-react/use-memo',
    'react-hooks/void-use-memo',
    "import { useMemo } from 'react';\n\n" +
      'export function Count({ items }: { items: number[] }) {\n' +
      '  useMemo(() => items.length, [items]);\n  return <p>{items.length}</p>;\n}\n',
  ],
  'src/app/Stamp.tsx': [
    '@eslint-react/purity',
    'react-hooks/purity',
    component('Stamp', '<p>{Date.now()}</p>'),
  ],
  'src/app/Shell.tsx': [
    '@eslint-react/static-components',
    'react-hooks/static-components',
    'function makeBox() {\n  return function Box() {\n    return <div />;\n  };\n}\n\n' +
      'export function Shell() {\n  const Box = makeBox();\n  return <Box />;\n}\n',
  ],
};
// A file of each kind that eslint.base.js has an entry for.
const LINTED_KINDS = [
  'tools/case.ts',
  'tools/case.js',
  'src/app/Case.tsx',
  'src/app/case.js',
  'src/shared/utils/logger.ts',
  'src/app/routes.tsx',
  'tests/setup.ts',
  'tests/app/case.test.tsx',
];
// A script of each module extension, in each place a project keeps one. Each holds one unused
// name, and must report it and nothing else.
const SCRIPTS = {
  'lint-staged.config.mjs': `${UNUSED}export default { '*.ts': 'eslint' };\n`,
  'postcss.config.cjs': `${UNUSED}module.exports = { plugins: {} };\n`,
  'commitlint.config.js': `${UNUSED}export default { extends: [] };\n`,
  'playwright.config.ts': `${UNUSED}export default { testDir: 'e2e' };\n`,
  'vite.config.mts': `${UNUSED}export default { base: '/' };\n`,
  'tools/gen.mjs': `${UNUSED}console.log(process.argv[2]);\n`,
  'tools/gen.ts': `${UNUSED}export const target = (name: string): string => name.toUpperCase();\n`,
  'tools/build.cts': `${UNUSED}module.exports = { out: 'dist' };\n`,
  'scripts/own.mjs': `${UNUSED}console.log('own');\n`,
  'e2e/home.spec.ts': `${UNUSED}export const home = '/';\n`,
  'tests/globalSetup.ts': `${UNUSED}export const inNode = typeof process === 'object';\n`,
  'src/legacy.js': `${UNUSED}export const legacy = (value) => value + 1;\n`,
  'src/app/types.mts': `${UNUSED}export type Id = string;\n`,
};

const project = projectCopy('lint');
const violations = Object.entries(VIOLATIONS);
const everyFile = {
  ...Object.fromEntries(violations.map(([file, [, content]]) => [file, content])),
  ...CORRECT,
  ...SCRIPTS,
};
const reported = withFiles(project, everyFile, () => rulesESLintReports(project, '.'));

test('ESLint reports each rule of the base on the file that breaks it', () => {
  for (const [file, [rule]] of violations) {
    if (rule) assert.ok(reported[file]?.includes(rule), `${file}: ${reported[file]}, not ${rule}`);
  }
});

test('ESLint passes correct code that a rule could mistake', () => {
  const files = Object.keys(CORRECT);
  assert.deepEqual(
    files.map((file) => [file, reported[file]]),
    files.map((file) => [file, []]),
  );
});

// A file that ESLint cannot parse reports a null rule id, and a file it skips is missing.
test('ESLint reads a script of any module extension, wherever it sits', () => {
  const files = Object.keys(SCRIPTS);
  assert.deepEqual(
    files.map((file) => [file, reported[file]]),
    files.map((file) => [file, ['@typescript-eslint/no-unused-vars']]),
  );
});

test('each React rule the base turns off has a file that the rule in its place reports', async () => {
  const [config] = await configsESLintComputes(['src/app/Case.tsx']);
  const off = Object.entries(config.rules)
    .filter(([rule, [level]]) => level === 0 && /^(@eslint-react|react-hooks)\//.test(rule))
    .map(([rule]) => rule);
  const duplicates = Object.entries(DUPLICATES);
  const duplicated = new Set(duplicates.map(([, [rule]]) => rule));
  assert.deepEqual(off.sort(), [...duplicated].sort());
  const sources = Object.fromEntries(duplicates.map(([file, [, , content]]) => [file, content]));
  const turnedOn = JSON.stringify(Object.fromEntries(off.map((rule) => [rule, 'error'])));
  const both = withFiles(project, sources, () =>
    rulesESLintReports(project, '--rule', turnedOn, 'src'),
  );
  for (const [file, [rule, inItsPlace]] of duplicates) {
    const found = [rule, inItsPlace].every((each) => both[file]?.includes(each));
    assert.ok(found, `${file}: ${both[file]}, not ${rule} and ${inItsPlace}`);
  }
});

// ESLint stops on an unknown rule that is on, and says nothing of one that is off.
test('each rule id of the base names a rule of its plugin, and none is deprecated', async () => {
  const configs = await configsESLintComputes(LINTED_KINDS);
  const checked = new Set(configs.flatMap((config) => Object.keys(config.rules)));
  const { default: base } = await import(pathToFileURL(join(project, 'eslint.base.js')));
  const set = base.flatMap((entry) => Object.keys(entry.rules ?? {}));
  assert.deepEqual(
    set.filter((id) => !checked.has(id)),
    [],
  );
  const stale = configs.flatMap((config) =>
    Object.keys(config.rules).filter((id) => {
      const rule = ruleOf(config.plugins, id);
      return !rule || rule.meta?.deprecated;
    }),
  );
  assert.deepEqual([...new Set(stale)], []);
});

test('ESLint reads the types of src/ and tests/ through a tsconfig.json of references', () => {
  const fallback = "export const label = (name?: string): string => name || 'anonymous';\n";
  const sources = { ...SPLIT_TSCONFIG, 'src/app/fallback.ts': fallback };
  const typed = withTsconfig(project, sources, () => rulesESLintReports(project, 'src', 'tests'));
  assert.deepEqual(
    [typed['src/app/fallback.ts'], typed['tests/app/double.test.ts']],
    [['@typescript-eslint/prefer-nullish-coalescing'], []],
  );
});

test('make lint-check fails on a warning of ESLint', () => {
  const [, warned] = VIOLATIONS['src/app/loose.ts'];
  withFiles(project, { 'src/app/loose.ts': warned }, () => assertFails(project, 'lint-check'));
});

// Prettier would skip a committed file that a .gitignore lists, and colours its report where CI is
// set. A shell's syntax error repeats the command, and so each name, but not in Prettier's form.
test('make lint-check names each unformatted file, whatever its name, and one that a .gitignore lists', () => {
  const names = [...Object.keys(NAMED_MODULES), DASHED];
  const unformatted = Object.fromEntries(names.map((name) => [name, UNFORMATTED]));
  const { ok, output } = withFiles(
    project,
    { ...unformatted, 'src/app/.gitignore': 'listed.ts\n' },
    () => withStaged(project, 'src/app/listed.ts', UNFORMATTED, () => make(project, 'lint-check')),
  );
  assert.ok(!ok, output);
  const report = stripVTControlCharacters(output);
  assert.deepEqual(
    [...names, 'src/app/listed.ts'].filter((name) => !report.includes(`[warn] ${name}\n`)),
    [],
  );
});

test('make lint fixes the format, and what ESLint can fix', () => {
  const file = 'src/app/case.ts';
  const written = "import {ReactNode} from 'react';\n\nexport const node: ReactNode = null;\n";
  const fixed = withFiles(project, { [file]: written }, () => {
    assertMakes(project, 'lint');
    return readFileSync(join(project, file), 'utf8');
  });
  assert.equal(fixed, written.replace('import {ReactNode}', 'import type { ReactNode }'));
});

// The config the project's own ESLint computes for each file.
async function configsESLintComputes(files) {
  const installed = createRequire(join(project, 'package.json')).resolve('eslint');
  const { ESLint } = await import(pathToFileURL(installed));
  const eslint = new ESLint({ cwd: project });
  return Promise.all(files.map((file) => eslint.calculateConfigForFile(file)));
}

// The rule an id names, split as ESLint splits it: a core rule's plugin is `@`, and a scoped
// plugin's name runs to the last slash. The core plugin lists no rules, and gives each by its id.
function ruleOf(plugins, id) {
  const slash = id.startsWith('@') ? id.lastIndexOf('/') : id.indexOf('/');
  if (slash < 0) return plugins['@'].rules[id];
  return plugins[id.slice(0, slash)]?.rules?.[id.slice(slash + 1)];
}
