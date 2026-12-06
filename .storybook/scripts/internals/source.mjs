/**
 * Read one source file with the TypeScript parser: its top-level declarations
 * (exported or not), their signature text, their imports, and the raw doc
 * comments of the ones TypeDoc does not see. Rules: docs/docs-site.md.
 */
import ts from 'typescript';

/** Lines a signature block may hold before it is cut with an ellipsis line. */
const MAX_SIG_LINES = 14;

const hasModifier = (node, kind) =>
  (ts.canHaveModifiers(node) ? (ts.getModifiers(node) ?? []) : []).some((m) => m.kind === kind);

/** Cut long text to `MAX_SIG_LINES`, closing with an ellipsis line. */
function cap(text) {
  const lines = text.split('\n');
  return lines.length <= MAX_SIG_LINES
    ? text
    : `${lines.slice(0, MAX_SIG_LINES - 1).join('\n')}\n  …`;
}

/** The kind a declaration renders as. Hooks are decided later, from the name. */
function kindOf(node, decl) {
  if (ts.isFunctionDeclaration(node)) return 'function';
  if (ts.isClassDeclaration(node)) return 'class';
  if (ts.isInterfaceDeclaration(node)) return 'interface';
  if (ts.isTypeAliasDeclaration(node)) return 'type';
  if (ts.isEnumDeclaration(node)) return 'enum';
  if (ts.isModuleDeclaration(node)) return 'namespace';
  const init = decl?.initializer;
  if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) return 'function';
  const flags = node.declarationList?.flags ?? 0;
  return flags & ts.NodeFlags.Const ? 'constant' : 'variable';
}

/** The header of a declaration: its text from the first keyword up to the body. */
function signatureOf(sf, node, decl) {
  const text = sf.text;
  const start = node.getStart(sf);
  if (ts.isFunctionDeclaration(node)) {
    const end = node.body ? node.body.getStart(sf) : node.end;
    return text.slice(start, end).trimEnd();
  }
  if (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)) {
    return text.slice(start, node.members.pos - 1).trimEnd();
  }
  if (ts.isEnumDeclaration(node)) return text.slice(start, node.members.pos - 1).trimEnd();
  if (ts.isModuleDeclaration(node)) return text.slice(start, node.body?.pos ?? node.end).trimEnd();
  if (ts.isTypeAliasDeclaration(node)) return cap(text.slice(start, node.end).trimEnd());
  // A variable statement: keep the keyword prefix, then this one declaration.
  const prefix = text.slice(start, node.declarationList.declarations[0].getStart(sf));
  const init = decl.initializer;
  if (init && ts.isArrowFunction(init)) {
    return `${prefix}${text.slice(decl.getStart(sf), init.equalsGreaterThanToken.end)} …`;
  }
  if (init && ts.isFunctionExpression(init)) {
    return `${prefix}${text.slice(decl.getStart(sf), init.body.getStart(sf)).trimEnd()} …`;
  }
  const tail = ts.isVariableStatement(node) && node.declarationList.declarations.length === 1;
  return cap(`${prefix}${text.slice(decl.getStart(sf), decl.end)}${tail ? ';' : ''}`);
}

/** The raw text of the last doc comment above `node`, without its `/** *\/` frame. */
function rawDoc(sf, node) {
  const ranges = ts.getLeadingCommentRanges(sf.text, node.pos) ?? [];
  const docs = ranges.filter((r) => sf.text.slice(r.pos, r.pos + 3) === '/**');
  const last = docs[docs.length - 1];
  if (!last) return null;
  return sf.text
    .slice(last.pos + 3, last.end - 2)
    .split('\n')
    .map((l) => l.replace(/^\s*\* ?/, ''))
    .join('\n')
    .trim();
}

/** Members of an interface, a class or a type literal, as source rows. */
function membersOf(sf, node) {
  const list =
    node.members ?? (node.type && ts.isTypeLiteralNode(node.type) ? node.type.members : null);
  if (!list) return [];
  const rows = [];
  for (const m of list) {
    if (!m.name || ts.isComputedPropertyName(m.name)) continue;
    const isPrivate =
      hasModifier(m, ts.SyntaxKind.PrivateKeyword) ||
      hasModifier(m, ts.SyntaxKind.ProtectedKeyword) ||
      ts.isPrivateIdentifier(m.name);
    let type = m.type ? m.type.getText(sf) : null;
    if (ts.isMethodSignature(m) || ts.isMethodDeclaration(m)) {
      const params = m.parameters.map((p) => p.getText(sf)).join(', ');
      type = `(${params}) => ${m.type ? m.type.getText(sf) : 'void'}`;
    }
    rows.push({
      name: m.name.getText(sf),
      optional: Boolean(m.questionToken),
      readonly: hasModifier(m, ts.SyntaxKind.ReadonlyKeyword),
      private: isPrivate,
      type,
      doc: rawDoc(sf, m),
    });
  }
  return rows;
}

/**
 * Every top-level declaration in a file, keyed by its local name. A name
 * declared more than once (function overloads, a merged interface) keeps
 * every declaration, in source order.
 */
export function readSource(file, text) {
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const decls = new Map();
  const exportedNames = new Map(); // local name -> exported name
  const imports = new Map(); // local name -> { spec, imported }

  const add = (name, node, decl) => {
    const exported = hasModifier(node, ts.SyntaxKind.ExportKeyword);
    const isDefault = hasModifier(node, ts.SyntaxKind.DefaultKeyword);
    if (exported) exportedNames.set(name, isDefault ? 'default' : name);
    const list = decls.get(name) ?? [];
    list.push({ node, decl, kind: kindOf(node, decl) });
    decls.set(name, list);
  };

  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st)) {
      const spec = st.moduleSpecifier.text;
      const clause = st.importClause;
      if (clause?.name) imports.set(clause.name.text, { spec, imported: 'default' });
      const nb = clause?.namedBindings;
      if (nb && ts.isNamedImports(nb)) {
        for (const el of nb.elements) {
          imports.set(el.name.text, { spec, imported: (el.propertyName ?? el.name).text });
        }
      }
      continue;
    }
    if (ts.isExportDeclaration(st)) {
      if (!st.moduleSpecifier && st.exportClause && ts.isNamedExports(st.exportClause)) {
        for (const el of st.exportClause.elements) {
          exportedNames.set((el.propertyName ?? el.name).text, el.name.text);
        }
      }
      continue;
    }
    if (ts.isExportAssignment(st)) {
      if (ts.isIdentifier(st.expression)) exportedNames.set(st.expression.text, 'default');
      continue;
    }
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        if (ts.isIdentifier(d.name)) add(d.name.text, st, d);
      }
      continue;
    }
    const named =
      ts.isFunctionDeclaration(st) ||
      ts.isClassDeclaration(st) ||
      ts.isInterfaceDeclaration(st) ||
      ts.isTypeAliasDeclaration(st) ||
      ts.isEnumDeclaration(st) ||
      (ts.isModuleDeclaration(st) && ts.isIdentifier(st.name));
    if (named && st.name) add(st.name.text, st, null);
  }
  /** Signature, doc and members of one declared name, for rendering. */
  const describe = (name) => {
    const list = decls.get(name);
    if (!list) return null;
    const bodied = list.filter((d) => !ts.isFunctionDeclaration(d.node) || d.node.body);
    // Overloads hide the implementation signature, as TypeScript does.
    const shown =
      list.length > 1 && bodied.length < list.length ? list.filter((d) => !d.node.body) : list;
    const first = list[0];
    const line = sf.getLineAndCharacterOfPosition(first.node.getStart(sf)).line + 1;
    const params =
      first.decl?.initializer?.parameters ??
      (ts.isFunctionDeclaration(first.node) ? first.node.parameters : []);
    return {
      kind: first.kind,
      line,
      signature: shown.map((d) => signatureOf(sf, d.node, d.decl)).join('\n'),
      doc: rawDoc(sf, first.node),
      members: membersOf(sf, first.node),
      params: (params ?? []).map((p) => ({
        name: p.name.getText(sf),
        type: p.type ? p.type.getText(sf) : null,
        optional: Boolean(p.questionToken || p.initializer),
        defaultValue: p.initializer ? p.initializer.getText(sf) : null,
      })),
      returns: (first.decl?.initializer ?? first.node).type?.getText(sf) ?? null,
    };
  };

  return { decls, exportedNames, imports, describe };
}

/** Parse a `/** … *\/` body into summary, block tags and `@param` rows. */
export function parseRawDoc(raw) {
  const out = { summary: '', params: new Map(), tags: [], internal: false };
  if (!raw) return out;
  const blocks = raw.split(/\n(?=@\w)/);
  out.summary = blocks[0].startsWith('@') ? '' : blocks.shift().trim();
  for (const b of blocks) {
    const m = /^@(\w+)\s*([\s\S]*)$/.exec(b);
    if (!m) continue;
    const [, tag, rest] = m;
    if (tag === 'internal') {
      out.internal = true;
      if (rest.trim()) out.summary = `${out.summary}\n\n${rest.trim()}`.trim();
    } else if (tag === 'param') {
      const p = /^(?:\{[^}]*\}\s*)?\[?([\w.$]+)[^\s]*\s*(?:-\s*)?([\s\S]*)$/.exec(rest);
      if (p) out.params.set(p[1], p[2].trim());
    } else out.tags.push({ tag: `@${tag}`, text: rest.trim() });
  }
  return out;
}
