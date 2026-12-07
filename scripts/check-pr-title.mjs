#!/usr/bin/env node
/**
 * Checks that a pull request title is a conventional commit subject.
 *
 *   PR_TITLE='feat(rules): edit a rule in place' node scripts/check-pr-title.mjs
 *
 * The title comes from the PR_TITLE environment variable, never from argv, so a
 * title written by a stranger is only ever read as text. Squash-merging makes
 * the title the commit subject on main. The rules are in CONTRIBUTING.md.
 */
const TYPES = ['feat', 'fix', 'docs', 'chore', 'refactor', 'perf', 'test', 'ci', 'build'];
const MAX_LENGTH = 100;

const title = process.env.PR_TITLE ?? '';
const fail = (message) => {
  console.error(`check-pr-title: ${message}`);
  console.error(`  title: ${JSON.stringify(title)}`);
  console.error(
    '  expected: type(scope): description, for example "fix(rules): keep the cursor on save"',
  );
  console.error(`  types: ${TYPES.join(', ')}`);
  process.exit(1);
};

const match = /^([a-z]+)\(([a-z0-9-]+)\): (\S.*)$/.exec(title);
if (!match) {
  fail('the title is not "type(scope): description" with a lower-case scope.');
}
const [, type, , description] = match;
if (!TYPES.includes(type)) {
  fail(`"${type}" is not an allowed type.`);
}
if (!/^[a-z0-9`]/.test(description)) {
  fail('the description starts with a lower-case letter, a digit or a backtick.');
}
if (description.endsWith('.')) {
  fail('the description has no trailing period.');
}
if (title.length > MAX_LENGTH) {
  fail(`the title is ${title.length} characters; the limit is ${MAX_LENGTH}.`);
}
console.log(`check-pr-title: ok (${type})`);
