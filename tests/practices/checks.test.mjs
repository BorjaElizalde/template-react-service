import { MODULE, REMIND, SILENT, answers, cases, editCall, writeCall } from './guard.mjs';

const FIRST_CONFLICT =
  '<<<<<<< HEAD\nrun(1); // @ts-ignore\n=======\nrun(2); // @ts-ignore\n>>>>>>> branch\n';
const LAST_CONFLICT = '<<<<<<< HEAD\nstop(1);\n=======\nstop(2);\n>>>>>>> branch\n';
const TWO_CONFLICTS = FIRST_CONFLICT + LAST_CONFLICT;
const ONE_CONFLICT = `run(2); // @ts-ignore\n${LAST_CONFLICT}`;

cases(
  'a new file that does not parse is silent',
  [
    ['a script', MODULE, 'const rate = ( // @ts-ignore\n'],
    ['a tsconfig', 'tsconfig.json', '{ "compilerOptions": { "strict": false }\n'],
  ],
  (rel, content) => answers(writeCall(rel, content), SILENT),
);

cases(
  'a merge conflict resolved',
  [
    [
      'the first of two conflicts',
      SILENT,
      FIRST_CONFLICT,
      'run(2); // @ts-ignore\n',
      TWO_CONFLICTS,
    ],
    [
      'the last conflict, to lines already in the file',
      SILENT,
      LAST_CONFLICT,
      'stop(2);\n',
      ONE_CONFLICT,
    ],
    [
      'the last conflict with a new line, which is judged',
      REMIND,
      LAST_CONFLICT,
      'stop(3); // the provider pads amounts\n',
      ONE_CONFLICT,
    ],
  ],
  (want, conflict, resolution, file) => answers(editCall(MODULE, conflict, resolution, file), want),
);

cases(
  'a file no check reads is silent',
  [
    [
      'a CI workflow',
      '.github/workflows/gate.yaml',
      'jobs:\n  gate:\n    continue-on-error: true\n',
    ],
    ['a stylesheet', 'src/app/app.css', '/* eslint-disable */\n.orders { color: red; }\n'],
    ['package.json', 'package.json', '{ "name": "web-app" }\n'],
  ],
  (rel, content) => answers(writeCall(rel, content), SILENT),
);
