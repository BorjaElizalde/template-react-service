// The hook reads TypeScript's directives from fields of its parse that its typings do not name.
// Each row takes one field off the parsed file, as a TypeScript release that drops it would, and
// the skip still stops. node --test runs this file in a process of its own.
import { createRequire } from 'node:module';

import { MODULE, STOP, answers, cases, writeCall } from './guard.mjs';

const WRONG = "export const count: number = 'three';";
const require = createRequire(import.meta.url);
const typescript = require('typescript');
let dropped = null;

// typescript's exports are getters, so the stand-in inherits them and sets its own parse.
require.cache[require.resolve('typescript')].exports = Object.create(typescript, {
  createSourceFile: {
    value(...args) {
      const file = typescript.createSourceFile(...args);
      if (dropped !== null) delete file[dropped];
      return file;
    },
  },
});

cases(
  'a TypeScript release without a field the hook reads',
  [
    ['commentDirectives, and a bare @ts-ignore', 'commentDirectives', `// @ts-ignore\n${WRONG}`],
    [
      'commentDirectives, and a bare @ts-expect-error',
      'commentDirectives',
      `// @ts-expect-error\n${WRONG}`,
    ],
    [
      'commentDirectives, and @ts-ignore on the first line of a block comment',
      'commentDirectives',
      `/* @ts-ignore\n   typed later */\n${WRONG}`,
    ],
    ['checkJsDirective, and a bare @ts-nocheck', 'checkJsDirective', `// @ts-nocheck\n${WRONG}`],
    [
      'checkJsDirective, and @ts-nocheck below code',
      'checkJsDirective',
      `${WRONG}\n// @ts-nocheck`,
    ],
  ],
  (field, content) => {
    dropped = field;
    try {
      answers(writeCall(MODULE, `${content}\n`), STOP);
    } finally {
      dropped = null;
    }
  },
);
