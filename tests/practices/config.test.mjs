import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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
      'a folder beside the project to read',
      SILENT,
      '"strict": true\n  }',
      '"strict": true\n  },\n  "include": ["**/*", "../shared"]',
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

const SEED_WHY = `no-console: the seed script prints its progress. ${TRIED}`;
const BOOT_WHY = `no-console: the boot banner prints before the logger loads. ${TRIED}`;
const offEntry = (file) =>
  `  {\n    files: ['${file}'],\n    rules: { 'no-console': 'off' },\n  },\n`;
const reasonLine = (why, indent = '  ') => `${indent}// ${why}\n`;
const eslintWith = (...lines) =>
  `${BASE_IMPORT}export default [\n  ...base,\n${lines.join('')}];\n`;
const SEED = offEntry('scripts/seed.ts');
const REASONED_BOOT = eslintWith(reasonLine(BOOT_WHY), offEntry('src/boot.ts'));
const KNIP_LIST =
  "import base from './knip.base.js';\n\nexport default {\n  ...base,\n  ignore: [\n" +
  '    ...base.ignore,\n  ],\n};\n';
const GENERATED_REASON = `  // The client is generated. ${TRIED}\n`;
const knipListed = (...items) =>
  KNIP_LIST.replace('  ignore: [\n', `${GENERATED_REASON}  ignore: [\n`).replace(
    '    ...base.ignore,\n',
    `    ...base.ignore,\n${items.map((item) => `    '${item}',\n`).join('')}`,
  );

cases(
  'a reason above the first line of an ESLint entry or a list of several lines',
  [
    [
      'a new entry, with its reason above its first line',
      REMIND,
      ESLINT,
      SEEDED_ESLINT,
      eslintWith(reasonLine(SEED_WHY), SEED),
    ],
    [
      'a new entry, with its reason above its files',
      REMIND,
      ESLINT,
      SEEDED_ESLINT,
      eslintWith(SEED.replace('    files', `${reasonLine(SEED_WHY, '    ')}    files`)),
    ],
    [
      'a new entry, with its reason above its rules',
      REMIND,
      ESLINT,
      SEEDED_ESLINT,
      eslintWith(SEED.replace('    rules', `${reasonLine(SEED_WHY, '    ')}    rules`)),
    ],
    [
      'an entry beside a reasoned one with the same rules line, with a new reason above it',
      REMIND,
      ESLINT,
      REASONED_BOOT,
      eslintWith(reasonLine(BOOT_WHY), offEntry('src/boot.ts'), reasonLine(SEED_WHY), SEED),
    ],
    [
      'an entry beside a reasoned one with the same rules line, with its reason written again',
      SILENT,
      ESLINT,
      REASONED_BOOT,
      eslintWith(reasonLine(BOOT_WHY), offEntry('src/boot.ts'), reasonLine(BOOT_WHY), SEED),
    ],
    [
      'an entry beside a reasoned one with the same rules line, with no reason',
      STOP,
      ESLINT,
      REASONED_BOOT,
      eslintWith(reasonLine(BOOT_WHY), offEntry('src/boot.ts'), SEED),
    ],
    [
      'the files of a reasoned entry widened, with its old reason above its first line',
      STOP,
      ESLINT,
      REASONED_BOOT,
      eslintWith(reasonLine(BOOT_WHY), offEntry('src/**')),
    ],
    [
      'a path added in a list, with the reason above the list',
      REMIND,
      'knip.js',
      KNIP_LIST,
      knipListed('src/generated/**'),
    ],
    [
      'a path added in a list, with an old reason above the list',
      STOP,
      'knip.js',
      knipListed('src/generated/**'),
      knipListed('src/generated/**', 'src/legacy/**'),
    ],
  ],
  (want, rel, old, fresh) => answers(writeCall(rel, fresh, old), want),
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

// make test reads a project's vite.config.ts through vitest.base.ts, test block and all.
const REWRITING_PLUGIN =
  "plugins: [\n    react(),\n    {\n      name: 'double-by-adding',\n" +
  "      transform: (code: string) => code.replace('value * 2', 'value + value'),\n    },\n  ],";
const COMPILED =
  "import babel from '@rolldown/plugin-babel';\n" +
  "import react, { reactCompilerPreset } from '@vitejs/plugin-react';\n" +
  "import { defineConfig } from 'vite';\n\nexport default defineConfig({\n" +
  '  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],\n});\n';
const withTest = (test) =>
  VITE.replace('plugins: [react()],', `plugins: [react()],\n  test: ${test},`);

cases(
  "a vite.config.ts written new, or over one with React's plugin alone",
  [
    ['a plugin that rewrites code', SILENT, VITE.replace('plugins: [react()],', REWRITING_PLUGIN)],
    ["React Compiler's Babel preset", SILENT, COMPILED],
    ['a folder of tests skipped', STOP, withTest("{ exclude: ['tests/slow/**'] }")],
    ['passing with no tests', STOP, withTest('{ passWithNoTests: true }')],
    ['a path coverage skips', STOP, withTest("{ coverage: { exclude: ['src/generated/**'] } }")],
  ],
  (want, content) => {
    for (const onDisk of ['', VITE]) answers(writeCall('vite.config.ts', content, onDisk), want);
  },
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
      "an include of the app's folders, which drops the config files",
      STOP,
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
    [
      'test settings assigned after the config is written, a failed test run again',
      STOP,
      'vitest.config.ts',
      ASSIGNED,
      "'tests/**/*.test.ts'] }",
      "'tests/**/*.test.ts'], retry: 2 }",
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

const PLAYWRIGHT = 'playwright.config.ts';
const PLAYWRIGHT_IMPORT = "import { defineConfig, devices } from '@playwright/test';\n\n";
const CHROMIUM = "{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },\n";
const FLAKY_CHROMIUM = CHROMIUM.replace("'chromium',", "'chromium', grepInvert: /@flaky/,");
const FIREFOX = "{ name: 'firefox', use: { ...devices['Desktop Firefox'] } },\n";
const firefoxWith = (setting) => FIREFOX.replace("'firefox',", `'firefox', ${setting},`);
// The settings Playwright's own starter config writes, with these projects.
const playwrightWith = (...projects) =>
  `${PLAYWRIGHT_IMPORT}export default defineConfig({\n  testDir: './e2e',\n` +
  '  forbidOnly: !!process.env.CI,\n  retries: process.env.CI ? 2 : 0,\n' +
  `  projects: [\n${projects.map((project) => `    ${project}`).join('')}  ],\n});\n`;
const PLAYWRIGHT_CONFIG = playwrightWith(CHROMIUM, FIREFOX);
const TEST_DIR = "testDir: './e2e',\n";

cases(
  'a Playwright setting',
  [
    ['forbidOnly set to false', STOP, 'forbidOnly: !!process.env.CI', 'forbidOnly: false'],
    ['forbidOnly taken away', STOP, '  forbidOnly: !!process.env.CI,\n', ''],
    ['forbidOnly set to true', SILENT, 'forbidOnly: !!process.env.CI', 'forbidOnly: true'],
    [
      'forbidOnly set to false, with the reason above',
      REMIND,
      'forbidOnly: !!process.env.CI',
      `// forbidOnly: ${WHY}\n  // ${TRIED}\n  forbidOnly: false`,
    ],
    ['a path skipped', STOP, TEST_DIR, `${TEST_DIR}  testIgnore: '**/legacy/**',\n`],
    ['a test filter', STOP, TEST_DIR, `${TEST_DIR}  grep: /@smoke/,\n`],
    ['tests left out by a filter', STOP, TEST_DIR, `${TEST_DIR}  grepInvert: /@flaky/,\n`],
    ['a timeout', SILENT, TEST_DIR, `${TEST_DIR}  timeout: 60_000,\n`],
  ],
  (want, old, fresh) => answers(editCall(PLAYWRIGHT, old, fresh, PLAYWRIGHT_CONFIG), want),
);

cases(
  'Playwright retries, `process.env.CI ? 2 : 0`, in each branch',
  [
    ['the CI branch raised', STOP, '? 2 : 0', '? 3 : 0'],
    ['the local branch raised', STOP, '? 2 : 0', '? 2 : 1'],
    ['the CI branch lowered', SILENT, '? 2 : 0', '? 1 : 0'],
    ['both set to the CI count', STOP, 'process.env.CI ? 2 : 0', '2'],
    ['both set to none', SILENT, 'process.env.CI ? 2 : 0', '0'],
    [
      'the CI branch raised, with the reason above',
      REMIND,
      '  retries: process.env.CI ? 2 : 0',
      `  // retries: ${WHY}\n  // ${TRIED}\n  retries: process.env.CI ? 3 : 0`,
    ],
  ],
  (want, old, fresh) => answers(editCall(PLAYWRIGHT, old, fresh, PLAYWRIGHT_CONFIG), want),
);

cases(
  'a Playwright project',
  [
    ['run again', STOP, [CHROMIUM, FIREFOX], [CHROMIUM, firefoxWith('retries: 2')]],
    ['a path skipped', STOP, [CHROMIUM, FIREFOX], [CHROMIUM, firefoxWith('testIgnore: /visual/')]],
    [
      'tests left out by a filter',
      STOP,
      [CHROMIUM, FIREFOX],
      [CHROMIUM, firefoxWith('grepInvert: [/@flaky/]')],
    ],
    ['moved, with its filter', SILENT, [FLAKY_CHROMIUM, FIREFOX], [FIREFOX, FLAKY_CHROMIUM]],
    [
      'renamed, with its filter',
      SILENT,
      [FLAKY_CHROMIUM, FIREFOX],
      [FLAKY_CHROMIUM.replace("'chromium'", "'chrome'"), FIREFOX],
    ],
  ],
  (want, before, after) =>
    answers(writeCall(PLAYWRIGHT, playwrightWith(...after), playwrightWith(...before)), want),
);

const NEW_PLAYWRIGHT = `${PLAYWRIGHT_IMPORT}export default defineConfig({\n  ${TEST_DIR}});\n`;

cases(
  'a new Playwright config',
  [
    ['with no forbidOnly', SILENT, NEW_PLAYWRIGHT],
    [
      'with forbidOnly set to false',
      STOP,
      NEW_PLAYWRIGHT.replace(TEST_DIR, `${TEST_DIR}  forbidOnly: false,\n`),
    ],
    ['with the starter config', STOP, PLAYWRIGHT_CONFIG],
  ],
  (want, content) => answers(writeCall(PLAYWRIGHT, content), want),
);

const ASSIGNED_PLAYWRIGHT =
  `${PLAYWRIGHT_IMPORT}const config = defineConfig({ ${TEST_DIR.trim()} });\n\n` +
  "config.projects = [{ name: 'chromium' }];\n\nexport default config;\n";

cases(
  'a Playwright config in a shape the check reads in parts',
  [
    [
      'a project assigned after the config is written, tests left out by a filter',
      STOP,
      "{ name: 'chromium' }",
      "{ name: 'chromium', grepInvert: [/@flaky/] }",
    ],
    [
      'a project assigned after the config is written, run again',
      STOP,
      "{ name: 'chromium' }",
      "{ name: 'chromium', retries: 2 }",
    ],
    [
      'a project assigned after the config is written, a timeout',
      SILENT,
      "{ name: 'chromium' }",
      "{ name: 'chromium', timeout: 60_000 }",
    ],
    [
      'forbidOnly set to false by Object.assign',
      STOP,
      'config.projects',
      'Object.assign(config, { forbidOnly: false });\n\nconfig.projects',
    ],
  ],
  (want, old, fresh) => answers(editCall(PLAYWRIGHT, old, fresh, ASSIGNED_PLAYWRIGHT), want),
);

const templateFile = (rel) =>
  readFileSync(new URL(`../../template/${rel}`, import.meta.url), 'utf8');

cases(
  "a template base file, judged as the file's own",
  [
    [
      'eslint.base.js, a rule switched off',
      STOP,
      'eslint.base.js',
      "'no-console': 'error'",
      "'no-console': 'off'",
    ],
    [
      'eslint.base.js, a rule switched off with the reason above',
      REMIND,
      'eslint.base.js',
      "      'no-console': 'error',",
      `      // no-console: ${WHY}\n      // ${TRIED}\n      'no-console': 'off',`,
    ],
    [
      'eslint.base.js, a rule added as error',
      SILENT,
      'eslint.base.js',
      "      'no-console': 'error',",
      "      'no-console': 'error',\n      'no-alert': 'error',",
    ],
    [
      'eslint.base.js, a path ESLint skips',
      STOP,
      'eslint.base.js',
      "      'knip.base.js',\n",
      "      'knip.base.js',\n      'src/legacy',\n",
    ],
    [
      'knip.base.js, a path ignored',
      STOP,
      'knip.base.js',
      "'eslint.base.js'],",
      "'eslint.base.js', 'src/generated/**'],",
    ],
    [
      'knip.base.js, a path ignored with the reason above',
      REMIND,
      'knip.base.js',
      "  ignore: ['.claude/**', 'eslint.base.js'],",
      `  // The client is generated. ${TRIED}\n  ignore: ['.claude/**', 'eslint.base.js', 'src/generated/**'],`,
    ],
    [
      'knip.base.js, a dependency ignored',
      STOP,
      'knip.base.js',
      "'jscpd', 'prettier'",
      "'jscpd', 'prettier', 'sharp'",
    ],
    [
      'knip.base.js, an entry added',
      SILENT,
      'knip.base.js',
      "'scripts/placement-audit.mjs'",
      "'scripts/placement-audit.mjs', 'src/worker.ts'",
    ],
    [
      'vitest.base.ts, the coverage include removed',
      STOP,
      'vitest.base.ts',
      "      include: ['src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],\n",
      '',
    ],
    [
      'vitest.base.ts, a folder of tests narrowed',
      STOP,
      'vitest.base.ts',
      "'tests/**/*.test.{ts,tsx}'",
      "'tests/unit/**/*.test.{ts,tsx}'",
    ],
    [
      'vitest.base.ts, passing with no tests',
      STOP,
      'vitest.base.ts',
      '    globals: true,\n',
      '    globals: true,\n    passWithNoTests: true,\n',
    ],
  ],
  (want, rel, old, fresh) => {
    const file = templateFile(rel);
    assert.ok(file.includes(old), `${rel} holds ${old}`);
    answers(editCall(rel, old, fresh, file), want);
  },
);

const SEEDED_VITEST = templateFile('vitest.config.ts');
// The settings of vitest.base.ts as one whole config, as an older release seeds them.
const WHOLE_VITEST = templateFile('vitest.base.ts').replace(/^\s*\/\/.*\n/gm, '');
// A whole config of a project's own, whose coverage reads every file in src/.
const OWN_WHOLE_VITEST =
  "import { defineConfig } from 'vitest/config';\n\nexport default defineConfig({\n" +
  "  test: {\n    include: ['tests/**/*.test.{ts,tsx}'],\n" +
  "    coverage: { provider: 'v8', include: ['src/**'] },\n  },\n});\n";
const withOwn = (test) =>
  SEEDED_VITEST.replace('defineConfig({})', `defineConfig({ test: ${test} })`);
const overBase = (setting) =>
  "import base from './vitest.base.ts';\n\n" +
  `export default {\n  ...base,\n  test: { ...base.test, ${setting} },\n};\n`;

cases(
  'a vitest.config.ts that takes in vitest.base.ts',
  [
    ['the seeded file, written new', SILENT, SEEDED_VITEST, ''],
    ['a whole config rewritten in the seeded form', SILENT, SEEDED_VITEST, WHOLE_VITEST],
    ['the seeded form rewritten as a whole config', SILENT, WHOLE_VITEST, SEEDED_VITEST],
    [
      'a whole config whose coverage reads every file in src/, rewritten in the seeded form',
      SILENT,
      SEEDED_VITEST,
      OWN_WHOLE_VITEST,
    ],
    [
      'a setup file of its own',
      SILENT,
      withOwn("{ setupFiles: ['tests/setup.ts'] }"),
      SEEDED_VITEST,
    ],
    [
      'a folder of tests of its own',
      SILENT,
      withOwn("{ include: ['src/**/*.test.ts'] }"),
      SEEDED_VITEST,
    ],
    ['passing with no tests', STOP, withOwn('{ passWithNoTests: true }'), SEEDED_VITEST],
    ['only tests allowed', STOP, withOwn('{ allowOnly: true }'), SEEDED_VITEST],
    ['only tests refused', SILENT, withOwn('{ allowOnly: false }'), SEEDED_VITEST],
    [
      'a path coverage skips',
      STOP,
      withOwn("{ coverage: { exclude: ['src/generated/**'] } }"),
      SEEDED_VITEST,
    ],
    [
      'the base dropped',
      STOP,
      "import { defineConfig } from 'vitest/config';\n\n" +
        'export default defineConfig({ test: { globals: true } });\n',
      SEEDED_VITEST,
    ],
    [
      'the folder of tests replaced',
      STOP,
      overBase("include: ['tests/unit/**/*.test.ts']"),
      SEEDED_VITEST,
    ],
    [
      'the coverage include replaced',
      STOP,
      overBase("coverage: { provider: 'v8', include: ['src/app/**'] }"),
      SEEDED_VITEST,
    ],
    [
      'the coverage include narrowed to TypeScript',
      STOP,
      overBase("coverage: { provider: 'v8', include: ['src/**/*.{ts,tsx}'] }"),
      SEEDED_VITEST,
    ],
    [
      'the coverage include narrowed to leave out .js',
      STOP,
      overBase("coverage: { provider: 'v8', include: ['src/**/*.{ts,tsx,mts,cts,jsx,mjs,cjs}'] }"),
      SEEDED_VITEST,
    ],
  ],
  (want, content, onDisk) => {
    assert.notEqual(content, onDisk);
    answers(writeCall('vitest.config.ts', content, onDisk), want);
  },
);

const JSCPD = '.jscpd.json';
const JSCPD_CONFIG = templateFile(JSCPD);
const LAST_NOTE = '"Tests are left out: those in tests/ and the end-to-end specs in e2e/."';
const noted = (note) => [LAST_NOTE, `${LAST_NOTE},\n    "${note}"`];
const SRC_IGNORED = [
  '"ignore": ["tests/**", "e2e/**"]',
  '"ignore": ["tests/**", "e2e/**", "src/**"]',
];
const GENERATED_NOTE = `src/** is generated. ${TRIED}`;
const FORMATS = '"format": ["typescript", "tsx", "javascript", "jsx"]';

cases(
  'a setting in .jscpd.json',
  [
    ['a path ignored', STOP, JSCPD_CONFIG, SRC_IGNORED],
    [
      'a path ignored, with the reason in an item the edit adds to the "//" list',
      SILENT,
      JSCPD_CONFIG,
      SRC_IGNORED,
      noted(GENERATED_NOTE),
    ],
    [
      'a path ignored, with the reason in an item the "//" list held',
      STOP,
      JSCPD_CONFIG.replace(...noted(GENERATED_NOTE)),
      SRC_IGNORED,
    ],
    [
      'a path ignored, with a why only',
      STOP,
      JSCPD_CONFIG,
      SRC_IGNORED,
      noted('src/** is generated.'),
    ],
    [
      'a code pattern skipped',
      STOP,
      JSCPD_CONFIG,
      ['"ignorePattern": [', '"ignorePattern": ["TODO", '],
    ],
    ['exitCode 0', STOP, JSCPD_CONFIG, ['"exitCode": 1', '"exitCode": 0']],
    ['exitCode taken away', STOP, JSCPD_CONFIG, ['  "exitCode": 1,\n', '']],
    ['exitCode 2, which fails too', SILENT, JSCPD_CONFIG, ['"exitCode": 1', '"exitCode": 2']],
    ['minLines raised', STOP, JSCPD_CONFIG, ['"minLines": 10', '"minLines": 12']],
    ['minLines lowered', SILENT, JSCPD_CONFIG, ['"minLines": 10', '"minLines": 7']],
    [
      'minLines taken away, which jscpd reads as 5',
      SILENT,
      JSCPD_CONFIG,
      ['  "minLines": 10,\n', ''],
    ],
    ['minTokens raised', STOP, JSCPD_CONFIG, ['"minTokens": 50', '"minTokens": 80']],
    ['a format dropped', STOP, JSCPD_CONFIG, [FORMATS, '"format": ["typescript", "tsx"]']],
    ['a format added', SILENT, JSCPD_CONFIG, [FORMATS, FORMATS.replace('"jsx"', '"jsx", "css"')]],
    [
      'the formats taken away, which reads every format',
      SILENT,
      JSCPD_CONFIG,
      [`  ${FORMATS},\n`, ''],
    ],
    [
      'a threshold, which jscpd applies beside exitCode',
      SILENT,
      JSCPD_CONFIG,
      ['"noTips": true', '"noTips": true,\n  "threshold": 50'],
    ],
    [
      'a comment, which jscpd cannot read',
      STOP,
      JSCPD_CONFIG,
      ['  "minLines"', `  // minLines: ${REASON}\n  "minLines"`],
    ],
    [
      'a trailing comma, which jscpd cannot read',
      STOP,
      JSCPD_CONFIG,
      ['"noTips": true', '"noTips": true,'],
    ],
  ],
  (want, file, ...replacements) => {
    const fresh = replacements.reduce((text, [old, replacement]) => {
      assert.ok(text.includes(old), `${JSCPD} holds ${old}`);
      return text.replace(old, replacement);
    }, file);
    answers(writeCall(JSCPD, fresh, file), want);
  },
);

const MAKEFILE =
  'include react.mk\n\nlint-check: $(INSTALLED)\n\t$(BIN)/eslint --max-warnings 0 .\n\n' +
  'contracts:\n\tnode scripts/contracts.mjs\n\n' +
  'gate: lint-check typecheck test contracts\n\t@echo ok\n';

cases(
  'a Makefile',
  [
    [
      'a target of the project',
      SILENT,
      'gate: lint-check',
      'dev:\n\t$(BIN)/vite\n\ngate: lint-check',
    ],
    ['a leg added to the gate', SILENT, 'test contracts', 'test contracts e2e'],
    ['a leg of the project dropped from the gate', STOP, 'test contracts', 'test'],
    [
      "a leg that the template's gate also names, dropped",
      SILENT,
      'lint-check typecheck test',
      'lint-check test',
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
    ['a checker followed by ; true', STOP, '--max-warnings 0 .', '--max-warnings 0 .; true'],
    ['a checker piped to tee', STOP, '--max-warnings 0 .', '--max-warnings 0 . | tee lint.log'],
    [
      'a checker whose failure fails a handler',
      SILENT,
      '--max-warnings 0 .',
      '--max-warnings 0 . || { echo "fix the lint"; exit 1; }',
    ],
    ...[
      '|| echo "lint failed"',
      '|| { echo "fix the lint"; }',
      "|| printf 'failed\\n'",
      '|| touch lint.failed',
    ].map((handler) => [
      `a checker followed by ${handler}, which passes`,
      STOP,
      '--max-warnings 0 .',
      `--max-warnings 0 . ${handler}`,
    ]),
    [
      'ESLint told to read no config',
      STOP,
      '--max-warnings 0 .',
      '--no-config-lookup --max-warnings 0 .',
    ],
    [
      'a test run that passes with no tests',
      STOP,
      '\t@echo ok',
      '\t$(BIN)/vitest run --passWithNoTests',
    ],
    ['knip told to exit with 0', STOP, '\t@echo ok', '\t$(BIN)/knip --no-exit-code'],
    ['a line that may fail and runs no check', SILENT, '\t@echo ok', '\t-rm -f report.txt'],
    ['a flag that changes nothing', SILENT, '--max-warnings 0 .', '--max-warnings 0 --cache .'],
    ['the paths of a checker, narrowed', STOP, '--max-warnings 0 .', '--max-warnings 0 src'],
    [
      'a leg dropped, with the reason in a comment',
      REMIND,
      'gate: lint-check typecheck test contracts',
      `# contracts: ${REASON}\ngate: lint-check typecheck test`,
    ],
    [
      'the include of the template removed',
      STOP,
      'include react.mk\n',
      'lint:\n\t$(BIN)/eslint .\n',
    ],
  ],
  (want, old, fresh) => answers(editCall('Makefile', old, fresh, MAKEFILE), want),
);

const WATCHED = `${MAKEFILE}\nwatch:\n\t$(BIN)/vitest\n`;
const COMMENTED = MAKEFILE.replace(
  'lint-check: $(',
  '# prettier formats the docs too\nlint-check: $(',
);
const HELPED =
  'include react.mk\n\ne2e:\n\tnpx playwright test\n\ngate: e2e ## Run every local check.\n';
// A lint-check of the project's own after the include, in react.mk's form, with ESLint's flags.
const OWN_LINT_CHECK = (flags) =>
  `include react.mk\n\nlint-check:\n\t$(HELD) . -- $(ESLINT)${flags}\n` +
  '\t$(HELD) $(FORMATTED) -- $(PRETTIER) --check\n';
// A project's own Makefile before a first copy, which the merge replaces with the include.
const PROJECT_LINT = 'lint:\n\tnpx eslint --max-warnings 0 src\n\ngate: lint\n';

// The comment rule reminds of any comment an edit writes, so a new comment answers REMIND.
cases(
  'a Makefile edit that switches no check off',
  [
    [
      'a clean recipe that may fail',
      SILENT,
      MAKEFILE,
      '\ngate:',
      '\nclean:\n\t-rm -rf dist coverage .eslintcache\n\ngate:',
    ],
    [
      'a make of a target that runs no check, which may fail',
      SILENT,
      MAKEFILE,
      '\t@echo ok\n',
      '\t@echo ok\n\t-$(MAKE) stop\n\nstop:\n\tdocker compose down\n',
    ],
    [
      'a command that runs no check, followed by || true',
      REMIND,
      MAKEFILE,
      '\t@echo ok',
      '\tdocker rm -f db || true  # make the name free\n\t@echo ok',
    ],
    [
      'a target the gate does not reach, removed',
      SILENT,
      WATCHED,
      '\nwatch:\n\t$(BIN)/vitest\n',
      '',
    ],
    ['a comment removed', SILENT, COMMENTED, '# prettier formats the docs too\n', ''],
    [
      'a variable no check reads, set after the include',
      SILENT,
      MAKEFILE,
      'include react.mk\n',
      'include react.mk\n\nPORT := 5173\n',
    ],
    [
      "a project's own ESLint of src/, merged into react.mk's",
      SILENT,
      PROJECT_LINT,
      PROJECT_LINT,
      'include react.mk\n',
    ],
    [
      'a lint-check after the include that runs the recipe of react.mk',
      SILENT,
      'include react.mk\n',
      'include react.mk\n',
      OWN_LINT_CHECK(' --max-warnings 0'),
    ],
    [
      'the help text of the gate, reworded',
      REMIND,
      HELPED,
      'local check.',
      'check, the end-to-end tests among them.',
    ],
  ],
  (want, file, old, fresh) => answers(editCall('Makefile', old, fresh, file), want),
);

const TESTED = 'include react.mk\n\ntest: $(INSTALLED)\n\t$(BIN)/vitest run --coverage\n';
const VITEST_FLAGS = [
  '--allowOnly',
  '-t orders',
  "--exclude 'tests/slow/**'",
  '--tags-filter fast',
  '--retry 2',
  '--dangerouslyIgnoreUnhandledErrors',
  '--project unit',
  '--changed',
  '--passWithNoTests',
];

cases(
  'a Makefile edit that switches a check off',
  [
    [
      'a target after the include that replaces the template recipe',
      STOP,
      'include react.mk\n',
      'include react.mk\n',
      'include react.mk\n\nlint-check:\n\t@echo "lint skipped"\n',
    ],
    [
      'a target after the include that replaces the template recipe, with the reason above',
      REMIND,
      'include react.mk\n',
      'include react.mk\n',
      `include react.mk\n\n# lint: ${REASON}\nlint-check:\n\t@echo "lint skipped"\n`,
    ],
    [
      'a lint-check after the include whose ESLint has no warning limit',
      STOP,
      'include react.mk\n',
      'include react.mk\n',
      OWN_LINT_CHECK(''),
    ],
    [
      "a folder taken out of the files a project's ESLint reads",
      STOP,
      OWN_LINT_CHECK(' --max-warnings 0'),
      '$(HELD) . --',
      "$(HELD) ':!src' . --",
    ],
    [
      'a recipe that names the checker it no longer runs',
      STOP,
      MAKEFILE,
      '\t$(BIN)/eslint --max-warnings 0 .',
      '\t@echo "eslint skipped"',
    ],
    [
      'a recipe that names the checker it no longer runs, with the reason above',
      REMIND,
      MAKEFILE,
      '\t$(BIN)/eslint --max-warnings 0 .',
      `\t# lint: ${REASON}\n\t@echo "eslint skipped"`,
    ],
    ['a higher warning limit', STOP, MAKEFILE, '--max-warnings 0', '--max-warnings 9999'],
    [
      'a higher warning limit, with the reason above',
      REMIND,
      MAKEFILE,
      '\t$(BIN)/eslint --max-warnings 0',
      `\t# lint: ${REASON}\n\t$(BIN)/eslint --max-warnings 9999`,
    ],
    [
      'a higher warning limit, with a reason above that starts with eslint',
      REMIND,
      MAKEFILE,
      '\t$(BIN)/eslint --max-warnings 0',
      `\t# eslint: ${REASON}\n\t$(BIN)/eslint --max-warnings 9999`,
    ],
    ['the warning limit removed', STOP, MAKEFILE, '--max-warnings 0 ', ''],
    ...VITEST_FLAGS.map((flag) => [
      `${flag} on the Vitest recipe`,
      STOP,
      TESTED,
      '--coverage',
      `--coverage ${flag}`,
    ]),
    ['--coverage dropped from the Vitest recipe', STOP, TESTED, ' --coverage', ''],
    [
      'a Vitest flag with the reason above',
      REMIND,
      TESTED,
      '\t$(BIN)/vitest run --coverage',
      `\t# retry: ${REASON}\n\t$(BIN)/vitest run --coverage --retry 2`,
    ],
    [
      'prettier told to write',
      STOP,
      'include react.mk\n',
      '\n',
      '\nlint-check:\n\t$(BIN)/eslint --max-warnings 0 .\n\t$(BIN)/prettier --write .\n',
    ],
    [
      'a folder added after the include to the files the checks leave out',
      STOP,
      'include react.mk\n',
      'include react.mk\n',
      'include react.mk\n\nTEMPLATE_FILES += src/generated\n',
    ],
    [
      'the kinds of code narrowed after the include',
      STOP,
      'include react.mk\n',
      'include react.mk\n',
      "include react.mk\n\nCODE := '*.ts'\n",
    ],
    ...[
      ['whose failure passes', '-npm audit --audit-level=moderate'],
      ['followed by || true', 'npm audit --audit-level=moderate || true'],
      ['at a higher level', 'npm audit --audit-level=critical'],
    ].map(([name, recipe]) => [
      `an audit after the include ${name}`,
      STOP,
      'include react.mk\n',
      'include react.mk\n',
      `include react.mk\n\nvulnerabilities:\n\t${recipe}\n`,
    ]),
    ...[
      ["the audit's failures", 'vulnerabilities'],
      ["the Node version check's failures", 'node-version'],
    ].map(([name, target]) => [
      `${name} ignored after the include`,
      STOP,
      'include react.mk\n',
      'include react.mk\n',
      `include react.mk\n\n.IGNORE: ${target}\n`,
    ]),
  ],
  (want, file, old, fresh) => answers(editCall('Makefile', old, fresh, file), want),
);

const REACT_MK = templateFile('react.mk');
const TEST_RUN = '\t$(BIN)/vitest run --coverage';

cases(
  "react.mk, judged as the gate the project's Makefile includes",
  [
    [
      'a leg dropped from the gate',
      STOP,
      'gate: node-version lint-check typecheck dead-code',
      'gate: node-version lint-check dead-code',
    ],
    ['a - before a recipe', STOP, '\t$(BIN)/tsc', '\t-$(BIN)/tsc'],
    [
      'a - before the placement audit',
      STOP,
      '\tnode scripts/placement-audit.mjs',
      '\t-node scripts/placement-audit.mjs',
    ],
    ...VITEST_FLAGS.map((flag) => [
      `${flag} on the test recipe`,
      STOP,
      TEST_RUN,
      `${TEST_RUN} ${flag}`,
    ]),
    ['--coverage dropped from the test recipe', STOP, TEST_RUN, '\t$(BIN)/vitest run'],
    [
      'ESLint followed by || echo',
      STOP,
      '-- $(ESLINT) --max-warnings 0',
      '-- $(ESLINT) --max-warnings 0 || echo "lint failed"',
    ],
    ['the warning limit taken off ESLint', STOP, '-- $(ESLINT) --max-warnings 0', '-- $(ESLINT)'],
    [
      'the exit 1 dropped from the handler of jscpd',
      STOP,
      '"(.claude/rules/)."; exit 1; }',
      '"(.claude/rules/)."; }',
    ],
    [
      'jscpd told to skip a copy within one folder',
      STOP,
      '-- $(BIN)/jscpd ||',
      '-- $(BIN)/jscpd --skip-local ||',
    ],
    ['jscpd told to exit with 0', STOP, '-- $(BIN)/jscpd ||', '-- $(BIN)/jscpd --exit-code 0 ||'],
    ['the jscpd leg taken out of the duplication recipe', STOP, '-- $(BIN)/jscpd ||', '-- echo ||'],
    [
      'the jscpd leg taken out, with the placement audit gone from the template files',
      STOP,
      'scripts/placement-audit.mjs scripts/held-files.mjs\n',
      'scripts/held-files.mjs\n',
      '-- $(BIN)/jscpd ||',
      '-- echo ||',
    ],
    [
      'a flag on jscpd that changes nothing',
      SILENT,
      '-- $(BIN)/jscpd ||',
      '-- $(BIN)/jscpd --no-tips ||',
    ],
    [
      'the message after a jscpd failure, reworded',
      SILENT,
      '"For each copy jscpd lists: delete',
      '"For each copy that jscpd lists: delete',
    ],
    ['a - before the audit', STOP, '\t@$(WITHIN_10_S) npm audit', '\t-@$(WITHIN_10_S) npm audit'],
    [
      'the audit followed by || true',
      STOP,
      'npm audit --audit-level=moderate ||',
      'npm audit --audit-level=moderate || true ||',
    ],
    [
      'the exit 1 dropped from the handler of the audit',
      STOP,
      'make vulnerabilities again."; exit 1; }',
      'make vulnerabilities again."; }',
    ],
    ['the level of the audit raised', STOP, '--audit-level=moderate', '--audit-level=critical'],
    [
      'the message after an audit failure, reworded',
      SILENT,
      'npm audit failed.',
      'npm audit found a problem.',
    ],
    ['a - before the Node version check', STOP, '\t@npm query', '\t-@npm query'],
    [
      'the Node version check followed by || true',
      STOP,
      ':attr(engines, [node]))" >/dev/null ||',
      ':attr(engines, [node]))" >/dev/null || true ||',
    ],
    [
      'the exit 1 dropped from the handler of the Node version check',
      STOP,
      '"package.json has none."; exit 1; }',
      '"package.json has none."; }',
    ],
    [
      'prettier told to write in lint-check',
      STOP,
      '-- $(PRETTIER) --check',
      '-- $(PRETTIER) --write',
    ],
    [
      'prettier told to pass a pattern that matches no file',
      STOP,
      '-- $(PRETTIER) --check',
      '-- $(PRETTIER) --check --no-error-on-unmatched-pattern',
    ],
    [
      'a flag on prettier that changes nothing',
      SILENT,
      '-- $(PRETTIER) --check',
      '-- $(PRETTIER) --check --cache',
    ],
    [
      'the kinds of code narrowed',
      STOP,
      "CODE := '*.ts' '*.tsx' '*.mts' '*.cts' '*.js' '*.jsx' '*.mjs' '*.cjs'",
      "CODE := '*.ts'",
    ],
    ['a kind of code taken out', STOP, "'*.tsx' '*.mts'", "'*.mts'"],
    [
      'a kind of code added, which the check does not tell from a narrowing',
      STOP,
      "'*.cjs'\n",
      "'*.cjs' '*.vue'\n",
    ],
    ['a kind of formatted file taken out', STOP, " '*.css' '*.json'", " '*.json'"],
    [
      'a folder added to the template files the checks leave out',
      STOP,
      'TEMPLATE_FILES := eslint.base.js',
      'TEMPLATE_FILES := src/legacy eslint.base.js',
    ],
    ['the files held, changed', STOP, "':!.claude'", "':!.claude' ':!src/legacy'"],
    [
      'a - before a recipe, with the reason above',
      REMIND,
      '\t$(BIN)/tsc',
      `\t# tsc: ${REASON}\n\t-$(BIN)/tsc`,
    ],
    [
      'the help text of a target, reworded',
      REMIND,
      'Check the types of tsconfig.json and of each tsconfig it references, with tsc.',
      'Check the types.',
    ],
  ],
  // Each pair of values after the answer is a text of react.mk and the text the edit puts there.
  (want, ...pairs) => {
    let fresh = REACT_MK;
    for (let at = 0; at < pairs.length; at += 2) {
      assert.ok(fresh.includes(pairs[at]), `react.mk holds ${pairs[at]}`);
      fresh = fresh.replace(pairs[at], pairs[at + 1]);
    }
    answers(writeCall('react.mk', fresh, REACT_MK), want);
  },
);

const PLACEMENT = 'include react.mk\n\nplacement:\n\tnode scripts/placement-audit.mjs\n';
const MADE = 'include react.mk\n\ngate:\n\t$(MAKE) lint-check\n';
const DEAD_CODE_OWN = 'include react.mk\n\ndead-code: $(INSTALLED)\n\t$(BIN)/knip\n';
const REASONED_TARGET = `include react.mk\n\n# knip: ${REASON}\ndead-code: $(INSTALLED)\n\t-$(BIN)/knip\n`;

cases(
  'a check whose failure passes, and where its reason stands',
  [
    ["the project's placement recipe, with a -", STOP, PLACEMENT, '\tnode', '\t-node'],
    ["the project's placement recipe, with || true", STOP, PLACEMENT, '.mjs\n', '.mjs || true\n'],
    ['a make of a leg, with a -', STOP, MADE, '\t$(MAKE)', '\t-$(MAKE)'],
    [
      'a make of a leg, followed by || echo',
      STOP,
      MADE,
      '\t$(MAKE) lint-check',
      '\t$(MAKE) lint-check || echo "lint failed"',
    ],
    [
      'a reason the edit writes above the target, for a - it adds to the recipe',
      REMIND,
      DEAD_CODE_OWN,
      'dead-code: $(INSTALLED)\n\t$(BIN)/knip',
      `# knip: ${REASON}\ndead-code: $(INSTALLED)\n\t-$(BIN)/knip`,
    ],
    [
      'an old reason above the target, for a flag the edit adds to the recipe',
      STOP,
      REASONED_TARGET,
      '\t-$(BIN)/knip',
      '\t-$(BIN)/knip --no-exit-code',
    ],
  ],
  (want, file, old, fresh) => answers(editCall('Makefile', old, fresh, file), want),
);

cases(
  'a Makefile shape the reader does not read, judged by line',
  [
    [
      'a define block with a checker whose failure passes',
      STOP,
      '\t@echo ok\n',
      '\t@echo ok\n\ndefine LINT\n\t-$(BIN)/eslint .\nendef\n',
    ],
    [
      'a define block with a checker',
      SILENT,
      '\t@echo ok\n',
      '\t@echo ok\n\ndefine LINT\n\t$(BIN)/eslint .\nendef\n',
    ],
    [
      'a shell if that runs a checker with a pass flag',
      STOP,
      '\t@echo ok',
      '\tif [ -d e2e ]; then $(BIN)/vitest run --passWithNoTests; fi\n\t@echo ok',
    ],
    [
      'a shell if that runs a checker',
      SILENT,
      '\t@echo ok',
      '\tif [ -d e2e ]; then $(BIN)/vitest run; fi\n\t@echo ok',
    ],
  ],
  (want, old, fresh) => answers(editCall('Makefile', old, fresh, MAKEFILE), want),
);

const IF_LEG =
  'include react.mk\n\ne2e:\n\tif [ -d e2e ]; then $(BIN)/vitest run --project e2e; fi\n\n' +
  'gate: e2e\n';
const SUB_MAKE_LEG = 'include react.mk\n\napi-gate:\n\t$(MAKE) -C api gate\n\ngate: api-gate\n';
const DEFINED_LEG =
  'include react.mk\n\ndefine E2E\n$(BIN)/vitest run --project e2e\nendef\n\n' +
  'e2e:\n\t$(E2E)\n\ngate: e2e\n';
const PATTERN_LEG =
  'include react.mk\n\n%.check:\n\t$(BIN)/vitest run --project $*\n\ngate: e2e.check\n';
const STATIC_PATTERN_LEG =
  'include react.mk\n\ne2e smoke: %:\n\t$(BIN)/vitest run --project $@\n\ngate: e2e\n';
const DOUBLE_COLON_LEG =
  'include react.mk\n\ne2e::\n\t$(BIN)/vitest run --project e2e\n\ngate: e2e\n';

cases(
  'a leg of the gate whose recipe the reader does not read',
  [
    ['a shell if, dropped from the gate', STOP, IF_LEG, 'gate: e2e', 'gate:'],
    ['a pattern rule, dropped from the gate', STOP, PATTERN_LEG, 'gate: e2e.check', 'gate:'],
    [
      'a static pattern rule, dropped from the gate',
      STOP,
      STATIC_PATTERN_LEG,
      'gate: e2e',
      'gate:',
    ],
    ['a double-colon rule, dropped from the gate', STOP, DOUBLE_COLON_LEG, 'gate: e2e', 'gate:'],
    [
      'a pattern rule, kept while a target is added',
      SILENT,
      PATTERN_LEG,
      '\ngate: e2e.check',
      '\ndev:\n\t$(BIN)/vite\n\ngate: e2e.check',
    ],
    [
      'a make in another folder, dropped from the gate',
      STOP,
      SUB_MAKE_LEG,
      'gate: api-gate',
      'gate:',
    ],
    ['a define block, dropped from the gate', STOP, DEFINED_LEG, 'gate: e2e', 'gate:'],
    [
      'a shell if, kept while a target is added',
      SILENT,
      IF_LEG,
      '\ngate: e2e',
      '\ndev:\n\t$(BIN)/vite\n\ngate: e2e',
    ],
    ['a shell if, reworded', SILENT, IF_LEG, '--project e2e', '--project e2e --reporter dot'],
  ],
  (want, file, old, fresh) => answers(editCall('Makefile', old, fresh, file), want),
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

const BASE_HOOKS = templateFile('pre-commit.base.yaml');
const TYPECHECK_ENTRY = 'entry: make --silent typecheck';
const TYPECHECK_FILES = 'files: \\.(ts|tsx|mts|cts)$';
const OWN_FILES = `${TEMPLATE_HOOKS}${OWN_HOOK}        files: ^src/\n`;
const GENERATED_COMMENT = `# The client is generated. ${TRIED}`;
const OWN_EXCLUDED = `${TEMPLATE_HOOKS}      ${GENERATED_COMMENT}\n${OWN_HOOK}        exclude: ^src/generated/\n`;
const PRETTIER_EXCLUDE = BASE_HOOKS.slice(
  BASE_HOOKS.indexOf('        # The harness'),
  BASE_HOOKS.indexOf('      - id: typecheck'),
);
const UNIT_TESTS = `${TEMPLATE_HOOKS}      - id: unit\n        entry: npx vitest run --passWithNoTests\n        language: system\n`;
const META_FIRST = `repos:\n  - repo: meta\n    hooks:\n      - id: check-hooks-apply\n      - id: check-useless-excludes\n  - repo: local\n    hooks:\n${OWN_HOOK}        files: ^src/\n`;
const FAIL_HOOK = `${TEMPLATE_HOOKS}      - id: no-env\n        name: no env files\n        entry: Do not commit .env files\n        language: fail\n        files: \\.env$\n`;

cases(
  "the template's commit hooks, read as pre-commit runs them",
  [
    ['a hook that runs true', STOP, TYPECHECK_ENTRY, 'entry: "true"'],
    [
      'a hook that runs true, with the reason above',
      REMIND,
      `        ${TYPECHECK_ENTRY}`,
      `        # typecheck: ${REASON}\n        entry: "true"`,
    ],
    [
      'the file types narrowed',
      STOP,
      TYPECHECK_FILES,
      `${TYPECHECK_FILES}\n        types_or: [python]`,
    ],
    [
      'the file types narrowed, with the reason above',
      REMIND,
      TYPECHECK_FILES,
      `${TYPECHECK_FILES}\n        # typecheck: ${REASON}\n        types_or: [python]`,
    ],
    [
      'an extension taken out of the files a hook takes',
      STOP,
      TYPECHECK_FILES,
      'files: \\.(ts|tsx|mts)$',
    ],
    [
      'an extension added to the files a hook takes',
      SILENT,
      TYPECHECK_FILES,
      'files: \\.(ts|tsx|mts|cts|vue)$',
    ],
    [
      'a hook moved to the push',
      STOP,
      '        pass_filenames: false\n      - id: dead-code',
      '        pass_filenames: false\n        stages: [pre-push]\n      - id: dead-code',
    ],
    [
      'a hook moved to the push, with the reason above',
      REMIND,
      '        pass_filenames: false\n      - id: dead-code',
      `        pass_filenames: false\n        # typecheck: ${REASON}\n        stages: [pre-push]\n      - id: dead-code`,
    ],
    ['the warning limit dropped from ESLint', STOP, '--fix --max-warnings 0 ', '--fix '],
    [
      'the warning limit dropped from ESLint, with the reason above',
      REMIND,
      '        entry: node_modules/.bin/eslint --fix --max-warnings 0 ',
      `        # max-warnings: ${REASON}\n        entry: node_modules/.bin/eslint --fix `,
    ],
    [
      'the warning limit dropped from ESLint, with a reason above that starts with eslint',
      REMIND,
      '        entry: node_modules/.bin/eslint --fix --max-warnings 0 ',
      `        # eslint: ${REASON}\n        entry: node_modules/.bin/eslint --fix `,
    ],
    [
      'a make whose failure a shell lets pass',
      STOP,
      TYPECHECK_ENTRY,
      "entry: bash -c 'make --silent typecheck || true'",
    ],
    ['a flag that changes nothing', SILENT, '--no-warn-ignored', '--no-warn-ignored --cache'],
    ['a hook renamed', SILENT, '- id: typecheck', '- id: types'],
    ['a hook with a filter flag and an exclude renamed', SILENT, '- id: prettier', '- id: format'],
    ['an exclude removed', SILENT, PRETTIER_EXCLUDE, ''],
    ...["exclude: ''", 'exclude: "^"', 'exclude: (?:)'].map((filter) => [
      `${filter}, which leaves the hook no file`,
      STOP,
      TYPECHECK_ENTRY,
      `${TYPECHECK_ENTRY}\n        ${filter}`,
    ]),
    ...['files: ^$', 'files: $^'].map((filter) => [
      `${filter}, which leaves the hook no file`,
      STOP,
      TYPECHECK_FILES,
      filter,
    ]),
    ...['((x{1000}){1000}){1000}', 'x{0,10000000}'].map((regex) => [
      `an exclude whose regex spells too long a path, ${regex}`,
      STOP,
      TYPECHECK_ENTRY,
      `${TYPECHECK_ENTRY}\n        exclude: ${regex}`,
    ]),
    [
      'an exclude whose regex nests 5000 groups',
      STOP,
      TYPECHECK_ENTRY,
      `${TYPECHECK_ENTRY}\n        exclude: ${'('.repeat(5000)}x${')'.repeat(5000)}`,
    ],
    [
      'a hook whose script nests 3000 groups, whose failure a shell lets pass',
      STOP,
      TYPECHECK_ENTRY,
      `entry: bash -c '${'('.repeat(3000)}make --silent typecheck || true${')'.repeat(3000)}'`,
    ],
    ...[
      "bash -c 'gitleaks git --staged || true'",
      'gitleaks git --staged --exit-code 0',
      '"true"',
    ].map((entry) => [
      `a hook of another repo given the entry ${entry}`,
      STOP,
      '      - id: gitleaks',
      `      - id: gitleaks\n        entry: ${entry}`,
    ]),
  ],
  (want, old, fresh) => {
    assert.ok(BASE_HOOKS.includes(old), `pre-commit.base.yaml holds ${old}`);
    answers(editCall('pre-commit.base.yaml', old, fresh, BASE_HOOKS), want);
  },
);

cases(
  "a project's commit hooks, read as pre-commit runs them",
  [
    ["the project's hook renamed", SILENT, OWN_FILES, '- id: own', '- id: own-checks'],
    ["the project's hook widened", SILENT, OWN_FILES, 'files: ^src/', 'files: ^(src|tests)/'],
    [
      "the project's hook narrowed",
      STOP,
      OWN_FILES.replace('^src/', '^(src|tests)/'),
      'files: ^(src|tests)/',
      'files: ^src/',
    ],
    [
      "the project's hook whose failure a shell lets pass",
      STOP,
      OWN_FILES,
      'entry: node scripts/own.mjs',
      "entry: bash -c 'node scripts/own.mjs || true'",
    ],
    [
      "a reason the edit writes above the hook's id, for an exclude it adds in the hook",
      REMIND,
      OWN_FILES,
      `      - id: own\n        entry: node scripts/own.mjs\n        language: system\n        files: ^src/\n`,
      `      ${GENERATED_COMMENT}\n      - id: own\n        entry: node scripts/own.mjs\n        language: system\n        files: ^src/\n        exclude: ^src/generated/\n`,
    ],
    [
      "an old reason above the hook's id, for an exclude the edit widens",
      STOP,
      OWN_EXCLUDED,
      'exclude: ^src/generated/',
      'exclude: ^src/',
    ],
    [
      'a new hook at the manual stage',
      SILENT,
      TEMPLATE_HOOKS,
      'files\n',
      `files\n${OWN_HOOK}        stages: [manual]\n`,
    ],
    [
      'a new hook that excludes a folder',
      STOP,
      TEMPLATE_HOOKS,
      'files\n',
      `files\n${OWN_HOOK}        exclude: ^src/generated/\n`,
    ],
    [
      'a new hook whose failure a shell lets pass',
      STOP,
      TEMPLATE_HOOKS,
      'files\n',
      "files\n      - id: own\n        entry: bash -c 'node scripts/own.mjs || true'\n",
    ],
    ...[
      "env bash -c 'make lint || true'",
      "/usr/bin/env bash -c 'npx eslint . || true'",
      "bash -euo pipefail -c 'make lint || true'",
      "zsh -c 'make lint || true'",
    ].map((entry) => [
      `a new hook whose failure a shell lets pass, run as ${entry}`,
      STOP,
      TEMPLATE_HOOKS,
      'files\n',
      `files\n      - id: lint\n        entry: ${entry}\n        language: system\n`,
    ]),
    [
      'the hooks pre-commit run skips, set before it',
      STOP,
      TEMPLATE_HOOKS,
      'entry: uvx',
      'entry: env SKIP=eslint,typecheck,dead-code uvx',
    ],
    [
      "the project's hook with an exclude renamed",
      SILENT,
      OWN_EXCLUDED,
      '- id: own',
      '- id: own-checks',
    ],
    [
      "the project's hook with a loose switch renamed",
      SILENT,
      UNIT_TESTS,
      '- id: unit',
      '- id: unit-tests',
    ],
    [
      "the project's exclude removed",
      SILENT,
      OWN_EXCLUDED,
      '        exclude: ^src/generated/\n',
      '',
    ],
    [
      'a top-level exclude removed',
      SILENT,
      `exclude: ^vendor/\n${OWN_FILES}`,
      'exclude: ^vendor/\n',
      '',
    ],
    [
      "a top-level exclude: '', which leaves the hooks no file",
      STOP,
      OWN_FILES,
      'repos:',
      "exclude: ''\nrepos:",
    ],
    [
      'a top-level files: ^$, which leaves the hooks no file',
      STOP,
      OWN_FILES,
      'repos:',
      'files: ^$\nrepos:',
    ],
    [
      "the project's hook renamed below a meta repo",
      SILENT,
      META_FIRST,
      '- id: own',
      '- id: own-checks',
    ],
    [
      "the project's hook widened below a meta repo",
      SILENT,
      META_FIRST,
      'files: ^src/',
      'files: ^(src|tests)/',
    ],
    [
      "the project's hook that runs true below a meta repo",
      STOP,
      META_FIRST,
      'entry: node scripts/own.mjs',
      'entry: "true"',
    ],
    [
      'an empty stages list for a hook that ran at the commit',
      SILENT,
      `${OWN_FILES}        stages: [pre-commit]\n`,
      'stages: [pre-commit]',
      'stages: []',
    ],
    [
      'an empty stages list added',
      SILENT,
      OWN_FILES,
      'files: ^src/',
      'files: ^src/\n        stages: []',
    ],
    [
      'a hook with an empty stages list moved to the manual stage',
      STOP,
      `${OWN_FILES}        stages: []\n`,
      'stages: []',
      'stages: [manual]',
    ],
    [
      'the message of a hook that fails on its files reworded',
      SILENT,
      FAIL_HOOK,
      'entry: Do not commit .env files',
      'entry: Never commit a .env file',
    ],
    [
      'a hook that fails on its files narrowed',
      STOP,
      FAIL_HOOK,
      'files: \\.env$',
      'files: ^config/\\.env$',
    ],
  ],
  (want, file, old, fresh) => answers(editCall('.pre-commit-config.yaml', old, fresh, file), want),
);

const WEB_HOOK = (entry) =>
  `      - id: web\n        entry: ${entry}\n        language: system\n        files: ^web/\n`;

cases(
  'a commit hook whose command the reader does not read, judged by its other values',
  ['make -C web lint', "bash -c 'set -e; npx eslint web'"].flatMap((entry) => [
    [
      `${entry}, an exclude added`,
      STOP,
      entry,
      'files: ^web/\n',
      'files: ^web/\n        exclude: ^web/src/\n',
    ],
    [
      `${entry}, moved to the manual stage`,
      STOP,
      entry,
      'files: ^web/\n',
      'files: ^web/\n        stages: [manual]\n',
    ],
    [`${entry}, narrowed`, STOP, entry, 'files: ^web/', 'files: ^web/nothing/'],
    [`${entry}, removed`, STOP, entry, WEB_HOOK(entry), ''],
    [`${entry}, widened`, SILENT, entry, 'files: ^web/', 'files: ^(web|app)/'],
  ]),
  (want, entry, old, fresh) =>
    answers(
      editCall('.pre-commit-config.yaml', old, fresh, TEMPLATE_HOOKS + WEB_HOOK(entry)),
      want,
    ),
);

const ANCHORED = `x-generated: &generated ^src/generated/\n${OWN_FILES}`;
const OTHER_HOOK =
  '      - id: other\n        entry: node scripts/other.mjs\n        language: system\n';

cases(
  'a commit hook shape the reader does not read, judged by line',
  [
    [
      'an exclude given through an alias, for an old hook',
      STOP,
      OWN_FILES,
      `${ANCHORED}        exclude: *generated\n`,
    ],
    [
      'files given through an alias, for a new hook',
      SILENT,
      OWN_FILES,
      `x-code: &code ^src/\n${OWN_FILES}${OTHER_HOOK}        files: *code\n`,
    ],
    [
      'a block scalar entry whose failure a shell lets pass, for an old hook',
      STOP,
      OWN_FILES,
      OWN_FILES.replace(
        'entry: node scripts/own.mjs',
        "entry: >-\n          bash -c 'node scripts/own.mjs || true'",
      ),
    ],
    [
      'a block scalar entry, for a new hook',
      SILENT,
      OWN_FILES,
      `${OWN_FILES}      - id: other\n        entry: >-\n          node scripts/other.mjs\n        language: system\n`,
    ],
    [
      'a flow map hook whose failure a shell lets pass',
      STOP,
      OWN_FILES,
      `${OWN_FILES}      - {id: other, entry: "bash -c 'node scripts/other.mjs || true'", language: system}\n`,
    ],
    [
      'a flow map hook',
      SILENT,
      OWN_FILES,
      `${OWN_FILES}      - {id: other, entry: node scripts/other.mjs, language: system}\n`,
    ],
    [
      'a second document with a top-level exclude',
      STOP,
      OWN_FILES,
      `${OWN_FILES}---\nexclude: ^src/generated/\n`,
    ],
    [
      'a second document with a new hook',
      SILENT,
      OWN_FILES,
      `${OWN_FILES}---\nrepos:\n  - repo: local\n    hooks:\n${OTHER_HOOK}`,
    ],
    [
      'a regex in verbose form, excluding for an old hook',
      STOP,
      OWN_FILES,
      `${OWN_FILES}        exclude: (?x)^src/generated/\n`,
    ],
    [
      'a regex in verbose form, for a new hook',
      SILENT,
      OWN_FILES,
      `${OWN_FILES}${OTHER_HOOK}        files: (?x)^src/\n`,
    ],
  ],
  (want, old, fresh) => answers(writeCall('.pre-commit-config.yaml', fresh, old), want),
);

const HOOKED_TARGET =
  'typecheck:\n\t$(BIN)/tsc --noEmit\n\nlint:\n\t$(BIN)/eslint --max-warnings 0 .\n\ngate: lint\n';

cases(
  'a Makefile target that only a commit hook runs',
  [
    ['a - before its recipe', STOP, '\t$(BIN)/tsc', '\t-$(BIN)/tsc'],
    [
      'a - before its recipe, with the reason above',
      REMIND,
      '\t$(BIN)/tsc',
      `\t# tsc: ${REASON}\n\t-$(BIN)/tsc`,
    ],
    ['a looser flag on its recipe', STOP, '--noEmit', '--noEmit --skipLibCheck'],
    ['its recipe replaced', STOP, '\t$(BIN)/tsc --noEmit', '\t@echo "tsc skipped"'],
    ['a flag that changes nothing on its recipe', SILENT, '--noEmit', '--noEmit --pretty'],
  ],
  (want, old, fresh) => answers(editCall('Makefile', old, fresh, HOOKED_TARGET), want),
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
    [
      'a path with a reason above that starts with eslint',
      REMIND,
      `# eslint reads the generated client, which Prettier would rewrite. ${TRIED}\nsrc/generated/\n`,
    ],
    ['a comment alone', REMIND, '# The files Prettier leaves as written.\n'],
  ],
  (want, content) => answers(writeCall('.prettierignore', content), want),
);

const GENERATED_IGNORED = `# The client is generated. ${TRIED}\nsrc/generated/\n`;
const FINGERPRINT = 'a1b2c3d4e5f6:src/config.ts:generic-api-key:12\n';

cases(
  'an ignore file, judged by line',
  [
    [
      'a path taken back',
      SILENT,
      '.prettierignore',
      GENERATED_IGNORED,
      `${GENERATED_IGNORED}!src/generated/index.ts\n`,
    ],
    [
      'a file whose name starts with !',
      STOP,
      '.prettierignore',
      GENERATED_IGNORED,
      `${GENERATED_IGNORED}\\!important.md\n`,
    ],
    ['a fingerprint', STOP, '.gitleaksignore', '', FINGERPRINT],
    [
      'a fingerprint of a file whose name starts with !',
      STOP,
      '.gitleaksignore',
      '',
      `!${FINGERPRINT}`,
    ],
    [
      'a fingerprint with the reason above',
      REMIND,
      '.gitleaksignore',
      '',
      `# The key is the vendor's public demo key. ${TRIED}\n${FINGERPRINT}`,
    ],
  ],
  (want, rel, old, fresh) => answers(writeCall(rel, fresh, old), want),
);

const MARKED_TOKEN = "export const token = 'abc123';";

cases(
  'a gitleaks:allow marker',
  [
    ['in a script', STOP, 'src/config.ts', `${MARKED_TOKEN} // gitleaks:allow\n`],
    [
      'in a script, with the reason after it',
      SILENT,
      'src/config.ts',
      `${MARKED_TOKEN} // gitleaks:allow ${REASON}\n`,
    ],
    [
      'in a script, with the reason above',
      REMIND,
      'src/config.ts',
      `// ${REASON}\n${MARKED_TOKEN} // gitleaks:allow\n`,
    ],
    ['in YAML', STOP, 'config/app.yaml', 'api_key: abc123 # gitleaks:allow\n'],
    [
      'in YAML, with the reason above',
      REMIND,
      'config/app.yaml',
      `# ${REASON}\napi_key: abc123 # gitleaks:allow\n`,
    ],
    ['in Markdown', STOP, 'docs/setup.md', 'Run it with the key abc123. <!-- gitleaks:allow -->\n'],
    [
      'in Markdown, with the reason after it',
      SILENT,
      'docs/setup.md',
      `Run it with the key abc123. <!-- gitleaks:allow ${REASON} -->\n`,
    ],
    [
      'in Markdown, with the reason above, where the check reads no comment',
      STOP,
      'docs/setup.md',
      `<!-- ${REASON} -->\nRun it with the key abc123. <!-- gitleaks:allow -->\n`,
    ],
  ],
  (want, rel, content) => answers(writeCall(rel, content), want),
);

const GITLEAKS = '.gitleaks.toml';
const GITLEAKS_CONFIG =
  "[extend]\nuseDefault = true\n\n[[rules]]\nid = \"vendor-key\"\nregex = '''vendor_[a-z0-9]{32}'''\n\n" +
  "[[allowlists]]\ndescription = \"Test fixtures\"\npaths = ['''^tests/fixtures/''']\n";
const FIXTURES = "paths = ['''^tests/fixtures/''']";
const VENDOR_RULE = "[[rules]]\nid = \"vendor-key\"\nregex = '''vendor_[a-z0-9]{32}'''\n";

cases(
  'a .gitleaks.toml edited',
  [
    ['a path an allowlist gains', STOP, FIXTURES, "paths = ['''^tests/fixtures/''', '''^docs/''']"],
    [
      'a path an allowlist gains, with the reason above',
      REMIND,
      FIXTURES,
      `# docs: ${REASON}\npaths = ['''^tests/fixtures/''', '''^docs/''']`,
    ],
    [
      'a path an allowlist gains, with a reason above that starts with global',
      REMIND,
      FIXTURES,
      `# global docs: ${REASON}\npaths = ['''^tests/fixtures/''', '''^docs/''']`,
    ],
    [
      'a path an allowlist gains, with the reason above the allowlist',
      REMIND,
      '[[allowlists]]\ndescription = "Test fixtures"',
      `# fixtures: ${REASON}\n[[allowlists]]\ndescription = "Test fixtures"\ncommits = ["a1b2c3d"]`,
    ],
    ['a stopword', STOP, FIXTURES, `${FIXTURES}\nstopwords = ["example"]`],
    ['a stopword written in camel case', STOP, FIXTURES, `${FIXTURES}\nstopWords = ["example"]`],
    ['a regex', STOP, FIXTURES, `${FIXTURES}\nregexes = ['''EXAMPLE''']`],
    [
      'an allowlist for one rule',
      STOP,
      VENDOR_RULE,
      `${VENDOR_RULE}[rules.allowlist]\npaths = ['''^vendor/''']\n`,
    ],
    [
      'the paths of an allowlist written over several lines',
      SILENT,
      FIXTURES,
      "paths = [\n  '''^tests/fixtures/''',\n]",
    ],
    [
      'a rule disabled',
      STOP,
      'useDefault = true',
      'useDefault = true\ndisabledRules = ["generic-api-key"]',
    ],
    [
      'a rule disabled, with the reason above',
      REMIND,
      'useDefault = true',
      `useDefault = true\n# generic-api-key: ${REASON}\ndisabledRules = ["generic-api-key"]`,
    ],
    ["gitleaks's own rules dropped", STOP, 'useDefault = true', 'useDefault = false'],
    ['a rule removed', STOP, VENDOR_RULE, ''],
    [
      'a rule added',
      SILENT,
      VENDOR_RULE,
      `${VENDOR_RULE}\n[[rules]]\nid = "other-key"\nregex = '''other_[a-z0-9]{32}'''\n`,
    ],
  ],
  (want, old, fresh) => answers(editCall(GITLEAKS, old, fresh, GITLEAKS_CONFIG), want),
);

const INLINE_ALLOWLIST =
  "[[rules]]\nid = \"other-key\"\nregex = '''other'''\nallowlist = { paths = ['''^vendor/'''] }\n";
const DESCRIBED_RULE =
  '[[rules]]\nid = "other-key"\ndescription = """\nOther keys.\n"""\nregex = \'\'\'other\'\'\'\n';
const UNREAD_CONFIG = `${GITLEAKS_CONFIG}\n${DESCRIBED_RULE}`;

cases(
  'a .gitleaks.toml written',
  [
    ['a first file that drops the default rules', STOP, '', VENDOR_RULE],
    [
      'a first file that drops the default rules, with the reason',
      REMIND,
      '',
      `# ${REASON}\n${VENDOR_RULE}`,
    ],
    [
      'a first file that extends the default rules',
      SILENT,
      '',
      `[extend]\nuseDefault = true\n\n${VENDOR_RULE}`,
    ],
    ['a first file with an allowlist', STOP, '', GITLEAKS_CONFIG],
    [
      'an allowlist written as an inline table, which the reader does not read',
      STOP,
      GITLEAKS_CONFIG,
      `${GITLEAKS_CONFIG}\n${INLINE_ALLOWLIST}`,
    ],
    [
      'an allowlist written as an inline table, with the reason above',
      REMIND,
      GITLEAKS_CONFIG,
      `${GITLEAKS_CONFIG}\n${INLINE_ALLOWLIST.replace('allowlist', `# ${REASON}\nallowlist`)}`,
    ],
    [
      'a rule described over several lines, which the reader does not read',
      SILENT,
      GITLEAKS_CONFIG,
      UNREAD_CONFIG,
    ],
    [
      "gitleaks's own rules dropped in a file the reader does not read",
      STOP,
      UNREAD_CONFIG,
      UNREAD_CONFIG.replace('useDefault = true\n', ''),
    ],
    [
      'a path an allowlist gains in a file the reader does not read',
      STOP,
      UNREAD_CONFIG,
      UNREAD_CONFIG.replace(FIXTURES, "paths = ['''^tests/fixtures/''', '''^docs/''']"),
    ],
    [
      'a path an allowlist gains in a file the reader does not read, with the reason above the allowlist',
      REMIND,
      UNREAD_CONFIG,
      UNREAD_CONFIG.replace(
        '[[allowlists]]',
        `# fixtures, docs: ${REASON}\n[[allowlists]]`,
      ).replace(FIXTURES, "paths = ['''^tests/fixtures/''', '''^docs/''']"),
    ],
  ],
  (want, old, fresh) => answers(writeCall(GITLEAKS, fresh, old), want),
);

const KNIP_SETTINGS = '{\n  "ignore": ["src/generated/**"]\n}\n';

cases(
  'a knip config written as JSON',
  [
    ['a new knip.json', STOP, 'knip.json', '', KNIP_SETTINGS],
    ['a new .knip.jsonc with a reason', STOP, '.knip.jsonc', '', `// ${REASON}\n${KNIP_SETTINGS}`],
    [
      'a knip.json there already',
      SILENT,
      'knip.json',
      KNIP_SETTINGS,
      KNIP_SETTINGS.replace('generated', 'client'),
    ],
  ],
  (want, rel, old, fresh) => answers(writeCall(rel, fresh, old), want),
);

cases(
  'what a gitleaks or knip stop says',
  [
    [
      'where the reason of gitleaks:allow goes',
      writeCall('src/config.ts', `${MARKED_TOKEN} // gitleaks:allow\n`),
      'the reason goes after it on that line',
    ],
    [
      'where the reason of a fingerprint goes',
      writeCall('.gitleaksignore', FINGERPRINT),
      'on the comment lines directly above',
    ],
    [
      'which allowlist gained a path',
      writeCall(
        GITLEAKS,
        GITLEAKS_CONFIG.replace('fixtures/', "fixtures/''', '''^docs/"),
        GITLEAKS_CONFIG,
      ),
      '`paths` of the allowlist for every rule',
    ],
    [
      'why a knip.json is never added',
      writeCall('knip.json', KNIP_SETTINGS),
      'replaces the seeded settings whole: never add one',
    ],
  ],
  (edit, sentence) => {
    const text = says(edit);
    assert.ok(text.includes(sentence), text);
  },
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
    [
      'where a reason in .jscpd.json goes',
      writeCall(JSCPD, JSCPD_CONFIG.replace(...SRC_IGNORED), JSCPD_CONFIG),
      'an item the edit adds to the "//" list',
    ],
  ],
  (edit, entry) => {
    const text = says(edit);
    assert.ok(text.includes(entry), text);
    assert.ok(text.includes(`may switch off a check in ${edit.rel}`), text);
  },
);
