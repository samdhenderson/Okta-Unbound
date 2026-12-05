/**
 * Fail if a doc cites a repo file that does not exist on disk.
 *
 * Scanned: tracked `.md` files under `docs/` (except `docs/adr/`) and
 * `.claude/`, plus the root files CLAUDE.md, AGENTS.md, README.md, PRIVACY.md,
 * CONTRIBUTING.md and SECURITY.md when they exist.
 *
 * A citation is a backticked span (`` `src/foo/bar.ts` ``) or a markdown link
 * target (`[text](../src/foo/bar.ts)`) that names a file under `src/`,
 * `scripts/`, `docs/`, `.claude/`, `.storybook/` or `.github/`, or one of the
 * known root files (including `package.json`, `manifest.json` and `LICENSE`).
 * It resolves relative to the citing file first, then from the repo root. A
 * line suffix (`:311`, `:103-125`, `:93,99-106`) is stripped before the check.
 * Globs, directory references, fenced code blocks and bare prose are ignored.
 *
 * Also checks that `docs/state-management.md` and `docs/architecture.md` each
 * name every `src/sidepanel/contexts/*Context.tsx`, and name nothing that has
 * no file there.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/** Root-level docs in scope. One that is absent from the checkout is skipped. */
const ROOT_DOCS = [
  'CLAUDE.md',
  'AGENTS.md',
  'README.md',
  'PRIVACY.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
];

/** Root files a doc may cite. A citation of one that does not exist is reported. */
const ROOT_TARGETS = [...ROOT_DOCS, 'package.json', 'manifest.json', 'LICENSE'];

/**
 * `docs/adr/` is excluded: a decision record names paths as they were when the
 * decision was made, so rewriting them to today's layout would falsify it. A
 * stale path there is answered by a superseding record, not by an edit.
 */
const IN_SCOPE = (f) =>
  !f.startsWith('docs/adr/') &&
  (ROOT_DOCS.includes(f) || f.startsWith('docs/') || f.startsWith('.claude/'));

/**
 * A path rooted in a tracked source directory or a known root file. Directory
 * references and bare words never match: a path needs a `/` or an exact root
 * file name, and `HAS_EXTENSION_RE` below drops directories.
 */
const KNOWN_ROOT_DIRS = 'src|scripts|docs|\\.claude|\\.storybook|\\.github';
const KNOWN_ROOT_FILES = ROOT_TARGETS.map((f) => f.replace(/\./g, '\\.')).join('|');
const SRC_PATH_RE = new RegExp(
  `^(?:\\.\\./)+(?:${KNOWN_ROOT_DIRS})/[\\w.-]+(?:/[\\w.-]+)*$` +
    `|^(?:${KNOWN_ROOT_DIRS})/[\\w.-]+(?:/[\\w.-]+)*$` +
    `|^(?:${KNOWN_ROOT_FILES})$`,
);

/** Trailing line reference on a citation: `:311`, `:103-125`, `:93,99-106`. */
const LINE_SUFFIX_RE = /:\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$/;

/** Trailing `.ext` marks a file; without one the path is a directory reference. */
const HAS_EXTENSION_RE = /\.[A-Za-z0-9]+$/;

const MD_LINK_RE = /\[[^\]]*\]\(([^)]+)\)/g;
const BACKTICK_RE = /`([^`]+)`/g;

const repoRoot = process.cwd();

/**
 * Tracked docs in scope, plus any root doc present on disk. The root docs are
 * added from disk so a new one is scanned before it is committed. A tracked file
 * deleted from the working tree but not yet staged is skipped.
 */
const files = [
  ...new Set([
    ...execFileSync('git', ['ls-files'], { encoding: 'utf8' })
      .split('\n')
      .filter((f) => f && f.endsWith('.md') && IN_SCOPE(f)),
    ...ROOT_DOCS,
  ]),
].filter((f) => existsSync(resolve(repoRoot, f)));

/** Resolve a cited path relative to its citing file, falling back to repo root. */
function resolveCitation(file, rawPath) {
  const primary = resolve(dirname(file), rawPath);
  if (existsSync(primary)) return true;
  const fallback = resolve(repoRoot, rawPath.replace(/^(?:\.\.\/)+/, ''));
  return existsSync(fallback);
}

/**
 * Pull candidate citations out of one line, honoring link vs. backtick form.
 *
 * Returns `{ raw, path }` per hit: `raw` is the citation as written, so a report
 * names text the reader can find in the file; `path` has any line suffix removed.
 */
function citationsOnLine(line) {
  const candidates = [];

  // Blank out markdown links once read, so a backticked label
  // (`[`Button.tsx`](../src/Button.tsx)`) is not scanned a second time.
  const withoutLinks = line.replace(MD_LINK_RE, (whole, url) => {
    candidates.push(url.trim());
    return ' '.repeat(whole.length);
  });

  for (const match of withoutLinks.matchAll(BACKTICK_RE)) {
    candidates.push(match[1].trim());
  }

  return candidates
    .map((raw) => ({ raw, path: raw.replace(LINE_SUFFIX_RE, '') }))
    .filter(
      ({ path }) =>
        SRC_PATH_RE.test(path) && (HAS_EXTENSION_RE.test(path) || ROOT_TARGETS.includes(path)),
    );
}

const offenders = [];

for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n');
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    for (const { raw, path } of citationsOnLine(line)) {
      if (!resolveCitation(file, path)) {
        offenders.push({ file, line: i + 1, rawPath: raw });
      }
    }
  }
}

let failed = false;

if (offenders.length > 0) {
  failed = true;
  console.error('Cited paths that do not exist on disk:\n');
  for (const { file, line, rawPath } of offenders) {
    console.error(`  ${file}:${line} — ${rawPath}`);
  }
  console.error("\nUpdate the citation to the file's real location, or drop the reference.\n");
}

// Each non-test `*Context.tsx` basename must appear in backticks in both docs,
// and a backticked PascalCase `*Context` in either doc must have a file. Hook
// names (`useUserContext`) start lowercase and are not matched.
const CONTEXT_INVENTORY_DOCS = ['docs/state-management.md', 'docs/architecture.md'];
const contextsDir = resolve(repoRoot, 'src/sidepanel/contexts');
const contextNames = existsSync(contextsDir)
  ? readdirSync(contextsDir)
      .filter((f) => /Context\.tsx$/.test(f) && !/\.test\.tsx$/.test(f))
      .map((f) => f.replace(/\.tsx$/, ''))
      .sort()
  : [];
const contextInventoryProblems = [];
for (const doc of CONTEXT_INVENTORY_DOCS) {
  if (!existsSync(resolve(repoRoot, doc))) continue;
  const text = readFileSync(resolve(repoRoot, doc), 'utf8');
  const named = new Set([...text.matchAll(/`([A-Z]\w*Context)`/g)].map((m) => m[1]));
  for (const name of contextNames) {
    if (!named.has(name)) {
      contextInventoryProblems.push(`${doc} does not name \`${name}\` (src/sidepanel/contexts/)`);
    }
  }
  for (const name of named) {
    if (!contextNames.includes(name)) {
      contextInventoryProblems.push(
        `${doc} names \`${name}\`, which has no file in src/sidepanel/contexts/`,
      );
    }
  }
}
if (contextInventoryProblems.length > 0) {
  failed = true;
  console.error("The docs' context inventory does not match the code:\n");
  for (const problem of contextInventoryProblems) console.error(`  ${problem}`);
  console.error('\nList every src/sidepanel/contexts/*Context.tsx in both docs, and drop any name');
  console.error('that has no file.\n');
}

if (failed) process.exit(1);

console.log(
  `All cited paths resolve and the context inventory matches the code, across ${files.length} docs.`,
);
