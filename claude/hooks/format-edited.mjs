#!/usr/bin/env node
// PostToolUse: format and lint the one file just edited, mirroring lint-staged.
// Exit 2 only when ESLint errors remain; stderr then goes back to Claude. The edit itself has already happened.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

let data = '';
for await (const chunk of process.stdin) data += chunk;
const input = JSON.parse(data || '{}');
const file = input?.tool_input?.file_path;
if (typeof file !== 'string' || !existsSync(file)) process.exit(0);

// The project root is the nearest ancestor holding package.json and a local prettier.
let root = path.dirname(path.resolve(file));
while (!existsSync(path.join(root, 'package.json')) || !existsSync(path.join(root, 'node_modules', 'prettier'))) {
  const up = path.dirname(root);
  if (up === root) process.exit(0);
  root = up;
}
const rel = path.relative(root, file).split(path.sep).join('/');
const ext = path.extname(file);
const run = (script, args) =>
  spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, encoding: 'utf8', timeout: 60_000 });

let eslintErrors = '';
if (rel.startsWith('src/') && (ext === '.ts' || ext === '.tsx')) {
  const lint = run('node_modules/eslint/bin/eslint.js', ['--fix', '--quiet', '--no-warn-ignored', rel]);
  if (lint.status === 1) eslintErrors = (lint.stdout || lint.stderr).trim().slice(0, 4000);
}
if (['.ts', '.tsx', '.json', '.css', '.md'].includes(ext)) {
  run('node_modules/prettier/bin/prettier.cjs', ['--write', '--log-level', 'silent', rel]);
}
if (eslintErrors) {
  process.stderr.write(`ESLint errors in ${rel} (run by .claude/hooks/format-edited.mjs):\n${eslintErrors}\n`);
  process.exit(2);
}
process.exit(0);
