/**
 * Read TypeDoc's JSON model: print its types as TypeScript text and its
 * comments as markdown, with every link resolved by the caller.
 * Rules: docs/docs-site.md.
 */

/** TypeDoc's `ReflectionKind` values this generator reads. */
export const K = {
  Module: 2,
  Namespace: 4,
  Enum: 8,
  EnumMember: 16,
  Variable: 32,
  Function: 64,
  Class: 128,
  Interface: 256,
  Constructor: 512,
  Property: 1024,
  Method: 2048,
  CallSignature: 4096,
  Accessor: 262144,
  TypeAlias: 2097152,
  Reference: 4194304,
};

const PARAM_PLACEHOLDER = '__namedParameters';

/** Wrap `text` in parentheses when it would bind loosely inside `outer`. */
function wrap(t, text, outer) {
  const loose =
    t.type === 'union' ||
    t.type === 'conditional' ||
    (t.type === 'intersection' && outer === 'array') ||
    (t.type === 'reflection' && t.declaration?.signatures?.length && !t.declaration.children);
  return loose ? `(${text})` : text;
}

/**
 * Print a TypeDoc type as TypeScript. `link(name, targetId)` is told about
 * every reference with a resolvable target, so the caller can link the name.
 */
export function printType(t, link, depth = 0) {
  if (!t) return 'unknown';
  const p = (x, outer) => wrap(x, printType(x, link, depth), outer);
  switch (t.type) {
    case 'intrinsic':
    case 'unknown':
      return t.name;
    case 'literal':
      if (t.value === null) return 'null';
      if (typeof t.value === 'string') return `'${t.value.replace(/'/g, "\\'")}'`;
      if (typeof t.value === 'object') return `${t.value.negative ? '-' : ''}${t.value.value}n`;
      return String(t.value);
    case 'reference': {
      if (typeof t.target === 'number') link(t.name, t.target);
      const args = t.typeArguments?.length
        ? `<${t.typeArguments.map((a) => printType(a, link, depth)).join(', ')}>`
        : '';
      return `${t.name}${args}`;
    }
    case 'array':
      return `${p(t.elementType, 'array')}[]`;
    case 'union':
      return t.types.map((x) => p(x, 'union')).join(' | ');
    case 'intersection':
      return t.types.map((x) => p(x, 'intersection')).join(' & ');
    case 'tuple':
      return `[${(t.elements ?? []).map((x) => printType(x, link, depth)).join(', ')}]`;
    case 'namedTupleMember':
      return `${t.name}${t.isOptional ? '?' : ''}: ${printType(t.element, link, depth)}`;
    case 'optional':
      return `${p(t.elementType, 'array')}?`;
    case 'rest':
      return `...${p(t.elementType, 'array')}`;
    case 'typeOperator':
      return `${t.operator} ${p(t.target, 'array')}`;
    case 'query':
      return `typeof ${printType(t.queryType, link, depth)}`;
    case 'indexedAccess':
      return `${p(t.objectType, 'array')}[${printType(t.indexType, link, depth)}]`;
    case 'conditional':
      return `${printType(t.checkType, link, depth)} extends ${printType(t.extendsType, link, depth)} ? ${printType(t.trueType, link, depth)} : ${printType(t.falseType, link, depth)}`;
    case 'inferred':
      return `infer ${t.name}`;
    case 'predicate':
      return t.asserts
        ? `asserts ${t.name}${t.targetType ? ` is ${printType(t.targetType, link, depth)}` : ''}`
        : `${t.name} is ${printType(t.targetType, link, depth)}`;
    case 'templateLiteral':
      return `\`${t.head}${t.tail.map(([x, s]) => `\${${printType(x, link, depth)}}${s}`).join('')}\``;
    case 'mapped': {
      const ro =
        t.readonlyModifier === '+' ? 'readonly ' : t.readonlyModifier === '-' ? '-readonly ' : '';
      const opt = t.optionalModifier === '+' ? '?' : t.optionalModifier === '-' ? '-?' : '';
      const as = t.nameType ? ` as ${printType(t.nameType, link, depth)}` : '';
      return `{ ${ro}[${t.parameter} in ${printType(t.parameterType, link, depth)}${as}]${opt}: ${printType(t.templateType, link, depth)} }`;
    }
    case 'reflection':
      return printReflection(t.declaration, link, depth + 1);
    default:
      return t.name ?? 'unknown';
  }
}

/** `(a: A, b?: B) => R`, the way a function type is written. */
export function printSignature(sig, link, depth = 0, arrow = ' => ') {
  const tp = sig.typeParameters?.length
    ? `<${sig.typeParameters.map((x) => x.name).join(', ')}>`
    : '';
  return `${tp}(${printParams(sig, link, depth)})${arrow}${printType(sig.type, link, depth)}`;
}

/** The parameter list of a signature, without its parentheses. */
export function printParams(sig, link, depth = 0) {
  return (sig.parameters ?? [])
    .map((pr) => {
      const name = pr.name === PARAM_PLACEHOLDER ? 'options' : pr.name;
      const rest = pr.flags?.isRest ? '...' : '';
      const opt = pr.flags?.isOptional || pr.defaultValue ? '?' : '';
      return `${rest}${name}${opt}: ${printType(pr.type, link, depth)}`;
    })
    .join(', ');
}

function printReflection(d, link, depth) {
  if (!d) return '{}';
  if (d.signatures?.length === 1 && !d.children?.length)
    return printSignature(d.signatures[0], link, depth);
  if (depth > 2) return '{ … }';
  const parts = [];
  for (const s of d.signatures ?? []) parts.push(printSignature(s, link, depth, ': '));
  for (const ix of d.indexSignatures ?? []) {
    const pr = ix.parameters?.[0];
    parts.push(
      `[${pr?.name ?? 'key'}: ${printType(pr?.type, link, depth)}]: ${printType(ix.type, link, depth)}`,
    );
  }
  for (const ch of d.children ?? []) {
    const ro = ch.flags?.isReadonly ? 'readonly ' : '';
    const opt = ch.flags?.isOptional ? '?' : '';
    if (ch.signatures?.length)
      parts.push(`${ch.name}${opt}${printSignature(ch.signatures[0], link, depth, ': ')}`);
    else parts.push(`${ro}${ch.name}${opt}: ${printType(ch.type, link, depth)}`);
  }
  return parts.length ? `{ ${parts.join('; ')} }` : '{}';
}

/** Escape the characters markdown would read as emphasis inside a link label. */
export const escapeLabel = (label) => label.replace(/([_*[\]])/g, '\\$1');

/**
 * Render TypeDoc comment parts as markdown. `text(t)` rewrites a run of prose
 * (its relative links); `inline(part)` returns `{label, href}` for an inline
 * tag, or `{label}` when the target names something with no page.
 */
export function partsToMarkdown(parts, { text = (t) => t, inline }) {
  if (!parts?.length) return '';
  return parts
    .map((part) => {
      if (part.kind === 'text') return text(part.text);
      if (part.kind === 'code') return part.text;
      if (part.kind === 'inline-tag') {
        const { label, href } = inline(part);
        const shown = part.tag === '@linkcode' ? `\`${label}\`` : escapeLabel(label);
        return href ? `[${shown}](${href})` : `\`${label}\``;
      }
      return part.text ?? '';
    })
    .join('')
    .trim();
}

/** The first sentence of a markdown paragraph, outside code spans. */
export function firstSentence(md) {
  if (!md) return '';
  const para = md
    .split(/\n\s*\n/)[0]
    .replace(/\s*\n\s*/g, ' ')
    .trim();
  if (/^[-*] /.test(para)) return '';
  let inCode = false;
  let depth = 0;
  for (let i = 0; i < para.length; i++) {
    const c = para[i];
    if (c === '`') inCode = !inCode;
    else if (!inCode && (c === '[' || c === '(')) depth++;
    else if (!inCode && (c === ']' || c === ')')) depth = Math.max(0, depth - 1);
    else if (
      !inCode &&
      depth === 0 &&
      c === '.' &&
      (i === para.length - 1 || para[i + 1] === ' ')
    ) {
      const before = para.slice(Math.max(0, i - 4), i + 1);
      if (/\b(e\.g|i\.e|etc|vs)\.$/i.test(before)) continue;
      return para.slice(0, i + 1);
    }
  }
  return para;
}
