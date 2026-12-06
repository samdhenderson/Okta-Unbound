/**
 * Split TypeScript text into coloured tokens, linking the names a page can
 * resolve. Rules: docs/docs-site.md.
 */
import ts from 'typescript';

const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard);

const isKeyword = (k) => k >= ts.SyntaxKind.FirstKeyword && k <= ts.SyntaxKind.LastKeyword;
const isPunct = (k) => k >= ts.SyntaxKind.FirstPunctuation && k <= ts.SyntaxKind.LastPunctuation;

/** Token class codes, kept to one letter: the page JSON holds thousands of them. */
function classOf(kind) {
  if (isKeyword(kind)) return 'k';
  if (
    kind === ts.SyntaxKind.StringLiteral ||
    kind === ts.SyntaxKind.NoSubstitutionTemplateLiteral ||
    kind === ts.SyntaxKind.TemplateHead ||
    kind === ts.SyntaxKind.TemplateMiddle ||
    kind === ts.SyntaxKind.TemplateTail
  )
    return 's';
  if (kind === ts.SyntaxKind.NumericLiteral || kind === ts.SyntaxKind.BigIntLiteral) return 'n';
  if (
    kind === ts.SyntaxKind.SingleLineCommentTrivia ||
    kind === ts.SyntaxKind.MultiLineCommentTrivia
  )
    return 'c';
  if (isPunct(kind)) return 'p';
  return '';
}

/**
 * Tokenise `text`. `resolve(name)` returns an href for an identifier in a type
 * or value position, or null. A name followed by `:` or `?:` is a property or
 * parameter name, and a name after `.` is a member access: neither is linked.
 *
 * @returns `[text, cls?, href?]` tuples, adjacent plain runs merged.
 */
export function tokenize(text, resolve = () => null, skip = new Set()) {
  scanner.setText(text);
  const raw = [];
  for (let k = scanner.scan(); k !== ts.SyntaxKind.EndOfFileToken; k = scanner.scan()) {
    raw.push({ kind: k, text: scanner.getTokenText() });
  }
  const next = (i) => {
    for (let j = i + 1; j < raw.length; j++) {
      const t = raw[j].kind;
      if (t !== ts.SyntaxKind.WhitespaceTrivia && t !== ts.SyntaxKind.NewLineTrivia) return raw[j];
    }
    return null;
  };
  const prev = (i) => {
    for (let j = i - 1; j >= 0; j--) {
      const t = raw[j].kind;
      if (t !== ts.SyntaxKind.WhitespaceTrivia && t !== ts.SyntaxKind.NewLineTrivia) return raw[j];
    }
    return null;
  };
  const out = [];
  raw.forEach((tok, i) => {
    let cls = classOf(tok.kind);
    let href = null;
    if (tok.kind === ts.SyntaxKind.Identifier) {
      const after = next(i)?.kind;
      const before = prev(i)?.kind;
      const isProp =
        after === ts.SyntaxKind.ColonToken ||
        (after === ts.SyntaxKind.QuestionToken && raw[i + 2]?.kind === ts.SyntaxKind.ColonToken);
      const isMember = before === ts.SyntaxKind.DotToken;
      if (!isProp && !isMember && !skip.has(tok.text)) href = resolve(tok.text);
      if (/^[A-Z]/.test(tok.text)) cls = 't';
    }
    const last = out[out.length - 1];
    if (!href && last && !last[2] && (last[1] ?? '') === cls) last[0] += tok.text;
    else out.push(href ? [tok.text, cls, href] : cls ? [tok.text, cls] : [tok.text]);
  });
  return out;
}
