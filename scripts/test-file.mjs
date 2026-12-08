/**
 * Run vitest under a hard wall-clock limit, on any OS: `npm run test:file -- <file>`.
 *
 * `--testTimeout` cannot stop a render loop, because the loop starves the timer. This
 * wrapper kills the whole process tree from outside instead. See "Running tests locally"
 * in docs/testing.md.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const limitSeconds = Number(process.env.TEST_FILE_TIMEOUT ?? 240);
const args = process.argv.slice(2);

if (args.length === 0) {
  console.error('Usage: npm run test:file -- <file> [more files or vitest flags]');
  process.exit(2);
}
if (!Number.isFinite(limitSeconds) || limitSeconds <= 0) {
  console.error(
    `TEST_FILE_TIMEOUT must be a positive number of seconds, not "${process.env.TEST_FILE_TIMEOUT}".`,
  );
  process.exit(2);
}

const vitest = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');
if (!existsSync(vitest)) {
  console.error('vitest is not installed. Run `npm install` first.');
  process.exit(2);
}

const windows = process.platform === 'win32';
// On POSIX the child leads its own process group, so one signal reaches every worker.
const child = spawn(process.execPath, [vitest, 'run', ...args], {
  cwd: root,
  stdio: 'inherit',
  detached: !windows,
});

function killTree(signal) {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (windows) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(-child.pid, signal);
    } catch {
      // The group already exited.
    }
  }
}

let timedOut = false;
const timer = setTimeout(() => {
  timedOut = true;
  console.error(
    `\ntest:file stopped vitest after ${limitSeconds}s. A render loop is the usual cause.`,
  );
  killTree('SIGKILL');
}, limitSeconds * 1000);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => killTree(signal));
}

child.on('exit', (code, signal) => {
  clearTimeout(timer);
  if (timedOut) process.exit(124);
  process.exit(code ?? (signal ? 1 : 0));
});
