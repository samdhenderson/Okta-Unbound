#!/usr/bin/env node
/**
 * Checks the version before a build is released.
 *
 *   node scripts/check-version.mjs            package.json holds a plain x.y.z
 *   node scripts/check-version.mjs v0.12.0    and the tag names that same version
 *   node scripts/check-version.mjs v0.12.0 --dist   and so does dist/manifest.json
 *
 * The process is described in docs/development.md, "Versioning and releases".
 */
import { readFileSync } from 'node:fs';

const [tag, flag] = process.argv.slice(2);
const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const fail = (message) => {
  console.error(`check-version: ${message}`);
  process.exit(1);
};

const { version } = read('package.json');
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  fail(`package.json version "${version}" is not a plain x.y.z number.`);
}
if (tag !== undefined && tag !== `v${version}`) {
  fail(`tag "${tag}" does not match package.json, which expects "v${version}".`);
}
if (flag === '--dist') {
  const built = read('dist/manifest.json').version;
  if (built !== version) {
    fail(`dist/manifest.json is version "${built}", package.json is "${version}".`);
  }
}
console.log(`check-version: ${version}${tag ? ` matches ${tag}` : ''}`);
