/**
 * Link handling for the docs pages, shared by the generator (Node) and the
 * generated MDX wrappers (browser). Pure: no Node or DOM imports.
 * Rules: docs/docs-site.md.
 */

/** A markdown inline link: `[text](target)`, text captured so it can replace a dead link. */
const LINK = /\[((?:[^\]\\]|\\.)*)\]\(([^()\s]+)\)/g;

/** Resolve `target` against the directory of `fromSrc`; both are repo-relative posix paths. */
export function resolveRepoPath(fromSrc, target) {
  const parts = target.startsWith('/') ? [] : fromSrc.split('/').slice(0, -1);
  for (const seg of target.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

/** GitHub's heading-anchor algorithm, without its duplicate counter. */
export function slugify(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
    .replace(/ /g, '-');
}

/** The anchors a markdown document exposes, duplicates numbered the way GitHub numbers them. */
export function headingAnchors(markdown) {
  const seen = new Map();
  const anchors = new Set();
  for (const line of stripFences(markdown).split('\n')) {
    const m = /^#{1,6}\s+(.*?)\s*#*$/.exec(line);
    if (!m) continue;
    const text = m[1].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_]/g, '');
    const base = slugify(text);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    anchors.add(n === 0 ? base : `${base}-${n}`);
  }
  return anchors;
}

/** Blank out fenced code blocks, keeping every offset, so links inside them are ignored. */
export function stripFences(markdown) {
  let open = false;
  return markdown
    .split('\n')
    .map((line) => {
      const fence = /^\s*(```|~~~)/.test(line);
      if (fence) open = !open;
      return fence || open ? ' '.repeat(line.length) : line;
    })
    .join('\n');
}

/**
 * Classify one link target written in `fromSrc`.
 * @returns `{kind: 'external' | 'hash' | 'page' | 'repo', path, hash, id}`
 */
export function classifyLink(fromSrc, target, site) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return { kind: 'external' };
  if (target.startsWith('#')) return { kind: 'hash', hash: target.slice(1) };
  const cut = target.indexOf('#');
  const rawPath = cut === -1 ? target : target.slice(0, cut);
  const hash = cut === -1 ? '' : target.slice(cut + 1);
  const path = resolveRepoPath(fromSrc, rawPath);
  const section = hash && site.sections[`${path}#${hash}`];
  if (section) return { kind: 'page', path, hash: '', id: section };
  const id = site.pages[path];
  if (id) return { kind: 'page', path, hash, id };
  return { kind: 'repo', path, hash };
}

/** Every inline link in `markdown` outside code, as `{label, target, index, length}`. */
export function findLinks(markdown) {
  const masked = stripFences(markdown).replace(/`[^`\n]*`/g, (m) => ' '.repeat(m.length));
  return [...masked.matchAll(LINK)].map((m) => ({
    label: markdown.slice(m.index + 1, m.index + 1 + m[1].length),
    target: m[2],
    index: m.index,
    length: m[0].length,
  }));
}

/**
 * Rewrite a doc's relative links for the site: another doc becomes a Storybook
 * docs URL, a repo file becomes a link to the repository, and a link the
 * generator found dead becomes plain text.
 */
export function rewriteDocLinks(markdown, fromSrc, site) {
  const dead = new Set(site.dead[fromSrc] ?? []);
  let out = '';
  let at = 0;
  for (const link of findLinks(markdown)) {
    const c = classifyLink(fromSrc, link.target, site);
    const hash = c.hash ? `#${c.hash}` : '';
    let replacement = null;
    if (dead.has(link.target)) replacement = link.label;
    else if (c.kind === 'page') replacement = `[${link.label}](?path=/docs/${c.id}--docs${hash})`;
    else if (c.kind === 'repo')
      replacement = `[${link.label}](${site.repo}/blob/${site.branch}/${c.path}${hash})`;
    if (replacement === null) continue;
    out += markdown.slice(at, link.index) + replacement;
    at = link.index + link.length;
  }
  return out + markdown.slice(at);
}

/** The markdown without its leading `# Title` line; the page header draws the title instead. */
export function dropTitle(markdown) {
  return markdown.replace(/^\s*# .*\n+/, '');
}

/**
 * Join an inline code span that wraps across lines onto one line. Storybook's
 * renderer draws a code span holding a newline as a block inside the paragraph.
 */
export function joinCodeSpans(markdown) {
  const masked = stripFences(markdown);
  let out = '';
  let open = false;
  for (let i = 0; i < markdown.length; i++) {
    const ch = markdown[i];
    if (masked[i] === '`') {
      let run = 1;
      while (masked[i + run] === '`') run++;
      open = !open;
      out += markdown.slice(i, i + run);
      i += run - 1;
    } else if (ch === '\n' && open) {
      if (/^[ \t]*\n/.test(markdown.slice(i + 1))) {
        open = false;
        out += ch;
      } else {
        out += ' ';
        while (/[ \t]/.test(markdown[i + 1] ?? '')) i++;
      }
    } else {
      if (ch === '\n' && /^[ \t]*\n/.test(markdown.slice(i + 1))) open = false;
      out += ch;
    }
  }
  return out;
}
