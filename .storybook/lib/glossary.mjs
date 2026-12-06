/**
 * The glossary on the docs site: parse `docs/README.md`'s Glossary section, check
 * the manifest's matching policy, and find glossary terms in prose. Pure, shared by
 * the generator (Node) and `DocMarkdown` (browser). Rules: docs/docs-site.md.
 */
import { resolveRepoPath, slugify } from './doc-links.mjs';

/** `- **term[, alias]**: definition`, one per line under a `###` category. */
const ENTRY = /^- \*\*([^*]+)\*\*: (.+)$/;
/** The owner link an entry closes a sentence with: `([page.md](./page.md))`. */
const OWNER = / ?\(\[([^\]]+)\]\(([^)\s]+)\)\)/g;
const INLINE_LINK = /\[[^\]]*\]\([^)]*\)/;
/** A trailing article orders the entry ("boundary, the"); it is not an alias. */
const ARTICLES = new Set(['the', 'a', 'an']);

const WORD = '[\\p{L}\\p{N}_\\-]';
const BEFORE = `(?<!${WORD})`;
const AFTER = `(?!${WORD}|[./@][\\p{L}\\p{N}])`;

/**
 * Read the glossary section (`### Category` headings and their entries).
 * @param section The section's markdown, from its `## ` heading to the next.
 * @param fromSrc The file it came from, to resolve owner links against.
 * @returns `{ intro, categories, entries, errors }`. An entry is
 *   `{ id, label, terms, category, definition, owners }`; `owners` are repo paths.
 */
export function parseGlossary(section, fromSrc) {
  const entries = [];
  const categories = [];
  const errors = [];
  const intro = [];
  const seenTerms = new Map();
  let category = null;

  section.split('\n').forEach((line, index) => {
    const where = `${fromSrc} glossary, line ${index + 1}`;
    if (/^## /.test(line) || line.trim() === '') return;
    const heading = /^### (.+)$/.exec(line);
    if (heading) {
      category = heading[1].trim();
      categories.push(category);
      return;
    }
    if (category === null) {
      if (line.startsWith('- ')) errors.push(`${where}: an entry before the first ### category`);
      else intro.push(line.trim());
      return;
    }
    const m = ENTRY.exec(line);
    if (!m) {
      errors.push(`${where}: not an entry of the form "- **term**: definition"`);
      return;
    }
    const names = m[1].split(',').map((t) => t.trim());
    const terms = names.filter((t, i) => !(i > 0 && ARTICLES.has(t.toLowerCase())));
    if (terms.some((t) => t === '')) {
      errors.push(`${where}: an empty term in "${m[1]}"`);
      return;
    }
    const owners = [];
    const definition = m[2]
      .replace(OWNER, (_, _label, target) => {
        const owner = resolveRepoPath(fromSrc, target.replace(/#.*$/, ''));
        if (!owners.includes(owner)) owners.push(owner);
        return '';
      })
      .trim();
    if (INLINE_LINK.test(definition)) {
      errors.push(`${where}: a link that is not a closing "([page.md](./page.md))" owner`);
    }
    if (!definition) errors.push(`${where}: "${m[1]}" has no definition`);
    for (const term of terms) {
      const key = term.toLowerCase();
      if (seenTerms.has(key)) errors.push(`${where}: "${term}" is already defined`);
      seenTerms.set(key, true);
    }
    entries.push({
      id: slugify(terms[0]),
      label: m[1].trim(),
      terms,
      category,
      definition,
      owners,
    });
  });

  return { intro: intro.join(' '), categories, entries, errors };
}

/**
 * Check the manifest's matching policy against the entries: every term it names
 * must be a glossary term, and every phrase must contain one.
 * @returns Error strings; empty when the policy is sound.
 */
export function checkPolicy(entries, policy) {
  const errors = [];
  const known = new Set(entries.flatMap((e) => e.terms.map((t) => t.toLowerCase())));
  const need = (term, where) => {
    if (!known.has(term.toLowerCase())) errors.push(`${where}: "${term}" is not a glossary term`);
  };
  for (const term of policy.skip?.everywhere ?? []) need(term, 'glossary.skip.everywhere');
  for (const [page, terms] of Object.entries(policy.skip?.onPage ?? {})) {
    for (const term of terms) need(term, `glossary.skip.onPage["${page}"]`);
  }
  for (const term of Object.keys(policy.forms ?? {})) need(term, 'glossary.forms');
  for (const term of policy.matchCase ?? []) need(term, 'glossary.matchCase');
  const matcher = compileMatcher(entries, { forms: policy.forms }, null);
  for (const phrase of policy.skip?.inPhrase ?? []) {
    if (scanTerms(phrase, matcher).length === 0) {
      errors.push(`glossary.skip.inPhrase: "${phrase}" contains no glossary term`);
    }
  }
  return errors;
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pattern = (text) => escape(text).replace(/\s+/g, '\\s+');
const fold = (text) => text.toLowerCase().replace(/\s+/g, ' ');

/**
 * The matcher for one page: every term and form of every entry that may be marked
 * there. An entry is left out on a page it cites as its owner, and where the
 * policy skips it.
 * @param page The page's site id, or `null` to match on no page in particular.
 */
export function compileMatcher(entries, policy, page) {
  const everywhere = new Set((policy.skip?.everywhere ?? []).map(fold));
  const onPage = new Set(((page && policy.skip?.onPage?.[page]) ?? []).map(fold));
  const matchCase = new Set((policy.matchCase ?? []).map(fold));
  const forms = Object.fromEntries(
    Object.entries(policy.forms ?? {}).map(([term, list]) => [fold(term), list]),
  );
  const lookup = new Map();
  for (const entry of entries) {
    if (page && entry.owners?.some((owner) => owner.id === page)) continue;
    for (const term of entry.terms) {
      const key = fold(term);
      if (everywhere.has(key) || onPage.has(key)) continue;
      for (const variant of [term, ...(forms[key] ?? [])]) {
        lookup.set(fold(variant), { id: entry.id, exact: matchCase.has(key) ? variant : null });
      }
    }
  }
  const variants = [...lookup.keys()].sort((a, b) => b.length - a.length);
  const phrases = policy.skip?.inPhrase ?? [];
  return {
    lookup,
    terms: variants.length
      ? new RegExp(`${BEFORE}(?:${variants.map(pattern).join('|')})${AFTER}`, 'giu')
      : null,
    phrases: phrases.length
      ? new RegExp(`${BEFORE}(?:${phrases.map(pattern).join('|')})${AFTER}`, 'giu')
      : null,
  };
}

/**
 * Every glossary term in `text`, in order, outside the policy's skip phrases.
 * `glossed` is set where a parenthesis follows the term: the prose defines it in place.
 * @returns `{ id, start, end, text, glossed }` per occurrence.
 */
export function scanTerms(text, matcher) {
  if (!matcher.terms) return [];
  const blocked = [];
  if (matcher.phrases) {
    for (const m of text.matchAll(matcher.phrases)) blocked.push([m.index, m.index + m[0].length]);
  }
  const found = [];
  for (const m of text.matchAll(matcher.terms)) {
    const start = m.index;
    const end = start + m[0].length;
    const hit = matcher.lookup.get(fold(m[0]));
    if (!hit || (hit.exact && hit.exact !== m[0].replace(/\s+/g, ' '))) continue;
    if (blocked.some(([from, to]) => start < to && end > from)) continue;
    found.push({ id: hit.id, start, end, text: m[0], glossed: /^\s?\(/.test(text.slice(end)) });
  }
  return found;
}

/**
 * The occurrences to mark in one run of text: the first of each entry not yet in
 * `seen`, which this adds to. A page passes one `seen` per `h2` section. A first
 * occurrence the prose glosses in place uses up the section's mark unmarked.
 */
export function termsToMark(text, matcher, seen) {
  const marks = [];
  for (const hit of scanTerms(text, matcher)) {
    if (seen.has(hit.id)) continue;
    seen.add(hit.id);
    if (!hit.glossed) marks.push(hit);
  }
  return marks;
}

const MASK = '\u0000';
const mask = (text) => text.replace(/[^\n]/g, MASK);

/**
 * The prose of a markdown page where a term may be marked, cut at each `h2`. Code,
 * headings, links, table headers and HTML are blanked, keeping every other offset,
 * so a term never matches across them. The browser marks from the parsed tree;
 * this is the generator's reading of the same rule.
 * @returns `{ heading, text }` per section; the first has an empty heading.
 */
export function markableSections(markdown) {
  const lines = markdown.split('\n');
  const isH2 = [];
  let fence = false;
  const out = lines.map((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      return mask(line);
    }
    isH2[i] = !fence && /^##\s/.test(line);
    if (fence || /^\s*#{1,6}\s/.test(line) || /^\s*(import|export)\s/.test(line)) return mask(line);
    const isRow = /^\s*\|/.test(line);
    const separator = (l) => /^\s*\|?\s*:?-{2,}/.test(l ?? '') && /\|/.test(l ?? '');
    if (isRow && (separator(line) || separator(lines[i + 1]))) return mask(line);
    return line;
  });
  const prose = out
    .join('\n')
    .replace(/<!--[\s\S]*?-->/g, mask)
    .replace(/(`+)[\s\S]*?\1/g, mask)
    .replace(/<a\b[\s\S]*?<\/a>/gi, mask)
    .replace(/!?\[(?:[^\]\\]|\\.)*\](?:\([^)\s]*\)|\[[^\]]*\])/g, mask)
    .replace(/<\/?[A-Za-z][^>]*>/g, mask)
    .replace(/https?:\/\/[^\s<>)]+/g, mask)
    .replace(/\*+|~~|==|\\(?=\S)/g, mask)
    .replace(/(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, mask);

  const sections = [];
  let current = { heading: '', text: '' };
  prose.split('\n').forEach((line, i) => {
    if (isH2[i]) {
      sections.push(current);
      current = { heading: lines[i].replace(/^##\s+/, '').trim(), text: '' };
      return;
    }
    current.text += `${line}\n`;
  });
  sections.push(current);
  return sections;
}
