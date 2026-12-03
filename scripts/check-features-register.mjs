/**
 * Fail if `docs/features.md` (the feature register) is inconsistent with itself.
 *
 * Why this exists: the register is only useful while its index, its entries and
 * the code agree. Three things drift quietly: an index row whose entry was
 * renamed or deleted, a Status changed in one place and not the other, and a
 * `Code:` path that moved. A register that names a file that no longer exists,
 * or lists a feature as Shipped in the index and Half-finished in its entry,
 * sends the next reader to the wrong place.
 *
 * Checks, each printed as one line per problem:
 *   (a) every index row has a `###` entry, and every entry has an index row;
 *   (b) the Status in the index equals the entry's `**Status:**`;
 *   (c) a Status is one of Shipped, Needs refinement, Half-finished, Withheld,
 *       Disabled;
 *   (d) every entry has `**Where:**`, `**What it does**`, `**Code:**` and
 *       `**Changes**`;
 *   (e) every path in `**Code:**` exists on disk;
 *   (f) Disabled and Withheld entries sit under `## Disabled and withheld`, and
 *       no other entry does.
 *
 * Usage: `node scripts/check-features-register.mjs [path]`. The path defaults to
 * `docs/features.md`; the optional argument lets a scratch copy be checked.
 * Run from the repo root (cited paths resolve against the working directory).
 * Not wired into `package.json`, CI or a hook.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const STATUSES = ['Shipped', 'Needs refinement', 'Half-finished', 'Withheld', 'Disabled'];
const SPECIAL_SECTION = 'Disabled and withheld';
const SPECIAL_STATUSES = new Set(['Withheld', 'Disabled']);
const REQUIRED = ['**Where:**', '**What it does**', '**Code:**', '**Changes**'];

const repoRoot = process.cwd();
const target = process.argv[2] ?? 'docs/features.md';
const lines = readFileSync(resolve(repoRoot, target), 'utf8').split('\n');

const problems = [];
const problem = (line, text) => problems.push(`  ${target}:${line} — ${text}`);

/** Index rows: `| [Name](#anchor) | Area | Status | Needs |`. */
const indexRows = [];
/** Entries: one per `###` heading, with the section (`##`) that holds it. */
const entries = [];

let section = null;
let current = null;
let inFence = false;

lines.forEach((text, i) => {
  const n = i + 1;
  if (text.startsWith('```')) inFence = !inFence;
  if (inFence) return;

  const h2 = text.match(/^## (.+?)\s*$/);
  if (h2) {
    section = h2[1];
    current = null;
    return;
  }
  const h3 = text.match(/^### (.+?)\s*$/);
  if (h3) {
    current = { name: h3[1], line: n, section, status: null, body: [] };
    entries.push(current);
    return;
  }
  if (current) {
    current.body.push(text);
    const status = text.match(/^\*\*Status:\*\*\s*(.*?)\s*$/);
    if (status) current.status = status[1];
  }

  const row = text.match(/^\|\s*\[([^\]]+)\]\(#[^)]*\)\s*\|([^|]*)\|([^|]*)\|([^|]*)\|\s*$/);
  if (row) {
    indexRows.push({ name: row[1], status: row[3].trim(), line: n });
  }
});

const byName = new Map();
for (const e of entries) {
  if (byName.has(e.name)) problem(e.line, `duplicate entry "${e.name}"`);
  byName.set(e.name, e);
}
const rowsByName = new Map();
for (const r of indexRows) {
  if (rowsByName.has(r.name)) problem(r.line, `duplicate index row "${r.name}"`);
  rowsByName.set(r.name, r);
}

// (a) index <-> entries. The entries inside `## Disabled and withheld` count too.
const entryNames = new Set(entries.filter((e) => e.section !== null).map((e) => e.name));
for (const r of indexRows) {
  if (!entryNames.has(r.name)) problem(r.line, `index row "${r.name}" has no ### entry`);
}
for (const e of entries) {
  if (!rowsByName.has(e.name)) problem(e.line, `entry "${e.name}" has no index row`);
}

for (const e of entries) {
  // (c) a Status is one of the five words.
  if (e.status === null) {
    problem(e.line, `entry "${e.name}" has no **Status:** line`);
  } else if (!STATUSES.includes(e.status)) {
    problem(
      e.line,
      `entry "${e.name}" has Status "${e.status}", not one of ${STATUSES.join(', ')}`,
    );
  }
  const row = rowsByName.get(e.name);
  if (row && !STATUSES.includes(row.status)) {
    problem(
      row.line,
      `index row "${e.name}" has Status "${row.status}", not one of ${STATUSES.join(', ')}`,
    );
  }

  // (b) index and entry agree.
  if (row && e.status !== null && row.status !== e.status) {
    problem(
      row.line,
      `"${e.name}" is ${row.status} in the index and ${e.status} in its entry (line ${e.line})`,
    );
  }

  // (d) required fields. Each must open a line, so prose cannot satisfy it.
  for (const field of REQUIRED) {
    if (!e.body.some((l) => l.startsWith(field))) {
      problem(e.line, `entry "${e.name}" is missing ${field}`);
    }
  }

  // (e) every Code path exists.
  const codeLine = e.body.find((l) => l.startsWith('**Code:**'));
  if (codeLine) {
    const paths = [...codeLine.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    if (paths.length === 0) problem(e.line, `entry "${e.name}" lists no path under **Code:**`);
    for (const p of paths) {
      if (!existsSync(resolve(repoRoot, p))) {
        problem(e.line, `entry "${e.name}" cites a Code path that does not exist: ${p}`);
      }
    }
  }

  // (f) Disabled and Withheld live in one section, and only they do.
  const special = SPECIAL_STATUSES.has(e.status);
  const inSpecial = e.section === SPECIAL_SECTION;
  if (special && !inSpecial) {
    problem(e.line, `${e.status} entry "${e.name}" must sit under "## ${SPECIAL_SECTION}"`);
  }
  if (!special && inSpecial && e.status !== null) {
    problem(e.line, `${e.status} entry "${e.name}" must not sit under "## ${SPECIAL_SECTION}"`);
  }
}

if (entries.length === 0) problem(1, 'no ### entries found');
if (indexRows.length === 0) problem(1, 'no index rows found');

if (problems.length > 0) {
  console.error('Feature register problems:\n');
  for (const p of problems) console.error(p);
  console.error(`\n${problems.length} problem(s) in ${target}.\n`);
  process.exit(1);
}

console.log(
  `Feature register is consistent: ${entries.length} entries, ${indexRows.length} index rows.`,
);
