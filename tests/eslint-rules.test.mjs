import { describe, it } from 'node:test';

import tsparser from '@typescript-eslint/parser';
import { RuleTester } from 'eslint';

import reactService from '../template/eslint-rules/react-service.js';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    parser: tsparser,
    parserOptions: { ecmaFeatures: { jsx: true }, sourceType: 'module' },
  },
});

const banned = (count) => Array.from({ length: count }, () => ({ messageId: 'banned' }));
const at = (filename, code) => ({ filename: `/repo/${filename}`, code });
const PARENT = 'src/features/example/Parent.tsx';

tester.run('no-literal-string', reactService.rules['no-literal-string'], {
  valid: [
    { code: `<button aria-label={msg.save}>{msg.save}</button>` },
    { code: `<span>· 12%</span>` },
    { code: `<img alt='Acme' />`, options: [{ properNouns: ['Acme'] }] },
    { code: `<h1> Acme </h1>`, options: [{ properNouns: ['Acme'] }] },
    { code: `<div data-label='Internal selector' />` },
  ],
  invalid: [
    { code: `<button>Save changes</button>`, errors: [{ messageId: 'literal' }] },
    { code: `<button aria-label='Close panel' />`, errors: [{ messageId: 'literal' }] },
    { code: `<input placeholder='Search orders' />`, errors: [{ messageId: 'literal' }] },
    { code: `<img alt='Acme' />`, errors: [{ messageId: 'literal' }] },
    {
      code: `<img alt='Acme orders' />`,
      options: [{ properNouns: ['Acme'] }],
      errors: [{ messageId: 'literal' }],
    },
  ],
});

tester.run('mobile-import-discipline', reactService.rules['mobile-import-discipline'], {
  valid: [
    at(
      'src/features/example/ParentMobile.tsx',
      `import { ChildMobile } from '@features/example/ChildMobile';`,
    ),
    at(
      PARENT,
      `
        import { useIsMobile } from '@shared/hooks/useIsMobile';
        import { ChildMobile } from '@features/example/ChildMobile';
        export const child = useIsMobile() ? ChildMobile : null;
      `,
    ),
    at(
      PARENT,
      `
        import { useIsBelowLg as useCompactLayout } from '@shared/hooks/useIsMobile';
        import { ChildMobile } from '@features/example/ChildMobile';
        export const child = useCompactLayout() ? ChildMobile : null;
      `,
    ),
    at(
      PARENT,
      `
        import { useIsMobile } from '@features/example/useIsMobile';
        import { ChildMobile } from '@features/example/ChildMobile';
        export const child = useIsMobile() ? ChildMobile : null;
      `,
    ),
    at(PARENT, `import type { MobileProps } from '@features/example/ChildMobile';`),
    at(PARENT, `import { type MobileProps } from '@features/example/ChildMobile';`),
    at(PARENT, `const child = import('@features/example/ChildMobile');`),
  ],
  invalid: [
    {
      ...at(PARENT, `import { ChildMobile } from '@features/example/ChildMobile';`),
      errors: [{ messageId: 'mobileImport' }],
    },
    {
      ...at(
        PARENT,
        `
          import { ChildMobile } from '@features/example/ChildMobile';
          const note = 'useIsMobile(';
          export { ChildMobile, note };
        `,
      ),
      errors: [{ messageId: 'mobileImport' }],
    },
    {
      ...at(
        PARENT,
        `
          import { useIsMobile } from '@shared/hooks/useIsMobile';
          import { ChildMobile } from '@features/example/ChildMobile';
          export { ChildMobile, useIsMobile };
        `,
      ),
      errors: [{ messageId: 'mobileImport' }],
    },
    {
      ...at(
        PARENT,
        `
          import { ChildMobile } from '@features/example/ChildMobile';
          function useIsMobile() { return true; }
          export const child = useIsMobile() ? ChildMobile : null;
        `,
      ),
      errors: [{ messageId: 'mobileImport' }],
    },
  ],
});

tester.run('feature-boundaries', reactService.rules['feature-boundaries'], {
  valid: [
    at('src/features/a/X.tsx', `import { Y } from '@features/a/Y';`),
    at('src/features/a/X.tsx', `import { Button } from '@shared/components/Button';`),
    at('src/shared/components/X.tsx', `import { cn } from '@shared/utils/cn';`),
    at('src/app/App.tsx', `import { routes } from '@app/routes';`),
    at('src/app/routes.tsx', `import { Page } from '@features/a/Page';`),
    at('src/main.tsx', `import App from '@app/App';`),
    at('tests/utils.tsx', `import { routes } from '@app/routes';`),
    at('src/shared/x.ts', `import type { T } from '@features/a/types';`),
    at('src/features/a/X.tsx', `import type { T } from '@app/routes';`),
    at('src/features/a/X.tsx', `export type { T } from '@features/b/types';`),
  ],
  invalid: [
    {
      ...at('src/shared/x.ts', `import { Y } from '@features/a/Y';`),
      errors: [{ messageId: 'sharedToFeature' }],
    },
    {
      ...at('src/shared/x.ts', `import { queryClient } from '@app/api/queryClient';`),
      errors: [{ messageId: 'appImport' }],
    },
    {
      ...at('src/features/a/X.tsx', `import { Y } from '@features/b/Y';`),
      errors: [{ messageId: 'crossFeature' }],
    },
    {
      ...at('src/features/a/X.tsx', `import { type T } from '@features/b/types';`),
      errors: [{ messageId: 'crossFeature' }],
    },
    {
      ...at('src/features/a/X.tsx', `import { routes } from '@app/routes';`),
      errors: [{ messageId: 'appImport' }],
    },
    {
      ...at('src/features/a/X.tsx', `const routes = import('@app/routes');`),
      errors: [{ messageId: 'appImport' }],
    },
    {
      ...at('src/features/a/X.tsx', `export { Y } from '@features/b/Y';`),
      errors: [{ messageId: 'crossFeature' }],
    },
    {
      ...at('src/features/a/X.tsx', `export * from '@app/routes';`),
      errors: [{ messageId: 'appImport' }],
    },
  ],
});

const nodeModule = (source) => [{ messageId: 'nodeModule', data: { source } }];

tester.run('no-nodejs-modules', reactService.rules['no-nodejs-modules'], {
  valid: [
    { code: `import type { IncomingMessage } from 'node:http';` },
    { code: `import { type Stats } from 'node:fs';` },
    { code: `export { type Stats } from 'node:fs';` },
    { code: `import { Buffer } from 'buffer/';` },
    { code: `import { useState } from 'react';` },
  ],
  invalid: [
    { code: `import { Buffer } from 'node:buffer';`, errors: nodeModule('node:buffer') },
    { code: `import path from 'path';`, errors: nodeModule('path') },
    { code: `import { readFile } from 'fs/promises';`, errors: nodeModule('fs/promises') },
    { code: `import 'node:fs';`, errors: nodeModule('node:fs') },
    { code: `import { type Stats, statSync } from 'node:fs';`, errors: nodeModule('node:fs') },
    { code: `export { Buffer } from 'node:buffer';`, errors: nodeModule('node:buffer') },
    { code: `export * from 'node:path';`, errors: nodeModule('node:path') },
    { code: `const crypto = import('node:crypto');`, errors: nodeModule('node:crypto') },
    { code: 'const crypto = import(`node:crypto`);', errors: nodeModule('node:crypto') },
  ],
});

tester.run('comment-discipline', reactService.rules['comment-discipline'], {
  valid: [
    { code: `/** The total, in cents, with the fee. */\nexport const total = (a: number) => a;` },
    { code: `// @param is a JSDoc tag\nexport const tag = '@param';` },
    { code: `/* @param in a plain block comment */\nexport const total = 1;` },
  ],
  invalid: [
    {
      code: `/**\n * The total.\n * @param amount the amount\n * @returns the total\n */\nexport const total = (amount: number) => amount;`,
      errors: [{ messageId: 'jsdocTag' }, { messageId: 'jsdocTag' }],
    },
    {
      code: `/** @return the total */\nexport const total = () => 1;`,
      errors: [{ messageId: 'jsdocTag' }],
    },
  ],
});

tester.run('design-tokens', reactService.rules['design-tokens'], {
  valid: [
    { code: `<div className='text-heading-lg text-ink rounded-base bg-surface-raised' />` },
    { code: `<div className='rounded-full bg-accent text-accent-deep' />` },
    { code: `<div className='rounded-none rounded-r-none rounded-t-base' />` },
    { code: `<span className='text-slate bg-stone text-body-xs' />` },
    { code: `<div className='max-h-[400px] h-[45dvh] grid-cols-[1fr_2fr]' />` },
    { code: `cn('text-label', active ? 'text-primary' : 'text-slate')` },
    { code: `<div className='sm:rounded-base hover:bg-primary-light' />` },
  ],
  invalid: [
    { code: `<div className='text-sm' />`, errors: banned(1) },
    { code: `<div className='font-bold' />`, errors: banned(1) },
    { code: `<div className='rounded-lg' />`, errors: banned(1) },
    { code: `<div className='rounded' />`, errors: banned(1) },
    { code: `<div className='rounded-t-lg' />`, errors: banned(1) },
    { code: `<div className='rounded-[7px]' />`, errors: banned(1) },
    { code: `<div className='rounded-t-full' />`, errors: banned(1) },
    { code: `<div className='text-blue-500' />`, errors: banned(1) },
    { code: `<div className='bg-white/30' />`, errors: banned(1) },
    { code: `<div className='border-white/10' />`, errors: banned(1) },
    { code: `<div className='bg-black' />`, errors: banned(1) },
    { code: `<div className='bg-[#fff]' />`, errors: banned(1) },
    { code: `<div className='text-[inherit]' />`, errors: banned(1) },
    { code: `<div className='hover:bg-white/20' />`, errors: banned(1) },
    { code: `cn('flex', isActive ? 'bg-white/20' : 'bg-canvas')`, errors: banned(1) },
    { code: `<div className={isOn ? 'text-sm' : 'text-body'} />`, errors: banned(1) },
    { code: '<div className={`card ${isOn ? "font-bold" : ""}`} />', errors: banned(1) },
  ],
});

tester.run('no-barrel-files', reactService.rules['no-barrel-files'], {
  valid: [
    at('src/shared/config/index.ts', `export const config = { API_URL: 'x' };`),
    at('src/features/x/index.ts', `export const a = 1;\nexport { b } from './b';`),
    at('src/features/x/exports.ts', `export * from './a';`),
    at('tools/index.ts', `export * from './a';`),
  ],
  invalid: [
    {
      ...at('src/features/x/index.ts', `export * from './a';\nexport * from './b';`),
      errors: [{ messageId: 'barrel' }],
    },
    {
      ...at('src/shared/components/index.tsx', `export { a } from './a';`),
      errors: [{ messageId: 'barrel' }],
    },
  ],
});
