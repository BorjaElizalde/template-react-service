// From the react-service template: change the template, not this copy.
// The knip settings every React service shares, which the project's knip.js spreads. A list set
// there replaces the list here, so it spreads this one first: [...base.ignore, 'own/**'].
export default {
  // The harness, whose scripts its hooks start, and the lists eslint.base.js exports for a project
  // to add to.
  ignore: ['.claude/**', 'eslint.base.js'],
  // make runs the two scripts, and knip reads no Makefile. Every project gets vitest.base.ts, which
  // a vitest.config.ts the project wrote itself may not import. An older knip reports
  // types.base.d.ts as unused when only a referenced tsconfig names it.
  entry: [
    'scripts/placement-audit.mjs',
    'scripts/held-files.mjs',
    'vitest.base.ts',
    'types.base.d.ts',
  ],
  ignoreDependencies: ['jscpd', 'prettier'],
};
