// From the react-service template: change the template, not this copy.
// Placement by consumption is a whole-graph property, so it lives here rather than in ESLint:
// a src/shared file must be reached by two or more consumers, where every feature and the
// composition root (src/app + src/main.tsx) each count as one. make placement runs it.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('../src', import.meta.url).pathname;
const ALIASES = { '@shared': 'shared', '@app': 'app', '@features': 'features' };

function walk(dir, out = []) {
  // A project that has no src/shared yet has no file to place.
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name) && !name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

function resolve(specifier) {
  const [alias, ...rest] = specifier.split('/');
  // Assets (`.css`, `.md?raw`, `.json`) are not modules with consumers of their own.
  if (!(alias in ALIASES) || /\.[a-z]+(\?.*)?$/.test(specifier)) return null;
  const base = join(ROOT, ALIASES[alias], ...rest);
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts')]) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`unresolved import '${specifier}'`);
}

function owner(file) {
  const rel = relative(ROOT, file);
  const feature = rel.match(/^features\/([^/]+)\//);
  if (feature) return feature[1];
  if (rel.startsWith('app/') || rel === 'main.tsx') return 'app';
  return null;
}

const importers = new Map();
const SPECIFIER = /(?:from\s+|import\()\s*['"]([^'"]+)['"]/g;
for (const file of walk(ROOT)) {
  for (const [, specifier] of readFileSync(file, 'utf8').matchAll(SPECIFIER)) {
    const target = resolve(specifier);
    if (!target) continue;
    if (!importers.has(target)) importers.set(target, new Set());
    importers.get(target).add(file);
  }
}

function reach(file, seen = new Set([file])) {
  const owners = new Set();
  for (const importer of importers.get(file) ?? []) {
    const o = owner(importer);
    if (o) owners.add(o);
    else if (!seen.has(importer)) {
      seen.add(importer);
      for (const r of reach(importer, seen)) owners.add(r);
    }
  }
  return owners;
}

const offenders = walk(join(ROOT, 'shared'))
  .map((file) => ({ file: relative(ROOT, file), owners: [...reach(file)].sort() }))
  .filter(({ owners }) => owners.length < 2);

if (offenders.length === 0) {
  console.log('placement audit: every src/shared file has two or more consumers');
  process.exit(0);
}
for (const { file, owners } of offenders) {
  console.log(`${file}: ${owners.length === 0 ? 'no consumer' : `only ${owners[0]}`}`);
}
process.exit(1);
