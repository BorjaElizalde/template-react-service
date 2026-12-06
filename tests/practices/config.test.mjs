import assert from 'node:assert/strict';

import {
  REMIND,
  SILENT,
  STOP,
  TRIED,
  answers,
  cases,
  editCall,
  says,
  writeCall,
} from './guard.mjs';

const ESLINT = 'eslint.config.js';
const SEEDED_ESLINT = "import base from './eslint.base.js';\n\nexport default [...base];\n";
const OWN_RULES =
  "import base from './eslint.base.js';\n\nexport default [\n  ...base,\n  {\n    rules: {\n" +
  "      'no-alert': 'error',\n      'max-depth': ['error', 3],\n    },\n  },\n];\n";
const WHY = 'the generated client breaks it.';
const REASON = `${WHY} ${TRIED}`;

function withRules(...rules) {
  return (
    "import base from './eslint.base.js';\n\nexport default [\n  ...base,\n  {\n    rules: {\n" +
    `${rules.map((rule) => `      ${rule}\n`).join('')}    },\n  },\n];\n`
  );
}

cases(
  'a rule in eslint.config.js',
  [
    ['a rule added as error', SILENT, withRules("'no-alert': 'error',")],
    ['a rule added as error, with options', SILENT, withRules("'max-depth': ['error', 3],")],
    ['a rule switched off', STOP, withRules("'no-console': 'off',")],
    ['a rule switched off as a number', STOP, withRules("'no-console': 0,")],
    ['a rule lowered to a warning', STOP, withRules("'no-console': 'warn',")],
    ['a rule switched off in a list', STOP, withRules("'no-console': ['off'],")],
    [
      'a rule switched off with the reason on its line',
      REMIND,
      withRules(`'no-console': 'off', // no-console: ${REASON}`),
    ],
    [
      'a rule switched off with the reason on the lines above',
      REMIND,
      withRules(`// no-console: ${WHY}`, `// ${TRIED}`, "'no-console': 'off',"),
    ],
    [
      'a rule switched off with a why only',
      STOP,
      withRules(`'no-console': 'off', // no-console: ${WHY}`),
    ],
  ],
  (want, content) => answers(writeCall(ESLINT, content, SEEDED_ESLINT), want),
);

cases(
  'a setting eslint.config.js loses',
  [
    ['the base', STOP, '  ...base,\n', ''],
    ['a rule that was an error', STOP, "      'no-alert': 'error',\n", ''],
    ['a rule that was an error, lowered', STOP, "'no-alert': 'error'", "'no-alert': 'off'"],
    ['the level of a rule with options, lowered', STOP, "['error', 3]", "['warn', 3]"],
    ['the option of a rule, which keeps its level', SILENT, "['error', 3]", "['error', 4]"],
    [
      'a rule, with the reason in a comment where it was',
      REMIND,
      "      'no-alert': 'error',\n",
      `      // no-alert: ${REASON}\n`,
    ],
  ],
  (want, old, fresh) => answers(editCall(ESLINT, old, fresh, OWN_RULES), want),
);

cases(
  'a list that skips what it names',
  [
    [
      'eslint ignores',
      STOP,
      ESLINT,
      'export default [...base];',
      "export default [...base, { ignores: ['src/generated'] }];",
    ],
    [
      'knip ignore',
      STOP,
      'knip.js',
      'export default { ...base };',
      "export default { ...base, ignore: [...base.ignore, 'src/generated/**'] };",
    ],
    [
      'knip ignoreDependencies',
      STOP,
      'knip.js',
      'export default { ...base };',
      "export default { ...base, ignoreDependencies: [...base.ignoreDependencies, 'sharp'] };",
    ],
    [
      'coverage exclude',
      STOP,
      'vitest.config.ts',
      "include: ['src/**'] }",
      "include: ['src/**'], exclude: ['src/generated/**'] }",
    ],
    [
      'tsconfig exclude',
      STOP,
      'tsconfig.json',
      '"extends": "./tsconfig.base.json"',
      '"extends": "./tsconfig.base.json",\n  "exclude": ["src/generated"]',
    ],
    [
      'knip entry, which names what to read',
      SILENT,
      'knip.js',
      'export default { ...base };',
      "export default { ...base, entry: [...base.entry, 'src/worker.ts'] };",
    ],
    [
      'knip ignore, with the reason above',
      REMIND,
      'knip.js',
      'export default { ...base };',
      `export default {\n  ...base,\n  // The client is generated. ${TRIED}\n  ignore: [...base.ignore, 'src/generated/**'],\n};`,
    ],
  ],
  (want, rel, old, fresh) => answers(editCall(rel, old, fresh, fileFor(rel)), want),
);

function fileFor(rel) {
  if (rel === ESLINT) return SEEDED_ESLINT;
  if (rel === 'knip.js')
    return "import base from './knip.base.js';\n\nexport default { ...base };\n";
  if (rel === 'tsconfig.json') return '{\n  "extends": "./tsconfig.base.json"\n}\n';
  return (
    "import { defineConfig } from 'vitest/config';\n\nexport default defineConfig({\n" +
    "  test: { coverage: { provider: 'v8', include: ['src/**'] } },\n});\n"
  );
}

const TSCONFIG =
  '{\n  "extends": "./tsconfig.base.json",\n  "compilerOptions": {\n    "strict": true\n  }\n}\n';

cases(
  'a setting in tsconfig.json',
  [
    ['strict off', STOP, '"strict": true', '"strict": false'],
    ['a strict option off', STOP, '"strict": true', '"strict": true,\n    "noImplicitAny": false'],
    [
      'an unused-code option off',
      STOP,
      '"strict": true',
      '"strict": true,\n    "noUnusedLocals": false',
    ],
    [
      'skipDefaultLibCheck on',
      STOP,
      '"strict": true',
      '"strict": true,\n    "skipDefaultLibCheck": true',
    ],
    [
      'skipLibCheck on, as the base sets it',
      SILENT,
      '"strict": true',
      '"strict": true,\n    "skipLibCheck": true',
    ],
    [
      'allowUnreachableCode on',
      STOP,
      '"strict": true',
      '"strict": true,\n    "allowUnreachableCode": true',
    ],
    ['strict removed, as the base sets it', SILENT, '    "strict": true\n', ''],
    ['strict off where the base sets it', STOP, '"strict": true', '"strict": false'],
    ['extends removed', STOP, '  "extends": "./tsconfig.base.json",\n', ''],
    [
      'a strict option on',
      SILENT,
      '"strict": true',
      '"strict": true,\n    "noImplicitOverride": true',
    ],
    [
      'a path alias',
      SILENT,
      '"strict": true',
      '"strict": true,\n    "paths": { "@lib/*": ["./src/lib/*"] }',
    ],
    [
      'a folder to read',
      SILENT,
      '"strict": true\n  }',
      '"strict": true\n  },\n  "include": ["src", "tests", "e2e"]',
    ],
    [
      'strict off with the reason above',
      REMIND,
      '"strict": true',
      `// strict: ${WHY}\n    // ${TRIED}\n    "strict": false`,
    ],
  ],
  (want, old, fresh) => answers(editCall('tsconfig.json', old, fresh, TSCONFIG), want),
);

const VITEST =
  "import { defineConfig } from 'vitest/config';\n\nexport default defineConfig({\n  test: {\n" +
  "    include: ['tests/**/*.test.{ts,tsx}'],\n    coverage: { thresholds: { lines: 80 } },\n" +
  '  },\n});\n';

cases(
  'a setting in vitest.config.ts',
  [
    ['a threshold lowered', STOP, 'lines: 80', 'lines: 60'],
    ['a threshold raised', SILENT, 'lines: 80', 'lines: 90'],
    ['a threshold removed', STOP, ' thresholds: { lines: 80 } ', ''],
    ['a threshold added', SILENT, 'lines: 80', 'lines: 80, branches: 70'],
    ['passWithNoTests', STOP, 'test: {\n', 'test: {\n    passWithNoTests: true,\n'],
    ['a folder of tests removed', STOP, "include: ['tests/**/*.test.{ts,tsx}']", 'include: []'],
    ['a setup file', SILENT, 'test: {\n', "test: {\n    setupFiles: ['tests/setup.ts'],\n"],
  ],
  (want, old, fresh) => answers(editCall('vitest.config.ts', old, fresh, VITEST), want),
);

const BASE_IMPORT = "import base from './eslint.base.js';\n\n";
const BANNER = "{ files: ['src/shared/utils/banner.ts'], rules: { 'no-console': 'off' } },";
const WIDE_BANNER = BANNER.replace("'src/shared/utils/banner.ts'", "'**/*'");
const BANNER_REASON = `  // no-console: ${WHY}\n  // ${TRIED}\n`;
const REASONED_BANNER = `${BASE_IMPORT}export default [\n  ...base,\n${BANNER_REASON}  ${BANNER}\n];\n`;
const BANNER_WITH_REASON_AFTER = (entry) =>
  `${BASE_IMPORT}export default [\n  ...base,\n  ${entry} // no-console: ${REASON}\n];\n`;
const BOOT = "{ files: ['src/shared/utils/boot.ts'], rules: { 'no-console': 'off' } },";
const featureStrings = (files) =>
  `${BASE_IMPORT}export default [\n  ...base,\n  {\n    files: [${files}],\n` +
  "    rules: { 'react-service/no-literal-string': 'error' },\n  },\n];\n";

cases(
  'an ESLint entry, judged on the paths it applies to',
  [
    [
      'the base imported under another name',
      SILENT,
      SEEDED_ESLINT,
      "import reactBase from './eslint.base.js';\n\nexport default [...reactBase];\n",
    ],
    [
      'a rule switched off for more paths than an old entry',
      STOP,
      REASONED_BANNER,
      REASONED_BANNER.replace(
        BANNER,
        `${BANNER}\n  { files: ['src/**'], rules: { 'no-console': 'off' } },`,
      ),
    ],
    [
      'the files of a reasoned entry widened, with its old reason above it',
      STOP,
      REASONED_BANNER,
      REASONED_BANNER.replace(BANNER, WIDE_BANNER),
    ],
    [
      'the files of a reasoned entry widened, with its old reason after it',
      STOP,
      BANNER_WITH_REASON_AFTER(BANNER),
      BANNER_WITH_REASON_AFTER(WIDE_BANNER),
    ],
    [
      'a new entry under a new comment that repeats a reason the file holds',
      SILENT,
      REASONED_BANNER,
      REASONED_BANNER.replace(`  ${BANNER}\n`, `  ${BANNER}\n${BANNER_REASON}  ${BOOT}\n`),
    ],
    [
      'a new entry with no reason of its own, below a reasoned one',
      STOP,
      REASONED_BANNER,
      REASONED_BANNER.replace(`  ${BANNER}\n`, `  ${BANNER}\n  ${BOOT}\n`),
    ],
    [
      'a feature folder dropped from the files of a rule',
      STOP,
      featureStrings("'src/features/orders/**', 'src/features/cart/**'"),
      featureStrings("'src/features/orders/**'"),
    ],
    [
      "a restricted list that drops the base's items",
      STOP,
      SEEDED_ESLINT,
      `${BASE_IMPORT}export default [\n  ...base,\n  {\n    rules: {\n` +
        "      'no-restricted-syntax': ['error', { selector: 'WithStatement', message: 'No with.' }],\n" +
        '    },\n  },\n];\n',
    ],
    [
      "a restricted list that starts from the base's items",
      SILENT,
      SEEDED_ESLINT,
      "import base, { restrictedSyntax } from './eslint.base.js';\n\nexport default [\n  ...base,\n" +
        "  {\n    files: ['src/**', 'tests/**'],\n    rules: {\n      'no-restricted-syntax': [\n" +
        "        'error',\n        ...restrictedSyntax,\n" +
        "        { selector: 'WithStatement', message: 'No with.' },\n      ],\n    },\n  },\n];\n",
    ],
    [
      'a rule the base switches off, switched off again for the same file',
      SILENT,
      SEEDED_ESLINT,
      `${BASE_IMPORT}export default [\n  ...base,\n  { files: ['src/app/routes.tsx'], rules: ` +
        "{ 'react-refresh/only-export-components': 'off' } },\n];\n",
    ],
  ],
  (want, old, fresh) => answers(writeCall(ESLINT, fresh, old), want),
);

// A project's own config before the README's merge step, and the same config merged into the
// template's: each rule or option it drops is one the base sets for the same files.
const OWN_ESLINT =
  "import js from '@eslint/js';\n\nexport default [\n  { ignores: ['dist', 'coverage'] },\n" +
  "  js.configs.recommended,\n  {\n    files: ['src/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}'],\n" +
  "    rules: {\n      'no-console': 'error',\n      'no-alert': 'error',\n" +
  "      'no-unused-vars': 'error',\n      '@typescript-eslint/prefer-nullish-coalescing': 'error',\n" +
  "      '@typescript-eslint/prefer-optional-chain': 'error',\n" +
  "      'react-service/feature-boundaries': 'error',\n" +
  "      'react-service/comment-discipline': 'error',\n    },\n  },\n];\n";
const MERGED_ESLINT =
  `${BASE_IMPORT}export default [\n  ...base,\n  {\n    files: ['src/**', 'tests/**'],\n` +
  "    rules: {\n      'no-alert': 'error',\n    },\n  },\n];\n";
const OWN_TSCONFIG =
  '{\n  "compilerOptions": {\n    "target": "ES2022",\n    "jsx": "react-jsx",\n' +
  '    "strict": true,\n    "noUnusedLocals": true,\n    "noUnusedParameters": true,\n' +
  '    "noFallthroughCasesInSwitch": true,\n    "isolatedModules": true\n  },\n' +
  '  "include": ["src"]\n}\n';
const MERGED_TSCONFIG =
  '{\n  "extends": "./tsconfig.base.json",\n  "compilerOptions": {\n    "target": "ES2022"\n  }\n}\n';

cases(
  "the README's merge of a project's own config",
  [
    ['eslint.config.js', SILENT, ESLINT, OWN_ESLINT, MERGED_ESLINT],
    [
      'eslint.config.js, with a rule the base does not set dropped',
      STOP,
      ESLINT,
      OWN_ESLINT,
      MERGED_ESLINT.replace("      'no-alert': 'error',\n", ''),
    ],
    ['tsconfig.json', SILENT, 'tsconfig.json', OWN_TSCONFIG, MERGED_TSCONFIG],
    [
      'tsconfig.json, with a check option the base does not set dropped',
      STOP,
      'tsconfig.json',
      OWN_TSCONFIG.replace('"isolatedModules": true', '"noImplicitReturns": true'),
      MERGED_TSCONFIG,
    ],
  ],
  (want, rel, old, fresh) => answers(writeCall(rel, fresh, old), want),
);

const EXTENDS_ESLINT =
  "import js from '@eslint/js';\n\nimport base from './eslint.base.js';\n\nexport default [\n" +
  "  ...base,\n  {\n    files: ['src/**'],\n    extends: [js.configs.recommended],\n" +
  "    rules: {\n      'no-alert': 'error',\n    },\n  },\n];\n";

cases(
  'a rule in an ESLint entry that extends a preset',
  [
    ['switched off', STOP, "'no-console': 'off',"],
    ['added as an error', SILENT, "'no-debugger': 'error',"],
  ],
  (want, rule) => {
    const fresh = EXTENDS_ESLINT.replace(
      "'no-alert': 'error',",
      `'no-alert': 'error',\n      ${rule}`,
    );
    answers(writeCall(ESLINT, fresh, EXTENDS_ESLINT), want);
  },
);

cases(
  'a knip setting',
  [
    [
      'an ignore list that spreads the base, taken away',
      SILENT,
      "import base from './knip.base.js';\n\nexport default {\n  ...base,\n" +
        "  ignore: [...base.ignore, 'src/generated/**'],\n};\n",
      fileFor('knip.js'),
    ],
    [
      "an item the base's ignore list already holds",
      SILENT,
      fileFor('knip.js'),
      "import base from './knip.base.js';\n\nexport default {\n  ...base,\n" +
        "  ignore: [...base.ignore, '.claude/**'],\n};\n",
    ],
  ],
  (want, old, fresh) => answers(writeCall('knip.js', fresh, old), want),
);

const VITE =
  "import react from '@vitejs/plugin-react';\nimport { defineConfig } from 'vite';\n\n" +
  'export default defineConfig({\n  plugins: [react()],\n});\n';

cases(
  'a setting in vite.config.ts',
  [
    [
      'a port that may change',
      SILENT,
      'plugins: [react()],',
      'plugins: [react()],\n  server: { port: 5173, strictPort: false },',
    ],
    [
      'a dependency left out of pre-bundling',
      SILENT,
      'plugins: [react()],',
      "plugins: [react()],\n  optimizeDeps: { exclude: ['@electric-sql/pglite'] },",
    ],
    ["a plugin's file filter", SILENT, 'react()', 'react({ exclude: [/\\.stories\\.tsx$/] })'],
    [
      'a Vitest option that passes with no tests',
      STOP,
      'plugins: [react()],',
      'plugins: [react()],\n  test: { passWithNoTests: true },',
    ],
  ],
  (want, old, fresh) => answers(editCall('vite.config.ts', old, fresh, VITE), want),
);

const VITEST_WITH_DEFAULTS =
  "import { configDefaults, defineConfig } from 'vitest/config';\n\nexport default defineConfig({\n" +
  "  test: {\n    include: ['tests/**/*.test.{ts,tsx}'],\n" +
  "    exclude: [...configDefaults.exclude, 'e2e/**'],\n  },\n});\n";
const TEST_OPEN = 'test: {\n';
const RETRIED = VITEST.replace(TEST_OPEN, `${TEST_OPEN}    retry: 2,\n`);

cases(
  'a Vitest setting',
  [
    [
      'an exclude that spreads the defaults, taken away',
      SILENT,
      VITEST_WITH_DEFAULTS,
      "    exclude: [...configDefaults.exclude, 'e2e/**'],\n",
      '',
    ],
    ['a folder of tests widened', SILENT, VITEST, '{ts,tsx}', '{ts,tsx,js}'],
    ['a test name filter', STOP, VITEST, TEST_OPEN, `${TEST_OPEN}    testNamePattern: 'fast',\n`],
    [
      'unhandled errors let pass',
      STOP,
      VITEST,
      TEST_OPEN,
      `${TEST_OPEN}    dangerouslyIgnoreUnhandledErrors: true,\n`,
    ],
    [
      'a tag that skips its tests',
      STOP,
      VITEST,
      TEST_OPEN,
      `${TEST_OPEN}    tags: [{ name: 'broken', skip: true }],\n`,
    ],
    [
      'a tag with a description',
      SILENT,
      VITEST,
      TEST_OPEN,
      `${TEST_OPEN}    tags: [{ name: 'db', description: 'Needs the database.' }],\n`,
    ],
    ['a failed test run again', STOP, VITEST, TEST_OPEN, `${TEST_OPEN}    retry: 2,\n`],
    [
      'a failed test run again, as an object',
      STOP,
      VITEST,
      TEST_OPEN,
      `${TEST_OPEN}    retry: { count: 2 },\n`,
    ],
    ['a retry count raised, as an object', STOP, RETRIED, 'retry: 2', 'retry: { count: 5 }'],
    ['a retry count lowered, as an object', SILENT, RETRIED, 'retry: 2', 'retry: { count: 1 }'],
    [
      'a tag whose tests run again',
      STOP,
      VITEST,
      TEST_OPEN,
      `${TEST_OPEN}    tags: [{ name: 'flaky', retry: { count: 2 } }],\n`,
    ],
    ['only tests allowed', STOP, VITEST, TEST_OPEN, `${TEST_OPEN}    allowOnly: true,\n`],
    [
      'a class method left out of coverage',
      STOP,
      VITEST,
      'coverage: {',
      "coverage: { ignoreClassMethods: ['render'],",
    ],
  ],
  (want, file, old, fresh) => answers(editCall('vitest.config.ts', old, fresh, file), want),
);

const MERGED_VITEST =
  "import { defineConfig, mergeConfig } from 'vitest/config';\n\n" +
  "import viteConfig from './vite.config';\n\nexport default mergeConfig(\n  viteConfig,\n" +
  "  defineConfig({\n    test: {\n      include: ['tests/**/*.test.{ts,tsx}'],\n    },\n  }),\n);\n";
const VITEST_FUNCTION =
  "import { defineConfig } from 'vitest/config';\n\nexport default defineConfig(({ mode }) => {\n" +
  "  const ci = mode === 'ci';\n  return {\n    test: {\n" +
  "      include: ['tests/**/*.test.{ts,tsx}'],\n" +
  "      reporters: ci ? ['junit'] : ['default'],\n    },\n  };\n});\n";
const VITEST_PROJECTS =
  "import { defineConfig } from 'vitest/config';\n\nexport default defineConfig({\n  test: {\n" +
  "    projects: [\n      {\n        test: {\n          name: 'unit',\n" +
  "          include: ['tests/**/*.test.{ts,tsx}'],\n        },\n      },\n    ],\n  },\n});\n";
const UNIT = "name: 'unit',\n";

cases(
  'a Vitest config built by a call, a function or a project',
  [
    [
      'merged into the Vite config, passing with no tests',
      STOP,
      MERGED_VITEST,
      TEST_OPEN,
      `${TEST_OPEN}      passWithNoTests: true,\n`,
    ],
    [
      'merged into the Vite config, with globals',
      SILENT,
      MERGED_VITEST,
      TEST_OPEN,
      `${TEST_OPEN}      globals: true,\n`,
    ],
    [
      'returned by a function, excluding a folder',
      STOP,
      VITEST_FUNCTION,
      TEST_OPEN,
      `${TEST_OPEN}      exclude: ['tests/slow/**'],\n`,
    ],
    [
      'returned by a function, reading one more folder',
      SILENT,
      VITEST_FUNCTION,
      "'tests/**/*.test.{ts,tsx}'",
      "'tests/**/*.test.{ts,tsx}', 'e2e/**/*.test.ts'",
    ],
    [
      'in a project, passing with no tests',
      STOP,
      VITEST_PROJECTS,
      UNIT,
      `${UNIT}          passWithNoTests: true,\n`,
    ],
    [
      'in a project, in jsdom',
      SILENT,
      VITEST_PROJECTS,
      UNIT,
      `${UNIT}          environment: 'jsdom',\n`,
    ],
    ['in a project that is renamed', SILENT, VITEST_PROJECTS, UNIT, "name: 'unit-tests',\n"],
    [
      'in a project given a name',
      SILENT,
      VITEST_PROJECTS.replace(`          ${UNIT}`, ''),
      'test: {\n          include',
      `test: {\n          ${UNIT}          include`,
    ],
  ],
  (want, file, old, fresh) => answers(editCall('vitest.config.ts', old, fresh, file), want),
);

const INCLUDED = '"include": ["src", "tests"]';

cases(
  'what a tsconfig reads',
  [
    ['the same folders as globs', SILENT, INCLUDED, '"include": ["src/**/*", "tests/**/*"]'],
    [
      'the same folders as globs that start with ./',
      SILENT,
      INCLUDED,
      '"include": ["./src/**/*", "./tests/**/*"]',
    ],
    ['a folder dropped', STOP, INCLUDED, '"include": ["src"]'],
    [
      'type checking skipped',
      STOP,
      INCLUDED,
      `"compilerOptions": { "noCheck": true },\n  ${INCLUDED}`,
    ],
  ],
  (want, old, fresh) =>
    answers(
      editCall(
        'tsconfig.json',
        old,
        fresh,
        `{\n  "extends": "./tsconfig.base.json",\n  ${INCLUDED}\n}\n`,
      ),
      want,
    ),
);

cases(
  'a tsconfig that extends the base',
  [
    [
      'an include that drops a folder the base reads',
      STOP,
      '"extends": "./tsconfig.base.json"',
      '"extends": "./tsconfig.base.json",\n  "include": ["src"]',
    ],
    [
      'an include that adds a folder',
      SILENT,
      '"extends": "./tsconfig.base.json"',
      '"extends": "./tsconfig.base.json",\n  "include": ["src", "tests", "e2e"]',
    ],
  ],
  (want, old, fresh) =>
    answers(editCall('tsconfig.json', old, fresh, fileFor('tsconfig.json')), want),
);

const AS_DEFAULT = `${BASE_IMPORT}const config = [...base];\n\nexport { config as default };\n`;
const KNIP_AS_DEFAULT =
  "import base from './knip.base.js';\n\nconst config = { ...base };\n\n" +
  'export { config as default };\n';
const DEFAULT_FUNCTION =
  "export default function config() {\n  return { test: { include: ['tests/**/*.test.ts'] } };\n}\n";
const SERVE_OR_BUILD =
  "import { defineConfig } from 'vite';\n\nexport default defineConfig(({ command }) => {\n" +
  "  if (command === 'serve') {\n" +
  "    return { test: { include: ['tests/**/*.test.{ts,tsx}'] } };\n  } else {\n" +
  '    return { build: { sourcemap: true } };\n  }\n});\n';
const SHARED_FILES = `import { files } from 'shared-eslint';\n\n${BASE_IMPORT}export default [...base];\n`;
const AWAITED =
  "export default await Promise.resolve({ test: { include: ['tests/**/*.test.ts'] } });\n";
const PUSHED = `${BASE_IMPORT}const config = [...base];\n\nexport default config;\n`;
const pushed = (entry) =>
  PUSHED.replace('export default', `config.push(${entry});\n\nexport default`);
const ASSIGNED =
  "import { defineConfig } from 'vitest/config';\n\nconst config = defineConfig({});\n\n" +
  "config.test = { include: ['tests/**/*.test.ts'] };\n\nexport default config;\n";
const NO_CONSOLE = "{ rules: { 'no-console': 'off' } }";
const NO_TESTS = 'test: { passWithNoTests: true,';

cases(
  'a config in a shape the check reads in parts',
  [
    [
      'exported as `{ config as default }`, an ESLint rule switched off',
      STOP,
      ESLINT,
      AS_DEFAULT,
      '[...base]',
      `[...base, ${NO_CONSOLE}]`,
    ],
    [
      'exported as `{ config as default }`, a knip path ignored',
      STOP,
      'knip.js',
      KNIP_AS_DEFAULT,
      '{ ...base }',
      "{ ...base, ignore: [...base.ignore, 'src/**'] }",
    ],
    [
      'a default-exported function, passing with no tests',
      STOP,
      'vitest.config.ts',
      DEFAULT_FUNCTION,
      'test: {',
      NO_TESTS,
    ],
    [
      'returned in an if, passing with no tests',
      STOP,
      'vite.config.ts',
      SERVE_OR_BUILD,
      'test: {',
      NO_TESTS,
    ],
    [
      'returned in an if, excluding a folder',
      STOP,
      'vite.config.ts',
      SERVE_OR_BUILD,
      'test: {',
      "test: { exclude: ['tests/slow/**'],",
    ],
    [
      'an entry whose files the check cannot read, a rule switched off',
      STOP,
      ESLINT,
      SHARED_FILES,
      '[...base]',
      "[...base, { files: files.app, rules: { 'no-console': 'off' } }]",
    ],
    [
      'an awaited config, passing with no tests',
      STOP,
      'vitest.config.ts',
      AWAITED,
      'test: {',
      NO_TESTS,
    ],
    [
      'an entry pushed after the config is written, a rule switched off',
      STOP,
      ESLINT,
      PUSHED,
      PUSHED,
      pushed(NO_CONSOLE),
    ],
    [
      'an entry pushed after the config is written, a rule added as error',
      SILENT,
      ESLINT,
      PUSHED,
      PUSHED,
      pushed("{ rules: { 'no-alert': 'error' } }"),
    ],
    [
      'an entry pushed after the config is written, an error taken away',
      STOP,
      ESLINT,
      pushed("{ rules: { 'no-alert': 'error' } }"),
      pushed("{ rules: { 'no-alert': 'error' } }"),
      PUSHED,
    ],
    [
      'test settings assigned after the config is written, passing with no tests',
      STOP,
      'vitest.config.ts',
      ASSIGNED,
      "'tests/**/*.test.ts'] }",
      "'tests/**/*.test.ts'], passWithNoTests: true }",
    ],
  ],
  (want, rel, file, old, fresh) => answers(editCall(rel, old, fresh, file), want),
);

const CI_BRANCHES =
  "import { defineConfig } from 'vitest/config';\n\nconst ci = Boolean(process.env.CI);\n\n" +
  'export default defineConfig({\n  test: ci\n' +
  "    ? { include: ['tests/**/*.test.ts'], passWithNoTests: false }\n" +
  "    : { include: ['tests/**/*.test.ts'], passWithNoTests: false },\n});\n";
const STRICT_BRANCHES =
  `${BASE_IMPORT}const strict = process.env.STRICT === '1';\n\nexport default [\n  ...base,\n` +
  "  strict\n    ? { files: ['src/**'], rules: { 'no-console': 'error' } }\n" +
  "    : { files: ['src/**'], rules: { 'no-console': 'error' } },\n];\n";

cases(
  'a branch of a condition',
  [
    [
      'the first, passing with no tests',
      STOP,
      'vitest.config.ts',
      CI_BRANCHES,
      "? { include: ['tests/**/*.test.ts'], passWithNoTests: false }",
      "? { include: ['tests/**/*.test.ts'], passWithNoTests: true }",
    ],
    [
      'the second, passing with no tests',
      STOP,
      'vitest.config.ts',
      CI_BRANCHES,
      ": { include: ['tests/**/*.test.ts'], passWithNoTests: false }",
      ": { include: ['tests/**/*.test.ts'], passWithNoTests: true }",
    ],
    [
      'the first, with an ESLint rule switched off',
      STOP,
      ESLINT,
      STRICT_BRANCHES,
      "? { files: ['src/**'], rules: { 'no-console': 'error' } }",
      "? { files: ['src/**'], rules: { 'no-console': 'off' } }",
    ],
    [
      'the first, with an ESLint rule added as error',
      SILENT,
      ESLINT,
      STRICT_BRANCHES,
      "? { files: ['src/**'], rules: { 'no-console': 'error' } }",
      "? { files: ['src/**'], rules: { 'no-console': 'error', 'no-alert': 'error' } }",
    ],
  ],
  (want, rel, file, old, fresh) => answers(editCall(rel, old, fresh, file), want),
);

const GLOBAL_IGNORES =
  "import { defineConfig, globalIgnores } from 'eslint/config';\n\n" +
  `${BASE_IMPORT}export default defineConfig([globalIgnores(['dist']), ...base]);\n`;

cases(
  'ESLint global ignores set by globalIgnores',
  [
    ['a path added', STOP, "globalIgnores(['dist'])", "globalIgnores(['dist', 'src/legacy'])"],
    ['a path taken away', SILENT, "globalIgnores(['dist'])", 'globalIgnores([])'],
  ],
  (want, old, fresh) => answers(editCall(ESLINT, old, fresh, GLOBAL_IGNORES), want),
);

const MAKEFILE =
  'include react.mk\n\nlint-check: $(INSTALLED)\n\t$(BIN)/eslint --max-warnings 0 .\n\n' +
  'gate: lint-check typecheck test\n\t@echo ok\n';

cases(
  'a Makefile',
  [
    [
      'a target of the project',
      SILENT,
      'gate: lint-check',
      'dev:\n\t$(BIN)/vite\n\ngate: lint-check',
    ],
    [
      'a leg added to the gate',
      SILENT,
      'gate: lint-check typecheck test',
      'gate: lint-check typecheck test e2e',
    ],
    [
      'a leg dropped from the gate',
      STOP,
      'gate: lint-check typecheck test',
      'gate: lint-check test',
    ],
    [
      'a checker dropped from a recipe',
      STOP,
      '\t$(BIN)/eslint --max-warnings 0 .\n',
      '\t@echo skipped\n',
    ],
    [
      'a checker whose failure passes',
      STOP,
      '\t$(BIN)/eslint --max-warnings 0 .',
      '\t-$(BIN)/eslint --max-warnings 0 .',
    ],
    ['a checker followed by || true', STOP, '--max-warnings 0 .', '--max-warnings 0 . || true'],
    [
      'a test run that passes with no tests',
      STOP,
      '\t@echo ok',
      '\t$(BIN)/vitest run --passWithNoTests',
    ],
    ['knip told to exit with 0', STOP, '\t@echo ok', '\t$(BIN)/knip --no-exit-code'],
    ['a line that may fail and runs no check', SILENT, '\t@echo ok', '\t-rm -f report.txt'],
    [
      'a leg dropped, with the reason in a comment',
      REMIND,
      'gate: lint-check typecheck test',
      `# typecheck: ${REASON}\ngate: lint-check test`,
    ],
  ],
  (want, old, fresh) => answers(editCall('Makefile', old, fresh, MAKEFILE), want),
);

const TEMPLATE_HOOKS =
  'repos:\n  - repo: local\n    hooks:\n      - id: template-hooks\n' +
  '        entry: uvx --quiet pre-commit run --config pre-commit.base.yaml --files\n';
const OWN_HOOK = '      - id: own\n        entry: node scripts/own.mjs\n        language: system\n';

cases(
  'the commit hooks',
  [
    [
      'a hook of the project',
      SILENT,
      '.pre-commit-config.yaml',
      TEMPLATE_HOOKS,
      TEMPLATE_HOOKS + OWN_HOOK,
    ],
    [
      'a hook of the project with its own filter',
      SILENT,
      '.pre-commit-config.yaml',
      TEMPLATE_HOOKS,
      `${TEMPLATE_HOOKS}${OWN_HOOK}        files: ^src/\n`,
    ],
    ['the template hooks removed', STOP, '.pre-commit-config.yaml', TEMPLATE_HOOKS, 'repos: []\n'],
    [
      'a filter on an old hook',
      STOP,
      '.pre-commit-config.yaml',
      TEMPLATE_HOOKS,
      `${TEMPLATE_HOOKS}        exclude: ^src/generated/\n`,
    ],
    [
      'a top-level exclude',
      STOP,
      '.pre-commit-config.yaml',
      TEMPLATE_HOOKS,
      `exclude: ^src/generated/\n${TEMPLATE_HOOKS}`,
    ],
    [
      'an old hook moved to the manual stage',
      STOP,
      'pre-commit.base.yaml',
      TEMPLATE_HOOKS,
      `${TEMPLATE_HOOKS}        stages: [manual]\n`,
    ],
    [
      'a filter with the reason above',
      REMIND,
      '.pre-commit-config.yaml',
      TEMPLATE_HOOKS,
      `${TEMPLATE_HOOKS}        # The client is generated. ${TRIED}\n        exclude: ^src/generated/\n`,
    ],
  ],
  (want, rel, old, fresh) => answers(writeCall(rel, fresh, old), want),
);

cases(
  '.prettierignore',
  [
    ['a path', STOP, 'src/generated/\n'],
    [
      'a path with the reason above',
      REMIND,
      `# The client is generated. ${TRIED}\nsrc/generated/\n`,
    ],
    ['a comment alone', REMIND, '# The files Prettier leaves as written.\n'],
  ],
  (want, content) => answers(writeCall('.prettierignore', content), want),
);

const DEAD_CODE = `${MAKEFILE}\ndead-code: $(INSTALLED)\n\t-$(BIN)/knip # knip: ${REASON}\n`;
const DEAD_CODE_ABOVE = `${MAKEFILE}\ndead-code: $(INSTALLED)\n\t# knip: ${REASON}\n\t-$(BIN)/knip\n`;
const GENERATED = `# The client is generated. ${TRIED}\nsrc/generated/\n`;
const GENERATED_HOOK = `${TEMPLATE_HOOKS}        # The client is generated. ${TRIED}\n        exclude: ^src/generated/\n`;

cases(
  'a reasoned line of a Makefile, a commit hook or an ignore file, changed',
  [
    [
      'a recipe line with its reason after it',
      SILENT,
      'Makefile',
      DEAD_CODE,
      '\t-$(BIN)/knip #',
      '\t-$(BIN)/knip --cache #',
    ],
    [
      'a recipe line with its reason above',
      SILENT,
      'Makefile',
      DEAD_CODE_ABOVE,
      '\t-$(BIN)/knip\n',
      '\t-$(BIN)/knip --cache\n',
    ],
    [
      'an ignored path restated',
      SILENT,
      '.prettierignore',
      GENERATED,
      'src/generated/\n',
      'src/generated/**\n',
    ],
    [
      'a hook filter quoted',
      SILENT,
      '.pre-commit-config.yaml',
      GENERATED_HOOK,
      'exclude: ^src/generated/',
      "exclude: '^src/generated/'",
    ],
  ],
  (want, rel, file, old, fresh) => answers(editCall(rel, old, fresh, file), want),
);

cases(
  'a conflict in a config file',
  [
    [
      'resolved to the side that keeps the leg',
      SILENT,
      '<<<<<<< HEAD\ngate: lint-check typecheck\n=======\ngate: lint-check typecheck test\n>>>>>>> branch\n',
      'gate: lint-check typecheck test\n',
    ],
  ],
  (want, conflict, resolution) => answers(editCall('Makefile', conflict, resolution), want),
);

cases(
  'what a stop says',
  [
    [
      'an added entry',
      writeCall(ESLINT, withRules("'no-console': 'off',"), SEEDED_ESLINT),
      "- added `'no-console': 'off',`",
    ],
    [
      'a removed entry',
      editCall('tsconfig.json', '  "extends": "./tsconfig.base.json",\n', '', TSCONFIG),
      '- removed `"extends": "./tsconfig.base.json",`',
    ],
  ],
  (edit, entry) => {
    const text = says(edit);
    assert.ok(text.includes(entry), text);
    assert.ok(text.includes(`may switch off a check in ${edit.rel}`), text);
  },
);
