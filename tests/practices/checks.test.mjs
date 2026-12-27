import { MODULE, SILENT, STOP, answers, cases, editCall, writeCall } from './guard.mjs';

const CONFLICT =
  '<<<<<<< HEAD\n// eslint-disable-next-line no-console\nconsole.log(1);\n=======\n' +
  '// eslint-disable-next-line no-console\nconsole.log(2);\n>>>>>>> branch\n';

cases(
  'a new file that does not parse',
  [
    [
      'a script, whose skips TypeScript still reads',
      STOP,
      MODULE,
      'const rate = ( // @ts-ignore\n',
    ],
    ['a script with no skip', SILENT, MODULE, 'const rate = ( // the provider pads it\n'],
    ['a tsconfig', SILENT, 'tsconfig.json', '{\n  // The alias of the client.\n'],
  ],
  (want, rel, content) => answers(writeCall(rel, content), want),
);

cases(
  'a merge conflict resolved',
  [
    [
      'a conflict whose markers hide an old bare directive from the tree',
      SILENT,
      CONFLICT,
      '// eslint-disable-next-line no-console\nconsole.log(2);\n',
      `export const rate = 1; // read at boot\n${CONFLICT}`,
    ],
  ],
  (want, conflict, resolution, file) => answers(editCall(MODULE, conflict, resolution, file), want),
);
