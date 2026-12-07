// From the react-service template: change the template, not this copy.
// The knip settings every React service shares, which the project's knip.js spreads. A list set
// there replaces the list here, so it spreads this one first: [...base.ignore, 'own/**'].
export default {
  // The harness, whose scripts its hooks start, and the lists eslint.base.js exports for a project
  // to add to.
  ignore: ['.claude/**', 'eslint.base.js'],
  // make runs these, and knip reads no Makefile.
  entry: ['scripts/placement-audit.mjs', 'scripts/held-files.mjs'],
  ignoreDependencies: ['jscpd', 'prettier'],
};
