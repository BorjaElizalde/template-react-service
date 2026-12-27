import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  SPLIT_TSCONFIG,
  assertFails,
  assertMakes,
  git,
  make,
  projectCopy,
  withChanged,
  withFiles,
  withTsconfig,
} from './project.mjs';

const WRONG = "export const count: number = 'three';\n";
// Each module gives data from outside a type with no check of the data, which tsc must report.
const UNCHECKED_DATA = {
  'src/app/stored.ts':
    'type User = { name: string };\n\n' +
    'export function storedUser(text: string): User {\n' +
    '  const user: User = JSON.parse(text);\n  return user;\n}\n',
  'src/app/loaded.ts':
    'type User = { name: string };\n\n' +
    'export const loadUser = (url: string): Promise<User> =>\n' +
    '  fetch(url).then((response) => response.json());\n',
};
// A program that another program may read: tsc --build asks it to be composite and to write its
// declarations, which go where git ignores them.
const COMPOSITE_TSCONFIG = {
  'tsconfig.json': JSON.stringify({ files: [], references: [{ path: './tsconfig.app.json' }] }),
  'tsconfig.app.json': JSON.stringify({
    extends: './tsconfig.base.json',
    compilerOptions: {
      composite: true,
      noEmit: false,
      emitDeclarationOnly: true,
      outDir: 'node_modules/.tmp/app',
    },
    include: ['src', 'tests'],
  }),
};
// One that a first copy keeps, whose program emits its .js files beside the sources.
const OWN_TSCONFIG = {
  'tsconfig.json': JSON.stringify({
    compilerOptions: { jsx: 'react-jsx', strict: true, paths: { '@app/*': ['./src/app/*'] } },
    include: ['src'],
  }),
};

const project = projectCopy('typecheck');

// The files that make typecheck names in an error.
function filesWithATypeError() {
  const { output } = make(project, 'typecheck');
  const named = [...output.matchAll(/^(\S+)\(\d+,\d+\): error TS/gm)].map(([, file]) => file);
  return [...new Set(named)].sort();
}

test('make typecheck names each TypeScript file with an error, wherever it sits', () => {
  const wrong = {
    'playwright.config.ts': WRONG,
    'e2e/home.spec.ts': WRONG,
    'tools/gen.ts': WRONG,
    'src/app/count.ts': WRONG,
    // A test global that src/ uses with no import.
    'src/app/spied.ts': 'export const spied = () => expect(vi.fn()).toHaveBeenCalled();\n',
    // ES2023's toSorted needs Firefox 115, one version above Vite's default build target.
    'src/app/sorted.ts': 'export const sorted = [2, 1].toSorted();\n',
    ...UNCHECKED_DATA,
  };
  const builtInsOfTheTarget =
    "export const last = [1, 2].at(-1);\nexport const own = Object.hasOwn({}, 'a');\n" +
    "export const dashes = 'a-b'.replaceAll('-', '_');\n";
  const inTheConfig = (text) =>
    text.replace('defineConfig({})', "defineConfig({ test: { globals: 'yes' } })");
  const inTheBase = (text) => text.replace('globals: true', "globals: 'yes'");
  const named = withChanged(project, 'vitest.config.ts', inTheConfig, () =>
    withChanged(project, 'vitest.base.ts', inTheBase, () =>
      withFiles(project, { ...wrong, 'src/app/current.ts': builtInsOfTheTarget }, () =>
        filesWithATypeError(),
      ),
    ),
  );
  const expected = [...Object.keys(wrong), 'vitest.base.ts', 'vitest.config.ts'];
  assert.deepEqual(named, expected.sort());
});

test('make typecheck names each file with an error under a tsconfig.json of references', () => {
  const wrong = { 'src/app/count.ts': WRONG, 'tests/app/count.ts': WRONG, ...UNCHECKED_DATA };
  for (const layout of [SPLIT_TSCONFIG, COMPOSITE_TSCONFIG]) {
    const named = withTsconfig(project, { ...layout, ...wrong }, filesWithATypeError);
    assert.deepEqual(named, Object.keys(wrong).sort());
  }
});

test('make typecheck passes a tsconfig.json of references and one with no noEmit, and writes no file that git shows', () => {
  for (const layout of [SPLIT_TSCONFIG, COMPOSITE_TSCONFIG, OWN_TSCONFIG]) {
    withTsconfig(project, layout, () => {
      const before = git(project, 'status', '--porcelain');
      assertMakes(project, 'typecheck');
      assert.equal(git(project, 'status', '--porcelain'), before);
    });
  }
});

test("make typecheck fails on a dependency's changed types in a program it passed before", () => {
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
});
