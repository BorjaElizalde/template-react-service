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
    ['skipLibCheck on', STOP, '"strict": true', '"strict": true,\n    "skipLibCheck": true'],
    [
      'allowUnreachableCode on',
      STOP,
      '"strict": true',
      '"strict": true,\n    "allowUnreachableCode": true',
    ],
    ['strict removed', STOP, '    "strict": true\n', ''],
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
      editCall('tsconfig.json', '    "strict": true\n', '', TSCONFIG),
      '- removed `"strict": true`',
    ],
  ],
  (edit, entry) => {
    const text = says(edit);
    assert.ok(text.includes(entry), text);
    assert.ok(text.includes(`may switch off a check in ${edit.rel}`), text);
  },
);
