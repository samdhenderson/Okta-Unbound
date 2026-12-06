/**
 * Generate the docs site's pages from `docs/site.manifest.json`: one MDX wrapper
 * per doc and decision record, the Glossary page, and the two maps the site reads.
 * Flags: `--check` validates and writes nothing; `--strict` fails on a dead link;
 * `--write-readme` rewrites the doc tables in `docs/README.md` from the manifest;
 * `--terms <file>` also writes every glossary match, for reviewing the policy.
 * Rules: docs/docs-site.md.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  classifyLink,
  dropTitle,
  findLinks,
  headingAnchors,
  joinCodeSpans,
  slugify,
} from '../lib/doc-links.mjs';
import {
  checkPolicy,
  compileMatcher,
  markableSections,
  parseGlossary,
  scanTerms,
} from '../lib/glossary.mjs';
import {
  currentReadmeTables,
  renderReadmeTables,
  spliceReadmeTables,
} from '../lib/readme-tables.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '../..');
const GENERATED = path.resolve(here, '../generated');
const OUT = path.join(GENERATED, 'docs/site');
const GLOSSARY_JSON = path.join(GENERATED, 'glossary.json');
const LEGACY_INTERNALS = path.join(GENERATED, 'internals');

/** The landing page; a link to `docs/README.md` goes here. */
const START_ID = 'start-here';
const ADR_INDEX_ID = 'documentation-adrs-index';
const START_SRC = '.storybook/docs/StartHere.mdx';
const BRANCH = 'main';

const CHECK = process.argv.includes('--check');
const WRITE_README = !CHECK && process.argv.includes('--write-readme');
const STRICT = CHECK || process.argv.includes('--strict');
const TERMS_AT = process.argv.indexOf('--terms');
const TERMS_FILE = TERMS_AT === -1 ? null : process.argv[TERMS_AT + 1];

const LEGACY_INTERNALS_TITLES = {
  hooks: 'Hooks',
  contexts: 'Contexts',
  scheduler: 'Scheduler & messaging',
  rules: 'Rules engine',
  'storage-cache': 'Storage & cache',
  utils: 'Shared utilities',
  types: 'Types',
  background: 'Background service worker',
  content: 'Content script',
  'shared-misc': 'Shared (other)',
};

const errors = [];
const warnings = [];
const read = (rel) => readFileSync(path.join(REPO, rel), 'utf8');
const exists = (rel) => existsSync(path.join(REPO, rel));
const pad = (n) => String(n + 1).padStart(2, '0');
const titleCase = (slug) => slug.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
/** A sidebar title segment: no `/` (it would nest) and no `"` (it ends the attribute). */
const segment = (text) => text.replace(/[`*]/g, '').replace(/\//g, ' or ').replace(/"/g, "'");

/** The pages the manifest names, in sidebar order, plus the decision records. */
function collectPages(manifest) {
  const groupIds = new Set(manifest.groups.map((g) => g.id));
  for (const g of [...manifest.groups, manifest.adr.group, manifest.glossary]) {
    if (!g.section)
      errors.push(`manifest: "${g.id ?? g.slug}" has no "section" (its sidebar heading)`);
  }
  const pages = [];
  const slugs = new Set();

  for (const doc of manifest.docs) {
    if (!exists(doc.src)) errors.push(`manifest: ${doc.src} does not exist`);
    if (!groupIds.has(doc.group))
      errors.push(`manifest: ${doc.src} names unknown group "${doc.group}"`);
    if (slugs.has(doc.slug)) errors.push(`manifest: duplicate slug "${doc.slug}"`);
    slugs.add(doc.slug);
    pages.push({ ...doc, id: `documentation-${doc.slug}` });
  }

  const listed = new Set(manifest.docs.map((d) => d.src));
  for (const file of readdirSync(path.join(REPO, 'docs')).filter((f) => f.endsWith('.md'))) {
    const src = `docs/${file}`;
    if (file !== 'README.md' && !listed.has(src)) {
      errors.push(
        `${src} is not in docs/site.manifest.json: add an entry with a group, title and summary`,
      );
    }
  }

  return [...pages, ...collectAdrs(manifest.adr)];
}

/** Decision records: number and title from the H1, status from the `Status:` line. */
function collectAdrs(adr) {
  const dir = path.join(REPO, adr.dir);
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort();
  const index = `${adr.dir}/README.md`;
  const decisions = files.includes('README.md') ? adrDecisions(read(index)) : {};
  const pages = [];
  if (files.includes('README.md')) {
    pages.push({
      src: index,
      id: ADR_INDEX_ID,
      title: 'About these records',
      group: adr.group.id,
      summary: adr.group.summary,
    });
  }
  for (const file of files.filter((f) => f !== 'README.md')) {
    const src = `${adr.dir}/${file}`;
    const text = read(src);
    const number = /^(\d{4})-/.exec(file)?.[1];
    const h1 = /^#\s+(.*)$/m.exec(text)?.[1] ?? '';
    const name = h1.replace(/^(?:ADR[- ])?\d{4}\s*[—–:.-]\s*/, '').trim();
    const status = /^(?:- )?\*{0,2}Status:?\*{0,2}:?\s*([A-Za-z]+)/m.exec(text)?.[1];
    if (!number || !name) errors.push(`${src}: expected a "NNNN-slug.md" name and an H1 title`);
    if (!status) errors.push(`${src}: no "Status:" line`);
    pages.push({
      src,
      id: `documentation-adrs-${file.replace(/\.md$/, '')}`,
      title: `${number} ${name}`,
      group: adr.group.id,
      summary: decisions[file] ?? '',
      status,
    });
  }
  return pages;
}

/** The Decision column of the records table in `docs/adr/README.md`, by file name. */
function adrDecisions(readme) {
  const out = {};
  for (const line of readme.split('\n')) {
    const m = /^\|\s*\[\d{4}\]\(([^)]+)\)\s*\|[^|]*\|\s*(.*?)\s*\|\s*$/.exec(line);
    if (m) out[m[1].replace(/^\.\//, '')] = m[2];
  }
  return out;
}

/** The `## <heading>` section of a markdown file, heading included. */
function extractSection(markdown, heading) {
  const lines = markdown.split('\n');
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (start === -1) return null;
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end === -1) end = lines.length;
  return lines.slice(start, end).join('\n');
}

/** Start here's prose: the markdown inside its `<DocMarkdown>` blocks. */
function startHereProse() {
  const mdx = read(START_SRC);
  const blocks = [...mdx.matchAll(/<DocMarkdown[^>]*>\{`([\s\S]*?)`\}<\/DocMarkdown>/g)];
  return blocks.map((m) => m[1].replace(/\\`/g, '`')).join('\n\n');
}

/** The manifest's matching policy, its per-page keys turned from file paths into page ids. */
function glossaryPolicy(raw, site) {
  const onPage = {};
  for (const [src, terms] of Object.entries(raw.skip?.onPage ?? {})) {
    const id = src === START_SRC ? START_ID : site.pages[src];
    if (!id || (id === START_ID && src !== START_SRC)) {
      errors.push(`glossary.skip.onPage: "${src}" is not a docs page`);
    } else onPage[id] = terms;
  }
  return {
    skip: {
      everywhere: raw.skip?.everywhere ?? [],
      onPage,
      inPhrase: raw.skip?.inPhrase ?? [],
    },
    forms: raw.forms ?? {},
    matchCase: raw.matchCase ?? [],
  };
}

/**
 * The glossary from `docs/README.md`, with owner links resolved to pages, and the
 * pages each term is marked on. Fails on a malformed entry, a duplicate term, an
 * owner that is not a page, and a policy entry that names no term.
 */
function buildGlossary(manifest, pages, site) {
  const { src, heading, slug, title } = manifest.glossary;
  const section = extractSection(read(src), heading);
  if (section === null) {
    errors.push(`${src}: no "## ${heading}" section`);
    return { glossary: null, report: [] };
  }
  const parsed = parseGlossary(section, src);
  errors.push(...parsed.errors);
  const titleOf = Object.fromEntries(pages.map((p) => [p.id, p.title]));
  const entries = parsed.entries.map((entry) => ({
    ...entry,
    owners: entry.owners.flatMap((owner) => {
      const id = site.pages[owner];
      if (id && titleOf[id]) return [{ id, title: titleOf[id] }];
      errors.push(
        `${src}: glossary entry "${entry.label}" cites ${owner}, which is not a docs page`,
      );
      return [];
    }),
    usedOn: [],
  }));
  const categories = parsed.categories.map((c) => ({ title: c, slug: slugify(c) }));
  const anchors = new Set(categories.map((c) => c.slug));
  for (const entry of entries) {
    if (anchors.has(entry.id)) errors.push(`${src}: glossary anchor "#${entry.id}" is used twice`);
    anchors.add(entry.id);
  }

  const policy = glossaryPolicy(manifest.glossary, site);
  errors.push(...checkPolicy(entries, policy));
  const termOf = new Map(entries.flatMap((e) => e.terms.map((t) => [t.toLowerCase(), e.id])));
  for (const [term, forms] of Object.entries(policy.forms)) {
    for (const form of forms) {
      const other = termOf.get(form.toLowerCase());
      if (other)
        errors.push(`glossary.forms["${term}"]: "${form}" is already a term of "${other}"`);
    }
  }

  const texts = pages.map((p) => ({ ...p, text: dropTitle(joinCodeSpans(read(p.src))) }));
  texts.push({ id: START_ID, title: 'Start here', src: START_SRC, text: startHereProse() });
  const byId = new Map(entries.map((e) => [e.id, e]));
  const report = [];
  for (const page of texts) {
    const matcher = compileMatcher(entries, policy, page.id);
    for (const part of markableSections(page.text)) {
      const seen = new Set();
      for (const hit of scanTerms(part.text, matcher)) {
        const first = !seen.has(hit.id);
        seen.add(hit.id);
        const entry = byId.get(hit.id);
        const marked = first && !hit.glossed;
        if (marked && !entry.usedOn.some((p) => p.id === page.id)) {
          entry.usedOn.push({ id: page.id, title: page.title });
        }
        const context = part.text
          .slice(Math.max(0, hit.start - 70), hit.end + 70)
          .replace(/\u0000+/g, '…')
          .replace(/\s+/g, ' ');
        report.push({
          page: page.src,
          section: part.heading,
          term: hit.id,
          text: hit.text,
          first: marked,
          context,
        });
      }
    }
  }

  if (CHECK) {
    const never = new Set(policy.skip.everywhere.map((t) => t.toLowerCase()));
    const unused = entries.filter(
      (e) => e.usedOn.length === 0 && !e.terms.every((t) => never.has(t.toLowerCase())),
    );
    for (const entry of unused) {
      warnings.push(`glossary: "${entry.label}" is marked on no page`);
    }
    for (const phrase of policy.skip.inPhrase) {
      const re = new RegExp(
        phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'),
        'iu',
      );
      if (!texts.some((t) => markableSections(t.text).some((part) => re.test(part.text)))) {
        warnings.push(`glossary.skip.inPhrase: "${phrase}" occurs on no page`);
      }
    }
  }

  const glossary = {
    id: `documentation-${slug}`,
    title,
    intro: parsed.intro,
    categories,
    entries,
    policy,
  };
  return { glossary, report };
}

/** The link map the wrappers rewrite with; `dead` is filled by `findDeadLinks`. */
function buildSite(manifest, pages) {
  const pkg = JSON.parse(read('package.json'));
  const site = {
    pages: Object.fromEntries(pages.map((p) => [p.src, p.id])),
    sections: {},
    dead: {},
    repo: pkg.homepage.replace(/#.*$/, '').replace(/\/$/, ''),
    branch: BRANCH,
  };
  // The README is the index, not a page: its links land on Start here, and its
  // Glossary section on the Glossary page.
  const readme = manifest.glossary.src;
  site.pages[readme] = START_ID;
  for (const anchor of headingAnchors(read(readme)))
    site.sections[`${readme}#${anchor}`] = START_ID;
  site.sections[`${readme}#${slugify(manifest.glossary.heading)}`] =
    `documentation-${manifest.glossary.slug}`;
  return site;
}

/** Record every link in `src` that resolves to nothing; records may carry stale paths. */
function findDeadLinks(src, site, anchorsOf) {
  const lenient = src.startsWith('docs/adr/') && !src.endsWith('README.md');
  for (const link of findLinks(read(src))) {
    const c = classifyLink(src, link.target, site);
    let reason = null;
    if (c.kind === 'hash' && !anchorsOf(src).has(c.hash)) reason = 'no such heading on this page';
    if (c.kind === 'repo' && !exists(c.path.replace(/:\d[\d,-]*$/, ''))) reason = 'no such file';
    if (c.kind === 'page' && c.hash && exists(c.path) && !anchorsOf(c.path).has(c.hash)) {
      reason = `no heading "#${c.hash}" in ${c.path}`;
    }
    if (!reason) continue;
    (site.dead[src] ??= []).push(link.target);
    (lenient || !STRICT ? warnings : errors).push(
      `${src}: [${link.label}](${link.target}): ${reason}`,
    );
  }
}

/**
 * The doc tables in `docs/README.md` must be what the manifest renders. Returns the
 * README's new text when `--write-readme` is set and the tables differ, else `null`.
 */
function checkReadme(manifest) {
  const readme = read('docs/README.md');
  const current = currentReadmeTables(readme);
  if (current === null) {
    errors.push('docs/README.md: no doc-tables markers; the generated region needs both');
    return null;
  }
  const expected = renderReadmeTables(manifest);
  if (current === expected) return null;
  if (WRITE_README) return spliceReadmeTables(readme, expected);
  errors.push(
    'docs/README.md: the doc tables differ from the manifest; run ' +
      '`node .storybook/scripts/gen-doc-pages.mjs --write-readme`',
  );
  return null;
}

/** An import specifier for `to` from the MDX file `file`. */
function relImport(file, to) {
  const rel = path.relative(path.dirname(file), to).split(path.sep).join('/');
  return rel.startsWith('.') ? rel : `./${rel}`;
}

/** MDX that renders one markdown file with its links rewritten and its glossary terms marked. */
function wrapper(file, { title, id, importFrom, linksFrom, header, footer }) {
  const rel = (to) => relImport(file, to);
  const docsite = (name) => rel(path.join(REPO, 'src/docsite', name));
  const props = (o) => JSON.stringify(o);
  const body = `dropTitle(joinCodeSpans(rewriteDocLinks(content, '${linksFrom}', site)))`;
  return `import { Meta } from '@storybook/addon-docs/blocks';
import content from '${rel(importFrom)}?raw';
import site from '${rel(path.join(GENERATED, 'site-links.json'))}';
import glossary from '${rel(GLOSSARY_JSON)}';
import { dropTitle, joinCodeSpans, rewriteDocLinks } from '${rel(path.resolve(here, '../lib/doc-links.mjs'))}';
import DocMarkdown from '${docsite('DocMarkdown')}';
${header ? `import DocHeader from '${docsite('DocHeader')}';\n` : ''}${footer ? `import DocFooter from '${docsite('DocFooter')}';\n` : ''}
{/* Generated from ${linksFrom}. Edit that file, not this one. */}

<Meta title="${title}" id="${id}" />
${header ? `\n<DocHeader {...${props(header)}} />\n` : ''}
<DocMarkdown page="${id}" glossary={glossary}>{${body}}</DocMarkdown>
${footer ? `\n<DocFooter {...${props(footer)}} />\n` : ''}`;
}

/** A group's overview page: its title and summary, then its pages. */
function overviewPage(file, { title, id, header, pages }) {
  const docsite = (name) => relImport(file, path.join(REPO, 'src/docsite', name));
  return `import { Meta } from '@storybook/addon-docs/blocks';
import DocHeader from '${docsite('DocHeader')}';
import DocGroupOverview from '${docsite('DocGroupOverview')}';

{/* Generated from docs/site.manifest.json. Edit that, not this. */}

<Meta title="${title}" id="${id}" />

<DocHeader {...${JSON.stringify(header)}} />

<DocGroupOverview pages={${JSON.stringify(pages)}} />
`;
}

/** The Glossary page: the entries by category, rendered from `glossary.json`. */
function glossaryPage(file, { title, id }) {
  const rel = (to) => relImport(file, to);
  return `import { Meta } from '@storybook/addon-docs/blocks';
import glossary from '${rel(GLOSSARY_JSON)}';
import GlossaryPage from '${rel(path.join(REPO, 'src/docsite/GlossaryPage'))}';

{/* Generated from docs/README.md's Glossary section. Edit that, not this. */}

<Meta title="${title}" id="${id}" />

<GlossaryPage glossary={glossary} />
`;
}

/** The Internals pages whose source header names `src` as its doc, when they are built. */
function implementedIn(src) {
  const mapFile = path.join(GENERATED, 'internals-map.json');
  if (!existsSync(mapFile)) return undefined;
  const map = JSON.parse(readFileSync(mapFile, 'utf8'));
  const modules = (map.byDoc[src] ?? []).map((file) => map.modules[file]).filter(Boolean);
  if (modules.length === 0) return undefined;
  return modules.map((m) => ({ id: m.id, title: m.title.split('/').pop() }));
}

function write(file, text) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** The ten bundled TypeDoc pages, kept until the per-module Internals replace them. */
function writeLegacyInternals() {
  if (!existsSync(LEGACY_INTERNALS)) return 0;
  const files = readdirSync(LEGACY_INTERNALS).filter((f) => f.endsWith('.md'));
  for (const file of files) {
    const slug = file.replace(/\.md$/, '');
    write(
      path.join(OUT, '90-internals', `internals-${slug}.mdx`),
      `import { Meta, Markdown } from '@storybook/addon-docs/blocks';
import content from '../../../internals/${file}?raw';

<Meta title="Internals/${LEGACY_INTERNALS_TITLES[slug] || titleCase(slug)}" />

<Markdown>{content}</Markdown>
`,
    );
  }
  return files.length;
}

function main() {
  const manifest = JSON.parse(read('docs/site.manifest.json'));
  const pages = collectPages(manifest);
  const site = buildSite(manifest, pages);

  const { glossary, report } = buildGlossary(manifest, pages, site);

  const anchorCache = new Map();
  const anchorsOf = (src) => {
    if (!anchorCache.has(src)) anchorCache.set(src, headingAnchors(read(src)));
    return anchorCache.get(src);
  };
  for (const src of [...new Set([...pages.map((p) => p.src), manifest.glossary.src])]) {
    if (exists(src)) findDeadLinks(src, site, anchorsOf);
  }
  const newReadme = checkReadme(manifest);
  for (const g of [...manifest.groups, manifest.adr.group]) {
    if ('overview' in g && typeof g.overview !== 'boolean')
      errors.push(
        `docs/site.manifest.json: group "${g.id}" has an overview that is not true or false`,
      );
  }

  for (const w of warnings) console.warn(`[gen-doc-pages] warning: ${w}`);
  if (errors.length > 0) {
    for (const e of errors) console.error(`[gen-doc-pages] ${e}`);
    console.error(`[gen-doc-pages] ${errors.length} problem(s). Nothing was written.`);
    process.exit(1);
  }
  const marked = report.filter((r) => r.first);
  const termSummary = `${marked.length} glossary terms marked on ${new Set(marked.map((r) => r.page)).size} pages`;
  if (TERMS_FILE) {
    write(path.resolve(TERMS_FILE), `${JSON.stringify(report, null, 2)}\n`);
    console.log(`[gen-doc-pages] wrote ${report.length} glossary matches to ${TERMS_FILE}`);
  }
  if (CHECK) {
    console.log(
      `[gen-doc-pages] ${pages.length} pages checked: every link and anchor resolves; ${termSummary}.`,
    );
    return;
  }

  if (newReadme !== null) {
    writeFileSync(path.join(REPO, 'docs/README.md'), newReadme);
    console.log('[gen-doc-pages] rewrote the doc tables in docs/README.md');
  }

  rmSync(OUT, { recursive: true, force: true });
  // Wrappers written flat by the generator this one replaced.
  const flat = path.dirname(OUT);
  for (const f of readdirSync(flat).filter((f) => f.endsWith('.mdx'))) rmSync(path.join(flat, f));
  const link = (p) => p && { id: p.id, title: p.title };
  const groups = [...manifest.groups, manifest.adr.group].map((g, gi) => {
    const own = pages.filter((p) => p.group === g.id);
    const folder = `${g.section}/${segment(g.title)}`;
    const dir = path.join(OUT, `${pad(gi)}-${g.id}`);
    // The folder's own page: the records' README where the group has one, else a listing.
    const index = own.find((p) => p.id === ADR_INDEX_ID);
    const overview = g.overview ? (index?.id ?? `overview-${g.id}`) : undefined;
    const overviewHeader = { group: g.section, title: g.title, summary: g.summary, plain: true };
    const listed = own.map(({ id, title, summary, src, status }) => ({
      id,
      title,
      summary,
      src,
      status,
    }));
    own.forEach((p, pi) => {
      const file = path.join(dir, `${pad(pi)}-${p.id}.mdx`);
      write(
        file,
        wrapper(file, {
          title: `${folder}/${segment(p.title)}`,
          id: p.id,
          importFrom: path.join(REPO, p.src),
          linksFrom: p.src,
          header:
            p.id === overview
              ? overviewHeader
              : {
                  group: g.title,
                  groupPage: overview,
                  title: p.title,
                  summary: p.summary || undefined,
                  status: p.status,
                  implementedIn: implementedIn(p.src),
                },
          footer: { prev: link(own[pi - 1]), next: link(own[pi + 1]) },
        }),
      );
    });
    if (overview && !index) {
      // `00-0-` sorts ahead of the group's first page.
      const file = path.join(dir, `${pad(0)}-0-overview.mdx`);
      write(
        file,
        overviewPage(file, {
          title: `${folder}/Overview`,
          id: overview,
          header: overviewHeader,
          pages: listed,
        }),
      );
    }
    return { id: g.id, title: g.title, summary: g.summary, folder, overview, pages: listed };
  });

  const glossaryId = glossary.id;
  write(GLOSSARY_JSON, `${JSON.stringify(glossary, null, 2)}\n`);
  const glossaryFile = path.join(OUT, 'glossary.mdx');
  write(
    glossaryFile,
    glossaryPage(glossaryFile, {
      title: `${manifest.glossary.section}/${segment(glossary.title)}`,
      id: glossaryId,
    }),
  );

  write(path.join(GENERATED, 'site-links.json'), `${JSON.stringify(site, null, 2)}\n`);
  write(
    path.join(GENERATED, 'site-map.json'),
    `${JSON.stringify({ start: START_ID, glossary: glossaryId, groups }, null, 2)}\n`,
  );

  const legacy = writeLegacyInternals();
  console.log(
    `[gen-doc-pages] wrote ${pages.length + 1} doc pages` +
      (legacy ? ` and ${legacy} legacy Internals pages` : '') +
      ` to ${path.relative(REPO, OUT)}; ${termSummary}`,
  );
}

main();
