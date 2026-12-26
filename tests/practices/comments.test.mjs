import assert from 'node:assert/strict';

import {
  APP,
  MODULE,
  REMIND,
  SILENT,
  STOP,
  TEST_FILE,
  TRIED,
  answers,
  cases,
  editCall,
  says,
} from './guard.mjs';

const RATE = 'const rate = 60;';
const CONFIG = 'vite.config.ts';
const COMPONENT = 'export function Orders() {\n  return <main />;\n}\n';

cases(
  'a new comment in a script stops',
  [
    ['a one-line comment', RATE, `// The provider pads amounts.\n${RATE}`],
    [
      'a two-line comment',
      RATE,
      `// First line of a story.\n// Second line of the story.\n${RATE}`,
    ],
    ['a block comment', RATE, `/* The provider pads amounts. */\n${RATE}`],
    ['a doc comment', RATE, `/**\n * The provider pads amounts.\n */\n${RATE}`],
    [
      'a comment that grows an old one',
      `// Old line.\n${RATE}`,
      `// Old line.\n// New second line.\n${RATE}`,
    ],
    ['an old comment reworded', `// Old line.\n${RATE}`, `// Old line, reworded.\n${RATE}`],
    ['a comment at the end of new code', RATE, `${RATE}\nconst pad = 2; // the provider pads`],
    ['a comment added to old code', RATE, `${RATE} // one hour`],
    ['a comment that starts with a number', RATE, `${RATE} // 1 hour`],
    ['a comment that starts with a backtick', RATE, `// \`rate\` is in minutes.\n${RATE}`],
    ['a comment that starts with !', RATE, `// !rate means free.\n${RATE}`],
    ['a divider', RATE, `// --------\n${RATE}`],
    ['a tag that hides an unused export from knip', RATE, `/** @public */\n${RATE}`],
    ['a comment in an empty catch', 'load();', 'try {\n  load();\n} catch {\n  // No network.\n}'],
    [
      'a reason in the form of a skipped check, with no skipped check',
      RATE,
      `// The provider pads amounts. ${TRIED}\n${RATE}`,
    ],
    [
      'a comment above a directive that has its own reason',
      RATE,
      `// The provider pads amounts.\n// @ts-expect-error The stub lacks it. ${TRIED}\n${RATE}`,
    ],
    [
      'a comment above a directive that skips no check',
      RATE,
      `// The provider pads amounts.\n/* global process */\n${RATE}`,
    ],
    [
      'a second comment on the line of a directive',
      RATE,
      `/* The provider pads amounts. */ ${RATE} // eslint-disable-line no-magic-numbers -- The rate is fixed. ${TRIED}`,
    ],
    [
      'a reason apart from its skipped check',
      RATE,
      `// The matrix reads as rows. ${TRIED}\n\n// The matrix reads as rows. ${TRIED}\n// prettier-ignore\n${RATE}`,
    ],
  ],
  (old, fresh) => answers(editCall(MODULE, old, fresh), STOP),
);

cases(
  'a new comment stops in any script but a config file',
  [
    ['in a test', TEST_FILE, '// The fixture holds two orders.\nconst orders = [];'],
    ['in JSX', APP, 'export function Orders() {\n  return <main>{/* The list. */}</main>;\n}\n'],
    ['in a Node script', 'scripts/seed.mjs', '// The demo orders.\nseed();\n'],
  ],
  (rel, content) => answers(editCall(rel, '', content), STOP),
);

cases(
  'the stop names each comment',
  [
    [
      'two comments',
      `// The provider pads amounts.\n${RATE} // 1 hour`,
      '- `The provider pads amounts.`\n- `1 hour`',
    ],
  ],
  (content, words) => {
    const text = says(editCall(MODULE, RATE, content));
    assert.ok(text.includes(words), text);
  },
);

cases(
  'a new prose comment in a config file reminds',
  [
    ['in a Vite config', CONFIG, '// The preview port.\nexport default {};\n'],
    ['in knip.js', 'knip.js', 'export default {}; // the generated client\n'],
    [
      'in tsconfig.json',
      'tsconfig.json',
      '{\n  // The alias of the client.\n  "extends": "./tsconfig.base.json"\n}\n',
    ],
    ['in a Makefile', 'Makefile', '# The dev server.\ndev:\n\tvite\n'],
    ['in a make fragment', 'deploy.mk', '# The bucket.\nBUCKET := web\n'],
    ['in YAML', 'config/app.yaml', 'name: web # the public name\n'],
    [
      'in YAML, starting with a word ESLint reads in a script',
      'config/app.yaml',
      '# eslint never reads this file.\nname: web\n',
    ],
    ['in .prettierignore, above a reasoned path', '.prettierignore', '# The generated client.\n'],
    ['in .gitleaksignore', '.gitleaksignore', '# The public demo key.\n'],
    ['in .gitleaks.toml', '.gitleaks.toml', '# The test keys.\n[extend]\n'],
  ],
  (rel, content) => answers(editCall(rel, '', content), REMIND),
);

cases(
  'an old comment the edit moves or keeps is silent',
  [
    [
      'an old two-line comment dedented',
      `if (ready) {\n  // First line.\n  // Second line.\n  start();\n}`,
      '// First line.\n// Second line.\nstart();',
    ],
    [
      'an old comment moved to the end of a line',
      `// the provider pads amounts\n${RATE}`,
      `${RATE} // the provider pads amounts`,
    ],
    [
      'code changed beside an old comment',
      `${RATE} // the provider pads amounts`,
      'const rate = 90; // the provider pads amounts',
    ],
  ],
  (old, fresh) => answers(editCall(MODULE, old, fresh), SILENT),
);

cases(
  'what is no prose comment is silent',
  [
    ['a shebang', MODULE, '#!/usr/bin/env node\nstart();'],
    ['a reference directive', MODULE, '/// <reference types="vite/client" />\nstart();'],
    ['a pure annotation', MODULE, 'const app = /* @__PURE__ */ create();'],
    ['a comment a bundler keeps', MODULE, '/*! Licensed under MIT. */\nstart();'],
    ['a vite-ignore hint', MODULE, 'const page = import(/* @vite-ignore */ name);'],
    ['a gitleaks marker', MODULE, "const token = 'abc123'; // gitleaks:allow"],
    [
      'the reason above a gitleaks marker',
      MODULE,
      `// The sandbox key is public. ${TRIED}\nconst token = 'abc123'; // gitleaks:allow`,
    ],
    [
      'the reason above a directive in a config file',
      CONFIG,
      `// The plugin has no types. ${TRIED}\n// @ts-expect-error\nplugin();`,
    ],
    ['a gitleaks marker in YAML', 'config/app.yaml', 'api_key: abc123 # gitleaks:allow\n'],
    ['a Vitest environment', TEST_FILE, '// @vitest-environment node\nstart();'],
    ['a // inside a string', MODULE, "const url = 'https://x.test/a'; const b = '// no';"],
    ['a // inside a template string', MODULE, 'const text = `\n// Steps\n`;'],
    ['a // inside a regular expression', MODULE, 'const slashes = /\\/\\/ twice/;'],
    ['a // in JSX text', APP, 'export function Orders() {\n  return <p>// not a comment</p>;\n}\n'],
    ['a # glued to a YAML value', 'config/app.yaml', 'url: https://x.test/#anchor\n'],
    ['a # inside a quoted YAML value', 'config/app.yaml', 'title: "Orders # 1"\n'],
    ['a file of a type no check reads', 'docs/orders.md', '# Orders\n\n// not code\n'],
    ['a script that does not parse', MODULE, '// The provider pads amounts.\nconst rate = (;\n'],
  ],
  (rel, content) => answers(editCall(rel, '', content), SILENT),
);

cases(
  'a comment that reads like history',
  [
    ['no longer', 'The client no longer retries.', 'no longer'],
    ['used to', 'The client used to retry.', 'used to'],
    ['since a version', 'Needed since 4.2 of the client.', 'since 4.2'],
    ['removed in a version', 'The option was removed in v5.0.', 'removed in v5.0'],
  ],
  (comment, words) => {
    const text = says(editCall(CONFIG, RATE, `// ${comment}\n${RATE}`));
    assert.ok(text.includes(`It reads like history (\`${words}\`)`), text);
  },
);

cases(
  'what a remind says',
  [
    ['one comment', `// The provider pads amounts.\n${RATE}`, '`The provider pads amounts.`. Keep'],
    [
      'two comments',
      `// The provider pads amounts.\n${RATE}\n/* The window, in minutes. */\n`,
      '`The provider pads amounts.` (and 1 more). Keep',
    ],
    [
      'since with no version, which is no history',
      `${RATE} // since the lock is held`,
      'Keep it only',
    ],
  ],
  (content, words) => {
    const text = says(editCall(CONFIG, RATE, content));
    assert.ok(text.includes(words), text);
    assert.ok(!text.includes('It reads like history'), text);
  },
);

cases(
  'a component the edit leaves without a comment',
  [['a new component', COMPONENT]],
  (content) => answers(editCall(APP, '', content), SILENT),
);
