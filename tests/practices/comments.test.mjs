import assert from 'node:assert/strict';

import { APP, MODULE, REMIND, SILENT, answers, cases, editCall, says } from './guard.mjs';

const RATE = 'const rate = 60;';

cases(
  'a new prose comment reminds',
  [
    ['in a script', MODULE, `// The provider pads amounts.\n${RATE}`],
    [
      'in tsconfig.json',
      'tsconfig.json',
      '{\n  // The alias of the client.\n  "extends": "./tsconfig.base.json"\n}\n',
    ],
    ['in YAML', 'config/app.yaml', 'name: web # the public name\n'],
    [
      'in YAML, starting with a word ESLint reads in a script',
      'config/app.yaml',
      '# eslint never reads this file.\nname: web\n',
    ],
    ['in .gitleaksignore', '.gitleaksignore', '# The public demo key.\n'],
    ['in .gitleaks.toml', '.gitleaks.toml', '# The test keys.\n[extend]\n'],
  ],
  (rel, content) => answers(editCall(rel, '', content), REMIND),
);

cases(
  'an old comment the edit moves or keeps is silent',
  [
    [
      'an old comment moved to the end of a line',
      `// the provider pads amounts\n${RATE}`,
      `${RATE} // the provider pads amounts`,
    ],
  ],
  (old, fresh) => answers(editCall(MODULE, old, fresh), SILENT),
);

cases(
  'what is no prose comment is silent',
  [
    ['a vite-ignore hint', MODULE, 'const page = import(/* @vite-ignore */ name);'],
    ['a gitleaks marker', MODULE, "const token = 'abc123'; // gitleaks:allow"],
    ['a gitleaks marker in YAML', 'config/app.yaml', 'api_key: abc123 # gitleaks:allow\n'],
    ['a // in JSX text', APP, 'export function Orders() {\n  return <p>// not a comment</p>;\n}\n'],
    ['a # inside a quoted YAML value', 'config/app.yaml', 'title: "Orders # 1"\n'],
    ['a file of a type no check reads', 'docs/orders.md', '# Orders\n\n// not code\n'],
  ],
  (rel, content) => answers(editCall(rel, '', content), SILENT),
);

cases(
  'a comment that reads like history',
  [['no longer', 'The client no longer retries.', 'no longer']],
  (comment, words) => {
    const text = says(editCall(MODULE, RATE, `// ${comment}\n${RATE}`));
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
  ],
  (content, words) => {
    const text = says(editCall(MODULE, RATE, content));
    assert.ok(text.includes(words), text);
    assert.ok(!text.includes('It reads like history'), text);
  },
);
