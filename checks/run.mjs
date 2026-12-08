// Checks for the agents branch. Run from the branch root:
//   node checks/run.mjs --main <path to a checkout of main>
// Fails on: a repo path the files cite that main lacks, skill frontmatter outside the
// Agent Skills spec, a rules file over budget, tool-specific wording in shared files,
// and settings or files that could run code or redirect credentials on a contributor's
// machine. It also assembles both targets with main's own setup code.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const mainArg = process.argv.indexOf('--main');
if (mainArg === -1 || !process.argv[mainArg + 1]) {
  console.error('Usage: node checks/run.mjs --main <path to a checkout of main>');
  process.exit(2);
}
const main = path.resolve(process.argv[mainArg + 1]);
const branch = process.cwd();
if (!existsSync(path.join(branch, 'rules', 'core.md'))) {
  console.error('Run this from the root of the agents branch.');
  process.exit(2);
}

const failures = [];
const fail = (msg) => failures.push(msg);

/** Every file on the branch, as POSIX paths. */
function walk(dir = '', out = []) {
  for (const name of readdirSync(path.join(branch, dir))) {
    if (name === '.git' || name === 'node_modules') continue;
    const p = dir ? `${dir}/${name}` : name;
    if (statSync(path.join(branch, p)).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const files = walk();
const read = (p) => readFileSync(path.join(branch, p), 'utf8');
const markdown = files.filter((p) => p.endsWith('.md') && /^(rules|skills|claude)\//.test(p));

// 1. Cited repo paths exist on main (and `path:LINE` citations fit the file).
const CANDIDATE =
  /(?<![\w./:@~{-])((?:src|docs|scripts|\.storybook|\.github)\/[\w.\-/]*|vite[\w.-]*\.(?:ts|mts|js)|(?:CONTRIBUTING|README|PRIVACY|LICENSE|SECURITY)\.md)(?::(\d+)(?:-(\d+))?)?/g;
let cited = 0;
const ignoredOnMain = (p) => spawnSync('git', ['check-ignore', '-q', '--no-index', p], { cwd: main }).status === 0;
const resolves = (p) =>
  [p, `${p}.ts`, `${p}.tsx`, `${p}/index.ts`, `${p}/index.tsx`].map((x) => path.join(main, x)).find((x) => existsSync(x));
for (const file of markdown) {
  let fenced = false;
  read(file)
    .split('\n')
    .forEach((line, i) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fenced = !fenced;
        return;
      }
      if (fenced) return;
      for (const m of line.matchAll(CANDIDATE)) {
        const next = line[m.index + m[0].length];
        if (next !== undefined && /[*?[{<]/.test(next)) continue;
        const p = m[1].replace(/[.,;:)\]]+$/, '').replace(/\/$/, '');
        if (!p || /[*?[{<>]/.test(p) || /\/(…|\.\.\.)$/.test(p)) continue;
        if (ignoredOnMain(p)) continue; // generated, so absent from a fresh checkout
        cited++;
        const real = resolves(p);
        if (!real) {
          fail(`${file}:${i + 1}: main has no ${p}`);
          continue;
        }
        if (m[2] !== undefined && statSync(real).isFile()) {
          const lines = readFileSync(real, 'utf8').replace(/\n$/, '').split('\n').length;
          const need = Number(m[3] ?? m[2]);
          if (need > lines) fail(`${file}:${i + 1}: ${p} has ${lines} lines, not ${need}`);
        }
      }
    });
}

for (const p of files.filter((f) => /^rules\/areas\/.+\.md$/.test(f))) {
  const folder = p.slice('rules/areas/'.length, -3);
  if (!existsSync(path.join(main, folder))) fail(`${p}: main has no ${folder}/`);
}

// 2. Skill frontmatter stays inside the Agent Skills spec.
const SPEC_KEYS = new Set(['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools']);
const frontmatter = (md) => /^---\n([\s\S]*?)\n---\n/.exec(md)?.[1] ?? null;
function field(fm, key) {
  const lines = fm.split('\n');
  const i = lines.findIndex((l) => l.startsWith(`${key}:`));
  if (i === -1) return null;
  const inline = lines[i].slice(key.length + 1).trim();
  if (inline && !/^[>|][-+]?$/.test(inline)) return inline.replace(/^(['"])(.*)\1$/, '$2');
  const out = [];
  for (const l of lines.slice(i + 1)) {
    if (!/^\s+\S/.test(l)) break;
    out.push(l.trim());
  }
  return out.join(' ');
}
const skillDirs = readdirSync(path.join(branch, 'skills')).filter((d) => statSync(path.join(branch, 'skills', d)).isDirectory());
for (const dir of skillDirs) {
  const p = `skills/${dir}/SKILL.md`;
  if (!existsSync(path.join(branch, p))) {
    fail(`${p} is missing`);
    continue;
  }
  const fm = frontmatter(read(p));
  if (!fm) {
    fail(`${p}: no frontmatter`);
    continue;
  }
  for (const key of fm.split('\n').filter((l) => /^\S/.test(l)).map((l) => l.split(':')[0])) {
    if (!SPEC_KEYS.has(key)) fail(`${p}: frontmatter key "${key}" is outside the Agent Skills spec`);
  }
  const name = field(fm, 'name');
  const description = field(fm, 'description') ?? '';
  if (name !== dir) fail(`${p}: name "${name}" does not match its folder`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(dir) || dir.length > 64) fail(`${p}: folder name is not a valid skill name`);
  if (!description || description.length > 1024) fail(`${p}: description is ${description.length} characters (1 to 1,024)`);
}
for (const p of files.filter((f) => /^claude\/agents\/[^/]+\.md$/.test(f))) {
  const fm = frontmatter(read(p));
  const name = fm && field(fm, 'name');
  if (!name || `claude/agents/${name}.md` !== p) fail(`${p}: name must match the file name (it becomes a skill name)`);
  if (skillDirs.includes(name)) fail(`${p}: a skill already has the name ${name}`);
  const d = (fm && field(fm, 'description')) ?? '';
  if (!d || d.length > 1024) fail(`${p}: description is ${d.length} characters (1 to 1,024)`);
}

// 3. Shared files name no tool's files; tokens say which file each tool installs.
const TOOL_WORDING = /\b(CLAUDE(\.local)?\.md|AGENTS\.md)\b|(?<![\w-])\.claude\/|(?<![\w-])\.agents\//;
for (const p of files.filter((f) => /^(rules|skills)\//.test(f))) {
  read(p)
    .split('\n')
    .forEach((line, i) => {
      if (TOOL_WORDING.test(line)) fail(`${p}:${i + 1}: names a tool's file; use {{rules}} or {{area:<folder>}}`);
    });
}

// 4. Nothing that can run code or redirect credentials, except the reviewed hooks.
const BANNED_FILES = /(^|\/)(\.mcp\.json|\.env[^/]*|settings\.local\.json|CLAUDE\.local\.md)$/;
for (const p of files) if (BANNED_FILES.test(p)) fail(`${p}: this file may not live on the branch`);
const settingsText = read('claude/settings.json');
const settings = JSON.parse(settingsText);
const BANNED_KEYS = [
  'env', 'apiKeyHelper', 'awsAuthRefresh', 'awsCredentialExport', 'otelHeadersHelper', 'statusLine',
  'enableAllProjectMcpServers', 'enabledMcpjsonServers', 'mcpServers', 'additionalDirectories', 'forceLoginMethod',
];
for (const k of BANNED_KEYS) if (k in settings) fail(`claude/settings.json: "${k}" is not allowed`);
if (settings.permissions?.defaultMode) fail('claude/settings.json: permissions.defaultMode is not allowed');
if (settings.permissions?.additionalDirectories) fail('claude/settings.json: permissions.additionalDirectories is not allowed');
if (/ANTHROPIC_|bypassPermissions|dangerously/i.test(settingsText)) fail('claude/settings.json: names a credential, base URL or permission bypass');
for (const [event, groups] of Object.entries(settings.hooks ?? {})) {
  for (const group of groups) {
    for (const h of group.hooks ?? []) {
      const script = h.args?.[0] ?? '';
      const m = /^\$\{CLAUDE_PROJECT_DIR\}\/\.claude\/hooks\/([\w-]+\.mjs)$/.exec(script);
      if (h.type !== 'command' || h.command !== 'node' || !m || h.args.length > 2 || !files.includes(`claude/hooks/${m[1]}`)) {
        fail(`claude/settings.json: a ${event} hook must run \`node\` on a script in claude/hooks/ (found ${JSON.stringify(h)})`);
      }
    }
  }
}

// 5. Both targets assemble with main's setup code, within budget.
const lib = path.join(main, 'scripts', 'setup-agents', 'lib.mjs');
if (!existsSync(lib)) {
  fail(`${lib} is missing: main has no setup script to assemble with`);
} else {
  const { assemble } = await import(pathToFileURL(lib).href);
  const source = new Map(files.map((p) => [p, readFileSync(path.join(branch, p))]));
  for (const target of ['claude', 'agents']) {
    try {
      const out = assemble(target, source);
      const root = target === 'claude' ? 'CLAUDE.md' : 'AGENTS.md';
      const bytes = Buffer.byteLength(out.get(root));
      const limit = target === 'claude' ? 16_000 : 32 * 1024;
      if (bytes > limit) fail(`${root} is ${bytes} bytes; the budget is ${limit}`);
      console.log(`${target}: ${out.size} files, ${root} ${bytes} bytes`);
    } catch (e) {
      fail(`${target} does not assemble: ${e.message}`);
    }
  }
}

if (failures.length) {
  console.error(failures.map((f) => `✗ ${f}`).join('\n'));
  process.exit(1);
}
console.log(`OK: ${cited} cited paths, ${skillDirs.length} skills, settings and both targets checked against ${main}`);
