// From the react-service template: change the template, not this copy.
import { readFileSync } from 'node:fs';

import { findings } from './checks.mjs';

// The edit as the agentic guard hands it over: {rel, old, new, added: [{line, at}], removed}.
const payload = JSON.parse(readFileSync(0, 'utf8'));
const edit = {
  rel: payload.rel,
  old: payload.old,
  new: payload.new,
  // A set difference on trimmed lines, so a line that only moves or changes indent is not added.
  addedAt: new Set(payload.added.map((line) => line.at)),
  removed: payload.removed,
};
for (const finding of findings(edit)) console.log(JSON.stringify(finding));
