/**
 * Where an Internals link points: a module page, an entry on it, a doc page,
 * or a file in the repository. Rules: docs/docs-site.md.
 */
import { classifyLink, findLinks, headingAnchors } from '../../lib/doc-links.mjs';

/** Storybook's id sanitiser, so a pinned id is already in its final form. */
export const sanitize = (s) =>
  s
    .toLowerCase()
    .replace(/[ ’–—―′¿'`~!@#$%^&*()_|+\-=?;:'",.<>{}[\]\\/]/gi, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

/** The in-site URL of a docs entry, optionally at an anchor. */
export const docsUrl = (id, anchor) => `?path=/docs/${id}--docs${anchor ? `#${anchor}` : ''}`;

/** The href from page `from` (or from no page) to `anchor` on page `to`. */
export function pageHref(to, anchor, from) {
  if (from && to === from) return anchor ? `#${anchor}` : '#';
  return docsUrl(to.id, anchor);
}

/**
 * Resolve doc paths for the "Explained in" line and for links in comments.
 * Uses the site generator's link map when it exists; otherwise each manifest
 * doc is `documentation-<slug>`.
 */
export function createDocResolver({ site, manifest, exists, readText, repo, branch, fail }) {
  const titles = new Map(manifest.docs.map((d) => [d.src, d.title]));
  const pages =
    site?.pages ?? Object.fromEntries(manifest.docs.map((d) => [d.src, `documentation-${d.slug}`]));
  const linkSite = { pages, sections: site?.sections ?? {}, dead: {}, repo, branch };
  const anchorCache = new Map();

  const sectionTitle = (docPath, hash) => {
    if (!anchorCache.has(docPath)) {
      const text = readText(docPath);
      const map = new Map();
      const seen = new Map();
      for (const line of text.split('\n')) {
        const m = /^#{1,6}\s+(.*?)\s*#*$/.exec(line);
        if (!m) continue;
        const label = m[1].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_]/g, '');
        const [anchor] = [...headingAnchors(`# ${label}`)];
        const n = seen.get(anchor) ?? 0;
        seen.set(anchor, n + 1);
        map.set(n === 0 ? anchor : `${anchor}-${n}`, label);
      }
      anchorCache.set(docPath, map);
    }
    return anchorCache.get(docPath).get(hash) ?? null;
  };

  /** `{label, section, href}` for a repo-relative doc path with an optional hash. */
  const doc = (docPath, hash, where) => {
    if (!exists(docPath)) {
      fail(`${where}: names ${docPath}, which does not exist`);
      return null;
    }
    let section = null;
    if (hash) {
      section = sectionTitle(docPath, hash);
      if (!section) fail(`${where}: ${docPath} has no section #${hash}`);
    }
    const c = classifyLink('', `/${docPath}${hash ? `#${hash}` : ''}`, linkSite);
    const href =
      c.kind === 'page'
        ? docsUrl(c.id, c.hash)
        : `${repo}/blob/${branch}/${docPath}${hash ? `#${hash}` : ''}`;
    return { label: titles.get(docPath) ?? docPath, section, href };
  };

  /** Rewrite the relative links in a run of comment prose written in `fromSrc`. */
  const prose = (text, fromSrc) => {
    let out = '';
    let at = 0;
    for (const link of findLinks(text)) {
      const c = classifyLink(fromSrc, link.target, linkSite);
      let target = null;
      if (c.kind === 'page') target = docsUrl(c.id, c.hash);
      else if (c.kind === 'repo') {
        if (!exists(c.path)) {
          fail(`${fromSrc}: link to ${link.target} names no file`);
          continue;
        }
        target = `${repo}/blob/${branch}/${c.path}${c.hash ? `#${c.hash}` : ''}`;
      }
      if (!target) continue;
      out += `${text.slice(at, link.index)}[${link.label}](${target})`;
      at = link.index + link.length;
    }
    return out + text.slice(at);
  };

  return { doc, prose };
}
