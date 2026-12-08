// Run with `node --test claude/hooks/`. Each case pipes a hook payload into a script and
// checks the exit code: 2 blocks the tool call, 0 lets it through.
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const CANONICAL = 'https://github.com/samdhenderson/Okta-Unbound.git';
const FORK = 'https://github.com/someone/Okta-Unbound.git';
const made = [];

/** A throwaway repo on `main` whose package.json names the canonical repository. */
function repo(remotes) {
  const dir = mkdtempSync(path.join(tmpdir(), 'guard-'));
  made.push(dir);
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  git('init', '-q', '-b', 'main');
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ repository: { url: `git+${CANONICAL}` } }));
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'init');
  for (const [name, url] of Object.entries(remotes)) git('remote', 'add', name, url);
  return { dir, branch: (b) => git('switch', '-q', '-C', b) };
}
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

function run(script, toolInput, { cwd, args = [] } = {}) {
  const r = spawnSync(process.execPath, [path.join(here, script), ...args], {
    input: JSON.stringify({ tool_input: toolInput, cwd }),
    encoding: 'utf8',
  });
  return r.status;
}

describe('guard.mjs, where origin is the canonical repository', () => {
  const r = repo({ origin: CANONICAL });
  const guard = (command, args) => run('guard.mjs', { command }, { cwd: r.dir, args });

  const blocked = [
    'HUSKY=0 git commit -m x',
    'git commit --no-verify -m x',
    'git commit -nm x',
    'git commit -an -m x',
    'git -c core.hooksPath=/dev/null commit -m x',
    'git --config-env=core.hooksPath=X commit -m x',
    'git push --force origin feat',
    'git push -f origin feat',
    'git push --force-with-lease origin feat',
    'git push -uf origin feat',
    'git push origin +feat',
    'git push origin main',
    'git push origin HEAD:main',
    'git push origin feat:refs/heads/main',
    `git push ${CANONICAL} main`,
    'git push git@github.com:samdhenderson/Okta-Unbound.git HEAD:main',
    'echo ok && git push --no-verify origin feat',
    'npm test; rm -rf dist',
    'rm -fr dist',
    'rm -r -f dist',
    'rm --recursive --force dist',
  ];
  for (const command of blocked) test(`blocks: ${command}`, () => assert.equal(guard(command), 2));

  const allowed = [
    'git push -u origin fix/x',
    'git log --no-merges',
    'git commit -m "merge main into the feature"',
    'git status',
    'echo "--no-verify"',
    'grep -rn HUSKY=0 .',
    'rm -r dist',
    'rm -f a.txt',
    'git push --tags',
  ];
  for (const command of allowed) test(`allows: ${command}`, () => assert.equal(guard(command), 0));

  test('blocks a bare push and a HEAD push from main', () => {
    r.branch('main');
    assert.equal(guard('git push'), 2);
    assert.equal(guard('git push origin HEAD'), 2);
    assert.equal(guard('git push origin @'), 2);
  });

  test('allows the same pushes from a feature branch', () => {
    r.branch('feat/x');
    assert.equal(guard('git push'), 0);
    assert.equal(guard('git push origin HEAD'), 0);
    r.branch('main');
  });

  test('--owner blocks the dev remote and AI attribution; without it, both pass', () => {
    assert.equal(guard('git push dev feat', ['--owner']), 2);
    assert.equal(guard('git commit -m "x\n\nCo-Authored-By: Someone <a@example.com>"', ['--owner']), 2);
    assert.equal(guard('gh pr create --body "Generated with a tool"', ['--owner']), 2);
    assert.equal(guard('git push dev feat'), 0);
    assert.equal(guard('git commit -m "x\n\nCo-Authored-By: Someone <a@example.com>"'), 0);
  });
});

describe("guard.mjs, in a contributor's fork", () => {
  const r = repo({ origin: FORK, upstream: CANONICAL });
  const guard = (command) => run('guard.mjs', { command }, { cwd: r.dir });

  test("allows pushing the fork's own main", () => {
    assert.equal(guard('git push origin main'), 0);
    assert.equal(guard('git push'), 0);
    assert.equal(guard('git push origin HEAD'), 0);
  });

  test('blocks main pushes bound for the canonical repository', () => {
    assert.equal(guard('git push upstream main'), 2);
    assert.equal(guard('git push upstream HEAD:refs/heads/main'), 2);
    assert.equal(guard(`git push ${CANONICAL} main`), 2);
  });

  test('still blocks force pushes and skipped hooks anywhere', () => {
    assert.equal(guard('git push -f origin main'), 2);
    assert.equal(guard('git commit --no-verify -m x'), 2);
  });
});

describe('env-guard.mjs', () => {
  for (const file of ['/repo/.env', '/repo/.env.local', '/repo/config/.env.production']) {
    test(`blocks ${file}`, () => assert.equal(run('env-guard.mjs', { file_path: file }), 2));
  }
  for (const file of ['/repo/src/env.ts', '/repo/docs/environment.md', '/repo/envrc']) {
    test(`allows ${file}`, () => assert.equal(run('env-guard.mjs', { file_path: file }), 0));
  }
  test('blocks a notebook path too', () => assert.equal(run('env-guard.mjs', { notebook_path: '/repo/.env' }), 2));
});
