#!/usr/bin/env node
/**
 * Checks five house rules that ESLint cannot see. The rules themselves are in
 * CONTRIBUTING.md; the doc word limits are in scripts/rule-exceptions.json.
 *
 * 1. Component size. A component file (a `.tsx` under src/, tests and stories
 *    excluded) may not pass 500 lines. 300 is the target, and a file over 400
 *    is reported without failing.
 * 2. Raw hex. No hex colour outside the token and palette files and the
 *    content script, which draws on Okta's page where the tokens do not exist.
 *    TypeScript and CSS under src/ are scanned, and so are the .ts, .tsx, .mjs,
 *    .js, .css and .html files in .storybook/ outside its scripts/ tooling.
 *    Under src/ a CSS hex is allowed only inside an `@theme` block (`@theme {`
 *    or `@theme static {`), which is where tokens are defined. Comments are
 *    skipped.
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
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/;

/**
 * Returns each CSS line with comments and `@theme` block contents blanked, so
 * what remains is the code where a raw hex is not allowed.
 */
function cssOutsideTheme(text, themeAllowed = true) {
  let depth = 0;
  let themeDepth = null;
  let inComment = false;
  let prelude = '';
  return text.split('\n').map((line) => {
    let visible = '';
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inComment) {
        if (ch === '*' && line[i + 1] === '/') {
          inComment = false;
          i++;
        }
        continue;
      }
      if (ch === '/' && line[i + 1] === '*') {
        inComment = true;
        i++;
        continue;
      }
      if (ch === '{') {
        if (themeAllowed && themeDepth === null && /^\s*@theme\b/.test(prelude)) {
          themeDepth = depth + 1;
        }
        depth++;
        prelude = '';
      } else if (ch === '}') {
        depth--;
        if (themeDepth !== null && depth < themeDepth) themeDepth = null;
        prelude = '';
      } else if (ch === ';') {
        prelude = '';
      } else {
        prelude += ch;
      }
      visible += themeDepth === null ? ch : ' ';
    }
    prelude += ' ';
    return visible;
  });
}

const STORYBOOK_HEX = /^\.storybook\/(?!scripts\/).*\.(tsx?|mjs|js|css|html)$/;

/** Blanks `<!-- ... -->` comments, keeping line breaks so line numbers hold. */
function htmlWithoutComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' '));
}

/** Lines of a `.storybook/` file that carry a raw hex outside a comment. */
function storybookHexLines(file, text) {
  if (file.endsWith('.css')) return cssOutsideTheme(text, false);
  const source = file.endsWith('.html') ? htmlWithoutComments(text) : text;
  return source.split('\n').map((line) => {
    const code = line.replace(/\/\/.*$/, '');
    return /^\s*(\*|\/\*)/.test(code) ? '' : code;
  });
}

const exceptions = JSON.parse(
  readFileSync(new URL('./rule-exceptions.json', import.meta.url), 'utf8'),
);
const tracked = execFileSync('git', ['ls-files', 'src'], { encoding: 'utf8' })
  .split('\n')
  .filter((file) => /\.(tsx?|css)$/.test(file) && !/\.(test|spec|stories)\./.test(file))
  .filter((file) => existsSync(file));

const failures = [];
const overStretch = [];

for (const file of tracked) {
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');

  if (file.endsWith('.tsx')) {
    const count = text.endsWith('\n') ? lines.length - 1 : lines.length;
    if (count > MAX_LINES) {
      failures.push(`${file}: ${count} lines. The maximum for a component is ${MAX_LINES}.`);
    }
    if (count > STRETCH_LINES) overStretch.push(`${String(count).padStart(5)}  ${file}`);
  }

  if (file.endsWith('.css')) {
    if (!HEX_ALLOWED.some((prefix) => file.startsWith(prefix))) {
      cssOutsideTheme(text).forEach((code, index) => {
        if (HEX.test(code)) {
          failures.push(`${file}:${index + 1}: raw hex colour outside @theme. Use a design token.`);
        }
      });
    }
  } else if (!HEX_ALLOWED.some((prefix) => file.startsWith(prefix))) {
    lines.forEach((line, index) => {
      const code = line.replace(/\/\/.*$/, '');
      if (/^\s*(\*|\/\*)/.test(code)) return;
      if (HEX.test(code)) {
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

for (const file of execFileSync('git', ['ls-files', '.storybook'], { encoding: 'utf8' })
  .split('\n')
  .filter((file) => STORYBOOK_HEX.test(file) && existsSync(file))) {
  storybookHexLines(file, readFileSync(file, 'utf8')).forEach((code, index) => {
    if (HEX.test(code)) failures.push(`${file}:${index + 1}: raw hex colour. Use a design token.`);
  });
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
  `check-rules: ${tracked.length} files pass. ${overStretch.length} components are over ${STRETCH_LINES} lines.`,
);
