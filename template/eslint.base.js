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

const LOCALE = '/^[a-z]{2}(-[A-Z]{2})?$/';
const TO_LOCALE_STRING = '/^toLocale(Date|Time)?String$/';

export const restrictedSyntax = [
  {
    selector: `CallExpression[callee.property.name=${TO_LOCALE_STRING}] Literal[value=${LOCALE}]`,
    message:
      "Hardcoded locale in a toLocale* call. Pass the user's locale to the shared formatters in @shared/utils/formatters.",
  },
  {
    selector: `NewExpression[callee.object.name='Intl'] Literal[value=${LOCALE}]`,
    message:
      'Hardcoded locale in an Intl constructor. Only the shared formatters in @shared/utils/formatters call Intl, and they take the locale as an argument.',
  },
  {
    selector: `CallExpression[callee.object.name='Intl'] Literal[value=${LOCALE}]`,
    message:
      'Hardcoded locale in an Intl call. Only the shared formatters in @shared/utils/formatters call Intl, and they take the locale as an argument.',
  },
  {
    selector: `CallExpression[callee.property.name=${TO_LOCALE_STRING}][arguments.length=0]`,
    message:
      "A toLocale* call with no locale takes the browser's, not the user's. Pass the user's locale to the shared formatters in @shared/utils/formatters.",
  },
  {
    selector: "TSTypeReference[typeName.left.name='React'][typeName.right.name='FC']",
    message:
      'Type components as function declarations with typed props, not React.FC (the TypeScript conventions in .claude/rules/).',
  },
  {
    selector: 'JSXOpeningElement[name.name=/^h[1-3]$/]',
    message: 'Use <Heading level={1|2|3}> from @shared/components/Heading, not a raw h1/h2/h3.',
  },
  {
    selector: "Property[key.name='cacheTime']",
    message: 'TanStack Query v5 renamed cacheTime to gcTime.',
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
  paths: [
    {
      name: 'react',
      importNames: ['FC'],
      message:
        'Type components as function declarations with typed props, not FC (the TypeScript conventions in .claude/rules/).',
    },
  ],
  patterns: [
    {
      group: ['../*', './*'],
      message:
        'Relative imports are not allowed. Use absolute imports with the @app/, @shared/ or @features/ aliases.',
    },
  ],
};

export default [
  {
    ignores: [
      'dist',
      'coverage',
      // End-to-end specs drive the app from outside: the rules for src/ do not apply to them.
      'e2e',
      // The harness and the gate's own tooling: Node scripts that never ship, outside the TS project.
      '.claude',
      'eslint-rules',
      'scripts',
      'eslint.base.js',
      'knip.base.js',
      'knip.js',
      '*.config.js',
      '*.config.ts',
      '**/*.d.ts',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx,ts,tsx,mjs,cjs}'],
    languageOptions: {
      ecmaVersion: 'latest',
      globals: globals.browser,
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
        project: './tsconfig.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    settings: eslintReact.configs['recommended-type-checked'].settings,
    plugins: {
      '@eslint-react': eslintReact,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
      '@typescript-eslint': tseslint,
      'react-service': reactService,
    },
    rules: {
      ...eslintReact.configs['recommended-type-checked'].rules,
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],

      // Both plugins implement these checks. react-hooks owns them, so each violation has one
      // report and one rule id.
      '@eslint-react/exhaustive-deps': 'off',
      '@eslint-react/rules-of-hooks': 'off',
      '@eslint-react/set-state-in-render': 'off',
      '@eslint-react/set-state-in-effect': 'off',
      '@eslint-react/error-boundaries': 'off',
      '@eslint-react/unsupported-syntax': 'off',
      '@eslint-react/use-memo': 'off',
      '@eslint-react/purity': 'off',
      '@eslint-react/static-components': 'off',
      '@eslint-react/no-nested-component-definitions': 'off',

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
