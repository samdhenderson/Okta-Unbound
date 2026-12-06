/**
 * Build the entries of one module page: every export from TypeDoc's model,
 * plus the file-local declarations TypeDoc does not see, in kind groups.
 * Rules: docs/docs-site.md.
 */
import {
  K,
  printType,
  printSignature,
  printParams,
  partsToMarkdown,
  firstSentence,
} from './typedoc-model.mjs';
import { parseRawDoc } from './source.mjs';
import { tokenize } from './tokens.mjs';

/** Kind groups in page order. */
export const GROUPS = ['functions', 'hooks', 'classes', 'types', 'constants', 'reexports'];

const GROUP_OF = {
  function: 'functions',
  hook: 'hooks',
  class: 'classes',
  interface: 'types',
  type: 'types',
  enum: 'types',
  constant: 'constants',
  variable: 'constants',
  namespace: 'constants',
  reexport: 'reexports',
};

const isHookName = (name) => /^use[A-Z0-9]/.test(name);

/** The page kind of a TypeDoc reflection. */
export function kindOfReflection(r) {
  switch (r.kind) {
    case K.Function:
      return isHookName(r.name) ? 'hook' : 'function';
    case K.Class:
      return 'class';
    case K.Interface:
      return 'interface';
    case K.TypeAlias:
      return 'type';
    case K.Enum:
      return 'enum';
    case K.Variable:
      return r.flags?.isConst ? 'constant' : 'variable';
    case K.Namespace:
      return 'namespace';
    case K.Reference:
      return 'reexport';
    default:
      return null;
  }
}

const commentOf = (r) => r.comment ?? r.signatures?.[0]?.comment ?? r.getSignature?.comment ?? null;
const hasTag = (c, tag) => (c?.modifierTags ?? []).includes(tag);
const blocks = (c, tag) => (c?.blockTags ?? []).filter((t) => t.tag === tag);

/**
 * Entry and member builders bound to one page. `ctx` supplies:
 * `inline(part)`, `prose(text)` and `scope(name)` resolvers for this page,
 * `link(id)` for a reflection id, `localDocLinks(text)` for a raw comment,
 * `src` (the file's parsed source) and `sourceUrl(line)`.
 */
export function createEntryBuilder(ctx) {
  const md = (parts) => partsToMarkdown(parts, { text: ctx.prose, inline: ctx.inline });

  /** Tokens for a printed TypeDoc type, linking every resolvable reference. */
  const typeTokens = (printer) => {
    const links = new Map();
    const text = printer((name, id) => {
      const href = ctx.link(id);
      if (href) links.set(name, href);
    });
    return tokenize(text, (n) => links.get(n) ?? null);
  };
  const tsTokens = (text, skip) => tokenize(text, ctx.scope, skip);

  const memberRow = (owner, ch) => {
    const c = commentOf(ch);
    const flags = [];
    if (ch.flags?.isOptional) flags.push('optional');
    if (ch.flags?.isReadonly) flags.push('readonly');
    if (ch.flags?.isStatic) flags.push('static');
    if (ch.flags?.isAbstract) flags.push('abstract');
    if (ch.flags?.isProtected) flags.push('protected');
    if (ch.flags?.isPrivate) flags.push('private');
    const internal = hasTag(c, '@internal');
    let type;
    if (ch.kind === K.Constructor)
      type = typeTokens((l) => `new (${printParams(ch.signatures[0], l)})`);
    else if (ch.signatures?.length) type = typeTokens((l) => printSignature(ch.signatures[0], l));
    else if (ch.getSignature) type = typeTokens((l) => printType(ch.getSignature.type, l));
    else if (ch.kind === K.EnumMember) type = typeTokens((l) => printType(ch.type, l));
    else type = typeTokens((l) => printType(ch.type, l));
    return {
      anchor: `${owner}-${ch.name}`,
      name: ch.kind === K.Constructor ? 'constructor' : ch.name,
      flags,
      type,
      doc: md(c?.summary),
      visibility:
        ch.flags?.isPrivate || ch.flags?.isProtected ? 'private' : internal ? 'internal' : 'export',
    };
  };

  const membersOf = (anchor, list) =>
    (list ?? [])
      .filter((ch) => !ch.inheritedFrom && ch.kind !== K.CallSignature)
      .map((ch) => memberRow(anchor, ch));

  /** TypeDoc drops the `{Type}` of `@throws {Type} …`; read it back from the source. */
  const throwsType = (desc, i) => {
    const raw = parseRawDoc(desc?.doc).tags.filter((t) => t.tag === '@throws')[i]?.text ?? '';
    const m = /^\{([^@}][^}]*)\}/.exec(raw);
    if (!m) return '';
    const name = m[1].trim();
    const href = ctx.scope(name);
    return href ? `[\`${name}\`](${href}) ` : `\`${name}\` `;
  };

  /** An entry for one TypeDoc child of the module. */
  function fromReflection(r, localName) {
    const kind = kindOfReflection(r);
    const name = r.name === 'default' && localName ? localName : r.name;
    const anchor = `e-${name}`;
    const c = commentOf(r);
    const desc = ctx.src.describe(localName ?? r.name);
    const docMd = md(c?.summary);
    const sig0 = r.signatures?.[0];
    const entry = {
      anchor,
      name,
      kind,
      group: GROUP_OF[kind],
      visibility: hasTag(c, '@internal') ? 'internal' : 'export',
      line: r.sources?.[0]?.line ?? desc?.line ?? 0,
      sig: [],
      summary: firstSentence(docMd),
      doc: docMd,
      remarks: md(blocks(c, '@remarks').flatMap((t) => t.content)),
      throws: blocks(c, '@throws').map((t, i) => throwsType(desc, i) + md(t.content)),
      examples: blocks(c, '@example').map((t) => md(t.content)),
      see: blocks(c, '@see').map((t) => md(t.content)),
      deprecated: blocks(c, '@deprecated').map((t) => md(t.content))[0] ?? null,
      params: null,
      returns: null,
      members: null,
      type: null,
      defaultExport: r.name === 'default',
    };
    entry.sourceUrl = ctx.sourceUrl(entry.line);

    if (kind === 'reexport') {
      const target = ctx.link(r.target);
      entry.sig = tokenize(`export { ${r.name} }`, (n) => (n === r.name ? target : null));
      entry.summary =
        entry.summary || `Re-exported from \`${ctx.ownerOf(r.target) ?? 'another module'}\`.`;
      return entry;
    }

    entry.sig = desc
      ? tsTokens(desc.signature, new Set([localName ?? r.name]))
      : typeTokens((l) =>
          sig0
            ? `function ${name}${printSignature(sig0, l, 0, ': ')}`
            : `const ${name}: ${printType(r.type, l)}`,
        );

    if (sig0) {
      // The source's own type text reads as written (an alias, not its expansion); TypeDoc's
      // printed type covers what the source leaves to inference, and overloads.
      const single = r.signatures.length === 1;
      const srcParams = desc?.params ?? [];
      entry.params = (sig0.parameters ?? []).map((p, i) => {
        let pname = p.name;
        if (pname === '__namedParameters') {
          const t = srcParams[i]?.name ?? '{ … }';
          pname = t.length <= 48 ? t.replace(/\s+/g, ' ') : '{ … }';
        }
        return {
          name: `${p.flags?.isRest ? '...' : ''}${pname}`,
          optional: Boolean(p.flags?.isOptional || p.defaultValue),
          type:
            single && srcParams[i]?.type
              ? tsTokens(srcParams[i].type)
              : typeTokens((l) => printType(p.type, l)),
          defaultValue: p.defaultValue && p.defaultValue !== '...' ? p.defaultValue : null,
          doc: md(p.comment?.summary),
        };
      });
      const retDoc = md(blocks(c, '@returns').flatMap((t) => t.content));
      const t = sig0.type;
      const isVoid = t?.type === 'intrinsic' && (t.name === 'void' || t.name === 'undefined');
      if (t && (!isVoid || retDoc)) {
        const objectLike = t.type === 'reflection' && t.declaration?.children?.length;
        entry.returns = {
          type: objectLike
            ? tokenize('{ … }')
            : single && desc?.returns
              ? tsTokens(desc.returns)
              : typeTokens((l) => printType(t, l)),
          doc: retDoc,
          members: objectLike ? membersOf(`${anchor}-returns`, t.declaration.children) : null,
        };
      }
    }
    if (kind === 'class' || kind === 'interface' || kind === 'enum')
      entry.members = membersOf(anchor, r.children);
    if (kind === 'type' && r.type?.type === 'reflection' && r.type.declaration?.children?.length) {
      entry.members = membersOf(anchor, r.type.declaration.children);
    }
    if (
      (kind === 'constant' || kind === 'variable') &&
      desc &&
      !/^[^=]*:/.test(desc.signature.split('=')[0])
    ) {
      entry.type = typeTokens((l) => printType(r.type, l));
    }
    if (entry.members && !entry.members.length) entry.members = null;
    return entry;
  }

  /** An entry for a file-local declaration, from the source alone. */
  function fromLocal(name) {
    const desc = ctx.src.describe(name);
    const parsed = parseRawDoc(desc.doc);
    const kind = desc.kind === 'function' && isHookName(name) ? 'hook' : desc.kind;
    const docMd = ctx.localDocLinks(parsed.summary);
    const tags = (tag) =>
      parsed.tags.filter((t) => t.tag === tag).map((t) => ctx.localDocLinks(t.text));
    const entry = {
      anchor: `e-${name}`,
      name,
      kind,
      group: GROUP_OF[kind],
      visibility: 'internal',
      local: true,
      line: desc.line,
      sig: tsTokens(desc.signature, new Set([name])),
      summary: firstSentence(docMd),
      doc: docMd,
      remarks: tags('@remarks').join('\n\n'),
      throws: tags('@throws').map((t) => t.replace(/^\{([^@}][^}]*)\}\s*/, '`$1` ')),
      examples: tags('@example').map((e) => (e.includes('```') ? e : `\`\`\`ts\n${e}\n\`\`\``)),
      see: tags('@see'),
      deprecated: tags('@deprecated')[0] ?? null,
      params: null,
      returns: null,
      members: null,
      type: null,
      defaultExport: false,
    };
    entry.sourceUrl = ctx.sourceUrl(entry.line);
    if (parsed.params.size) {
      entry.params = desc.params.map((p) => ({
        name: p.name.length <= 48 ? p.name.replace(/\s+/g, ' ') : '{ … }',
        optional: p.optional,
        type: p.type ? tsTokens(p.type) : [['inferred', 'c']],
        defaultValue: p.defaultValue,
        doc: ctx.localDocLinks(parsed.params.get(p.name) ?? ''),
      }));
    }
    const retDoc = tags('@returns').join('\n\n');
    if (retDoc)
      entry.returns = {
        type: desc.returns ? tsTokens(desc.returns) : [],
        doc: retDoc,
        members: null,
      };
    if (desc.members.length) {
      entry.members = desc.members.map((m) => ({
        anchor: `${entry.anchor}-${m.name}`,
        name: m.name,
        flags: [m.optional && 'optional', m.readonly && 'readonly', m.private && 'private'].filter(
          Boolean,
        ),
        type: m.type ? tsTokens(m.type) : [],
        doc: ctx.localDocLinks(parseRawDoc(m.doc).summary),
        visibility: m.private ? 'private' : 'internal',
      }));
    }
    return entry;
  }

  return { fromReflection, fromLocal };
}

/** Sort entries into kind groups, each in source order. */
export function groupEntries(entries) {
  return [...entries].sort(
    (a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || a.line - b.line,
  );
}
