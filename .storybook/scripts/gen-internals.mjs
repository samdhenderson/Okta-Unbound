/**
 * Generate the Storybook Internals section: one page per source module under
 * typedoc.json's entry points, one overview per stage folder, and an A–Z
 * symbol index. Rules: docs/docs-site.md.
 *
 *   npm run docs                                            TypeDoc, then this script
 *   node .storybook/scripts/gen-internals.mjs               generate from TypeDoc's JSON (runs TypeDoc if there is none)
 *   node .storybook/scripts/gen-internals.mjs --if-missing  only when nothing is generated yet
 *
 * Fails on a source file with no stage, a TypeDoc module with no source, a
 * duplicate page id, a re-export-only file that is not an allow-listed barrel,
 * and a link that resolves to nothing.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { readSource } from './internals/source.mjs';
import { K, escapeLabel, firstSentence, partsToMarkdown } from './internals/typedoc-model.mjs';
import { createEntryBuilder, groupEntries, GROUPS } from './internals/entries.mjs';
import { createDocResolver, docsUrl, pageHref, sanitize } from './internals/links.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '../..');
const GEN = path.join(REPO, '.storybook/generated');
const API_DIR = path.join(GEN, 'api');
const API_JSON = path.join(API_DIR, 'typedoc.json');
const OUT = path.join(GEN, 'docs/internals');
const MAP_FILE = path.join(GEN, 'internals-map.json');
const LEGACY = path.join(GEN, 'internals');
const COMPONENTS = path.join(REPO, 'src/docsite/internals');

/** Drop empty fields: the page JSON is read by the browser, so every byte is paid for. */
const prune = (_k, v) =>
  v === '' || v === null || v === false || (Array.isArray(v) && v.length === 0) ? undefined : v;

const rel = (p) => path.relative(REPO, p).split(path.sep).join('/');
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(REPO, p));
const log = (msg) => process.stdout.write(`[internals] ${msg}\n`);
const errors = [];
const fail = (msg) => errors.push(msg);

function ifMissing() {
  if (!fs.existsSync(MAP_FILE) || !fs.existsSync(OUT) || !fs.existsSync(API_JSON)) return false;
  const mins = Math.round((Date.now() - fs.statSync(MAP_FILE).mtimeMs) / 60000);
  const age = mins < 60 ? `${mins} min` : `${Math.round(mins / 60)} h`;
  log(`generated ${age} ago; run \`npm run docs\` to refresh`);
  return true;
}

function runTypedoc() {
  fs.rmSync(API_DIR, { recursive: true, force: true });
  const bin = path.join(REPO, 'node_modules/.bin/typedoc');
  const res = spawnSync(bin, [], { cwd: REPO, stdio: 'inherit' });
  if (res.status !== 0 || !fs.existsSync(API_JSON)) {
    process.stderr.write('[internals] TypeDoc failed\n');
    process.exit(1);
  }
}

/** Every source file TypeDoc's entry points cover, by the same exclusions. */
function sourceFiles(config) {
  const files = [];
  const skip = /\.(test|spec|stories)\.tsx?$|\.d\.ts$/;
  const walk = (dir) => {
    for (const name of fs.readdirSync(path.join(REPO, dir))) {
      const p = `${dir}/${name}`;
      if (name === 'node_modules') continue;
      if (fs.statSync(path.join(REPO, p)).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(name) && !skip.test(name)) files.push(p);
    }
  };
  config.entryPoints.forEach(walk);
  return files.sort();
}

/** Resolves import specifiers the way the compiler does, `@/` alias included. */
function createResolver() {
  const cfg = ts.readConfigFile(path.join(REPO, 'tsconfig.json'), ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(cfg.config, ts.sys, REPO);
  const cache = ts.createModuleResolutionCache(REPO, (s) => s, options);
  return (fromFile, spec) => {
    const r = ts.resolveModuleName(
      spec,
      path.join(REPO, fromFile),
      options,
      ts.sys,
      cache,
    ).resolvedModule;
    if (!r) return null;
    if (r.isExternalLibraryImport) {
      const parts = spec.split('/');
      return { pkg: spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0] };
    }
    const file = rel(r.resolvedFileName);
    return file.startsWith('src/') ? { file } : null;
  };
}

/** The import graph of every non-test source file under `src/`. */
function importGraph(resolve) {
  const deps = new Map();
  const walk = (dir) => {
    for (const name of fs.readdirSync(path.join(REPO, dir))) {
      const p = `${dir}/${name}`;
      if (fs.statSync(path.join(REPO, p)).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(name) && !/\.(test|spec|stories)\.tsx?$|\.d\.ts$/.test(name)) {
        const info = ts.preProcessFile(read(p), true, true);
        const seen = new Set();
        const list = [];
        for (const { fileName } of info.importedFiles) {
          const r = resolve(p, fileName);
          const key = r?.file ?? r?.pkg;
          if (!key || key === p || seen.has(key)) continue;
          seen.add(key);
          list.push(r);
        }
        deps.set(p, list);
      }
    }
  };
  walk('src');
  const usedBy = new Map();
  for (const [file, list] of deps) {
    for (const d of list) if (d.file) usedBy.set(d.file, [...(usedBy.get(d.file) ?? []), file]);
  }
  return { deps, usedBy };
}

const modName = (file) => file.replace(/^src\//, '').replace(/\.tsx?$/, '');

function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--if-missing') && ifMissing()) return;
  if (!fs.existsSync(API_JSON)) runTypedoc();

  const config = JSON.parse(read('typedoc.json'));
  const manifest = JSON.parse(read('docs/site.manifest.json'));
  const { stages, barrels } = manifest.internals;
  const pkg = JSON.parse(read('package.json'));
  const siteFile = path.join(GEN, 'site-links.json');
  const site = fs.existsSync(siteFile) ? JSON.parse(fs.readFileSync(siteFile, 'utf8')) : null;
  const repo = site?.repo ?? pkg.homepage.replace(/#.*$/, '');
  const branch = site?.branch ?? config.gitRevision ?? 'main';
  const docs = createDocResolver({ site, manifest, exists, readText: read, repo, branch, fail });
  const sourceUrl = (file, line) => `${repo}/blob/${branch}/${file}${line ? `#L${line}` : ''}`;

  // ── Sources, stages and TypeDoc modules ──────────────────────────────────
  const files = sourceFiles(config);
  const api = JSON.parse(fs.readFileSync(API_JSON, 'utf8'));
  const modByFile = new Map();
  for (const m of api.children ?? []) {
    const f = m.sources?.[0]?.fileName;
    if (!f || !files.includes(f))
      fail(`TypeDoc module ${m.name} has no source file under the entry points`);
    else modByFile.set(f, m);
  }
  const stageOf = (file) =>
    stages
      .filter((s) => file.startsWith(s.prefix))
      .sort((a, b) => b.prefix.length - a.prefix.length)[0];
  for (const b of barrels)
    if (!files.includes(b)) fail(`internals.barrels names ${b}, which is not a source file`);
  for (const s of stages)
    if (!exists(s.explainedIn)) fail(`stage ${s.folder}: ${s.explainedIn} does not exist`);

  const byId = new Map();
  (function walk(r) {
    byId.set(r.id, r);
    for (const k of ['children', 'signatures', 'parameters', 'typeParameters', 'indexSignatures']) {
      (r[k] ?? []).forEach(walk);
    }
    if (r.getSignature) walk(r.getSignature);
    if (r.type?.type === 'reflection') walk(r.type.declaration);
  })(api);

  // ── Pages ────────────────────────────────────────────────────────────────
  const stageOrder = [...new Set(stages.map((s) => s.title))];
  const pages = [];
  const sources = new Map();
  for (const file of files) {
    const stage = stageOf(file);
    const mod = modByFile.get(file);
    if (!stage) fail(`${file}: no internals stage in docs/site.manifest.json covers it`);
    if (!mod) fail(`${file}: TypeDoc produced no module for it`);
    if (!stage || !mod) continue;
    const src = readSource(file, read(file));
    sources.set(file, src);
    const children = mod.children ?? [];
    const declared = children.filter((c) => c.kind !== K.Reference);
    const locals = [...src.decls.keys()].filter((n) => !src.exportedNames.has(n));
    const reexportOnly = children.length > 0 && !declared.length && !locals.length;
    if (barrels.includes(file)) {
      if (!reexportOnly) fail(`${file} is listed as a barrel but declares its own symbols`);
      continue;
    }
    if (reexportOnly)
      fail(`${file} only re-exports; add it to internals.barrels or give it a page`);
    const folderRel = file.slice(stage.prefix.length).replace(/\.tsx?$/, '');
    pages.push({
      file,
      mod,
      src,
      stage,
      folderRel,
      name: folderRel.split('/').pop(),
      id: `internals-${sanitize(modName(file))}`,
    });
  }
  const pageByFile = new Map(pages.map((p) => [p.file, p]));
  const pageByModule = new Map(pages.map((p) => [modName(p.file), p]));

  // Order: stage, folder (manifest order), data-shape modules first, then path.
  const folderKey = (s) => stages.findIndex((x) => x.prefix === s.prefix);
  const isDataShapes = (p) => {
    const kinds = (p.mod.children ?? []).filter((c) => c.kind !== K.Reference).map((c) => c.kind);
    return (
      kinds.length > 0 && kinds.every((k) => k === K.Interface || k === K.TypeAlias || k === K.Enum)
    );
  };
  pages.forEach((p) => (p.dataShapes = isDataShapes(p)));
  pages.sort(
    (a, b) =>
      stageOrder.indexOf(a.stage.title) - stageOrder.indexOf(b.stage.title) ||
      folderKey(a.stage) - folderKey(b.stage) ||
      Number(b.dataShapes) - Number(a.dataShapes) ||
      a.folderRel.toLowerCase().localeCompare(b.folderRel.toLowerCase()),
  );

  // ── Where every reflection lives ─────────────────────────────────────────
  const loc = new Map(); // reflection id -> { page, anchor }
  const localName = new Map(); // page file -> Map(exported name -> local name)
  const memberAnchors = new Map(); // page file -> Map(member name -> anchor)
  for (const p of pages) {
    const inverse = new Map([...p.src.exportedNames].map(([local, exported]) => [exported, local]));
    localName.set(p.file, inverse);
    const byMember = new Map();
    memberAnchors.set(p.file, byMember);
    const member = (m, anchor) => {
      loc.set(m.id, { page: p, anchor });
      if (!byMember.has(m.name)) byMember.set(m.name, anchor);
    };
    loc.set(p.mod.id, { page: p, anchor: null });
    for (const c of p.mod.children ?? []) {
      if (c.kind === K.Reference) continue;
      const name = c.name === 'default' ? (inverse.get('default') ?? 'default') : c.name;
      const anchor = `e-${name}`;
      (function walk(r, a) {
        loc.set(r.id, { page: p, anchor: a });
        for (const k of ['signatures', 'parameters', 'typeParameters', 'indexSignatures']) {
          (r[k] ?? []).forEach((x) => walk(x, a));
        }
        if (r.type?.type === 'reflection') walk(r.type.declaration, a);
      })(c, anchor);
      const members = c.type?.type === 'reflection' ? c.type.declaration.children : c.children;
      for (const m of members ?? []) if (!m.inheritedFrom) member(m, `${anchor}-${m.name}`);
      const ret = c.signatures?.[0]?.type;
      if (ret?.type === 'reflection') {
        for (const m of ret.declaration?.children ?? []) member(m, `${anchor}-returns-${m.name}`);
      }
    }
    for (const [name, list] of p.src.decls) {
      if (p.src.exportedNames.has(name)) continue;
      for (const m of p.src.describe(name).members) {
        if (!byMember.has(m.name)) byMember.set(m.name, `e-${name}-${m.name}`);
      }
      void list;
    }
  }
  const exportsByFile = new Map();
  for (const [f, m] of modByFile)
    exportsByFile.set(f, new Map((m.children ?? []).map((c) => [c.name, c.id])));

  const hrefOf = (id, from, depth = 0) => {
    const r = byId.get(id);
    if (r?.kind === K.Reference && depth < 8) return hrefOf(r.target, from, depth + 1);
    const l = loc.get(id);
    return l ? pageHref(l.page, l.anchor, from) : null;
  };
  const ownerOf = (id, depth = 0) => {
    const r = byId.get(id);
    if (r?.kind === K.Reference && depth < 8) return ownerOf(r.target, depth + 1);
    const l = loc.get(id);
    return l ? modName(l.page.file) : null;
  };

  // ── Import graph ─────────────────────────────────────────────────────────
  const resolveSpec = createResolver();
  const graph = importGraph(resolveSpec);

  // Files outside the entry points (components, export) have no page: a link
  // to one of their symbols opens the source on GitHub, at the declaration.
  const outside = new Map();
  const outsideSource = (file) => {
    if (!outside.has(file)) outside.set(file, readSource(file, read(file)));
    return outside.get(file);
  };
  const sourceHref = (file, name) => {
    const d = name ? outsideSource(file).describe(name) : null;
    return name && !d ? null : sourceUrl(file, d?.line);
  };

  /** A name in `file`'s scope: its own declaration, a member, or an import. */
  const scopeHref = (file, dotted, from) => {
    const [head, member] = dotted.split('.');
    const page = pageByFile.get(file);
    const src = page ? sources.get(file) : outsideSource(file);
    if (src.decls.has(head)) {
      if (!page) return sourceHref(file, head);
      const a = `e-${head}`;
      const m = member && memberAnchors.get(file).get(member);
      return pageHref(page, m && m.startsWith(`${a}-`) ? m : a, from);
    }
    if (page && !member && memberAnchors.get(file).has(head)) {
      return pageHref(page, memberAnchors.get(file).get(head), from);
    }
    const imp = src.imports.get(head);
    const target = imp && resolveSpec(file, imp.spec)?.file;
    if (!target) return null;
    const id = exportsByFile.get(target)?.get(imp.imported);
    if (id !== undefined && id !== null) {
      const base = hrefOf(id, from);
      if (base && member) {
        const owner = byId.get(id);
        const kids =
          owner?.type?.type === 'reflection' ? owner.type.declaration.children : owner?.children;
        const child = (kids ?? []).find((c) => c.name === member);
        return child ? (hrefOf(child.id, from) ?? base) : base;
      }
      if (base) return base;
    }
    if (pageByFile.has(target)) return null;
    const local = outsideSource(target).exportedNames;
    const name = [...local].find(([, exported]) => exported === imp.imported)?.[0];
    return name ? sourceHref(target, name) : sourceUrl(target);
  };

  // A name no scope resolves: one exported declaration of that name anywhere in src/.
  const globalNames = new Map();
  const claimName = (name, file) => globalNames.set(name, globalNames.has(name) ? null : file);
  for (const [file] of graph.deps) {
    const src = pageByFile.has(file) ? sources.get(file) : outsideSource(file);
    for (const [local] of src.exportedNames) if (src.decls.has(local)) claimName(local, file);
  }

  const moduleFile = (name) =>
    ['.ts', '.tsx', '/index.ts'].map((ext) => `src/${name}${ext}`).find((f) => exists(f)) ?? null;

  const resolveName = (file, text, from) => {
    const isPath = /^(module:|[\w-]+\/[\w/-]+$)/.test(text);
    if (isPath) {
      const [mod, member] = text.replace(/^module:/, '').split('.');
      const label = mod.split('/').pop() + (member ? `.${member}` : '');
      const target = moduleFile(mod);
      if (!target) return null;
      const page = pageByFile.get(target);
      if (member) {
        const href = scopeHref(target, member, from);
        return href ? { label, href } : null;
      }
      return { label, href: page ? pageHref(page, null, from) : sourceUrl(target) };
    }
    const href = scopeHref(file, text, from);
    if (href) return { label: text, href };
    const owner = globalNames.get(text.split('.')[0]);
    if (owner) {
      const h = scopeHref(owner, text, from);
      if (h) return { label: text, href: h };
    }
    return null;
  };

  const inlineFor = (file, from) => (part) => {
    const text = part.text.trim();
    const t = part.target;
    if (typeof t === 'string') return { label: text, href: t };
    if (typeof t === 'number') {
      const href = hrefOf(t, from);
      if (href) return { label: text, href };
    }
    if (t && typeof t === 'object' && t.packagePath?.startsWith('src/') && t.qualifiedName) {
      const href = scopeHref(t.packagePath, t.qualifiedName, from);
      if (href) return { label: text, href };
    }
    const named = resolveName(file, text, from);
    if (named) return named;
    fail(`${file}: {@link ${text}} resolves to nothing`);
    return { label: text };
  };

  /** Raw-comment `{@link X}` and relative links, for file-local declarations. */
  const localDocLinks = (file, from) => (text) =>
    docs
      .prose(text ?? '', file)
      .replace(
        /\{@link(?:code|plain)?\s+([^}|\s]+)(?:\s*\|\s*([^}]+)|\s+([^}]+))?\}/g,
        (_, target, a, b) => {
          const r = resolveName(file, target, from);
          const label = (a ?? b ?? r?.label ?? target).trim();
          if (!r) fail(`${file}: {@link ${target}} resolves to nothing`);
          return r ? `[${escapeLabel(label)}](${r.href})` : `\`${label}\``;
        },
      );

  // ── Build each page ──────────────────────────────────────────────────────
  const folders = new Map(); // folder prefix -> { stage, pages[] }
  const byDoc = {};
  const indexRows = [];
  const built = [];
  for (const p of pages) {
    const { file, mod, src } = p;
    const ctxFor = (from) => ({
      src,
      prose: (t) => docs.prose(t, file),
      inline: inlineFor(file, from),
      scope: (n) => scopeHref(file, n, from),
      link: (id) => hrefOf(id, from),
      ownerOf,
      localDocLinks: localDocLinks(file, from),
      sourceUrl: (line) => sourceUrl(file, line),
    });
    const onPage = createEntryBuilder(ctxFor(p));
    const offPage = createEntryBuilder(ctxFor(null));
    const inverse = localName.get(file);
    const reflections = mod.children ?? [];
    const locals = [...src.decls.keys()].filter((n) => !src.exportedNames.has(n));
    const local = (b) => (n) => b.fromLocal(n);
    const fromTd = (b) => (r) =>
      b.fromReflection(r, r.name === 'default' ? inverse.get('default') : inverse.get(r.name));
    const entries = groupEntries([
      ...reflections.map(fromTd(onPage)),
      ...locals.map(local(onPage)),
    ]);
    const offEntries = groupEntries([
      ...reflections.map(fromTd(offPage)),
      ...locals.map(local(offPage)),
    ]);

    // Module comment: description, remarks, examples, see.
    const c = mod.comment;
    const ctx = ctxFor(p);
    const toMd = (parts) => partsToMarkdown(parts, { text: ctx.prose, inline: ctx.inline });
    const tag = (t) => (c?.blockTags ?? []).filter((b) => b.tag === t);
    const description = [toMd(c?.summary), ...tag('@description').map((b) => toMd(b.content))]
      .filter(Boolean)
      .join('\n\n');
    const remarks = tag('@remarks')
      .map((b) => toMd(b.content))
      .join('\n\n');
    const examples = tag('@example').map((b) => toMd(b.content));
    const named = [];
    const seeAlso = [];
    for (const b of tag('@see')) {
      const raw = b.content.map((x) => x.text).join('');
      const m = /(?:^|[\s(`])\/?(docs\/[\w./-]+\.md)(?:#([\w-]+))?/.exec(raw);
      if (m) {
        const d = docs.doc(m[1], m[2], file);
        if (d) {
          named.push({ ...d, path: m[1] });
          (byDoc[m[1]] ??= []).push(file);
        }
      } else seeAlso.push(toMd(b.content));
    }
    const explainedIn = named.length
      ? { source: 'header', docs: named }
      : {
          source: 'stage',
          docs: [{ ...docs.doc(p.stage.explainedIn, null, file), path: p.stage.explainedIn }],
        };

    const refOf = (f, from) => {
      const target = pageByFile.get(f);
      return target
        ? { label: modName(f), href: pageHref(target, null, from) }
        : { label: modName(f) };
    };
    const dependsOn = (graph.deps.get(file) ?? []).map((d) =>
      d.file ? refOf(d.file, p) : { label: d.pkg },
    );
    const usedBy = (graph.usedBy.get(file) ?? [])
      .map((f) => refOf(f, p))
      .sort(
        (a, b) =>
          Number(Boolean(b.href)) - Number(Boolean(a.href)) || a.label.localeCompare(b.label),
      );

    const title = p.dataShapes ? `${p.name} (data shapes)` : p.name;
    const data = {
      id: p.id,
      name: p.name,
      path: file,
      dataShapes: p.dataShapes,
      crumbs: [p.stage.title, p.stage.folder].filter((x, i, a) => a.indexOf(x) === i),
      folderHref: docsUrl(`internals-${sanitize(p.stage.folder)}`),
      sourceUrl: sourceUrl(file),
      description,
      remarks,
      examples,
      seeAlso,
      explainedIn,
      dependsOn,
      usedBy,
      entries,
      prev: null,
      next: null,
    };
    built.push({ page: p, data, title, offEntries });

    const fkey = p.stage.prefix;
    if (!folders.has(fkey)) folders.set(fkey, { stage: p.stage, rows: [] });
    const counts = Object.fromEntries(GROUPS.map((g) => [g, 0]));
    for (const e of offEntries) if (e.visibility === 'export') counts[e.group] += 1;
    folders.get(fkey).rows.push({
      id: p.id,
      name: title,
      path: file,
      href: docsUrl(p.id),
      summary: firstSentence(description.split('\n\n')[0] ?? ''),
      counts,
      glance: offEntries.map((e) => ({
        anchor: e.anchor,
        name: e.name,
        kind: e.kind,
        summary: e.summary,
        visibility: e.visibility,
        href: docsUrl(p.id, e.anchor),
      })),
    });
    for (const e of offEntries) {
      if (e.visibility !== 'export' || e.kind === 'reexport') continue;
      indexRows.push({
        name: e.name,
        kind: e.kind,
        module: modName(file),
        href: docsUrl(p.id, e.anchor),
      });
    }
  }
  built.forEach((b, i) => {
    const link = (o) =>
      o && { label: o.title, href: docsUrl(o.page.id), summary: firstSentence(o.data.description) };
    b.data.prev = link(built[i - 1]);
    b.data.next = link(built[i + 1]);
  });

  // ── Ids, titles and failures ─────────────────────────────────────────────
  const ids = new Map();
  const claim = (id, what) => {
    if (ids.has(id)) fail(`duplicate id ${id}: ${ids.get(id)} and ${what}`);
    ids.set(id, what);
  };
  const titleOf = (b) =>
    [
      'Reference',
      'Code',
      ...b.data.crumbs,
      ...b.page.folderRel.split('/').slice(0, -1),
      b.title,
    ].join('/');
  const leafTitles = new Set();
  const groupTitles = new Set();
  for (const b of built) {
    claim(b.page.id, b.page.file);
    const t = titleOf(b);
    leafTitles.add(t);
    const parts = t.split('/');
    for (let i = 1; i < parts.length; i++) groupTitles.add(parts.slice(0, i).join('/'));
  }
  for (const t of leafTitles)
    if (groupTitles.has(t)) fail(`sidebar title ${t} is both a page and a folder`);
  for (const [, f] of folders)
    claim(`internals-${sanitize(f.stage.folder)}`, `overview ${f.stage.folder}`);
  claim('internals-symbol-index', 'symbol index');
  if (!ids.has('internals-hooks')) fail('no folder overview takes the id internals-hooks');

  if (errors.length) {
    process.stderr.write(`[internals] ${errors.length} problem(s):\n  ${errors.join('\n  ')}\n`);
    process.exit(1);
  }

  // ── Write ────────────────────────────────────────────────────────────────
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.rmSync(LEGACY, { recursive: true, force: true });
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const write = (fileRel, body) => {
    const full = path.join(OUT, fileRel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body);
  };
  const mdx = (fileRel, { title, id, source, component, dataFile }) => {
    const dir = path.dirname(path.join(OUT, fileRel));
    const comp = path.relative(dir, path.join(COMPONENTS, component)).split(path.sep).join('/');
    return `import { Meta } from '@storybook/addon-docs/blocks';
import ${component} from '${comp}';
import data from './${dataFile}';

{/* Generated by .storybook/scripts/gen-internals.mjs from ${source}. Edit the source, not this file. */}

<Meta title=${JSON.stringify(title)} id=${JSON.stringify(id)} />

<${component} data={data} />
`;
  };

  write('00-symbol-index.json', JSON.stringify(indexRowsSorted(indexRows), prune));
  write(
    '00-symbol-index.mdx',
    mdx('00-symbol-index.mdx', {
      title: 'Reference/Symbol index',
      id: 'internals-symbol-index',
      source: 'typedoc.json',
      component: 'SymbolIndex',
      dataFile: '00-symbol-index.json',
    }),
  );

  const stageDir = new Map(stageOrder.map((s, i) => [s, `${pad(i + 1)}-${sanitize(s)}`]));
  const folderDir = (s) => {
    const inStage = stages.filter((x) => x.title === s.title);
    const i = inStage.findIndex((x) => x.prefix === s.prefix);
    return inStage.length === 1
      ? stageDir.get(s.title)
      : `${stageDir.get(s.title)}/${pad(i + 1)}-${sanitize(s.folder)}`;
  };
  /** Sidebar folder (a title path) → its overview page. `main.ts` makes each folder open its page. */
  const folderPages = {};
  for (const [, f] of folders) {
    const dir = folderDir(f.stage);
    const crumbs = [f.stage.title, f.stage.folder].filter((x, i, a) => a.indexOf(x) === i);
    folderPages[['Reference', 'Code', ...crumbs].join('/')] =
      `internals-${sanitize(f.stage.folder)}`;
    write(
      `${dir}/000-overview.json`,
      JSON.stringify(
        {
          title: f.stage.folder,
          crumbs,
          prefix: f.stage.prefix,
          explainedIn: docs.doc(f.stage.explainedIn, null, f.stage.prefix),
          rows: f.rows,
        },
        prune,
      ),
    );
    write(
      `${dir}/000-overview.mdx`,
      mdx(`${dir}/000-overview.mdx`, {
        title: ['Reference', 'Code', ...crumbs, 'Overview'].join('/'),
        id: `internals-${sanitize(f.stage.folder)}`,
        source: f.stage.prefix,
        component: 'FolderOverview',
        dataFile: '000-overview.json',
      }),
    );
  }
  const counters = new Map();
  for (const b of built) {
    const dir = folderDir(b.page.stage);
    const n = (counters.get(dir) ?? 0) + 1;
    counters.set(dir, n);
    const base = `${pad(n, 3)}-${sanitize(b.page.folderRel)}`;
    write(`${dir}/${base}.json`, JSON.stringify(b.data, prune));
    write(
      `${dir}/${base}.mdx`,
      mdx(`${dir}/${base}.mdx`, {
        title: titleOf(b),
        id: b.page.id,
        source: b.page.file,
        component: 'ModulePage',
        dataFile: `${base}.json`,
      }),
    );
  }

  const map = {
    modules: Object.fromEntries(
      built.map((b) => [
        b.page.file,
        {
          id: b.page.id,
          title: titleOf(b),
          stage: b.page.stage.title,
          folder: b.page.stage.folder,
        },
      ]),
    ),
    byDoc,
    folders: folderPages,
  };
  fs.writeFileSync(MAP_FILE, `${JSON.stringify(map, null, 2)}\n`);
  log(
    `${built.length} module pages, ${folders.size} folder overviews, ${indexRows.length} symbols; ` +
      `${barrels.length} barrel(s) without a page; ${files.length} source files`,
  );
}

const indexRowsSorted = (rows) =>
  rows.sort(
    (a, b) =>
      a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.module.localeCompare(b.module),
  );

main();
