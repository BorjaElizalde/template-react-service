import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  INSTALLED,
  assertFails,
  assertMakes,
  newFolder,
  outcome,
  projectCopy,
  rendered,
  run,
  twice,
  withFiles,
  writeFiles,
} from './project.mjs';
import { startStub } from './stub.mjs';

const UNREACHABLE = 'http://127.0.0.1:9/';
const AUDIT_FAILED =
  'npm audit failed. For each vulnerability it lists: run npm audit fix, which installs a fixed' +
  ' version that package.json allows; else write a fixed version in package.json, in overrides' +
  ' for a package that only another one brings; else remove or replace the package that brings' +
  ' it. On a registry error or a timeout, run make vulnerabilities again.';
const OTHER_LEGS = ['lint-check', 'typecheck', 'dead-code', 'placement', 'duplication', 'test'];

// make takes each target that -o names as made, and runs no recipe for it.
function auditOfTheGate(registry, { githubActions = '' } = {}) {
  const env = {
    ...process.env,
    npm_config_registry: registry,
    // npm keeps what it read of an advisory, which a made-up one must not reuse.
    npm_config_cache: newFolder('npm-cache'),
    GITHUB_ACTIONS: githubActions,
  };
  const legs = OTHER_LEGS.flatMap((leg) => ['-o', leg]);
  const { ok, output } = outcome('make', ['-s', '-C', rendered('project'), ...legs, 'gate'], {
    env,
  });
  return { ok, output, lines: output.split('\n') };
}

async function auditAgainst(t, answer, options) {
  const registry = await startStub('advisory-registry.mjs', answer);
  t.after(registry.stop);
  return auditOfTheGate(registry.address, options);
}

test('make gate fails on a dependency with a known vulnerability of moderate severity, and says what to do', async (t) => {
  const { ok, output, lines } = await auditAgainst(t, 'moderate');
  assert.ok(!ok, output);
  assert.ok(lines.includes('Severity: moderate'), output);
  assert.ok(lines.includes(AUDIT_FAILED), output);
});

test('in GitHub Actions, the failure is an ::error:: workflow command', async (t) => {
  const { output, lines } = await auditAgainst(t, 'moderate', { githubActions: 'true' });
  assert.ok(lines.includes(`::error::${AUDIT_FAILED}`), output);
});

test('make gate passes a known vulnerability of low severity', async (t) => {
  const { ok, output, lines } = await auditAgainst(t, 'low');
  assert.ok(ok, output);
  assert.ok(lines.includes('1 low severity vulnerability'), output);
});

test('make gate fails when npm audit cannot reach the registry', () => {
  const { ok, output, lines } = auditOfTheGate(UNREACHABLE);
  assert.ok(!ok, output);
  assert.ok(lines.includes(AUDIT_FAILED), output);
});

// npm alone waits 75 s or more on an address that never answers, and 300 s on this stub.
test('make gate fails on a registry that never answers, after 10 s', async (t) => {
  const start = Date.now();
  const { ok, output, lines } = await auditAgainst(t, 'silent');
  const seconds = (Date.now() - start) / 1000;
  assert.ok(!ok, output);
  assert.ok(lines.includes(AUDIT_FAILED), output);
  assert.ok(seconds < 20, `${seconds} s`);
});

// GitHub Packages serves a private package only with a token that may read it, as the stub does.
test("make gate's install takes a private package with the token in NODE_AUTH_TOKEN, and fails with a 401 without it", async (t) => {
  const { name, version } = { name: '@example/greeting', version: '1.0.0' };
  const token = randomBytes(16).toString('hex');
  const registry = await startStub(
    'private-registry.mjs',
    token,
    name,
    version,
    packed(name, version),
  );
  t.after(registry.stop);
  const consumer = projectWithAPrivatePackage(name, version, registry.address);

  const withToken = install(consumer, { NODE_AUTH_TOKEN: token });
  assert.ok(withToken.ok, withToken.output);
  assert.ok(existsSync(join(consumer, 'node_modules', name, 'package.json')));

  rmSync(join(consumer, 'node_modules'), { recursive: true });
  const without = install(consumer, {});
  assert.ok(!without.ok, without.output);
  const refused = `npm error 401 Unauthorized - GET ${registry.address}`;
  assert.ok(without.output.includes(refused), without.output);
});

// npm pack writes the tarball and prints its name.
function packed(name, version) {
  const source = newFolder('private-package');
  writeFiles(source, {
    'package.json': JSON.stringify({ name, version, main: 'index.js' }),
    'index.js': "module.exports = 'hello';\n",
  });
  return join(source, run('npm', ['pack', '--silent'], { cwd: source }).trim());
}

// The rendered project's make files, a manifest that depends on the private package alone, and the
// .npmrc lines the README gives for GitHub Packages, with the stub's address in its place.
function projectWithAPrivatePackage(name, version, registry) {
  const consumer = newFolder('private-consumer');
  for (const file of ['Makefile', 'react.mk', '.claude/agentic.mk']) {
    cpSync(rendered(`project/${file}`), join(consumer, file));
  }
  const manifest = { name: 'private-consumer', private: true, dependencies: { [name]: version } };
  const tokenLine = `${registry.replace(/^http:/, '')}:_authToken=\${NODE_AUTH_TOKEN}`;
  writeFiles(consumer, {
    'package.json': JSON.stringify(manifest),
    '.npmrc': `@example:registry=${registry}\n${tokenLine}\n`,
  });
  return consumer;
}

// An empty npm cache, since npm takes a cached tarball by its integrity without asking the registry,
// and a default registry that refuses, so that the install reaches the stub alone.
function install(consumer, variables) {
  const { NODE_AUTH_TOKEN, ...others } = process.env;
  const env = {
    ...others,
    npm_config_registry: UNREACHABLE,
    npm_config_cache: newFolder('npm-cache'),
    ...variables,
  };
  return outcome('make', ['-s', '-C', consumer, INSTALLED], { env });
}

// npm resolves a range to its newest version, but a project's lockfile may hold any it allows.
test('the gate reads its settings with the lowest versions of their tools that package.json allows', () => {
  const project = projectCopy('lowest');
  const manifest = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8'));
  const lowest = ['@eslint-react/eslint-plugin', 'jscpd'].map((name) => [
    name,
    manifest.devDependencies[name].replace(/^\^/, ''),
  ]);
  const packages = lowest.map(([name, version]) => `${name}@${version}`);
  run('npm', ['install', '--no-save', ...packages], { cwd: project });
  const installed = lowest.map(([name]) => {
    const { version } = JSON.parse(
      readFileSync(join(project, 'node_modules', name, 'package.json'), 'utf8'),
    );
    return [name, version];
  });
  assert.deepEqual(installed, lowest);

  assertMakes(project, 'lint-check');
  withFiles(project, { 'src/app/copies.ts': twice(10) }, () => assertFails(project, 'duplication'));
  withFiles(project, { 'src/app/copies.ts': twice(9) }, () => assertMakes(project, 'duplication'));
});
