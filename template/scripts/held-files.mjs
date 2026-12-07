// From the react-service template: change the template, not this copy.
// Runs the command after `--` on the files git holds or would add that match the pathspecs before
// it and are on disk; with no command, prints them, each ended by a NUL. Each name reaches the
// command as one argument, after a `--` of its own, with no shell between, so no name changes
// which files the command reads. The command runs once, on the whole list, since jscpd finds a
// copy only between the files of one run, and not at all when no file matches. make runs it.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

function heldFiles(pathspecs) {
  const listed = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...pathspecs],
    { encoding: 'utf8', maxBuffer: Infinity },
  );
  return listed.split('\0').filter((file) => file !== '' && existsSync(file));
}

function runOn([command, ...args], files) {
  if (files.length === 0) return 0;
  const run = spawnSync(command, [...args, '--', ...files], { stdio: 'inherit' });
  if (run.error?.code === 'E2BIG') {
    console.error(
      `${command} did not run: ${files.length} files are more than a command line holds.`,
    );
    return 1;
  }
  if (run.error) throw run.error;
  return run.status ?? 1;
}

const end = process.argv.indexOf('--', 2);
const files = heldFiles(process.argv.slice(2, end));
const command = process.argv.slice(end + 1);
if (command.length === 0) process.stdout.write(files.map((file) => `${file}\0`).join(''));
else process.exitCode = runOn(command, files);
