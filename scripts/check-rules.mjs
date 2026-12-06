#!/usr/bin/env node
/**
 * Checks five house rules that ESLint cannot see. The rules themselves are in
 * CLAUDE.md and CONTRIBUTING.md; the exception list is scripts/rule-exceptions.json.
 *
 * 1. Component size. A component file (a `.tsx` under src/, tests and stories
 *    excluded) may not pass 500 lines. A file already over 500 is listed with
 *    its line count and may not grow. 300 is the target, and a file over 400 is
 *    reported without failing.
 * 2. Raw hex. No hex colour outside the token and palette files and the
 *    content script, which draws on Okta's page where the tokens do not exist.
 * 3. Shared stories. Every component in components/shared has a story beside it.
 * 4. Doc length. A doc in docs/ stays under its word limit, counted as `wc -w`
 *    counts. ADRs are not counted, and neither is the backlog, which is moving
 *    to issues.
 *
 * 5. No ticket ids. Source carries no `D-123` / `I-045` ticket id and no ADR
 *    number. A comment states the fact or points at the doc that owns it.
 *
 *   node scripts/check-rules.mjs          check
 *   node scripts/check-rules.mjs --list   also print every file over 400 lines
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const MAX_LINES = 500;
const STRETCH_LINES = 400;
const HEX_ALLOWED = ['src/sidepanel/theme/', 'src/content/'];
const SHARED = 'src/sidepanel/components/shared/';

const exceptions = JSON.parse(
  readFileSync(new URL('./rule-exceptions.json', import.meta.url), 'utf8'),
);
const tracked = execFileSync('git', ['ls-files', 'src'], { encoding: 'utf8' })
  .split('\n')
  .filter((file) => /\.tsx?$/.test(file) && !/\.(test|spec|stories)\./.test(file))
  .filter((file) => existsSync(file));

const failures = [];
const overStretch = [];

for (const file of tracked) {
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');

  if (file.endsWith('.tsx')) {
    const count = text.endsWith('\n') ? lines.length - 1 : lines.length;
    const locked = exceptions.componentsOverMax[file];
    if (count > MAX_LINES && locked === undefined) {
      failures.push(`${file}: ${count} lines. The maximum for a component is ${MAX_LINES}.`);
    } else if (locked !== undefined && count > locked) {
      failures.push(
        `${file}: ${count} lines, locked at ${locked}. It may not grow; split it instead.`,
      );
    } else if (locked !== undefined && count <= MAX_LINES) {
      failures.push(`${file}: now ${count} lines. Remove it from rule-exceptions.json.`);
    }
    if (count > STRETCH_LINES) overStretch.push(`${String(count).padStart(5)}  ${file}`);
  }

  if (!HEX_ALLOWED.some((prefix) => file.startsWith(prefix))) {
    lines.forEach((line, index) => {
      const code = line.replace(/\/\/.*$/, '');
      if (/^\s*(\*|\/\*)/.test(code)) return;
      if (/#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/.test(code)) {
        failures.push(`${file}:${index + 1}: raw hex colour. Use a design token.`);
      }
    });
  }

  if (
    file.startsWith(SHARED) &&
    file.endsWith('.tsx') &&
    !file.slice(SHARED.length).includes('/')
  ) {
    const story = file.replace(/\.tsx$/, '.stories.tsx');
    if (!existsSync(story)) failures.push(`${file}: no story beside it (${story}).`);
  }
}

const TICKET_ID = /(^|[^A-Za-z0-9_-])[DI]-[0-9]{2,3}([^0-9]|$)|ADR-?[0-9]{3,4}/;
const sources = execFileSync('git', ['ls-files', 'src', '.storybook', 'scripts'], {
  encoding: 'utf8',
})
  .split('\n')
  .filter((file) => /\.(tsx?|mjs|css)$/.test(file) && existsSync(file))
  .filter((file) => file !== 'scripts/check-rules.mjs');
for (const file of sources) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      if (TICKET_ID.test(line)) {
        failures.push(`${file}:${index + 1}: ticket id or ADR number. State the fact instead.`);
      }
    });
}

const docs = execFileSync('git', ['ls-files', 'docs/*.md'], { encoding: 'utf8' })
  .split('\n')
  .filter((file) => file && existsSync(file) && !exceptions.docsNotCounted.includes(file));
for (const file of docs) {
  const words = readFileSync(file, 'utf8').split(/\s+/).filter(Boolean).length;
  const limit = exceptions.docWordLimits[file] ?? exceptions.docWordLimits.default;
  if (words > limit) {
    failures.push(`${file}: ${words} words, limit ${limit}. Cut it; see docs/README.md.`);
  }
}

for (const file of Object.keys(exceptions.componentsOverMax)) {
  if (!tracked.includes(file)) {
    failures.push(`${file}: listed in rule-exceptions.json but no longer exists.`);
  }
}

if (process.argv.includes('--list')) {
  console.log(
    `Components over ${STRETCH_LINES} lines:\n${overStretch.sort().reverse().join('\n')}`,
  );
}
if (failures.length > 0) {
  console.error(failures.join('\n'));
  console.error(`\ncheck-rules: ${failures.length} problem(s).`);
  process.exit(1);
}
console.log(
  `check-rules: ${tracked.length} files pass. ${overStretch.length} components are over ${STRETCH_LINES} lines, ` +
    `${Object.keys(exceptions.componentsOverMax).length} of them locked over ${MAX_LINES}.`,
);
