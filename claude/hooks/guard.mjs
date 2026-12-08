#!/usr/bin/env node
// PreToolUse guard for shell commands. Exit 2 blocks the call and shows stderr to Claude.
// `--owner` adds the maintainer's personal rules (registered from settings.local.json).
// Commands are split with POSIX quoting; for PowerShell the guard is best-effort.
// The main-branch rules apply only to pushes bound for the canonical repository
// (package.json `repository.url`), so a contributor's own fork is theirs to manage.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const owner = process.argv.includes('--owner');
const input = JSON.parse(await new Promise((resolve) => {
  let data = '';
  process.stdin.on('data', (chunk) => (data += chunk));
  process.stdin.on('end', () => resolve(data || '{}'));
}));
const command = input?.tool_input?.command;
if (typeof command !== 'string' || command.trim() === '') process.exit(0);

/** Split a shell command into segments of words, honouring quotes. */
function segments(text) {
  const out = [[]];
  let word = '';
  let quote = null;
  let inWord = false;
  const push = () => {
    if (inWord) out[out.length - 1].push(word);
    word = '';
    inWord = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === '\\' && quote === '"' && i + 1 < text.length) word += text[++i];
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; inWord = true; continue; }
    if (c === '\\' && i + 1 < text.length) { word += text[++i]; inWord = true; continue; }
    if (c === ' ' || c === '\t') { push(); continue; }
    if (c === '\n' || c === ';' || c === '|' || c === '&') {
      push();
      if (out[out.length - 1].length) out.push([]);
      continue;
    }
    word += c;
    inWord = true;
  }
  push();
  return out.filter((s) => s.length);
}

function git(args) {
  try {
    return execFileSync('git', args, {
      cwd: input.cwd || undefined, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

const currentBranch = () => git(['rev-parse', '--abbrev-ref', 'HEAD']);

/** `owner/repo`, lower-cased, from any GitHub remote URL form. */
const slug = (url) => {
  const m = /github\.com[:/]+([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/i.exec(url || '');
  return m ? m[1].toLowerCase() : null;
};

function canonicalSlug() {
  try {
    const top = git(['rev-parse', '--show-toplevel']);
    return slug(JSON.parse(readFileSync(path.join(top, 'package.json'), 'utf8')).repository?.url);
  } catch {
    return null;
  }
}

/** The remote a bare `git push` uses from the current branch. */
function defaultPushRemote() {
  const b = currentBranch();
  return git(['config', `branch.${b}.pushRemote`]) || git(['config', 'remote.pushDefault']) ||
    git(['config', `branch.${b}.remote`]) || 'origin';
}

/** True when `remote` (a name or a URL) is the canonical repository, or can't be told apart from it. */
function isCanonical(remote) {
  const canon = canonicalSlug();
  if (!canon) return true;
  const url = /[:/]/.test(remote) ? remote : git(['remote', 'get-url', '--push', remote]);
  if (!url) return true;
  return slug(url) === canon;
}

const problems = [];
const block = (why) => problems.push(why);

for (const seg of segments(command)) {
  let i = 0;
  const env = [];
  while (i < seg.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(seg[i])) env.push(seg[i++]);
  const cmd = seg[i];
  const rest = seg.slice(i + 1);
  if (!cmd) continue;
  if (env.some((e) => /^HUSKY=0$/.test(e))) block('HUSKY=0 skips the git hooks.');

  if (cmd === 'rm') {
    const flags = rest.filter((a) => a.startsWith('-')).join(' ');
    const recursive = /(^|\s)-[a-zA-Z]*[rR]|--recursive/.test(flags);
    const force = /(^|\s)-[a-zA-Z]*f|--force/.test(flags);
    if (recursive && force) block('rm with recursive and force flags is blocked; delete specific paths instead.');
  }

  if (cmd !== 'git') continue;
  let j = 0;
  while (j < rest.length && rest[j].startsWith('-')) {
    const opt = rest[j];
    if ((opt === '-c' || opt === '-C') && j + 1 < rest.length) {
      if (opt === '-c' && /^core\.hookspath=/i.test(rest[j + 1])) block('Overriding core.hooksPath skips the git hooks.');
      j += 2;
    } else {
      if (/^--config-env=core\.hookspath/i.test(opt)) block('Overriding core.hooksPath skips the git hooks.');
      j += 1;
    }
  }
  const sub = rest[j];
  const args = rest.slice(j + 1);
  if (args.includes('--no-verify')) block(`git ${sub} --no-verify skips the git hooks.`);
  if (sub === 'commit' && args.some((a) => /^-[a-zA-Z]*n[a-zA-Z]*$/.test(a))) {
    block('git commit -n skips the git hooks.');
  }
  if (sub === 'push') {
    if (args.some((a) => a === '-f' || a === '--force' || a.startsWith('--force-with-lease') || /^-[a-zA-Z]*f[a-zA-Z]*$/.test(a))) {
      block('Force push is blocked.');
    }
    const positional = args.filter((a) => !a.startsWith('-'));
    const [named, ...refspecs] = positional;
    const remote = named ?? defaultPushRemote();
    if (refspecs.some((r) => r.startsWith('+'))) block('A +refspec force-pushes; it is blocked.');
    const targetsMain = (r) => {
      const dst = r.includes(':') ? r.split(':').pop() : r;
      if (dst === 'HEAD' || dst === '@') return currentBranch() === 'main';
      return dst === 'main' || dst === 'refs/heads/main';
    };
    if (isCanonical(remote)) {
      if (refspecs.some((r) => targetsMain(r.replace(/^\+/, '')))) block('Pushing to main is blocked; main changes only by PR.');
      if (refspecs.length === 0 && !args.includes('--tags') && currentBranch() === 'main') {
        block('A bare git push from main would push main; push a branch and open a PR.');
      }
    }
    if (owner && remote === 'dev') block('The dev remote is archived; never push there.');
  }
}

if (owner && /(^|\s)(git\s+commit|gh\s+pr\s+(create|edit))(\s|$)/.test(command) &&
    /co-authored-by|generated with/i.test(command)) {
  block('Commits and PRs here carry no AI attribution: drop the Co-Authored-By / "Generated with" lines.');
}

if (problems.length) {
  process.stderr.write(`Blocked by .claude/hooks/guard.mjs:\n- ${[...new Set(problems)].join('\n- ')}\n`);
  process.exit(2);
}
process.exit(0);
