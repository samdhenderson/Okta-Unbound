/**
 * Opt-in setup of agent instruction files from this repository's `agents` branch.
 *
 *   npm run setup:claude    Claude Code: CLAUDE.md, folder CLAUDE.md files, .claude/
 *   npm run setup:agents    AGENTS.md readers (Codex, Copilot and others): AGENTS.md, .agents/skills/
 *
 * Flags: --dry-run, --force (backs up, then overwrites conflicts), --yes (accept hook
 * changes without asking), --from <dir> (a local checkout of the branch), --pr <n> (an
 * unreviewed pull request, for testing it), --ref <sha> (a commit on the branch),
 * --out <dir> (write somewhere else). --check-tracked fails when a tracked file names
 * the agent files. Pure logic and its rules live in setup-agents/lib.mjs.
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
  copyFileSync,
  mkdtempSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import {
  assemble,
  canonicalUrl,
  findCites,
  hashContent,
  parseArgs,
  planRun,
} from './setup-agents/lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = path.join('.agents-setup', 'manifest.json');
const HOOK_PATH = /^\.claude\/(hooks\/|settings\.json$)/;

function git(args, { cwd = root, input, allowFail = false, encoding = 'utf8' } = {}) {
  // Input goes in as bytes: given a string, spawnSync would decode it with `encoding`.
  const r = spawnSync('git', args, {
    cwd,
    input: input === undefined ? undefined : Buffer.from(input),
    encoding: encoding === 'buffer' ? undefined : encoding,
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.error) throw new Error(`git could not start: ${r.error.message}`);
  if (r.status !== 0 && !allowFail) {
    const err = Buffer.isBuffer(r.stderr) ? r.stderr.toString() : r.stderr;
    throw new Error(`git ${args[0]} failed: ${err.trim()}`);
  }
  return r;
}

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

function checkTracked() {
  const files = git(['ls-files', '-z']).stdout.split('\0').filter(Boolean);
  const hits = [];
  for (const f of files) {
    const p = path.join(root, f);
    if (existsSync(p) && statSync(p).isFile()) hits.push(...findCites(f, readFileSync(p)));
  }
  if (hits.length) {
    console.error('Tracked files name the agent files, which stay off main and untracked:');
    for (const h of hits) console.error(`  ${h}`);
    console.error(
      'Only scripts/setup-agents*, package.json, .gitignore and CONTRIBUTING.md may name them.',
    );
    process.exit(1);
  }
  console.log(`No tracked file names the agent files (${files.length} checked).`);
}

function lsRemote(url, ref) {
  const line = git(['ls-remote', url, ref]).stdout.trim().split('\n')[0];
  return line ? line.split('\t')[0] : null;
}

/** Every file of a commit, read with plumbing only: no checkout, no tar, no symlinks. */
function readCommit(store, sha) {
  const entries = git(['ls-tree', '-r', '-z', '--full-tree', sha], { cwd: store })
    .stdout.split('\0')
    .filter(Boolean);
  const blobs = [];
  for (const e of entries) {
    const [meta, p] = e.split('\t');
    const [mode, type, objectSha] = meta.split(' ');
    if (type !== 'blob') continue;
    if (mode === '120000') throw new Error(`The agents branch holds a symlink (${p}); refusing.`);
    blobs.push({ p, objectSha });
  }
  const out = git(['cat-file', '--batch'], {
    cwd: store,
    input: blobs.map((b) => b.objectSha).join('\n') + '\n',
    encoding: 'buffer',
  }).stdout;
  const files = new Map();
  let at = 0;
  for (const b of blobs) {
    const nl = out.indexOf(0x0a, at);
    const size = Number(out.subarray(at, nl).toString().split(' ')[2]);
    files.set(b.p, out.subarray(nl + 1, nl + 1 + size));
    at = nl + 1 + size + 1;
  }
  return files;
}

function readDir(dir) {
  const files = new Map();
  const listed = git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: dir,
    allowFail: true,
  });
  if (listed.status === 0) {
    for (const p of listed.stdout.split('\0').filter(Boolean)) {
      const abs = path.join(dir, p);
      if (existsSync(abs) && statSync(abs).isFile()) files.set(p, readFileSync(abs));
    }
    return files;
  }
  const walk = (rel) => {
    for (const name of readdirSync(path.join(dir, rel))) {
      if (name === '.git' || name === 'node_modules') continue;
      const p = rel ? `${rel}/${name}` : name;
      if (statSync(path.join(dir, p)).isDirectory()) walk(p);
      else files.set(p, readFileSync(path.join(dir, p)));
    }
  };
  walk('');
  return files;
}

function loadSource(opts) {
  if (opts.from) {
    const dir = path.resolve(opts.from);
    if (!existsSync(path.join(dir, 'rules', 'core.md')))
      throw new Error(`${dir} is not a checkout of the agents branch (no rules/core.md).`);
    return { label: `local ${dir}`, files: readDir(dir) };
  }
  const url = canonicalUrl(
    JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).repository,
  );
  const tip = lsRemote(url, 'refs/heads/agents');
  if (!tip) throw new Error(`${url} has no agents branch yet.`);
  // Fetch into a throwaway bare repository, never the contributor's clone: its objects
  // and refs stay untouched, and a partial clone can't try to fill gaps from a fork.
  const store = mkdtempSync(path.join(tmpdir(), 'agents-setup-'));
  try {
    git(['init', '--quiet', '--bare', store]);
    return fetchSource(opts, url, tip, store);
  } finally {
    rmSync(store, { recursive: true, force: true });
  }
}

function fetchSource(opts, url, tip, store) {
  const fetch = (sha, depth) =>
    git(
      [
        'fetch',
        '--quiet',
        '--no-tags',
        '--no-write-fetch-head',
        ...(depth ? ['--depth', '1'] : []),
        url,
        sha,
      ],
      {
        cwd: store,
      },
    );
  let sha = tip;
  let unreviewed = false;
  if (opts.pr) {
    sha = lsRemote(url, `refs/pull/${opts.pr}/head`);
    if (!sha) throw new Error(`Pull request ${opts.pr} was not found at ${url}.`);
    unreviewed = true;
  } else if (opts.ref) {
    fetch(tip, false);
    sha = opts.ref;
  }
  // Only --ref needs history, to prove the commit is on the branch.
  if (!opts.ref) fetch(sha, true);
  else if (
    git(['cat-file', '-e', `${sha}^{commit}`], { cwd: store, allowFail: true }).status !== 0
  ) {
    throw new Error(
      `${sha} is not on the agents branch. Only reviewed commits are installed; use --pr to test a pull request.`,
    );
  }
  if (
    opts.ref &&
    git(['merge-base', '--is-ancestor', sha, tip], { cwd: store, allowFail: true }).status !== 0
  ) {
    throw new Error(
      `${sha} is not on the agents branch. Only reviewed commits are installed; use --pr to test a pull request.`,
    );
  }
  const repoWeb = url.replace(/\.git$/, '');
  return {
    label: opts.pr ? `pull request ${opts.pr} at ${sha}` : `agents at ${sha}`,
    sha,
    repoWeb,
    unreviewed,
    files: readCommit(store, sha),
  };
}

function readManifest(outRoot) {
  const p = path.join(outRoot, MANIFEST);
  if (!existsSync(p)) return { version: 1, targets: {} };
  return JSON.parse(readFileSync(p, 'utf8'));
}

function diskHash(outRoot, p) {
  const abs = path.join(outRoot, p);
  return existsSync(abs) && statSync(abs).isFile() ? hashContent(readFileSync(abs)) : null;
}

function showHookChanges(outRoot, hookActions, outputs, source) {
  console.log(
    '\nThis changes Claude Code hooks, which run on your machine in every session here, without asking:',
  );
  const tmp = path.join(outRoot, '.agents-setup', 'incoming');
  for (const a of hookActions) {
    const current = path.join(outRoot, a.path);
    if (!existsSync(current)) {
      console.log(`  new: ${a.path}`);
      continue;
    }
    const incoming = path.join(tmp, a.path);
    mkdirSync(path.dirname(incoming), { recursive: true });
    writeFileSync(incoming, outputs.get(a.path));
    const d = git(['diff', '--no-index', '--no-color', '--', current, incoming], {
      allowFail: true,
    }).stdout;
    console.log(d.trim() ? d : `  changed: ${a.path}`);
  }
  rmSync(tmp, { recursive: true, force: true });
  if (source.sha) console.log(`Read them first: ${source.repoWeb}/tree/${source.sha}/claude`);
}

async function confirm(question) {
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(question);
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}

function pruneEmptyParents(outRoot, p) {
  let dir = path.dirname(path.join(outRoot, p));
  while (path.relative(outRoot, dir).includes(path.sep)) {
    if (readdirSync(dir).length) return;
    rmdirSync(dir);
    dir = path.dirname(dir);
  }
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    fail(
      `${e.message}\nUsage: node scripts/setup-agents.mjs <claude|agents> [--dry-run] [--force] [--yes] [--from <dir> | --pr <n> | --ref <sha>] [--out <dir>]`,
    );
  }
  if (opts.checkTracked) return checkTracked();

  const outRoot = opts.out ? path.resolve(opts.out) : root;
  const source = loadSource(opts);
  if (source.unreviewed)
    console.log(`\n*** UNREVIEWED: ${source.label}. Use only to test that pull request. ***\n`);
  const outputs = assemble(opts.target, source.files);

  const manifest = readManifest(outRoot);
  const recorded = manifest.targets[opts.target]?.files ?? {};
  const disk = new Map();
  for (const p of new Set([...outputs.keys(), ...Object.keys(recorded)]))
    disk.set(p, diskHash(outRoot, p));
  const { actions, files } = planRun(outputs, disk, recorded);

  const counts = {};
  for (const a of actions) counts[a.action] = (counts[a.action] ?? 0) + 1;
  console.log(
    `${opts.target} from ${source.label}: ${Object.entries(counts)
      .map(([k, n]) => `${n} ${k}`)
      .join(', ')}`,
  );
  for (const a of actions.filter((x) => x.action !== 'unchanged')) {
    console.log(`  ${a.action.padEnd(10)} ${a.path}${a.note ? ` (${a.note})` : ''}`);
  }

  const conflicts = actions.filter((a) => a.action === 'conflict');
  if (conflicts.length && !opts.force) {
    fail(
      '\nNothing was written. Resolve the conflicts above, or re-run with --force: each conflicting file is backed up to .agents-setup/backup/ first.',
    );
  }
  if (opts.dryRun) return console.log('\nDry run: nothing was written.');

  const writes = actions.filter((a) =>
    ['create', 'restore', 'update', 'conflict'].includes(a.action),
  );
  const hookActions = writes.filter((a) => HOOK_PATH.test(a.path));
  if (hookActions.length) {
    showHookChanges(outRoot, hookActions, outputs, source);
    if (!opts.yes && !(await confirm('\nInstall these hook changes? [y/N] '))) {
      fail('Nothing was written. Re-run with --yes to accept, or answer y at a terminal.');
    }
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  for (const a of writes) {
    const abs = path.join(outRoot, a.path);
    if (a.action === 'conflict') {
      const backup = path.join(outRoot, '.agents-setup', 'backup', stamp, a.path);
      mkdirSync(path.dirname(backup), { recursive: true });
      copyFileSync(abs, backup);
    }
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, outputs.get(a.path));
  }
  for (const a of actions.filter((x) => x.action === 'delete')) {
    unlinkSync(path.join(outRoot, a.path));
    pruneEmptyParents(outRoot, a.path);
  }

  manifest.targets[opts.target] = {
    source: source.label,
    installed: new Date().toISOString(),
    files,
  };
  mkdirSync(path.join(outRoot, '.agents-setup'), { recursive: true });
  writeFileSync(path.join(outRoot, MANIFEST), JSON.stringify(manifest, null, 2) + '\n');
  if (conflicts.length)
    console.log(`\nBacked up ${conflicts.length} file(s) to .agents-setup/backup/${stamp}/.`);
  console.log(
    `\nDone. Re-run any time to update; files you edit are kept unless upstream also changed them.`,
  );
}

main().catch((e) => fail(e.message));
