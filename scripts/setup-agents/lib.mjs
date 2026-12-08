/**
 * Pure logic for scripts/setup-agents.mjs: assemble a tool's agent files from the
 * `agents` branch source, check output paths, and plan writes against the manifest.
 * No I/O here, so every rule is unit-tested in lib.test.mjs.
 */
import { createHash } from 'node:crypto';

export const TARGETS = ['claude', 'agents'];

/** Files and folders a target may write, relative to the repo root. */
const ALLOWED = {
  claude: [
    /^CLAUDE\.md$/,
    /^src\/[a-z0-9-]+(\/[a-z0-9-]+)*\/CLAUDE\.md$/,
    /^\.claude\/(skills|agents|hooks)\//,
    /^\.claude\/settings\.json$/,
    /^\.worktreeinclude$/,
  ],
  agents: [/^AGENTS\.md$/, /^\.agents\/skills\//],
};

/** Never written, deleted or overwritten, whatever the source says. */
const PROTECTED = [
  /(^|\/)[^/]*\.local\.[^/]*$/,
  /^\.claude\/worktrees\//,
  /^\.claude\/research\//,
  /^\.agents-setup\//,
];

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

/** Why `p` may not be written by `target`, or null when it may. */
export function rejectPath(target, p) {
  if (typeof p !== 'string' || p === '') return 'empty path';
  if (p.includes('\\')) return 'backslash in path';
  if (p.startsWith('/') || /^[a-zA-Z]:/.test(p)) return 'absolute path';
  if (p.includes(':')) return 'colon in path';
  const parts = p.split('/');
  for (const part of parts) {
    if (part === '' || part === '.' || part === '..') return 'empty, . or .. segment';
    if (WINDOWS_RESERVED.test(part)) return `Windows reserved name ${part}`;
    if (/[. ]$/.test(part)) return 'segment ends in a dot or space';
    if (/[<>"|?*\u0000-\u001f]/.test(part)) return 'character not allowed on Windows';
  }
  if (PROTECTED.some((re) => re.test(p))) return 'protected path';
  if (!ALLOWED[target]?.some((re) => re.test(p))) return `not an output of the ${target} target`;
  return null;
}

/** Throw when any output is rejected, or two outputs differ only by case. */
export function assertOutputs(target, outputs) {
  const seen = new Map();
  for (const p of outputs.keys()) {
    const why = rejectPath(target, p);
    if (why) throw new Error(`Refusing to write ${p}: ${why}.`);
    const folded = p.toLowerCase();
    if (seen.has(folded))
      throw new Error(`Refusing to write ${p}: differs from ${seen.get(folded)} only by case.`);
    seen.set(folded, p);
  }
}

/** sha256 of the content with CRLF folded to LF, so git's autocrlf never reads as an edit. */
export function hashContent(content) {
  const text = Buffer.isBuffer(content) ? content.toString('utf8') : String(content);
  return createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
}

const text = (source, p) => {
  const v = source.get(p);
  if (v === undefined) throw new Error(`The agents source has no ${p}.`);
  return Buffer.isBuffer(v) ? v.toString('utf8') : v;
};

const join = (...parts) => parts.map((s) => s.replace(/\s+$/, '')).join('\n\n') + '\n';

/** `rules/areas/src/content.md` → `src/content`. */
const areaFolder = (p) => p.slice('rules/areas/'.length, -'.md'.length);

function areas(source) {
  return [...source.keys()].filter((p) => /^rules\/areas\/.+\.md$/.test(p)).sort();
}

/** Push every Markdown heading in `body` down by `levels`, outside fenced code. */
export function demoteHeadings(body, levels) {
  let fenced = false;
  return body
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
      if (fenced || !/^#{1,6} /.test(line)) return line;
      return '#'.repeat(levels) + line;
    })
    .join('\n');
}

/** Split `---` frontmatter from a Markdown file. Returns null fields when absent. */
export function splitFrontmatter(md) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(md.replace(/\r\n/g, '\n'));
  if (!m) return { frontmatter: null, body: md };
  return { frontmatter: m[1], body: md.slice(m[0].length) };
}

/** Read a top-level scalar from simple YAML frontmatter (single line or folded `>`). */
export function frontmatterField(frontmatter, key) {
  const lines = frontmatter.split('\n');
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

/** A Claude subagent file as an Agent Skills SKILL.md with the same name. */
export function agentAsSkill(md) {
  const { frontmatter, body } = splitFrontmatter(md);
  if (!frontmatter) throw new Error('A reviewer file has no frontmatter.');
  const name = frontmatterField(frontmatter, 'name');
  const description = frontmatterField(frontmatter, 'description');
  if (!name || !description) throw new Error('A reviewer file lacks name or description.');
  return `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n${body}`;
}

/**
 * Fill the tokens shared files use to name a rules file, which differs by target:
 * `{{rules}}` is the root rules file; `{{area:src/content}}` is that folder's area rules.
 * An unknown token, or an area the source does not have, fails the build.
 */
export function fillTokens(target, md, areaFolders, where) {
  return md.replace(/\{\{([a-z]+(?::[^{}\s]+)?)\}\}/g, (whole, token) => {
    if (token === 'rules') return target === 'claude' ? '`CLAUDE.md`' : '`AGENTS.md`';
    const m = /^area:(.+)$/.exec(token);
    if (m && areaFolders.includes(m[1])) {
      return target === 'claude'
        ? `\`${m[1]}/CLAUDE.md\``
        : `the \`${m[1]}/\` area rules in \`AGENTS.md\``;
    }
    throw new Error(`${where}: unknown token ${whole}.`);
  });
}

const isHookTestFile = (p) => /\.test\.mjs$/.test(p) || p.includes('/fixtures/');

/**
 * Build one target's files from the branch source.
 * @param {'claude'|'agents'} target
 * @param {Map<string, string|Buffer>} source paths relative to the branch root
 * @returns {Map<string, string|Buffer>} paths relative to the repo root
 */
export function assemble(target, source) {
  const out = new Map();
  const copy = (fromPrefix, toPrefix, skip = () => false) => {
    for (const [p, v] of source) {
      if (p.startsWith(fromPrefix) && !skip(p)) out.set(toPrefix + p.slice(fromPrefix.length), v);
    }
  };
  const core = text(source, 'rules/core.md');

  if (target === 'claude') {
    out.set('CLAUDE.md', join(core, text(source, 'claude/tail.md')));
    for (const a of areas(source)) out.set(`${areaFolder(a)}/CLAUDE.md`, text(source, a));
    copy('skills/', '.claude/skills/');
    copy('claude/agents/', '.claude/agents/');
    copy('claude/hooks/', '.claude/hooks/', isHookTestFile);
    out.set('.claude/settings.json', text(source, 'claude/settings.json'));
    out.set('.worktreeinclude', worktreeInclude(out));
  } else if (target === 'agents') {
    const sections = areas(source).map((a) => demoteHeadings(text(source, a), 2).trim());
    const areaPart = sections.length
      ? join(
          '## Area rules',
          'Each section applies only to files under its folder, on top of the rules above.',
          ...sections,
        )
      : '';
    out.set('AGENTS.md', areaPart ? join(core, areaPart) : join(core));
    copy('skills/', '.agents/skills/');
    for (const [p, v] of source) {
      const m = /^claude\/agents\/([a-z0-9-]+)\.md$/.exec(p);
      if (m) out.set(`.agents/skills/${m[1]}/SKILL.md`, agentAsSkill(text(source, p)));
    }
  } else {
    throw new Error(`Unknown target "${target}". Use one of: ${TARGETS.join(', ')}.`);
  }
  const folders = areas(source).map(areaFolder);
  for (const [p, v] of out) {
    if (p.endsWith('.md'))
      out.set(p, fillTokens(target, Buffer.isBuffer(v) ? v.toString('utf8') : v, folders, p));
  }
  assertOutputs(target, out);
  return out;
}

/** gitignore-style list Claude Code reads to copy these ignored files into its worktrees. */
function worktreeInclude(out) {
  const lines = [
    '/CLAUDE.md',
    '/CLAUDE.local.md',
    '/.claude/settings.json',
    '/.claude/settings.local.json',
  ];
  for (const dir of ['skills', 'agents', 'hooks']) lines.push(`/.claude/${dir}/`);
  for (const p of [...out.keys()].sort()) if (/^src\/.+\/CLAUDE\.md$/.test(p)) lines.push(`/${p}`);
  return lines.join('\n') + '\n';
}

/**
 * Decide, per file, what a run does. Three-way: the manifest's hash is the base, the
 * file on disk is "ours", the assembled output is "theirs".
 * @param {Map<string, string|Buffer>} outputs assembled files
 * @param {Map<string, string|null>} disk current hash per path (null when absent), for
 *   every output path and every path in `recorded`
 * @param {Record<string, string>} recorded the manifest's files for this target
 * @returns {{ actions: Array<{path: string, action: string, note?: string}>, files: Record<string,string> }}
 */
export function planRun(outputs, disk, recorded = {}) {
  const actions = [];
  const files = {};
  for (const [p, content] of [...outputs].sort(([a], [b]) => a.localeCompare(b))) {
    const up = hashContent(content);
    const here = disk.get(p) ?? null;
    const base = recorded[p];
    files[p] = up;
    if (here === null) actions.push({ path: p, action: base ? 'restore' : 'create' });
    else if (here === up) actions.push({ path: p, action: 'unchanged' });
    else if (base === undefined)
      actions.push({
        path: p,
        action: 'conflict',
        note: 'exists and differs; this setup did not write it',
      });
    else if (here === base) actions.push({ path: p, action: 'update' });
    else if (up === base) {
      actions.push({ path: p, action: 'keep-local', note: 'edited here; unchanged upstream' });
      files[p] = base;
    } else actions.push({ path: p, action: 'conflict', note: 'edited here and changed upstream' });
  }
  for (const p of Object.keys(recorded).sort()) {
    if (outputs.has(p)) continue;
    const here = disk.get(p) ?? null;
    if (here === null) continue;
    if (here === recorded[p]) actions.push({ path: p, action: 'delete' });
    else
      actions.push({
        path: p,
        action: 'leave',
        note: 'gone upstream but edited here; left in place',
      });
  }
  return { actions, files };
}

/** Paths a tracked file may not name, so the repo stands without the agent files. */
export const AGENT_FILE_PATTERN =
  /\bCLAUDE(?:\.local)?\.md\b|\bAGENTS\.md\b|(?<![\w-])\.claude\/|(?<![\w-])\.agents\//;

/** Tracked files that may name them: this setup and the one contributor pointer. */
export const MAY_CITE = [
  /^scripts\/setup-agents(\.mjs$|\/)/,
  /^package\.json$/,
  /^\.gitignore$/,
  /^CONTRIBUTING\.md$/,
];

/** `file:line: text` for each line of a tracked file that names an agent file. */
export function findCites(path, content) {
  if (MAY_CITE.some((re) => re.test(path))) return [];
  const body = Buffer.isBuffer(content) ? content : Buffer.from(content);
  if (body.includes(0)) return [];
  const hits = [];
  body
    .toString('utf8')
    .split('\n')
    .forEach((line, i) => {
      if (AGENT_FILE_PATTERN.test(line))
        hits.push(`${path}:${i + 1}: ${line.trim().slice(0, 120)}`);
    });
  return hits;
}

/** `git+https://github.com/o/r.git` → `https://github.com/o/r.git`. */
export function canonicalUrl(repository) {
  const raw = typeof repository === 'string' ? repository : repository?.url;
  if (!raw) throw new Error('package.json has no repository.url.');
  return raw.replace(/^git\+/, '');
}

/** Parse argv into options. Throws on anything unknown. */
export function parseArgs(argv) {
  const opts = {
    target: null,
    from: null,
    pr: null,
    ref: null,
    out: null,
    dryRun: false,
    force: false,
    yes: false,
    checkTracked: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value.`);
      return v;
    };
    if (a === '--from') opts.from = value();
    else if (a === '--pr') opts.pr = value();
    else if (a === '--ref') opts.ref = value();
    else if (a === '--out') opts.out = value();
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--force') opts.force = true;
    else if (a === '--yes') opts.yes = true;
    else if (a === '--check-tracked') opts.checkTracked = true;
    else if (!a.startsWith('-') && !opts.target) opts.target = a;
    else throw new Error(`Unknown argument ${a}.`);
  }
  if (opts.checkTracked) return opts;
  if (!TARGETS.includes(opts.target)) throw new Error(`Name a target: ${TARGETS.join(' or ')}.`);
  if ([opts.from, opts.pr, opts.ref].filter(Boolean).length > 1)
    throw new Error('Use at most one of --from, --pr and --ref.');
  if (opts.pr !== null && !/^[1-9][0-9]*$/.test(opts.pr))
    throw new Error('--pr takes a pull request number.');
  if (opts.ref !== null && !/^[0-9a-f]{40}$/.test(opts.ref))
    throw new Error('--ref takes a full 40-character commit sha.');
  return opts;
}
