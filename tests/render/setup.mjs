// Runs once, before node --test starts the test files: builds a release of this tree and installs
// a project made from it, in the folder that RENDERED names. Each test file works on its own copy.
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { APP, INSTALLED, ROOT, build, commit, copier, git, run, writeFiles } from './project.mjs';
import { startStub } from './stub.mjs';

const rendered = realpathSync(mkdtempSync(join(tmpdir(), 'react-service-')));
// No npm command of the tests reads today's advisories, which change each day.
const registry = await startStub('advisory-registry.mjs', 'none');

export function globalSetup() {
  // The test files start with this environment.
  process.env.RENDERED = rendered;
  process.env.npm_config_registry = registry.address;
  for (const role of ['AUTHOR', 'COMMITTER']) {
    process.env[`GIT_${role}_NAME`] = 't';
    process.env[`GIT_${role}_EMAIL`] = 't@t';
  }
  try {
    cloneTheAgenticTemplate();
    const versions = thisRepository();
    build(versions, 'v1');
    installAProject(versions);
  } catch (error) {
    // Node runs no teardown after a setup that failed.
    globalTeardown();
    throw error;
  }
}

export function globalTeardown() {
  registry.stop();
  rmSync(rendered, { recursive: true, force: true });
}

function cloneTheAgenticTemplate() {
  const { AGENTIC_REF, AGENTIC_SRC } = process.env;
  const clone = ['clone', '--quiet', '--branch', AGENTIC_REF, AGENTIC_SRC];
  git(rendered, '-c', 'advice.detachedHead=false', ...clone, 'agentic');
}

function thisRepository() {
  const versions = join(rendered, 'versions');
  const kept = (path) => !['.git', 'node_modules'].includes(basename(path));
  cpSync(ROOT, versions, { recursive: true, verbatimSymlinks: true, filter: kept });
  git(versions, 'init', '-q', '-b', 'main');
  commit(versions, 'main');
  return versions;
}

function installAProject(versions) {
  const project = join(rendered, 'project');
  copier('copy', versions, project);
  writeFiles(project, APP);
  run('make', ['-s', '-C', project, INSTALLED]);
  git(project, 'init', '-q');
  commit(project, 'app');
}
