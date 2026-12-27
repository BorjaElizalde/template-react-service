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

const BANNED = [{ messageId: 'banned' }];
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
    at(PARENT, `import type { MobileProps } from '@features/example/ChildMobile';`),
    at(PARENT, `import { type MobileProps } from '@features/example/ChildMobile';`),
  ],
  invalid: [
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
    at('src/app/App.tsx', `import { routes } from '@app/routes';`),
    at('src/shared/x.ts', `import type { T } from '@features/a/types';`),
    at('src/features/a/X.tsx', `export type { T } from '@features/b/types';`),
  ],
  invalid: [
    {
      ...at('src/shared/x.ts', `import { Y } from '@features/a/Y';`),
      errors: [{ messageId: 'sharedToFeature' }],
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

tester.run('comment-discipline', reactService.rules['comment-discipline'], {
  valid: [{ code: `/* @param in a plain block comment */\nexport const total = 1;` }],
  invalid: [
    {
      code: `/**\n * The total.\n * @param amount the amount\n * @returns the total\n */\nexport const total = (amount: number) => amount;`,
      errors: [{ messageId: 'jsdocTag' }, { messageId: 'jsdocTag' }],
    },
  ],
});

tester.run('design-tokens', reactService.rules['design-tokens'], {
  valid: [
    { code: `<div className='text-heading-lg text-ink rounded-base bg-surface-raised' />` },
    { code: `<div className='rounded-none rounded-r-none rounded-t-base' />` },
  ],
  invalid: [
    { code: `<div className='rounded-lg' />`, errors: BANNED },
    { code: `<div className='text-sm' />`, errors: BANNED },
    { code: `<div className='text-blue-500' />`, errors: BANNED },
    { code: `<div className='bg-[#fff]' />`, errors: BANNED },
    { code: `<div className='hover:bg-white/20' />`, errors: BANNED },
    { code: `cn('flex', isActive ? 'bg-white/20' : 'bg-canvas')`, errors: BANNED },
    { code: '<div className={`card ${isOn ? "font-bold" : ""}`} />', errors: BANNED },
  ],
});

tester.run('no-barrel-files', reactService.rules['no-barrel-files'], {
  valid: [
    at('src/shared/config/index.ts', `export const config = { API_URL: 'x' };`),
    at('src/features/x/index.ts', `export const a = 1;\nexport { b } from './b';`),
    at('src/features/x/exports.ts', `export * from './a';`),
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
