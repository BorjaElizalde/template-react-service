import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import {
  appendFileSync,
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

const ROOT = resolve(import.meta.dirname, '..');
const ANSWERS = '.copier-answers.react-service.yaml';
const AGENTIC_ANSWERS = ['--data', 'issues_repo=acme/tasks', '--data', 'worktree_root=../trees'];
const REACT_ANSWERS = ['--data', 'package_name=web-app'];
const TEMPLATE_BASES = [
  'react.mk',
  'eslint.base.js',
  'tsconfig.base.json',
  'knip.base.js',
  'vitest.base.ts',
];

// Each part that copier.yaml asks about, with what only its rule file names.
const PARTS = {
  'data-layer': /TanStack|queryOptions|cacheTiers/,
  'design-system': /Tailwind|design token|<Heading/,
  observability: /Sentry/,
  translations: /messages catalog|formatters/,
};

const APP = {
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

const UNFORMATTED = 'export const x=1\n';
const FORMATTED = 'export const x = 1;\n';
const LOGS = "export function shout(): void {\n  console.log('ready');\n}\n";
const LINT_AND_TYPE_ERRORS = "export const local: number = 'text';\nconsole.log(local);\n";
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const FOCUSED =
  "import { double } from '@app/double';\nimport { describe, expect, it } from 'vitest';\n\n" +
  "describe('double', () => {\n  it.only('doubles a number', () => {\n" +
  "    expect(double(21)).toBe(42);\n  });\n  it('doubles zero', () => {\n" +
  '    expect(double(0)).toBe(1);\n  });\n});\n';
// A build config as plugin-react's README gives it, with a plugin that rewrites double's code, and a
// test that passes only on the code the build ships.
const BUILD_CONFIG =
  "import react from '@vitejs/plugin-react';\nimport { defineConfig } from 'vite';\n\n" +
  'export default defineConfig({\n  plugins: [\n    react(),\n    {\n' +
  "      name: 'double-by-adding',\n      transform: (code, id) =>\n" +
  "        id.endsWith('/src/app/double.ts') ? code.replace('value * 2', 'value + value') : null,\n" +
  '    },\n  ],\n});\n';
const BUILT = {
  'vite.config.ts': BUILD_CONFIG,
  'tests/app/built.test.ts':
    "import { double } from '@app/double';\nimport { expect, it } from 'vitest';\n\n" +
    "it('runs double as the build ships it', () => {\n" +
    "  expect(String(double)).toContain('value + value');\n});\n",
};
// A project with an end-to-end spec, whose Playwright config starts the app as testing.md says.
const WITH_A_SPEC = {
  'playwright.config.ts':
    "import { defineConfig } from '@playwright/test';\n\nexport default defineConfig({\n" +
    "  testDir: 'e2e',\n  webServer: {\n    command: 'node_modules/.bin/vite',\n" +
    '    wait: { stdout: /localhost:(?<app_port>\\d+)/ },\n  },\n' +
    '  use: { baseURL: `http://localhost:${process.env.APP_PORT}` },\n});\n',
  'vite.config.ts':
    "import react from '@vitejs/plugin-react';\nimport { defineConfig } from 'vite';\n\n" +
    'export default defineConfig({ plugins: [react()], resolve: { tsconfigPaths: true } });\n',
  'e2e/home.spec.ts':
    "import { expect, test } from '@playwright/test';\n\n" +
    "test('shows the doubled number', async ({ page }) => {\n  await page.goto('/');\n" +
    "  await expect(page.getByText('42')).toBeVisible();\n});\n",
};
const component = (name, markup) => `export function ${name}() {\n  return ${markup};\n}\n`;
// Each file breaks one rule of eslint.base.js, which ESLint must report under this id.
const LINT_VIOLATIONS = {
  'src/app/relative.ts': [
    'no-restricted-imports',
    "import { double } from './double';\n\nexport const four = double(2);\n",
  ],
  'src/app/shout.ts': ['no-console', LOGS],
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
  'src/app/tagged.ts': [
    'react-service/comment-discipline',
    '/**\n * Doubles.\n * @param value the value\n */\n' +
      'export function twice(value: number): number {\n  return value * 2;\n}\n',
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
// Modules that the rules name, each beside its one consumer, as a new project first writes them.
const FIRST_MODULES = {
  'src/app/Heading.tsx':
    "import type { ReactNode } from 'react';\n\n" +
    'type Props = { level: 1 | 2 | 3; children: ReactNode };\n\n' +
    'export function Heading({ level, children }: Props) {\n' +
    '  const Tag = `h${level}` as const;\n  return <Tag>{children}</Tag>;\n}\n',
  'src/app/logger.ts':
    'export const logger = {\n  error(message: string): void {\n    console.error(message);\n' +
    '  },\n};\n',
  'src/app/Failure.tsx':
    "import { Heading } from '@app/Heading';\nimport { logger } from '@app/logger';\n\n" +
    "export function Failure() {\n  logger.error('failed');\n" +
    '  return <Heading level={1}>Failed</Heading>;\n}\n',
  'src/features/a/useIsMobile.ts':
    "import { useState } from 'react';\n\nexport function useIsMobile(): boolean {\n" +
    '  const [isMobile] = useState(() => window.innerWidth < 768);\n  return isMobile;\n}\n',
  'src/features/a/ChildMobile.tsx': component('ChildMobile', '<p />'),
  'src/features/a/Parent.tsx':
    "import { ChildMobile } from '@features/a/ChildMobile';\n" +
    "import { useIsMobile } from '@features/a/useIsMobile';\n\n" +
    component('Parent', 'useIsMobile() ? <ChildMobile /> : <p />'),
};
// Correct lines that look like what a rule of eslint.base.js reports, which ESLint must pass.
const LOOKALIKES = {
  'src/app/context.ts':
    "import * as React from 'react';\n\nexport const Context = React.createContext(0);\n",
  'src/app/digits.ts':
    "export const digits = new Intl.NumberFormat(undefined, { numberingSystem: 'ar' });\n",
  'src/app/access.ts':
    "type Role = 'admin' | 'editor' | 'viewer';\n\n" +
    'export function canEdit(role: Role): boolean {\n  switch (role) {\n' +
    "    case 'viewer':\n      return false;\n    default:\n      return true;\n  }\n}\n",
  'src/app/selection.ts': 'export const selection = { id: null as string | null };\n',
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
const UNUSED = 'const unused = 1;\n';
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
  'tests/globalSetup.ts': `${UNUSED}export const port = process.env.PORT;\n`,
  'src/legacy.js': `${UNUSED}export const legacy = (value) => value + 1;\n`,
  'src/app/types.mts': `${UNUSED}export type Id = string;\n`,
};
// Vite's scaffold keeps a tsconfig.json that only references the tsconfig of each folder.
const SPLIT_TSCONFIG = {
  'tsconfig.json': JSON.stringify({
    files: [],
    references: [{ path: './tsconfig.app.json' }, { path: './tsconfig.test.json' }],
  }),
  'tsconfig.app.json': JSON.stringify({ extends: './tsconfig.base.json', include: ['src'] }),
  'tsconfig.test.json': JSON.stringify({ extends: './tsconfig.base.json', include: ['tests'] }),
};
// A program that another program may read: tsc --build asks it to be composite and to write its
// declarations, which go where git ignores them.
const COMPOSITE_PROGRAM = JSON.stringify({
  extends: './tsconfig.base.json',
  compilerOptions: {
    composite: true,
    noEmit: false,
    emitDeclarationOnly: true,
    outDir: 'node_modules/.tmp/app',
  },
  include: ['src', 'tests'],
});
const COMPOSITE_TSCONFIG = {
  'tsconfig.json': JSON.stringify({ files: [], references: [{ path: './tsconfig.app.json' }] }),
  'tsconfig.app.json': COMPOSITE_PROGRAM,
};
// The base merged into a tsconfig.json of references gives it a program of its own, which reads
// the declarations of the program it references.
const EXTENDED_REFERENCES = {
  'tsconfig.json': JSON.stringify({
    extends: './tsconfig.base.json',
    files: [],
    references: [{ path: './tsconfig.app.json' }],
  }),
  'tsconfig.app.json': COMPOSITE_PROGRAM,
};
// Correct TypeScript that tsc accepts: a global that a .d.ts declares, and a value and a type that
// share a name.
const TYPESCRIPT_NAMES = {
  'src/globals.d.ts': 'declare const __APP_VERSION__: string;\n',
  'src/app/version.ts': 'export const version = __APP_VERSION__;\n',
  'src/app/user.ts': "export const User = { name: 'Ada' };\nexport type User = typeof User;\n",
};
// A module of each name that make or a shell splits, drops, or reads as code: a space, a letter
// outside ASCII, a $, parentheses, brackets and a quote; and of each TypeScript extension. Each
// exports the name it maps to.
const NAMED_MODULES = {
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
const DASHED = '-dash.ts';

const REASON =
  'The value is a made-up fixture. Tried reading it from the environment, but the scan must find it.';
// Each secret is made at run time, so this file holds none for a scanner to find.
const TOKEN = `ghp_${randomBytes(18).toString('hex')}`;
const OWN_HOOK =
  '  - repo: local\n    hooks:\n      - id: no-forbidden-word\n        name: no forbidden word\n' +
  '        entry: forbidden\n        language: pygrep\n        types: [ts]\n';

for (const role of ['AUTHOR', 'COMMITTER']) {
  process.env[`GIT_${role}_NAME`] = 't';
  process.env[`GIT_${role}_EMAIL`] = 't@t';
}

// Needs what the Makefile's comment on gate names, and the AGENTIC_SRC and AGENTIC_REF it exports.
test('render', { timeout: 45 * 60_000 }, async (t) => {
  const out = realpathSync(mkdtempSync(join(tmpdir(), 'react-service-')));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  // No npm command here reads today's advisories, which change each day.
  process.env.npm_config_registry = await advisoryRegistry(t, 'none');
  const agentic = agenticTemplate(out);
  const versions = thisRepository(out);
  build(out, versions, 'v1');
  const project = projectCopy(out, versions);
  await checkACopyOfTheNewestRelease(t, out, agentic, versions, project);
  await checkAnUpdateAcrossReleases(t, out, agentic, versions, project);
  await checkTheRenderedHarness(t, project);
  await checkANewProjectsGate(t, project);
  await checkTheGateActionsStep(t, project);
  await checkTheAudit(t, out, project);
  await checkAPackageFromAPrivateRegistry(t, out, project);
  await checkTheFormatHook(t, out, project);
  await checkThePracticesGuard(t, out, project);
  await checkMakeClaude(t, out, project);
  await checkAProjectsOwnTarget(t, project);
  await checkEachLeg(t, project);
  await checkEachPart(t, out, versions, project);
  await checkABuildConfig(t, project);
  await checkDuplication(t, project);
  await checkFileNames(t, project);
  await checkAProjectWithoutTests(t, out, project);
  await checkAProjectWithASpec(t, out, project);
  await checkTheCommitHooks(t, project);
  await checkAnUpdateOfTheTemplateHooks(t, out, versions);
  await checkAnUpdateThatBringsTheParts(t, out, versions);
  await checkAnUpdateThatBringsTheVitestBase(t, out, versions);
  await checkAnUpdateOfTheVitestBase(t, out, versions, project);
  await checkAnUpdateThatReadsTheBuildConfig(t, out, versions, project);
  await checkWhatGitIgnores(t, project);
  await checkAFirstCopyIntoAProject(t, out, versions);
  await checkTheAgenticVersion(t);
  await checkTheHarnessAgainstARender(t, out, agentic);
});

function agenticTemplate(out) {
  const agentic = join(out, 'agentic');
  const version = ['--branch', process.env.AGENTIC_REF, process.env.AGENTIC_SRC];
  git(out, '-c', 'advice.detachedHead=false', 'clone', '--quiet', ...version, agentic);
  return agentic;
}

function thisRepository(out) {
  const versions = join(out, 'versions');
  const kept = (path) => !['.git', 'node_modules'].includes(basename(path));
  cpSync(ROOT, versions, { recursive: true, verbatimSymlinks: true, filter: kept });
  git(versions, 'init', '-q', '-b', 'main');
  commit(versions, 'main');
  return versions;
}

// What the Build workflow does on a merge to main.
function build(out, versions, tag, ...makeVariables) {
  const clone = join(out, `build-${tag}`);
  const main = ['--depth', '1', '--branch', 'main', `file://${versions}`];
  git(out, 'clone', '--quiet', ...main, clone);
  run('make', ['-s', '-C', clone, 'release-tag', `TAG=${tag}`, ...makeVariables]);
}

function projectCopy(out, versions) {
  const project = join(out, 'project');
  copier('copy', ...AGENTIC_ANSWERS, ...REACT_ANSWERS, versions, project);
  return project;
}

async function checkACopyOfTheNewestRelease(t, out, agentic, versions, project) {
  await t.test(
    "a copy of the newest release gives both layers' files, with one answers file",
    () => {
      const answersFiles = readdirSync(project).filter((name) =>
        name.startsWith('.copier-answers.'),
      );
      assert.deepEqual(answersFiles, [ANSWERS]);
      const answers = lines(join(project, ANSWERS));
      for (const answer of ['_commit: v1', 'worktree_root: ../trees', 'package_name: web-app']) {
        assert.ok(answers.includes(answer), answer);
      }
      const fromAgentic = ['renovate.json', '.claude/agentic.mk'];
      const changed = fromAgentic.filter(
        (file) => !sameBytes(join(project, file), join(agentic, 'template', file)),
      );
      assert.deepEqual(changed, []);
      const missing = TEMPLATE_BASES.filter((name) => !existsSync(join(project, name)));
      assert.deepEqual(missing, []);
    },
  );
  await t.test('a copy of a branch fails and says to copy a release', () => {
    const branch = ['--vcs-ref', 'main', ...AGENTIC_ANSWERS, ...REACT_ANSWERS];
    const copy = ['--quiet', 'copier', 'copy', '--quiet', '--defaults', ...branch];
    const { ok, output } = outcome('uvx', [...copy, versions, join(out, 'branch')]);
    assert.ok(!ok, output);
    assert.ok(output.includes('Copy a release tag'), output);
  });
  await t.test(
    "this template's gate_paths_ignore has the type and help of template-agentic's",
    () => {
      const own = typeAndHelp(join(ROOT, 'copier.yaml'));
      assert.deepEqual(own, typeAndHelp(join(agentic, 'copier.yaml')));
    },
  );
  await t.test(
    "a new project's package.json is the template's plain JSON one, with the project's name",
    () => {
      const manifest = (folder) => JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
      const seed = manifest(join(ROOT, 'template'));
      assert.deepEqual(manifest(project), { ...seed, name: 'web-app' });
    },
  );
  await t.test('no file of a new project keeps a Jinja expression', () => {
    const rendered = files(join(ROOT, 'template'))
      .filter((file) => file.endsWith('.jinja'))
      .map((file) => file.slice(0, -'.jinja'.length));
    const jinja = /\{\{|\{%/;
    const unrendered = rendered.filter((file) =>
      jinja.test(readFileSync(join(project, file), 'utf8')),
    );
    assert.deepEqual(unrendered, []);
  });
}

async function checkAnUpdateAcrossReleases(t, out, agentic, versions, project) {
  const agenticNext = join(out, 'agentic-next');
  cpSync(agentic, agenticNext, { recursive: true, verbatimSymlinks: true });
  writeFileSync(join(agenticNext, 'template/update-probe.txt'), 'probe\n');
  commit(agenticNext, 'next');
  git(agenticNext, 'tag', 'next');
  build(out, versions, 'v2', `AGENTIC_SRC=file://${agenticNext}`, 'AGENTIC_REF=next');
  await t.test(
    'a release is a commit off main whose second parent is the release before it',
    () => {
      const parents = git(versions, 'rev-parse', 'v2^1', 'v2^2');
      assert.equal(parents, git(versions, 'rev-parse', 'main', 'v1'));
      assert.equal(git(versions, 'branch', '--contains', 'v1'), '');
    },
  );

  git(project, 'init', '-q');
  commit(project, 'copy');
  // Renovate's update PR runs copier update with --skip-answered --defaults, as this one does.
  await t.test('copier update across a release that bundles an agentic change delivers it', () => {
    copier('update', '--skip-answered', '-a', ANSWERS, '--vcs-ref', 'v2', { cwd: project });
    assert.ok(existsSync(join(project, 'update-probe.txt')));
    assert.ok(lines(join(project, ANSWERS)).includes('_commit: v2'));
  });
  commit(project, 'update');
}

async function checkTheRenderedHarness(t, project) {
  await t.test('every script parses', () => {
    for (const script of files(project).filter((file) => file.endsWith('.sh'))) {
      assertPasses('bash', ['-n', join(project, script)]);
    }
  });
  await t.test("shellcheck passes this template's scripts", () => {
    const scripts = files(join(ROOT, 'template'))
      .filter((file) => file.endsWith('.sh'))
      .map((file) => join('template', file));
    const shellcheck = ['--quiet', '--from', 'shellcheck-py', 'shellcheck', '-f', 'gcc'];
    assertPasses('uvx', [...shellcheck, ...scripts], { cwd: ROOT });
  });
  await t.test('a project gets no test suite', () => {
    assert.deepEqual(
      files(project).filter((file) => /\.test\.(sh|[cm]?[jt]sx?)$/.test(file)),
      [],
    );
  });
  await t.test('every rule file a project file names is there', () => {
    const rulePath = /\.claude\/rules\/[A-Za-z0-9_/-]+\.md/g;
    const named = new Set(textFiles(project).flatMap(([, text]) => text.match(rulePath) ?? []));
    assert.deepEqual(
      [...named].filter((rule) => !existsSync(join(project, rule))),
      [],
    );
  });
  await t.test('a rule file either loads in every session or names the paths it loads for', () => {
    const rules = join(ROOT, 'template/.claude/rules');
    const pathless = files(rules).filter(
      (rule) => frontMatterPaths(join(rules, rule)).length === 0,
    );
    assert.deepEqual(pathless, ['react-conventions.md']);
  });
}

async function checkANewProjectsGate(t, project) {
  writeFiles(project, APP);
  await t.test('a new project passes make gate', () => {
    assertPasses('make', ['-s', '-C', project, 'gate']);
  });
  commit(project, 'app');
  await t.test("a new project's make gate leaves no file that git shows", () => {
    assertPasses('make', ['-s', '-C', project, 'gate']);
    assert.equal(git(project, 'status', '--porcelain'), '');
  });
  await t.test(
    "a new project's vitest.config.ts gives the settings of vitest.base.ts, and none of its own",
    async () => {
      const [config, base] = await Promise.all(
        ['vitest.config.ts', 'vitest.base.ts'].map(
          (file) => import(pathToFileURL(join(project, file))),
        ),
      );
      assert.deepEqual(config.default, base.default);
    },
  );
  // A registry out of reach stands for any input outside the commit, such as today's advisories,
  // which the audit alone reads. make -o takes the target it names as made, and runs no recipe.
  await t.test(
    'once installed, every leg of make gate but the audit passes with the registry out of reach',
    () => {
      const offline = { ...process.env, npm_config_registry: 'http://127.0.0.1:9/' };
      assertPasses('make', ['-s', '-C', project, '-o', 'vulnerabilities', 'gate'], {
        env: offline,
      });
    },
  );
  await t.test(
    "this repository's scripts and settings have the format of a project's Prettier settings",
    () => {
      const scripts = files(ROOT, '.git', 'node_modules', '.claude')
        .concat(files(join(ROOT, 'template/.claude')).map((file) => join('template/.claude', file)))
        .filter((file) => /\.(m?js|ts|json)$/.test(file));
      const prettier = join(project, 'node_modules/.bin/prettier');
      const settings = [
        '--config',
        join(project, '.prettierrc.yaml'),
        '--ignore-path',
        '/dev/null',
      ];
      assertPasses(prettier, [...settings, '--check', ...new Set(scripts)], { cwd: ROOT });
    },
  );
}

// The target of the install that make gate runs first.
const INSTALLED = 'node_modules/.package-lock.json';

// The Gate action's step, make gate with the job's token in NODE_AUTH_TOKEN, as it runs on a fresh
// checkout. Without -s, make prints each command it runs.
async function checkTheGateActionsStep(t, project) {
  await t.test(
    'in a project with no .npmrc, make gate with NODE_AUTH_TOKEN set installs and passes',
    () => {
      assert.ok(!existsSync(join(project, '.npmrc')));
      rmSync(join(project, 'node_modules'), { recursive: true, force: true });
      const withToken = { ...process.env, NODE_AUTH_TOKEN: 'a-job-token' };
      const gate = outcome('make', ['-C', project, 'gate'], { env: withToken });
      assert.ok(gate.ok, gate.output);
      assert.ok(gate.output.split('\n').includes('npm ci'), gate.output);
    },
  );
}

// A stand-in for the npm registry, whose answer to npm audit is the one given. It runs in a process
// of its own, since the test's spawnSync blocks its own event loop.
async function advisoryRegistry(t, answer) {
  const stub = spawn(process.execPath, [join(ROOT, 'tests/advisory-registry.mjs'), answer]);
  t.after(() => stub.kill());
  const [port] = await once(stub.stdout, 'data');
  return `http://127.0.0.1:${String(port).trim()}/`;
}

const AUDIT_FAILED =
  'npm audit failed. For each vulnerability it lists: run npm audit fix, which installs a fixed' +
  ' version that package.json allows; else write a fixed version in package.json, in overrides' +
  ' for a package that only another one brings; else remove or replace the package that brings' +
  ' it. On a registry error or a timeout, run make vulnerabilities again.';

async function checkTheAudit(t, out, project) {
  const [low, moderate, silent] = await Promise.all(
    ['low', 'moderate', 'silent'].map((answer) => advisoryRegistry(t, answer)),
  );
  // A cache of its own: npm keeps what it read of an advisory, which a made-up one must not reuse.
  const audit = (target, registry, githubActions = '') => {
    const env = {
      ...process.env,
      npm_config_registry: registry,
      npm_config_cache: join(out, 'npm-cache'),
      GITHUB_ACTIONS: githubActions,
    };
    const { ok, output } = outcome('make', ['-s', '-C', project, target], { env });
    return { ok, output, lines: output.split('\n') };
  };
  await t.test(
    'make gate fails on a dependency with a known vulnerability of moderate severity, and says what to do',
    () => {
      const { ok, output, lines } = audit('gate', moderate);
      assert.ok(!ok, output);
      assert.ok(lines.includes('Severity: moderate'), output);
      assert.ok(lines.includes(AUDIT_FAILED), output);
    },
  );
  await t.test('make vulnerabilities passes a known vulnerability of low severity', () => {
    const { ok, output, lines } = audit('vulnerabilities', low);
    assert.ok(ok, output);
    assert.ok(lines.includes('1 low severity vulnerability'), output);
  });
  await t.test('make vulnerabilities fails when npm audit cannot reach the registry', () => {
    const { ok, output, lines } = audit('vulnerabilities', 'http://127.0.0.1:9/');
    assert.ok(!ok, output);
    assert.ok(lines.includes(AUDIT_FAILED), output);
  });
  // npm alone waits 75 s or more on an address that never answers, and 300 s on this stub.
  await t.test('make vulnerabilities fails on a registry that never answers, after 10 s', () => {
    const start = Date.now();
    const { ok, output, lines } = audit('vulnerabilities', silent);
    const seconds = (Date.now() - start) / 1000;
    assert.ok(!ok, output);
    assert.ok(lines.includes(AUDIT_FAILED), output);
    assert.ok(seconds < 20, `${seconds} s`);
  });
  await t.test('in GitHub Actions, the failure is an ::error:: workflow command', () => {
    const { lines, output } = audit('vulnerabilities', moderate, 'true');
    assert.ok(lines.includes(`::error::${AUDIT_FAILED}`), output);
  });
}

const PRIVATE_PACKAGE = { name: '@example/greeting', version: '1.0.0' };

// A stub of a private registry, which serves the package only with its token, as GitHub Packages
// serves a private package only with a token that may read it.
async function checkAPackageFromAPrivateRegistry(t, out, project) {
  const token = randomBytes(16).toString('hex');
  const { name, version } = PRIVATE_PACKAGE;
  const registryArgs = [token, name, version, packed(out, PRIVATE_PACKAGE)];
  const stub = spawn(process.execPath, [join(ROOT, 'tests/private-registry.mjs'), ...registryArgs]);
  try {
    const [port] = await once(stub.stdout, 'data');
    const registry = `http://127.0.0.1:${String(port).trim()}/`;
    const consumer = projectWithAPrivatePackage(out, project, registry);
    run('npm', ['install', '--package-lock-only'], {
      cwd: consumer,
      env: npmEnv(out, { NODE_AUTH_TOKEN: token }),
    });
    await t.test(
      "make gate's install, with the token in NODE_AUTH_TOKEN, installs a package that .npmrc maps to a private registry",
      () => {
        const { ok, output } = freshInstall(consumer, npmEnv(out, { NODE_AUTH_TOKEN: token }));
        assert.ok(ok, output);
        assert.ok(existsSync(join(consumer, 'node_modules', name, 'package.json')));
      },
    );
    await t.test(
      'without NODE_AUTH_TOKEN, the install fails with a 401 from the registry it names',
      () => {
        const { ok, output } = freshInstall(consumer, npmEnv(out, {}));
        assert.ok(!ok, output);
        assert.ok(output.includes(`npm error 401 Unauthorized - GET ${registry}`), output);
      },
    );
  } finally {
    stub.kill();
  }
}

// npm pack writes the tarball and prints its name.
function packed(out, { name, version }) {
  const source = join(out, 'private-package');
  writeFiles(source, {
    'package.json': JSON.stringify({ name, version, main: 'index.js' }),
    'index.js': "module.exports = 'hello';\n",
  });
  const tarball = run('npm', ['pack', '--silent', '--pack-destination', out], { cwd: source });
  return join(out, tarball.trim());
}

// The rendered project's make files, a manifest that depends on the private package alone, and the
// .npmrc lines the README gives for GitHub Packages, with the stub's address in its place.
function projectWithAPrivatePackage(out, project, registry) {
  const consumer = join(out, 'private-consumer');
  for (const file of ['Makefile', 'react.mk', '.claude/agentic.mk']) {
    cpSync(join(project, file), join(consumer, file));
  }
  const dependencies = { [PRIVATE_PACKAGE.name]: PRIVATE_PACKAGE.version };
  const tokenLine = `${registry.replace(/^http:/, '')}:_authToken=\${NODE_AUTH_TOKEN}`;
  writeFiles(consumer, {
    'package.json': JSON.stringify({ name: 'private-consumer', private: true, dependencies }),
    '.npmrc': `@example:registry=${registry}\n${tokenLine}\n`,
  });
  return consumer;
}

// An empty npm cache, since npm takes a cached tarball by its integrity without asking the registry,
// and a default registry that refuses, so that the install reaches the stub alone.
function npmEnv(out, variables) {
  const env = {
    ...process.env,
    npm_config_registry: 'http://127.0.0.1:9/',
    npm_config_cache: mkdtempSync(join(out, 'npm-cache-')),
  };
  delete env.NODE_AUTH_TOKEN;
  return { ...env, ...variables };
}

function freshInstall(consumer, env) {
  rmSync(join(consumer, 'node_modules'), { recursive: true, force: true });
  return outcome('make', ['-s', '-C', consumer, INSTALLED], { env });
}

async function checkTheFormatHook(t, out, project) {
  const places = join(out, 'format');
  const hook = formatHookInAThrowawayProject(places, project);
  const formatted = {
    "in the project's checkout": ['checkout/case.ts', UNFORMATTED, FORMATTED],
    'a JSON file': ['checkout/case.json', '{"a":1}\n', '{ "a": 1 }\n'],
    'a .mts module': ['checkout/case.mts', UNFORMATTED, FORMATTED],
    'in a linked worktree': ['tree/case.ts', UNFORMATTED, FORMATTED],
    'a name with a space': ['checkout/Order List.ts', UNFORMATTED, FORMATTED],
    'a name with a $': ['checkout/posts.$postId.ts', UNFORMATTED, FORMATTED],
    'a name with brackets': ['checkout/[id].ts', UNFORMATTED, FORMATTED],
    'a name that starts with a dash': ['checkout/-dash.ts', UNFORMATTED, FORMATTED],
  };
  for (const [name, [file, content, want]] of Object.entries(formatted)) {
    await t.test(`the format hook formats a file the gate formats: ${name}`, () => {
      assert.equal(afterAnEdit(join(places, 'checkout', hook), join(places, file), content), want);
    });
  }
  await t.test("a worktree's own format hook runs the main checkout's Prettier", () => {
    const file = join(places, 'tree/own.ts');
    assert.equal(afterAnEdit(join(places, 'tree', hook), file, UNFORMATTED), FORMATTED);
  });
  const leftAsWritten = {
    'a file of a type the gate does not format': ['checkout/case.txt', UNFORMATTED],
    'a file of the harness': ['checkout/.claude/case.ts', UNFORMATTED],
    "a file of the template's own": ['checkout/eslint.base.js', UNFORMATTED],
    'a file a .gitignore lists': ['checkout/dist/case.ts', UNFORMATTED],
    // Read as a pattern, its name would match case.ts, which the gate formats.
    'a file whose name holds brackets, that a .gitignore lists': [
      'checkout/[c]ase.ts',
      UNFORMATTED,
    ],
    'a file .prettierignore lists': ['checkout/ignored.ts', UNFORMATTED],
    'a file in another repo': ['other/case.ts', UNFORMATTED],
    'a file outside any repo': ['outside/case.ts', UNFORMATTED],
    'a file Prettier cannot parse': ['checkout/broken.ts', 'export const x = (;\n'],
  };
  for (const [name, [file, content]] of Object.entries(leftAsWritten)) {
    await t.test(`the format hook leaves any other file as written: ${name}`, () => {
      assert.equal(
        afterAnEdit(join(places, 'checkout', hook), join(places, file), content),
        content,
      );
    });
  }
  // The hook asks make on each edit, also before the first install.
  await t.test('make formatted-files runs the listing alone, with no install or build', () => {
    const recipe = run('make', ['-n', '-s', '-C', join(places, 'checkout'), 'formatted-files']);
    assert.match(recipe, /^node scripts\/held-files\.mjs [^\n]*--\n$/);
  });
}

// Its tools are make with the project's react.mk, which lists the files the gate formats, and the
// project's Prettier, which each checkout reaches as a project does.
function formatHookInAThrowawayProject(places, project) {
  const checkout = join(places, 'checkout');
  const hooks = '.claude/hooks/stack';
  mkdirSync(join(checkout, hooks), { recursive: true });
  for (const script of ['format.sh', 'main-checkout.sh']) {
    cpSync(join(project, hooks, script), join(checkout, hooks, script));
  }
  const copied = [
    '.prettierrc.yaml',
    'Makefile',
    'react.mk',
    '.claude/agentic.mk',
    'scripts/held-files.mjs',
  ];
  for (const file of copied) cpSync(join(project, file), join(checkout, file));
  writeFiles(checkout, {
    '.gitignore': 'node_modules\ndist/\n\\[c\\]ase.ts\n',
    '.prettierignore': 'ignored.ts\n',
    'case.ts': FORMATTED,
  });
  mkdirSync(join(checkout, 'dist'));
  symlinkSync(join(project, 'node_modules'), join(checkout, 'node_modules'));
  git(checkout, 'init', '-q');
  commit(checkout, 'project');
  git(checkout, 'worktree', 'add', '-q', '--detach', join(places, 'tree'));
  git(places, 'init', '-q', 'other');
  mkdirSync(join(places, 'outside'));
  return join(hooks, 'format.sh');
}

// Claude Code gives an after-edit hook the edit's input as JSON on stdin.
function afterAnEdit(hook, file, content) {
  writeFileSync(file, content);
  run('bash', [hook], { input: JSON.stringify({ tool_input: { file_path: file } }) });
  return readFileSync(file, 'utf8');
}

async function checkThePracticesGuard(t, out, project) {
  const skip = "// @ts-ignore\nexport const count: number = 'three';\n";
  await t.test('the practices guard refuses an edit that skips a check with no reason', () => {
    assert.equal(decisionOnAWrite(project, 'src/app/skip.ts', skip), 'deny');
    assert.equal(decisionOnAWrite(project, 'src/app/plain.ts', FORMATTED), 'none');
  });
  await t.test(
    "in a worktree with no node_modules, the guard reads with the main checkout's",
    () => {
      withWorktree(project, join(out, 'guarded'), (checkout) => {
        assert.equal(decisionOnAWrite(checkout, 'src/app/skip.ts', skip), 'deny');
        assert.ok(!existsSync(join(checkout, 'node_modules')));
      });
    },
  );
  // A clone of the project, with the lockfile a project commits, is its own main checkout: no
  // checkout it reaches has node_modules.
  const clone = join(out, 'cloned');
  git(out, 'clone', '--quiet', project, clone);
  cpSync(join(project, 'package-lock.json'), join(clone, 'package-lock.json'));
  await t.test(
    'in a clone with no node_modules, the guard checks a Makefile without installing them',
    () => {
      const makefile = readFileSync(join(clone, 'Makefile'), 'utf8');
      const commented = `${makefile}\n# The dev server.\ndev:\n\tvite\n`;
      assert.equal(decisionOnAWrite(clone, 'Makefile', commented), 'remind');
      assert.ok(!existsSync(join(clone, 'node_modules')));
    },
  );
  await t.test('in a clone with no node_modules, the guard installs them to check a script', () => {
    assert.equal(decisionOnAWrite(clone, 'src/app/skip.ts', skip), 'deny');
    assert.ok(existsSync(join(clone, 'node_modules/.package-lock.json')));
  });
}

// The answer of the guard settings.json runs before a Write, as Claude Code runs it.
function decisionOnAWrite(checkout, file, content) {
  const settings = JSON.parse(readFileSync(join(checkout, '.claude/settings.json'), 'utf8'));
  const commands = settings.hooks.PreToolUse.flatMap((entry) => entry.hooks).map(
    (hook) => hook.command,
  );
  const [guard] = commands.filter((command) => command.includes('practices/guard.sh'));
  const write = { tool_input: { file_path: join(checkout, file), content } };
  const env = { ...process.env, CLAUDE_PROJECT_DIR: checkout };
  const answer = run('sh', ['-c', guard], { input: JSON.stringify(write), env });
  if (!answer.trim()) return 'none';
  return JSON.parse(answer).hookSpecificOutput.permissionDecision ?? 'remind';
}

async function checkMakeClaude(t, out, project) {
  // Stand-ins for claude and tmux let make claude run here without starting either. Each prints
  // that a session started, the last thing make claude does.
  const started = 'a session started';
  const standIns = join(out, 'stand-ins');
  mkdirSync(standIns);
  for (const tool of ['claude', 'tmux']) {
    writeFileSync(join(standIns, tool), `#!/bin/sh\necho '${started}'\n`);
    chmodSync(join(standIns, tool), 0o755);
  }
  const env = { ...process.env, PATH: `${standIns}:${process.env.PATH}` };
  const hook = join(project, '.git/hooks/pre-commit');
  await t.test('make claude installs the commit hooks in a clone that has none', () => {
    assertInstallsHooks(hook, project, env);
  });
  await t.test("make claude in a worktree installs the clone's commit hooks", () => {
    withWorktree(project, join(out, 'worktree'), (checkout) => {
      assertInstallsHooks(hook, checkout, env);
    });
  });
  // A submodule is a fresh clone, with its git data in the parent's .git.
  const parent = join(out, 'parent');
  git(out, 'init', '-q', parent);
  git(parent, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', project, 'frontend');
  const submoduleHook = join(parent, '.git/modules/frontend/hooks/pre-commit');
  await t.test('make claude in a fresh clone of a submodule installs its commit hooks', () => {
    assertInstallsHooks(submoduleHook, join(parent, 'frontend'), env);
  });
  // The hook runs the Python of the uvx environment that installed it, in the cache uv was given.
  // uv cache clean empties that cache, so this test gives uv a cache of its own.
  await t.test(
    "make claude installs the commit hooks again once uv's cache has lost pre-commit, and a commit runs them once",
    () => {
      const ownCache = { ...env, UV_CACHE_DIR: join(out, 'uv-cache') };
      assertInstallsHooks(hook, project, ownCache);
      run('uv', ['cache', 'clean', '--quiet'], { env: ownCache });
      assertPasses('make', ['-s', '-C', project, 'claude'], { env: ownCache });
      const commitHooks = ['-C', project, 'hook', 'run', 'pre-commit'];
      const { ok, output } = outcome('git', commitHooks, { env: ownCache });
      assert.ok(ok, output);
      assert.equal(output.match(/^template hooks/gm)?.length, 1, output);
    },
  );
  // husky points core.hooksPath at a folder of its own, where git then looks for every hook.
  await t.test(
    "while core.hooksPath is set, make claude fails with pre-commit's refusal and starts no session",
    () => {
      withHuskysHooksPath(project, () => {
        const { ok, output } = outcome('make', ['-s', '-C', project, 'claude'], { env });
        assert.ok(!ok, output);
        assert.ok(output.includes('core.hooksPath'), output);
        assert.ok(!output.includes(started), output);
      });
    },
  );
  await t.test(
    'while core.hooksPath is set, a commit in a worktree with no .husky/ still runs gitleaks',
    () => {
      withHuskysHooksPath(project, () => {
        withWorktree(project, join(out, 'worktree'), (checkout) => {
          const clean = commitOf(checkout, 'notes.txt', 'x\n');
          assert.ok(clean.ok, clean.output);
          const leaked = commitOf(checkout, 'leaked.txt', `${TOKEN}\n`);
          assert.ok(!leaked.ok, `the commit of a secret passed\n${leaked.output}`);
          assert.match(leaked.output, /hook id: gitleaks/);
        });
      });
    },
  );
  await t.test(
    "while core.hooksPath is set, a commit on a branch without the template runs none of the template's hooks",
    () => {
      withHuskysHooksPath(project, () => {
        withWorktree(project, join(out, 'worktree'), (checkout) => {
          git(checkout, 'rm', '-q', '.pre-commit-config.yaml', 'pre-commit.base.yaml');
          const { ok, output } = commitOf(checkout, 'notes.txt', 'x\n');
          assert.ok(ok, output);
        });
      });
    },
  );
}

// husky sets core.hooksPath in the clone's shared config, and writes its hooks only in the checkout
// whose install ran it.
function withHuskysHooksPath(project, check) {
  withFiles(project, { '.husky/_/pre-commit': '#!/bin/sh\n' }, () => {
    git(project, 'config', 'core.hooksPath', '.husky/_');
    try {
      check();
    } finally {
      git(project, 'config', '--unset', 'core.hooksPath');
    }
  });
}

function commitOf(checkout, file, content) {
  writeFiles(checkout, { [file]: content });
  git(checkout, 'add', file);
  return outcome('git', ['-C', checkout, 'commit', '-m', file]);
}

function assertInstallsHooks(hook, checkout, env) {
  rmSync(hook, { force: true });
  assertPasses('make', ['-s', '-C', checkout, 'claude'], { env });
  assert.ok(readFileSync(hook, 'utf8').includes('pre-commit'));
}

async function checkAProjectsOwnTarget(t, project) {
  const own = 'own: ## Check what only this project checks.\n\t@echo own ran\n\ngate: own\n';
  appendFileSync(join(project, 'Makefile'), own);
  await t.test(
    "bare make lists the project's own target, then react.mk's gate, and claude from the agentic fragment",
    () => {
      const layers = ['Makefile own', 'react.mk gate', '.claude/agentic.mk claude'];
      assert.deepEqual(
        listedTargets(project).filter((target) => layers.includes(target)),
        layers,
      );
    },
  );
  await t.test("make gate runs the check a project's Makefile adds as its prerequisite", () => {
    assert.ok(run('make', ['-s', '-C', project, 'gate']).split('\n').includes('own ran'));
  });
}

function listedTargets(project) {
  const listed = [];
  let file = '';
  for (const line of run('make', ['-s', '-C', project]).split('\n')) {
    if (line.startsWith('  ')) listed.push(`${file} ${line.trim().split(/\s+/)[0]}`);
    else if (line) file = line;
  }
  return listed;
}

async function checkEachLeg(t, project) {
  await t.test('ESLint reports each rule of the base on the file that breaks it', () => {
    const sources = Object.fromEntries(
      Object.entries(LINT_VIOLATIONS).map(([file, [, content]]) => [file, content]),
    );
    const reported = withFiles(project, sources, () => rulesESLintReports(project, 'src'));
    for (const [file, [rule]] of Object.entries(LINT_VIOLATIONS)) {
      if (rule)
        assert.ok(reported[file]?.includes(rule), `${file}: ${reported[file]}, not ${rule}`);
    }
  });
  await t.test('ESLint passes the correct lines that look like what a rule reports', () => {
    const reported = withFiles(project, LOOKALIKES, () => rulesESLintReports(project, 'src'));
    assert.deepEqual(
      Object.keys(LOOKALIKES).map((file) => [file, reported[file]]),
      Object.keys(LOOKALIKES).map((file) => [file, []]),
    );
  });
  await t.test(
    'each React rule the base turns off has a file that the rule in its place reports',
    async () => {
      const [config] = await configsESLintComputes(project, ['src/app/Case.tsx']);
      const off = Object.entries(config.rules)
        .filter(([rule, [level]]) => level === 0 && /^(@eslint-react|react-hooks)\//.test(rule))
        .map(([rule]) => rule);
      const duplicated = new Set(Object.values(DUPLICATES).map(([rule]) => rule));
      assert.deepEqual(off.sort(), [...duplicated].sort());
      const sources = Object.fromEntries(
        Object.entries(DUPLICATES).map(([file, [, , content]]) => [file, content]),
      );
      const turnedOn = JSON.stringify(Object.fromEntries(off.map((rule) => [rule, 'error'])));
      const reported = withFiles(project, sources, () =>
        rulesESLintReports(project, '--rule', turnedOn, 'src'),
      );
      for (const [file, [rule, inItsPlace]] of Object.entries(DUPLICATES)) {
        const both = [rule, inItsPlace].every((each) => reported[file]?.includes(each));
        assert.ok(both, `${file}: ${reported[file]}, not ${rule} and ${inItsPlace}`);
      }
    },
  );
  // ESLint stops on an unknown rule that is on, and says nothing of one that is off.
  await t.test(
    'each rule id of the base names a rule of its plugin, and none is deprecated',
    async () => {
      const configs = await configsESLintComputes(project, LINTED_KINDS);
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
    },
  );
  // A file that ESLint cannot parse reports a null rule id, and a file it skips is missing.
  await t.test('ESLint reads a script of any module extension, wherever it sits', () => {
    const reported = withFiles(project, SCRIPTS, () => rulesESLintReports(project, '.'));
    assert.deepEqual(
      Object.keys(SCRIPTS).map((file) => [file, reported[file]]),
      Object.keys(SCRIPTS).map((file) => [file, ['@typescript-eslint/no-unused-vars']]),
    );
  });
  await t.test(
    'ESLint reads the types of src/ and tests/ through a tsconfig.json of references',
    () => {
      const fallback = "export const label = (name?: string): string => name || 'anonymous';\n";
      const sources = { ...SPLIT_TSCONFIG, 'src/app/fallback.ts': fallback };
      const reported = withTsconfig(project, sources, () =>
        rulesESLintReports(project, 'src', 'tests'),
      );
      assert.deepEqual(
        [reported['src/app/fallback.ts'], reported['tests/app/double.test.ts']],
        [['@typescript-eslint/prefer-nullish-coalescing'], []],
      );
    },
  );
  await t.test(
    'ESLint passes a global that a .d.ts declares, and a value and type of one name',
    () => {
      const reported = withFiles(project, TYPESCRIPT_NAMES, () =>
        rulesESLintReports(project, 'src'),
      );
      assert.deepEqual(
        Object.keys(TYPESCRIPT_NAMES).map((file) => [file, reported[file]]),
        Object.keys(TYPESCRIPT_NAMES).map((file) => [file, []]),
      );
    },
  );
  await t.test(
    'make lint-check fails on an ESLint error, a warning and an unformatted file',
    () => {
      for (const content of [LOGS, LINT_VIOLATIONS['src/app/loose.ts'][1], UNFORMATTED]) {
        withFiles(project, { 'src/app/case.ts': content }, () =>
          assertFails(project, 'lint-check'),
        );
      }
    },
  );
  await t.test("make lint-check lints a kind of file that the project's ESLint config adds", () => {
    const addsAKind = (text) => text.replace('[...base]', "[...base, { files: ['**/*.es6'] }]");
    withChanged(project, 'eslint.config.js', addsAKind, () =>
      withFiles(project, { 'tools/legacy.es6': UNUSED }, () => assertFails(project, 'lint-check')),
    );
  });
  // ESLint warns on a file it is given that its config ignores or has no entry for, and
  // lint-check fails on a warning.
  await t.test(
    'make lint-check passes a held file that ESLint does not lint: an image, a document and a built file',
    () => {
      const unlinted = { 'src/assets/logo.png': PNG_SIGNATURE, 'docs/notes.md': '# Notes\n' };
      withFiles(project, unlinted, () =>
        withStaged(project, 'dist/held.js', UNUSED, () => assertMakes(project, 'lint-check')),
      );
    },
  );
  // A tool that honoured the list would skip the file, and the check would pass.
  await t.test('lint-check checks a committed file that a .gitignore lists', () => {
    withFiles(project, { 'src/app/.gitignore': 'case.ts\n' }, () => {
      withStaged(project, 'src/app/case.ts', UNFORMATTED, () => assertFails(project, 'lint-check'));
    });
  });
  // The template's tests check its own files, with the versions of the tools it seeds.
  await t.test("lint-check and duplication leave out the template's own files", () => {
    const twiceInTheTemplate = { 'eslint-rules/copies.js': twice(10) };
    const unformatted = (text) => JSON.stringify(JSON.parse(text));
    const linted = (text) => `${text}${UNUSED}${UNFORMATTED}`;
    withChanged(project, '.jscpd.json', unformatted, () =>
      withChanged(project, 'vitest.base.ts', linted, () => {
        assertMakes(project, 'lint-check');
        withFiles(project, twiceInTheTemplate, () => assertMakes(project, 'duplication'));
      }),
    );
  });
  await t.test('make lint fixes the format, and what ESLint can fix', () => {
    const content = "import {ReactNode} from 'react';\n\nexport const node: ReactNode = null;\n";
    withFiles(project, { 'src/app/case.ts': content }, () => {
      assertPasses('make', ['-s', '-C', project, 'lint']);
      assertPasses('make', ['-s', '-C', project, 'lint-check']);
      assert.ok(readFileSync(join(project, 'src/app/case.ts'), 'utf8').includes('import type {'));
    });
  });
  await t.test(
    'make lint-check passes with the lowest @eslint-react/eslint-plugin that package.json allows',
    () =>
      withLowest(project, '@eslint-react/eslint-plugin', () => assertMakes(project, 'lint-check')),
  );
  const wrong = "export const count: number = 'three';\n";
  await t.test('make typecheck fails on a type error', () => {
    withFiles(project, { 'src/app/case.ts': wrong }, () => assertFails(project, 'typecheck'));
  });
  await t.test('make typecheck fails on a type error in vitest.config.ts or vitest.base.ts', () => {
    const errors = {
      'vitest.config.ts': ['defineConfig({})', "defineConfig({ test: { globals: 'yes' } })"],
      'vitest.base.ts': ['globals: true', "globals: 'yes'"],
    };
    const passed = Object.entries(errors).filter(([file, [valid, invalid]]) =>
      withChanged(
        project,
        file,
        (text) => text.replace(valid, invalid),
        () => outcome('make', ['-s', '-C', project, 'typecheck']).ok,
      ),
    );
    assert.deepEqual(passed, []);
  });
  await t.test(
    'make typecheck fails on a type error in a config file, an end-to-end spec and a second folder',
    () => {
      const files = ['playwright.config.ts', 'e2e/home.spec.ts', 'tools/gen.ts'];
      const typecheck = ['-s', '-C', project, 'typecheck'];
      const passed = files.filter((file) =>
        withFiles(project, { [file]: wrong }, () => outcome('make', typecheck).ok),
      );
      assert.deepEqual(passed, []);
    },
  );
  await t.test(
    "make typecheck accepts the built-ins of Vite's default build target, and no newer one",
    () => {
      const current =
        "export const last = [1, 2].at(-1);\nexport const own = Object.hasOwn({}, 'a');\n" +
        "export const dashes = 'a-b'.replaceAll('-', '_');\n";
      withFiles(project, { 'src/app/case.ts': current }, () => assertMakes(project, 'typecheck'));
      // ES2023's toSorted needs Firefox 115, one version above the target.
      const newer = 'export const sorted = [2, 1].toSorted();\n';
      withFiles(project, { 'src/app/case.ts': newer }, () => assertFails(project, 'typecheck'));
    },
  );
  await t.test('make typecheck fails on a test global that src/ uses with no import', () => {
    const spied = 'export function spied(): void {\n  expect(vi.fn()).not.toHaveBeenCalled();\n}\n';
    withFiles(project, { 'src/app/case.ts': spied }, () => assertFails(project, 'typecheck'));
  });
  // After the project's own tsc --build, as Vite's build script runs it, a program that reads
  // another program's declarations finds them.
  await t.test(
    'make typecheck fails on a type error in src/ or tests/ under a tsconfig.json of references',
    () => {
      const layouts = { SPLIT_TSCONFIG, COMPOSITE_TSCONFIG, EXTENDED_REFERENCES };
      const passes = () => {
        outcome(join(project, 'node_modules/.bin/tsc'), ['--build'], { cwd: project });
        return outcome('make', ['-s', '-C', project, 'typecheck']).ok;
      };
      const passed = Object.entries(layouts).flatMap(([name, layout]) =>
        ['src/app/case.ts', 'tests/app/case.ts']
          .filter((file) => withTsconfig(project, { ...layout, [file]: wrong }, passes))
          .map((file) => `${name}: ${file}`),
      );
      assert.deepEqual(passed, []);
    },
  );
  await t.test('make typecheck passes the programs of a tsconfig.json of references', () => {
    for (const layout of [SPLIT_TSCONFIG, COMPOSITE_TSCONFIG]) {
      withTsconfig(project, layout, () => assertMakes(project, 'typecheck'));
    }
  });
  await t.test(
    "make typecheck fails on a dependency's changed types in a program it passed before",
    () => {
      const types = 'node_modules/typed-count/index.d.ts';
      const sources = {
        ...COMPOSITE_TSCONFIG,
        'node_modules/typed-count/package.json': '{ "name": "typed-count", "types": "index.d.ts" }',
        [types]: 'export declare const count: number;\n',
        'src/app/total.ts':
          "import { count } from 'typed-count';\n\nexport const total: number = count;\n",
      };
      withTsconfig(project, sources, () => {
        assertMakes(project, 'typecheck');
        writeFileSync(join(project, types), 'export declare const count: string;\n');
        assertFails(project, 'typecheck');
      });
    },
  );
  await t.test('make typecheck writes no file that git shows, whatever the tsconfig', () => {
    const layouts = {
      "the template's": {},
      'a kept one with no noEmit': { 'tsconfig.json': OWN_TSCONFIG },
      SPLIT_TSCONFIG,
      COMPOSITE_TSCONFIG,
    };
    const status = () => git(project, 'status', '--porcelain');
    const wrote = Object.entries(layouts).filter(([, layout]) =>
      withTsconfig(project, layout, () => {
        const before = status();
        outcome('make', ['-s', '-C', project, 'typecheck']);
        return status() !== before;
      }),
    );
    assert.deepEqual(
      wrote.map(([name]) => name),
      [],
    );
  });
  await t.test('make dead-code fails on a file nothing uses', () => {
    withFiles(project, { 'src/app/case.ts': FORMATTED }, () => assertFails(project, 'dead-code'));
  });
  await t.test(
    'make placement fails on a src/shared file that fewer than two consumers reach',
    () => {
      withFiles(project, { 'src/shared/utils/case.ts': FORMATTED }, () => {
        assertFails(project, 'placement');
      });
    },
  );
  // Vitest reads a run as CI's when CI or a CI provider's own variable, such as GITHUB_ACTIONS, is
  // set, so a developer machine's run has none of them.
  await t.test(
    'make test fails on a focused test beside a failing one, on a developer machine and in CI',
    () => {
      const developerMachine = { PATH: process.env.PATH, HOME: process.env.HOME };
      const runs = {
        'a developer machine': developerMachine,
        CI: { ...developerMachine, CI: 'true' },
      };
      const passed = withFiles(project, { 'tests/app/focused.test.ts': FOCUSED }, () =>
        Object.entries(runs)
          .filter(([, env]) => outcome('make', ['-s', '-C', project, 'test'], { env }).ok)
          .map(([name]) => name),
      );
      assert.deepEqual(passed, []);
    },
  );
  // Vitest's coverage parses each file that coverage.include matches as code. It logs a file it
  // cannot parse with a stack, and leaves the file out of the report.
  await t.test('make test covers each kind of code in src/, and parses no other file there', () => {
    const code = Object.fromEntries(
      ['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs'].map((extension) => [
        `src/app/module.${extension}`,
        FORMATTED,
      ]),
    );
    const notCode = {
      'src/content/notes.md': '# Notes\n',
      'src/api/user.graphql': 'query User {\n  name\n}\n',
    };
    const { ok, output } = withFiles(project, { ...code, ...notCode }, () =>
      outcome('make', ['-s', '-C', project, 'test']),
    );
    assert.ok(ok, output);
    assert.ok(!output.includes('Failed to parse'), output);
    const report = JSON.parse(readFileSync(join(project, 'coverage/coverage-final.json'), 'utf8'));
    const reported = new Set(Object.keys(report).map((file) => relative(project, file)));
    assert.deepEqual(
      Object.keys(code).filter((file) => !reported.has(file)),
      [],
    );
  });
}

async function checkEachPart(t, out, versions, project) {
  await t.test(
    'a module that the rules name passes make lint-check and make placement beside its one consumer',
    () => {
      withFiles(project, FIRST_MODULES, () => {
        assertMakes(project, 'lint-check');
        assertMakes(project, 'placement');
      });
    },
  );
  const everyPart = Object.keys(PARTS);
  const noPart = copyWithParts(out, versions, []);
  const onePart = everyPart.map((part) => copyWithParts(out, versions, [part]));
  await t.test('a copy gets the rules of the parts it picked, and none that names another', () => {
    assertHasParts(noPart, []);
    everyPart.forEach((part, at) => assertHasParts(onePart[at], [part]));
    assertHasParts(project, everyPart);
  });
  symlinkSync(join(project, 'node_modules'), join(noPart, 'node_modules'));
  await t.test('ESLint passes the first heading of a project with no part', () => {
    const title = { 'src/app/Title.tsx': component('Title', '<h1>Orders</h1>') };
    const reported = withFiles(noPart, title, () => rulesESLintReports(noPart, 'src'));
    assert.deepEqual(reported, { 'src/app/Title.tsx': [] });
  });
  await t.test("ESLint passes another library's class names in a project with no part", () => {
    const card = { 'src/app/Card.tsx': component('Card', "<p className='rounded bg-white' />") };
    const reported = withFiles(noPart, card, () => rulesESLintReports(noPart, 'src'));
    assert.deepEqual(reported, { 'src/app/Card.tsx': [] });
  });
  await t.test("eslint.base.js has the format of a project's Prettier settings", () => {
    const settings = ['--config', join(project, '.prettierrc.yaml'), '--ignore-path', '/dev/null'];
    const rendered = [project, noPart].map((copy) => join(copy, 'eslint.base.js'));
    assertPasses(join(project, 'node_modules/.bin/prettier'), [
      ...settings,
      '--check',
      ...rendered,
    ]);
  });
  const [first] = onePart;
  await t.test(
    'an update that changes the parts brings the rules of one and deletes those of the other',
    () => {
      git(first, 'init', '-q');
      commit(first, 'copy');
      copier('update', '-a', ANSWERS, '--data', `parts=[${everyPart[1]}]`, { cwd: first });
      assertHasParts(first, [everyPart[1]]);
    },
  );
}

function copyWithParts(out, versions, parts) {
  const copy = join(out, ['parts', ...parts].join('-'));
  const answers = [...AGENTIC_ANSWERS, ...REACT_ANSWERS, '--data', `parts=[${parts}]`];
  copier('copy', ...answers, versions, copy);
  return copy;
}

function assertHasParts(project, parts) {
  const ofTheTemplate = files(join(ROOT, 'template/.claude/rules'));
  const dropped = Object.keys(PARTS).filter((part) => !parts.includes(part));
  const rules = files(join(project, '.claude/rules')).filter((rule) =>
    ofTheTemplate.includes(rule),
  );
  assert.deepEqual(
    rules,
    ofTheTemplate.filter((rule) => !dropped.includes(basename(rule, '.md'))),
  );
  const names = (rule, part) =>
    PARTS[part].test(readFileSync(join(project, '.claude/rules', rule), 'utf8'));
  assert.deepEqual(
    rules.filter((rule) => dropped.some((part) => names(rule, part))),
    [],
  );
}

async function checkABuildConfig(t, project) {
  await t.test(
    "make test runs the plugins of the project's vite.config.ts, and make gate passes",
    () => {
      withFiles(project, BUILT, () => assertMakes(project, 'gate'));
    },
  );
  await t.test(
    "Vitest resolves each part of React's plugin once, with or without react() in a vite.config.ts",
    () => {
      const without = pluginsVitestResolves(project);
      const withBuild = withFiles(project, { 'vite.config.ts': BUILD_CONFIG }, () =>
        pluginsVitestResolves(project),
      );
      const react = (names) => names.filter((name) => name.startsWith('vite:react'));
      assert.deepEqual(react(without), [...new Set(react(without))]);
      assert.deepEqual(react(withBuild), react(without));
      assert.ok(withBuild.includes('double-by-adding'), withBuild.join(' '));
    },
  );
  await t.test(
    "make test fails with Vite's error on a vite.config.ts that throws or does not parse",
    () => {
      const broken = {
        'that throws': "throw new Error('the build config fails');\n",
        'that does not parse': 'export default {\n',
      };
      const failure = `failed to load config from ${join(project, 'vite.config.ts')}`;
      const unreported = Object.entries(broken)
        .filter(([, content]) => {
          const test = () => outcome('make', ['-s', '-C', project, 'test']);
          const { ok, output } = withFiles(project, { 'vite.config.ts': content }, test);
          return ok || !output.includes(failure);
        })
        .map(([name]) => name);
      assert.deepEqual(unreported, []);
    },
  );
}

// The config the project's own Vitest resolves.
async function configVitestResolves(project) {
  const installed = createRequire(join(project, 'package.json')).resolve('vitest/node');
  const { resolveConfig } = await import(pathToFileURL(installed));
  const { vitestConfig } = await resolveConfig({ root: project });
  return vitestConfig;
}

// The names of the plugins the project's own Vitest resolves, run in the project's folder, where
// vitest.base.ts looks for vite.config.*.
function pluginsVitestResolves(project) {
  const script =
    "const { resolveConfig } = await import('vitest/node');\n" +
    'const { viteConfig } = await resolveConfig();\n' +
    'console.log(JSON.stringify(viteConfig.plugins.map((plugin) => plugin.name)));\n';
  const printed = run('node', ['--input-type=module', '-e', script], { cwd: project });
  return JSON.parse(printed.trim().split('\n').at(-1));
}

// The config the project's own ESLint computes for each file.
async function configsESLintComputes(project, files) {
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

function rulesESLintReports(project, ...args) {
  const eslint = spawnSync('node_modules/.bin/eslint', ['--format', 'json', ...args], {
    cwd: project,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const results = JSON.parse(eslint.stdout);
  return Object.fromEntries(
    results.map((result) => [
      relative(project, result.filePath),
      result.messages.map((message) => message.ruleId),
    ]),
  );
}

async function checkDuplication(t, project) {
  const copies = twice(10);
  const reason = 'the totals change apart. Tried calling totalA, but its fees differ.';
  const marked =
    `${block('totalA', 10, 'totals')}\n// jscpd:ignore-start ${reason}\n` +
    `${block('totalB', 10, '[...totals]')}// jscpd:ignore-end\n`;
  const appCopies = 'src/app/copies.ts';
  const failsFromTenLines = () => {
    withFiles(project, { [appCopies]: copies }, () => assertFails(project, 'duplication'));
    withFiles(project, { [appCopies]: twice(9) }, () => assertMakes(project, 'duplication'));
  };
  await t.test(
    'a 10-line block written twice fails make duplication, and a 9-line one passes',
    failsFromTenLines,
  );
  await t.test(
    'with the lowest jscpd that package.json allows, a 10-line block written twice fails make' +
      ' duplication, and a 9-line one passes',
    () => withLowest(project, 'jscpd', failsFromTenLines),
  );
  await t.test('the same file passes make duplication with its copy between the markers', () => {
    withFiles(project, { [appCopies]: marked }, () => assertMakes(project, 'duplication'));
  });
  await t.test('a block written twice in tests/ passes make duplication', () => {
    withFiles(project, { 'tests/copies.ts': copies }, () => assertMakes(project, 'duplication'));
  });
  await t.test('duplication checks a committed file that a .gitignore lists', () => {
    withFiles(project, { 'src/app/.gitignore': 'copies.ts\n' }, () => {
      withStaged(project, appCopies, copies, () => assertFails(project, 'duplication'));
    });
  });
  await t.test('duplication passes while git holds a file that is gone from disk', () => {
    withStaged(project, 'src/app/gone.ts', FORMATTED, () => {
      rmSync(join(project, 'src/app/gone.ts'));
      assertMakes(project, 'duplication');
    });
  });
  // Paths of over 800 bytes: 6000 of them hold more than the command line of macOS, 1 MiB, and
  // of Linux, 2 MiB.
  await t.test(
    'duplication fails on more files than a command line holds, and says how many',
    () => {
      const folder = `src/${Array(4).fill('x'.repeat(200)).join('/')}`;
      const many = Array.from({ length: 6000 }, (_, at) => [`${folder}/f${at}.ts`, FORMATTED]);
      withFiles(project, Object.fromEntries(many), () => {
        const { ok, output } = outcome('make', ['-s', '-C', project, 'duplication']);
        assert.ok(!ok, output);
        assert.match(
          output,
          /jscpd did not run: 60\d\d files are more than a command line holds\./,
        );
      });
    },
  );
}

// A function whose copy spans `lines` lines: the names and the returns differ, so jscpd's copy
// starts after the name and ends in the return line.
function block(name, lines, returned) {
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

function twice(lines) {
  return `${block('totalA', lines, 'totals')}\n${block('totalB', lines, '[...totals]')}`;
}

// Each leg's report names the file: Prettier's warning by its path, and jscpd's list of copies by
// its path from the folder that the files of the copy share, before the lines of the copy. A
// shell's syntax error repeats the command, and so the name, but in neither form. Each tool
// colours its report in some places, as Prettier does where CI is set, so the text compared is
// the report without the terminal's control codes.
async function checkFileNames(t, project) {
  const names = [...Object.keys(NAMED_MODULES), DASHED];
  const unnamed = (target, content, named) =>
    names.filter((name) =>
      withFiles(project, { [name]: content }, () => {
        const { ok, output } = outcome('make', ['-s', '-C', project, target]);
        return ok || !stripVTControlCharacters(output).includes(named(name));
      }),
    );
  await t.test('make lint-check fails on an unformatted file of each name, and names it', () => {
    assert.deepEqual(
      unnamed('lint-check', UNFORMATTED, (name) => `[warn] ${name}`),
      [],
    );
  });
  await t.test('make duplication fails on a copy in a file of each name, and names it', () => {
    assert.deepEqual(
      unnamed('duplication', twice(10), (name) => `${basename(name)} [`),
      [],
    );
  });
  // knip fails a module that nothing imports, and the base bans a relative import: a document
  // stands for the dash at the root.
  await t.test('a project with a module of each name passes make gate', () => {
    const modules = Object.entries(NAMED_MODULES).map(([file, name]) => [
      file,
      `export const ${name} = 1;\n`,
    ]);
    const quoted = (text) => (text.includes("'") ? `"${text}"` : `'${text}'`);
    const specifier = (file) => `@app/${relative('src/app', file).replace(/\.ts$/, '')}`;
    const imports = Object.entries(NAMED_MODULES).map(
      ([file, name]) => `import { ${name} } from ${quoted(specifier(file))};\n`,
    );
    const expects = Object.values(NAMED_MODULES).map((name) => `    expect(${name}).toBe(1);\n`);
    const test =
      `${imports.join('')}import { describe, expect, it } from 'vitest';\n\n` +
      `describe('a module of each name', () => {\n  it('loads', () => {\n${expects.join('')}` +
      '  });\n});\n';
    const sources = {
      ...Object.fromEntries(modules),
      '-dash.md': '# Dash\n',
      'tests/app/names.test.ts': test,
    };
    withFiles(project, sources, () => assertMakes(project, 'gate'));
  });
}

async function checkAProjectWithoutTests(t, out, project) {
  // The passing run without tests/ shows that Vitest is what fails an empty tests/.
  const tests = join(project, 'tests');
  renameSync(tests, join(out, 'tests'));
  await t.test('a project with no tests/ passes make test, which says it skipped Vitest', () => {
    assert.ok(run('make', ['-s', '-C', project, 'test']).includes('vitest skipped'));
  });
  mkdirSync(tests);
  await t.test('make test fails a project with an empty tests/', () => {
    assertFails(project, 'test');
  });
  rmSync(tests, { recursive: true });
  renameSync(join(out, 'tests'), tests);
}

async function checkAProjectWithASpec(t, out, project) {
  const withASpec = join(out, 'with-a-spec');
  cpSync(project, withASpec, { recursive: true, verbatimSymlinks: true });
  run('npm', ['install', '--save-dev', '@playwright/test', '@types/node'], { cwd: withASpec });
  writeFiles(withASpec, WITH_A_SPEC);
  commit(withASpec, 'spec');
  const withSpec = (change, check) => withChanged(withASpec, 'e2e/home.spec.ts', change, check);
  const gateOfAFailingSpec = (githubActions) =>
    withSpec(
      (text) => text.replace('42', '43'),
      () => {
        const env = { ...process.env, GITHUB_ACTIONS: githubActions };
        const { ok, output } = outcome('make', ['-s', '-C', withASpec, 'gate'], { env });
        return { ok, output: stripVTControlCharacters(output) };
      },
    );
  await t.test('in GitHub Actions, make gate leaves the end-to-end specs out and says so', () => {
    const { ok, output } = gateOfAFailingSpec('true');
    assert.ok(ok, output);
    assert.match(output, /^::notice::The end-to-end specs did not run: make e2e runs them\.$/m);
  });
  // Each CI run downloads the browsers again, so CI runs these tests once for each release. Tried
  // PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD, but playwright install downloads them all the same.
  const skip =
    process.env.GITHUB_ACTIONS &&
    process.env.GITHUB_BASE_REF !== 'staging' &&
    'in GitHub Actions, only the PR into staging opens a browser';
  await t.test(
    'make e2e passes a spec that opens the app, and leaves no file that git shows',
    { skip },
    () => {
      assertMakes(withASpec, 'e2e');
      assert.equal(git(withASpec, 'status', '--porcelain'), '');
    },
  );
  await t.test('make gate fails on an end-to-end spec that fails, and names it', { skip }, () => {
    const { ok, output } = gateOfAFailingSpec('');
    assert.ok(!ok, `make gate passed\n${output}`);
    assert.match(output, /1 failed\s+e2e\/home\.spec\.ts/);
  });
  await t.test('make e2e fails on a focused spec', { skip }, () => {
    withSpec(
      (text) => text.replace('test(', 'test.only('),
      () => assertFails(withASpec, 'e2e'),
    );
  });
}

async function checkTheCommitHooks(t, project) {
  // The shared pre-commit hooks run the project's own tools, so they read the same base settings.
  git(project, 'add', '-A');
  await t.test('pre-commit passes on a new project', () => {
    assertPasses('uvx', ['--quiet', 'pre-commit', 'run', '--all-files'], { cwd: project });
  });
  // Each check passes a clean file first, since a hook id that names no hook fails every file.
  const whitespace = ['--config', 'pre-commit.base.yaml', 'trailing-whitespace'];
  await t.test('pre-commit trims trailing whitespace', () => {
    assert.ok(preCommitWith(project, 'notes/trimmed.txt', 'x\n', ...whitespace));
    assert.ok(!preCommitWith(project, 'notes/spaced.txt', 'x   \n', ...whitespace));
  });
  await t.test("pre-commit's Prettier leaves the template's own files as written", () => {
    const prettier = ['--config', 'pre-commit.base.yaml', 'prettier', '--files', 'vitest.base.ts'];
    withChanged(
      project,
      'vitest.base.ts',
      (text) => `${text}${UNFORMATTED}`,
      () => {
        assertPasses('uvx', ['--quiet', 'pre-commit', 'run', ...prettier], { cwd: project });
      },
    );
  });
  const leaked = `export const TOKEN = '${TOKEN}';\n`;
  const key = randomBytes(900)
    .toString('base64')
    .replace(/(.{64})/g, '$1\n');
  const privateKey = `-----BEGIN RSA PRIVATE KEY-----\n${key}\n-----END RSA PRIVATE KEY-----\n`;
  const gitleaks = ['--config', 'pre-commit.base.yaml', 'gitleaks'];
  await t.test(
    "pre-commit's gitleaks stops a secret in a script and in a file of another type",
    () => {
      assert.ok(preCommitWith(project, 'src/app/typed.ts', FORMATTED, ...gitleaks));
      assert.ok(!preCommitWith(project, 'src/app/settings.ts', leaked, ...gitleaks));
      assert.ok(!preCommitWith(project, 'deploy.pem', privateKey, ...gitleaks));
    },
  );
  // The skipped-check rule puts a reason in these places, so gitleaks must still skip there.
  await t.test(
    "pre-commit's gitleaks skips a secret given a reason on its line or in .gitleaksignore",
    () => {
      const allowed = `export const TOKEN = '${TOKEN}'; // gitleaks:allow ${REASON}\n`;
      assert.ok(preCommitWith(project, 'src/app/fixture.ts', allowed, ...gitleaks));
      const fingerprint = `# ${REASON}\nsrc/app/fixture.ts:github-pat:1\n`;
      withFiles(project, { '.gitleaksignore': fingerprint }, () => {
        assert.ok(preCommitWith(project, 'src/app/fixture.ts', leaked, ...gitleaks));
      });
    },
  );
  // A commit runs the template's hooks, through template-hooks, then the project's own after it.
  appendFileSync(join(project, '.pre-commit-config.yaml'), OWN_HOOK);
  await t.test("a commit runs the template's hooks and the project's own", () => {
    const used = (value) => ({
      'src/app/word.ts': `export const word = '${value}';\n`,
      'src/app/App.tsx': APP['src/app/App.tsx']
        .replace(
          "import { double } from '@app/double';",
          "import { double } from '@app/double';\nimport { word } from '@app/word';",
        )
        .replace('{double(21)}', '{double(21)}\n      {word}'),
    });
    assert.ok(commitHooksPass(project, used('allowed')));
    assert.ok(!commitHooksPass(project, used('forbidden')));
    assert.ok(!commitHooksPass(project, { 'src/app/word.ts': LOGS }));
  });
  git(project, 'checkout', '-q', '--', '.pre-commit-config.yaml');
}

// Staged, as a commit stages it: gitleaks reads only what is staged.
function preCommitWith(project, file, content, ...hook) {
  return withStaged(project, file, content, () => {
    const preCommit = ['--quiet', 'pre-commit', 'run', ...hook, '--files', file];
    return outcome('uvx', preCommit, { cwd: project }).ok;
  });
}

// Whether a commit of these files, staged over the project's own, passes every hook.
function commitHooksPass(project, sources) {
  const before = Object.fromEntries(
    Object.keys(sources).map((file) => [file, readOrNull(join(project, file))]),
  );
  writeFiles(project, sources);
  run(join(project, 'node_modules/.bin/prettier'), ['--write', ...Object.keys(sources)], {
    cwd: project,
  });
  git(project, 'add', '-f', ...Object.keys(sources));
  try {
    const preCommit = ['--quiet', 'pre-commit', 'run', '--files', ...Object.keys(sources)];
    return outcome('uvx', preCommit, { cwd: project }).ok;
  } finally {
    for (const [file, content] of Object.entries(before)) {
      if (content === null) git(project, 'rm', '-qf', file);
      else {
        writeFileSync(join(project, file), content);
        git(project, 'add', file);
      }
    }
  }
}

async function checkAnUpdateOfTheTemplateHooks(t, out, versions) {
  // v1 is this tree with template-agentic bundled in, and v2 changes one of the template's hooks.
  const releases = join(out, 'releases');
  git(out, 'clone', '--quiet', `file://${versions}`, releases);
  git(releases, 'checkout', '-q', '--detach', 'v1');
  const baseHooks = join(releases, 'template/pre-commit.base.yaml');
  const changed = readFileSync(baseHooks, 'utf8').replace(
    /^( *)- id: trailing-whitespace$/m,
    '$1- id: trailing-whitespace\n$1  args: [--markdown-linebreak-ext=md]',
  );
  writeFileSync(baseHooks, changed);
  commit(releases, 'v3');
  git(releases, 'tag', 'v3');
  const service = join(out, 'service');
  const release = ['--vcs-ref', 'v1', ...AGENTIC_ANSWERS, ...REACT_ANSWERS];
  copier('copy', ...release, releases, service);
  git(service, 'init', '-q');
  appendFileSync(join(service, '.pre-commit-config.yaml'), OWN_HOOK);
  await t.test(
    "an update that changes a template hook keeps the project's own hook, with no conflict",
    () => {
      updateWithoutConflict(service, 'v3');
      assertPasses('git', [
        '-C',
        service,
        'diff',
        '--quiet',
        'HEAD',
        '--',
        '.pre-commit-config.yaml',
      ]);
      const serviceBaseHooks = readFileSync(join(service, 'pre-commit.base.yaml'), 'utf8');
      assert.ok(serviceBaseHooks.includes('--markdown-linebreak-ext=md'));
    },
  );
}

// v1.1 asks for no parts, and gives every project each part's rule with an older text, as an older
// release does. v1.2 brings back this tree's files.
async function checkAnUpdateThatBringsTheParts(t, out, versions) {
  const releases = join(out, 'releases-before-the-parts');
  git(out, 'clone', '--quiet', `file://${versions}`, releases);
  git(releases, 'checkout', '-q', '--detach', 'v1');
  const settings = join(releases, 'copier.yaml');
  const withoutParts = readFileSync(settings, 'utf8').replace(/^(_exclude|parts):\n( .*\n)+/gm, '');
  assert.doesNotMatch(withoutParts, /^[^#\n]*\bparts\b/m);
  writeFileSync(settings, withoutParts);
  const everyPart = Object.keys(PARTS);
  for (const part of everyPart) {
    appendFileSync(join(releases, 'template/.claude/rules', `${part}.md`), '- An older rule\n');
  }
  commit(releases, 'v1.1');
  git(releases, 'tag', 'v1.1');
  git(releases, 'checkout', '-q', 'v1', '--', 'copier.yaml', 'template');
  commit(releases, 'v1.2');
  git(releases, 'tag', 'v1.2');
  const service = join(out, 'service-before-the-parts');
  copier('copy', '--vcs-ref', 'v1.1', ...AGENTIC_ANSWERS, ...REACT_ANSWERS, releases, service);
  git(service, 'init', '-q');
  const smallService = join(out, 'small-service-before-the-parts');
  cpSync(service, smallService, { recursive: true });
  await t.test('an update that brings the parts question gives a project every part', () => {
    updateWithoutConflict(service, 'v1.2');
    assertHasParts(service, everyPart);
  });
  await t.test(
    'an update that brings the parts question deletes the rules of the parts the project leaves out',
    () => {
      const [first] = everyPart;
      updateWithoutConflict(smallService, 'v1.2', '--data', `parts=[${first}]`);
      assertHasParts(smallService, [first]);
    },
  );
}

// v1.1 seeds the Vitest settings as one whole vitest.config.ts, with no vitest.base.ts, as an older
// release does. v1.2 brings back this tree's files.
async function checkAnUpdateThatBringsTheVitestBase(t, out, versions) {
  const releases = join(out, 'releases-before-the-base');
  git(out, 'clone', '--quiet', `file://${versions}`, releases);
  git(releases, 'checkout', '-q', '--detach', 'v1');
  const base = join(releases, 'template/vitest.base.ts');
  const whole = readFileSync(base, 'utf8').replace(/^(\/\/.*\n)+/, '');
  rmSync(base);
  writeFileSync(join(releases, 'template/vitest.config.ts'), whole);
  commit(releases, 'v1.1');
  git(releases, 'tag', 'v1.1');
  git(releases, 'checkout', '-q', 'v1', '--', 'template');
  commit(releases, 'v1.2');
  git(releases, 'tag', 'v1.2');
  const service = join(out, 'service-before-the-base');
  copier('copy', '--vcs-ref', 'v1.1', ...AGENTIC_ANSWERS, ...REACT_ANSWERS, releases, service);
  writeFiles(service, APP);
  git(service, 'init', '-q');
  await t.test(
    "an update that brings vitest.base.ts keeps the project's whole vitest.config.ts, and make gate passes",
    () => {
      updateWithoutConflict(service, 'v1.2');
      assert.ok(existsSync(join(service, 'vitest.base.ts')));
      assert.equal(readFileSync(join(service, 'vitest.config.ts'), 'utf8'), whole);
      assertMakes(service, 'gate');
    },
  );
}

// v1.1 changes one setting of vitest.base.ts, and nothing else.
async function checkAnUpdateOfTheVitestBase(t, out, versions, project) {
  const releases = join(out, 'releases-of-the-base');
  git(out, 'clone', '--quiet', `file://${versions}`, releases);
  git(releases, 'checkout', '-q', '--detach', 'v1');
  const base = join(releases, 'template/vitest.base.ts');
  const provided = "  test: {\n    provide: { release: 'v1.1' },\n";
  writeFileSync(base, readFileSync(base, 'utf8').replace('  test: {\n', provided));
  commit(releases, 'v1.1');
  git(releases, 'tag', 'v1.1');
  const service = join(out, 'service-of-the-base');
  copier('copy', '--vcs-ref', 'v1', ...AGENTIC_ANSWERS, ...REACT_ANSWERS, releases, service);
  git(service, 'init', '-q');
  await t.test(
    "an update that changes a setting of vitest.base.ts brings it to the project's Vitest",
    async () => {
      updateWithoutConflict(service, 'v1.1');
      symlinkSync(join(project, 'node_modules'), join(service, 'node_modules'));
      const config = await configVitestResolves(service);
      assert.deepEqual(config.provide, { release: 'v1.1' });
    },
  );
}

// v1.1's vitest.base.ts gives the tests React's plugin alone, whatever the project's vite.config.ts
// holds, as an older release's does. v1.2 brings back this tree's files.
async function checkAnUpdateThatReadsTheBuildConfig(t, out, versions, project) {
  const releases = join(out, 'releases-before-the-build-config');
  git(out, 'clone', '--quiet', `file://${versions}`, releases);
  git(releases, 'checkout', '-q', '--detach', 'v1');
  const base = join(releases, 'template/vitest.base.ts');
  const text = readFileSync(base, 'utf8');
  const reactAlone = text.replace('build?.config ?? ', '');
  assert.notEqual(reactAlone, text);
  writeFileSync(base, reactAlone);
  commit(releases, 'v1.1');
  git(releases, 'tag', 'v1.1');
  git(releases, 'checkout', '-q', 'v1', '--', 'template');
  commit(releases, 'v1.2');
  git(releases, 'tag', 'v1.2');
  const service = join(out, 'service-before-the-build-config');
  copier('copy', '--vcs-ref', 'v1.1', ...AGENTIC_ANSWERS, ...REACT_ANSWERS, releases, service);
  writeFiles(service, { ...APP, ...BUILT });
  git(service, 'init', '-q');
  await t.test(
    "an update brings the build's plugins to the tests of a project in the seeded form, with no edit of its own",
    () => {
      const before = testsPassWith(service, project);
      updateWithoutConflict(service, 'v1.2');
      assert.deepEqual([before, testsPassWith(service, project)], [false, true]);
    },
  );
}

// Runs Vitest in the service with the project's dependencies, which make test would install again.
// The link is gone during an update, whose check for conflicts would read it as a file.
function testsPassWith(service, project) {
  const dependencies = join(service, 'node_modules');
  symlinkSync(join(project, 'node_modules'), dependencies);
  try {
    return outcome(join(dependencies, '.bin/vitest'), ['run'], { cwd: service }).ok;
  } finally {
    rmSync(dependencies);
  }
}

// Copier updates only a clean tree.
function updateWithoutConflict(service, release, ...answers) {
  commit(service, `before ${release}`);
  copier('update', '-a', ANSWERS, '--vcs-ref', release, ...answers, { cwd: service });
  const conflicted = textFiles(service).filter(([, text]) => /^<<<<<<< /m.test(text));
  assert.deepEqual(
    conflicted.map(([file]) => file),
    [],
  );
}

async function checkWhatGitIgnores(t, project) {
  // A gate run leaves node_modules/ and coverage/, and a build leaves dist/.
  await t.test('git ignores .env files and what the tools leave, but tracks .env.example', () => {
    const ignores = (path) => outcome('git', ['-C', project, 'check-ignore', '-q', path]).ok;
    const ignored = [
      '.env',
      '.env.local',
      'node_modules/react/index.js',
      'coverage/index.html',
      'dist/index.html',
      'test-results/.last-run.json',
      'playwright-report/index.html',
    ];
    assert.deepEqual(
      ignored.filter((path) => !ignores(path)),
      [],
    );
    assert.ok(!ignores('.env.example'));
  });
  await t.test(
    'make gate passes with the app built into a second folder that .gitignore lists',
    () => {
      withChanged(
        project,
        '.gitignore',
        (text) => `${text}build/\n`,
        () => {
          run(join(project, 'node_modules/.bin/vite'), ['build', '--outDir', 'build'], {
            cwd: project,
          });
          try {
            assertMakes(project, 'gate');
          } finally {
            rmSync(join(project, 'build'), { recursive: true, force: true });
          }
        },
      );
    },
  );
  const generated = 'src/generated/local.ts';
  const excludesGenerated = (text) => `${text}src/generated/\n`;
  // tsc checks each file that include matches, whether git holds it or not.
  await t.test(
    'a file that .git/info/exclude lists passes make lint-check, and make gate once tsconfig.json excludes it',
    () => {
      const tsconfig =
        '{\n  "extends": "./tsconfig.base.json",\n  "exclude": ["src/generated"]\n}\n';
      withChanged(project, '.git/info/exclude', excludesGenerated, () =>
        withFiles(project, { [generated]: LINT_AND_TYPE_ERRORS }, () => {
          assertMakes(project, 'lint-check');
          withTsconfig(project, { 'tsconfig.json': tsconfig }, () => assertMakes(project, 'gate'));
        }),
      );
    },
  );
  await t.test('the same file, committed, fails make lint-check and make typecheck', () => {
    withChanged(project, '.git/info/exclude', excludesGenerated, () =>
      withStaged(project, generated, LINT_AND_TYPE_ERRORS, () => {
        assertFails(project, 'lint-check');
        assertFails(project, 'typecheck');
      }),
    );
  });
}

const OWN_TSCONFIG =
  '{\n  "compilerOptions": {\n    "target": "ES2022",\n    "strict": true,\n' +
  '    "noUnusedLocals": true,\n    "noUnusedParameters": true,\n' +
  '    "isolatedModules": true\n  },\n  "include": ["src"]\n}\n';
const FIRST_COPY = 'A first copy into a repository with files';

async function checkAFirstCopyIntoAProject(t, out, versions) {
  const existing = join(out, 'existing');
  const own = {
    Makefile: 'run:\n\t@echo run\n',
    'package.json': '{ "name": "svc" }\n',
    '.gitignore': '.idea/\n',
    'tsconfig.json': OWN_TSCONFIG,
    'eslint.config.js': 'export default [];\n',
    'knip.js': 'export default {};\n',
    'vitest.config.ts': 'export default {};\n',
  };
  const replaced = '.claude/rules/testing.md';
  writeFiles(existing, { ...own, [replaced]: "# Testing\n\nThe project's own rule.\n" });
  const halfCopied = join(out, 'half-copied');
  cpSync(existing, halfCopied, { recursive: true });
  await t.test(
    'a first copy with no terminal and no --overwrite stops at the first file it would replace',
    () => {
      const { ok, output } = copyWithNoTerminal(versions, halfCopied);
      assert.ok(!ok, output);
      assert.ok(output.includes('Consider using `--overwrite`'), output);
    },
  );
  const { ok, output } = copyWithNoTerminal(versions, existing, '--overwrite');
  await t.test("a first copy keeps the project's own Makefile, manifest and tool settings", () => {
    assert.ok(ok, output);
    const kept = Object.fromEntries(
      Object.keys(own).map((name) => [name, readFileSync(join(existing, name), 'utf8')]),
    );
    assert.deepEqual(kept, own);
    const missing = TEMPLATE_BASES.filter((name) => !existsSync(join(existing, name)));
    assert.deepEqual(missing, []);
  });
  await t.test('a first copy with --overwrite replaces a file the template writes', () => {
    assert.ok(sameBytes(join(existing, replaced), join(ROOT, 'template', replaced)));
  });
  await t.test("a first copy names the README's section on the merge by hand", () => {
    assert.ok(output.includes(`"${FIRST_COPY}"`), output);
    assert.ok(lines(join(ROOT, 'README.md')).includes(`### ${FIRST_COPY}`));
  });
}

async function checkTheAgenticVersion(t) {
  await t.test(
    "make takes the agentic version from the answers or its command line, never from a session's environment",
    () => {
      const stale = { ...process.env, AGENTIC_SRC: 'stale', AGENTIC_REF: 'stale' };
      const printing = 'agentic-version: ; @echo $(AGENTIC_SRC) $(AGENTIC_REF)\n';
      const command = ['-s', '-C', ROOT, '-f', 'Makefile', '-f', '-', 'agentic-version'];
      const printed = run('make', command, { env: stale, input: printing });
      assert.equal(printed.trim(), `${process.env.AGENTIC_SRC} ${process.env.AGENTIC_REF}`);
    },
  );
}

async function checkTheHarnessAgainstARender(t, out, agentic) {
  // Every recorded answer goes in, so a question a release adds renders as answered.
  const recorded = readFileSync(join(ROOT, '.copier-answers.agentic.yaml'), 'utf8').split('\n');
  const answers = join(out, 'self-answers.yaml');
  writeFileSync(answers, recorded.filter((line) => !line.startsWith('_')).join('\n'));
  const render = join(out, 'self');
  copier('copy', '--vcs-ref', 'HEAD', '--data-file', answers, agentic, render);
  await t.test("this repository's harness matches a render of its agentic answers", () => {
    // template-agentic seeds renovate.json once (_skip_if_exists), so it is the project's.
    const owned = files(render, '.copier-answers.agentic.yaml', 'renovate.json');
    assert.deepEqual(
      owned.filter((file) => !sameBytes(join(render, file), join(ROOT, file))),
      [],
    );
  });
}

function outcome(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
  return { ok: result.status === 0, output: `${result.stdout}${result.stderr}` };
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
  const failure = `${command} ${args.join(' ')}\n${result.stdout}${result.stderr}`;
  assert.equal(result.status, 0, failure);
  return result.stdout;
}

function assertPasses(command, args, options) {
  const { ok, output } = outcome(command, args, options);
  assert.ok(ok, `${command} ${args.join(' ')}\n${output}`);
}

function assertMakes(project, target) {
  assertPasses('make', ['-s', '-C', project, target]);
}

function assertFails(project, target) {
  const { ok, output } = outcome('make', ['-s', '-C', project, target]);
  assert.ok(!ok, `make ${target} passed\n${output}`);
}

function git(repository, ...args) {
  return run('git', ['-C', repository, ...args]);
}

function commit(repository, message) {
  git(repository, 'add', '-A');
  git(repository, 'commit', '-qm', message);
}

function copier(command, ...args) {
  const options = typeof args.at(-1) === 'object' ? args.pop() : {};
  run('uvx', ['--quiet', 'copier', command, '--quiet', '--defaults', ...args], options);
}

// The copy as the README gives it to a session, which has no terminal: Copier prints its log and
// its message after the copy, which --quiet would hide.
function copyWithNoTerminal(versions, project, ...flags) {
  const answers = ['--data', 'issues_repo=acme/tasks', '--data', 'package_name=svc'];
  const copy = ['--quiet', 'copier', 'copy', '--defaults', ...flags, ...answers];
  return outcome('uvx', [...copy, versions, project]);
}

function lines(file) {
  return readFileSync(file, 'utf8').split('\n');
}

function writeFiles(folder, sources) {
  for (const [file, content] of Object.entries(sources)) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), content);
  }
}

function readOrNull(file) {
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

// Runs `check` while the project holds the files, then takes them, and each folder they made, away.
function withFiles(project, sources, check) {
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
    for (const folder of made.sort().reverse()) rmSync(folder, { recursive: true, force: true });
  }
}

// Runs `check` while the file holds what `change` makes of its text, then writes the text back.
function withChanged(project, file, change, check) {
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
function withTsconfig(project, { 'tsconfig.json': tsconfig, ...sources }, check) {
  return withChanged(
    project,
    'tsconfig.json',
    (own) => tsconfig ?? own,
    () => withFiles(project, sources, check),
  );
}

// git's index holds the file even when a .gitignore lists it.
function withStaged(project, file, content, check) {
  writeFiles(project, { [file]: content });
  git(project, 'add', '-f', file);
  try {
    return check();
  } finally {
    git(project, 'rm', '-qf', file);
  }
}

// Runs `check` with the lowest version of the package that package.json allows, then installs the
// lockfile's again. npm resolves a range to its newest version, but a project's lockfile may hold
// any it allows.
function withLowest(project, name, check) {
  const manifest = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8'));
  const lowest = manifest.devDependencies[name].replace(/^\^/, '');
  run('npm', ['install', '--no-save', `${name}@${lowest}`], { cwd: project });
  try {
    check();
    const installed = join(project, 'node_modules', name, 'package.json');
    assert.equal(JSON.parse(readFileSync(installed, 'utf8')).version, lowest);
  } finally {
    run('npm', ['ci'], { cwd: project });
  }
}

function withWorktree(repository, checkout, check) {
  git(repository, 'worktree', 'add', '-q', '--detach', checkout);
  try {
    return check(checkout);
  } finally {
    git(repository, 'worktree', 'remove', '--force', checkout);
  }
}

// The files under root, as paths from it, but for those in a folder or of a name that is excluded.
function files(root, ...excluded) {
  const entries = readdirSync(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .filter((file) => !file.split('/').some((part) => excluded.includes(part)))
    .sort();
}

function sameBytes(left, right) {
  return existsSync(left) && existsSync(right) && readFileSync(left).equals(readFileSync(right));
}

// A NUL byte marks a binary file, which grep -I, and so each text check, skips.
function textFiles(root) {
  return files(root, '.git')
    .filter((file) => existsSync(join(root, file)))
    .map((file) => [file, readFileSync(join(root, file))])
    .filter(([, data]) => !data.includes(0))
    .map(([file, data]) => [file, data.toString('utf8')]);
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
