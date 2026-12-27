import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';

// Starts one of the registry stubs beside this file, which prints the port it listens on. It runs
// in a process of its own, since the tests' spawnSync blocks their own event loop.
export async function startStub(script, ...args) {
  const stub = spawn(process.execPath, [join(import.meta.dirname, script), ...args]);
  const [port] = await once(stub.stdout, 'data');
  return { address: `http://127.0.0.1:${String(port).trim()}/`, stop: () => stub.kill() };
}
