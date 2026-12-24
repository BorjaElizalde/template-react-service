// From the react-service template: change the template, not this copy.
// The ESLint settings every React service shares. make gate reads them through the project's
// eslint.config.js, which spreads this list and adds its own entries after it. An entry there that
// sets a rule replaces the rule's options here whole, so the three option lists a project may add
// to are exported by name.
import js from '@eslint/js';
import eslintReact from '@eslint-react/eslint-plugin';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';

import reactService from './eslint-rules/react-service.js';

const TYPESCRIPT = '**/*.{ts,tsx,mts,cts}';
const JAVASCRIPT = '**/*.{js,jsx,mjs,cjs}';
// The app's code and its tests. Every other script is a config file or a Node script, which the
// app's rules do not fit.
const APP = '{src,tests}/**';

const LOCALE = '/^[a-z]{2}(-[A-Z]{2})?$/';
const WRITTEN_LOCALE = `:matches(Literal[value=${LOCALE}], TemplateElement[value.cooked=${LOCALE}])`;
// A call takes its locales as its first argument: a locale written there, or inside it, as in a
// list or a fallback, is hardcoded. An option after it may hold the same letters.
const LOCALES = `> :first-child:matches(${WRITTEN_LOCALE}, :has(${WRITTEN_LOCALE}))`;
const TO_LOCALE_STRING = 'CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/]';
const INTL_CALL =
  ":matches(NewExpression, CallExpression):matches([callee.object.name='Intl'], [callee.object.object.name='Intl'])";
const COMPONENT_TYPE = '/^(FC|FunctionComponent)$/';
const NOT_A_COMPONENT_TYPE =
  'Type a component as a function declaration with typed props, not as FC or FunctionComponent (the TypeScript conventions in .claude/rules/).';
const NOT_RELATIVE =
  'Relative imports are not allowed. Use absolute imports with the @app/, @shared/ or @features/ aliases.';

const NOT_IN_A_BROWSER =
  'Only Node has this global, and src/ runs in a browser. Use a web API, such as btoa or TextEncoder for Buffer. For process.env.NODE_ENV, use import.meta.env.PROD or import.meta.env.DEV. For another variable of process.env, use import.meta.env, where Vite gives the app only those whose name starts with VITE_.';
const NODE_GLOBALS = Object.keys(globals.node)
  .filter((name) => !(name in globals.browser))
  .map((name) => ({ name, message: NOT_IN_A_BROWSER }));

export const restrictedSyntax = [
  {
    selector: `${TO_LOCALE_STRING} ${LOCALES}`,
    message:
      "Hardcoded locale in a toLocale* call. Pass the user's locale to the shared formatters in @shared/utils/formatters.",
  },
  {
    selector: `${INTL_CALL} ${LOCALES}`,
    message:
      "Hardcoded locale in an Intl call. Format through the shared formatters in @shared/utils/formatters, and pass them the user's locale.",
  },
  {
    selector: `${TO_LOCALE_STRING}[arguments.length=0]`,
    message:
      "A toLocale* call with no locale takes the browser's, not the user's. Pass the user's locale to the shared formatters in @shared/utils/formatters.",
  },
  // A ban of the import by no-restricted-imports would also report `import * as React`.
  {
    selector: `ImportDeclaration[source.value='react'] > ImportSpecifier[imported.name=${COMPONENT_TYPE}]`,
    message: NOT_A_COMPONENT_TYPE,
  },
  {
    selector: `TSTypeReference[typeName.left.name='React'][typeName.right.name=${COMPONENT_TYPE}]`,
    message: NOT_A_COMPONENT_TYPE,
  },
  {
    selector: 'JSXOpeningElement[name.name=/^h[1-3]$/]',
    message: 'Use <Heading level={1|2|3}> from @shared/components/Heading, not a raw h1/h2/h3.',
  },
  {
    selector: "Property:matches([key.name='cacheTime'], [key.value='cacheTime'])",
    message: 'Use gcTime: TanStack Query v5 renamed cacheTime to gcTime.',
  },
  // no-restricted-imports reads only a static import.
  {
    selector: 'ImportExpression[source.value=/^\\.{1,2}(\\/|$)/]',
    message: NOT_RELATIVE,
  },
];

export const restrictedProperties = [
  {
    object: 'Sentry',
    property: 'captureException',
    message:
      'Report through logger.error(): the logger forwards to Sentry, and owns fingerprinting and the dev and production behavior.',
  },
];

export const restrictedImports = {
  paths: [],
  patterns: [{ group: ['.', '..', './*', '../*'], message: NOT_RELATIVE }],
};

export default [
  {
    ignores: [
      'dist',
      'coverage',
      // The harness and the template's own files: the template's tests check them, and an update
      // overwrites a project's change.
      '.claude',
      'eslint-rules',
      'scripts/placement-audit.mjs',
      'scripts/held-files.mjs',
      'eslint.base.js',
      'knip.base.js',
      'vitest.base.ts',
    ],
  },
  js.configs.recommended,
  // Every plugin is here for every script, so that a project's entry with no files can use it.
  {
    files: [TYPESCRIPT, JAVASCRIPT],
    languageOptions: {
      parser: tsparser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: {
      '@eslint-react': eslintReact,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
      '@typescript-eslint': tseslint,
      'react-service': reactService,
    },
    rules: {
      // The TypeScript rule reads type-only uses, which the core rule reports as unused.
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { varsIgnorePattern: '^_', argsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'separate-type-imports' },
      ],
    },
  },
  // tsc reports an undefined or a redeclared name, and reads the names a .d.ts declares, which
  // ESLint, reading one file at a time, cannot.
  {
    files: [TYPESCRIPT],
    rules: {
      'no-undef': 'off',
      'no-redeclare': 'off',
    },
  },
  // With @types/node installed, tsc accepts Node's globals in src/: vitest.config.ts loads them.
  {
    files: [`src/${TYPESCRIPT}`],
    rules: {
      'no-restricted-globals': ['error', { globals: NODE_GLOBALS, checkGlobalObject: true }],
    },
  },
  // tsc accepts these imports with @types/node installed, and reads no JavaScript file.
  {
    files: ['src/**'],
    rules: {
      'react-service/no-nodejs-modules': 'error',
    },
  },
  {
    files: [TYPESCRIPT, JAVASCRIPT],
    ignores: [APP],
    languageOptions: { globals: globals.node },
  },
  {
    files: [APP],
    languageOptions: {
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    settings: eslintReact.configs['recommended-type-checked'].settings,
    rules: {
      ...eslintReact.configs['recommended-type-checked'].rules,
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],

      // Both plugins implement these checks. react-hooks owns them, so each violation has one
      // report and one rule id. @eslint-react/no-nested-component-definitions and
      // react-hooks/static-components both stay on, since each reports a nested component that
      // the other misses: one passed as a prop, and one that a call returns. A component defined
      // in a component and rendered there gets a report from each.
      '@eslint-react/exhaustive-deps': 'off',
      '@eslint-react/rules-of-hooks': 'off',
      '@eslint-react/set-state-in-render': 'off',
      '@eslint-react/set-state-in-effect': 'off',
      '@eslint-react/error-boundaries': 'off',
      '@eslint-react/unsupported-syntax': 'off',
      '@eslint-react/use-memo': 'off',
      '@eslint-react/purity': 'off',
      '@eslint-react/static-components': 'off',
      // react-hooks ships this rule only in its experimental recommended-latest preset. It reports
      // a useMemo callback that returns nothing and a result left unused, as
      // @eslint-react/use-memo does, whereas that rule misses a callback passed by name, which
      // react-hooks/use-memo reports.
      'react-hooks/void-use-memo': 'error',

      '@typescript-eslint/prefer-nullish-coalescing': 'error',
      '@typescript-eslint/prefer-optional-chain': 'error',

      'no-console': 'error',
      'no-restricted-syntax': ['error', ...restrictedSyntax],
      'no-restricted-properties': ['error', ...restrictedProperties],
      'no-restricted-imports': ['error', restrictedImports],

      'react-service/feature-boundaries': 'error',
      'react-service/mobile-import-discipline': 'error',
      'react-service/comment-discipline': 'error',
      'react-service/design-tokens': 'error',
      'react-service/no-barrel-files': 'error',
    },
  },
  // No tsconfig holds a JavaScript file, so the rules that read types have none to read.
  { ...tseslint.configs['flat/disable-type-checked'], files: [JAVASCRIPT] },
  // Its rules alone: in some versions it holds a second plugin object, which ESLint refuses.
  { files: [JAVASCRIPT], rules: eslintReact.configs['disable-type-checked'].rules },
  // The logger is the one file that calls console and Sentry.captureException.
  {
    files: ['src/shared/utils/logger.ts'],
    rules: {
      'no-console': 'off',
      'no-restricted-properties': 'off',
    },
  },
  // The route config exports route objects beside components.
  {
    files: ['src/app/routes.tsx'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  // The test setup logs what it starts and stops.
  {
    files: ['tests/globalSetup.ts', 'tests/setup.ts'],
    rules: {
      'no-console': 'off',
    },
  },
  // Test utilities export what is not a component, and a test may render a *Mobile arrangement.
  {
    files: ['tests/**/*.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
      'react-service/mobile-import-discipline': 'off',
    },
  },
];
