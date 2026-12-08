#!/usr/bin/env node
// PreToolUse guard for file edits: never write a .env file. Exit 2 blocks and shows stderr to Claude.
import path from 'node:path';

let data = '';
for await (const chunk of process.stdin) data += chunk;
const input = JSON.parse(data || '{}');
const file = input?.tool_input?.file_path ?? input?.tool_input?.notebook_path;
if (typeof file === 'string' && /^\.env/.test(path.basename(file))) {
  process.stderr.write(`Blocked by .claude/hooks/env-guard.mjs: ${path.basename(file)} may hold secrets; agents don't write .env files.\n`);
  process.exit(2);
}
process.exit(0);
