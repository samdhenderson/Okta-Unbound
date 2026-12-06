/**
 * @module shared/rules/builder/lint/attributes
 * @description Lints that read the org's user-profile schema: an attribute the default user type
 * does not define (with a did-you-mean), a list attribute compared with `==`, and a literal
 * whose type disagrees with the attribute's (`"true"` against a boolean, `"42"` against a
 * number, and the reverse).
 *
 * @remarks
 * - Every lint here needs `ctx.schema` and emits nothing without it.
 * - Group rules validate against the default user type only, so its schema is the whole
 *   inventory a condition can read.
 *
 * @see docs/rule-builder.md
 */

import { USER_FIELDS_NOT_FETCHED, USER_TOP_LEVEL_FIELDS } from '../../../ruleEvaluator';
import { quoteLiteral } from '../../literal';
import type { RuleDoc } from '../document';
import { sliceOf } from '../document';
import type { TextPatch } from '../patch';
import type { Finding, LintContext, LintFix } from './types';
import { attributeComparisons, attributeReads, extentOf, schemaTypes } from './walk';

/** An attribute name jsep reads as one identifier after `user.`. */
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** The largest edit distance a did-you-mean suggestion may be from what was typed. */
const MAX_SUGGESTION_DISTANCE = 2;

/**
 * Levenshtein distance between two strings, giving up past `cap`.
 *
 * @returns The distance, or `cap + 1` when it exceeds `cap`.
 */
function editDistance(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      current.push(value);
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > cap) return cap + 1;
    previous = current;
  }
  return previous[b.length];
}

/**
 * The schema property an unknown name most likely means: the one property
 * equal to it ignoring case, else the one property nearest to it within
 * {@link MAX_SUGGESTION_DISTANCE} edits. A tie at either step suggests nothing.
 *
 * @param name - The name as written.
 * @param known - The schema's property names.
 * @returns The suggestion, or `null` when none is unambiguous.
 */
export function suggestAttribute(name: string, known: readonly string[]): string | null {
  const folded = name.toLowerCase();
  const sameFold = known.filter((candidate) => candidate.toLowerCase() === folded);
  if (sameFold.length > 0) return sameFold.length === 1 ? sameFold[0] : null;
  let best: string[] = [];
  let bestDistance = MAX_SUGGESTION_DISTANCE + 1;
  for (const candidate of known) {
    const distance = editDistance(name, candidate, MAX_SUGGESTION_DISTANCE);
    if (distance < bestDistance) {
      best = [candidate];
      bestDistance = distance;
    } else if (distance === bestDistance && distance <= MAX_SUGGESTION_DISTANCE) {
      best.push(candidate);
    }
  }
  return best.length === 1 ? best[0] : null;
}

/**
 * `unknown-attribute`: a `user.*` read that names no property of the default
 * user schema and no top-level user field. The fix rewrites the name to the
 * suggestion: the identifier after the last `.`, or the string literal of a
 * computed `user["x"]` read.
 *
 * @param doc - The document.
 * @param ctx - The lint context; needs `schema`.
 * @returns One finding per unknown read.
 */
export function lintUnknownAttributes(doc: RuleDoc, ctx: LintContext): Finding[] {
  if (!ctx.schema) return [];
  const types = schemaTypes(ctx.schema);
  const known = [...types.keys()];
  const findings: Finding[] = [];
  for (const read of attributeReads(doc)) {
    const { attribute } = read;
    if (types.has(attribute)) continue;
    if (USER_TOP_LEVEL_FIELDS.has(attribute) || USER_FIELDS_NOT_FETCHED.has(attribute)) continue;
    const suggestion = suggestAttribute(attribute, known);
    const finding: Finding = {
      code: 'unknown-attribute',
      severity: 'warning',
      span: read.node.span,
      data: { attribute, suggestion },
    };
    const text =
      suggestion === null
        ? null
        : read.computed
          ? quoteLiteralText(suggestion)
          : IDENTIFIER.test(suggestion)
            ? suggestion
            : null;
    findings.push(
      text === null
        ? finding
        : {
            ...finding,
            fix: {
              code: 'replace-attribute',
              patches: [{ start: read.nameSpan[0], end: read.nameSpan[1], text }],
            },
          },
    );
  }
  return findings;
}

/** A string's literal text, or `null` when it holds both quote characters. */
function quoteLiteralText(value: string): string | null {
  const quoted = quoteLiteral(value);
  return quoted.ok ? quoted.text : null;
}

/** A one-patch fix. */
function oneFix(code: LintFix['code'], patch: TextPatch): LintFix {
  return { code, patches: [patch] };
}

/**
 * `list-attribute-equality`: a list attribute (schema type `array`) compared
 * with `==` or `!=` against a single value. For `==` the fix rewrites the
 * comparison as `Arrays.contains(user.x, v)`, keeping both operands' text as
 * written.
 *
 * @param doc - The document.
 * @param ctx - The lint context; needs `schema`.
 * @returns One finding per such comparison.
 */
export function lintListEquality(doc: RuleDoc, ctx: LintContext): Finding[] {
  if (!ctx.schema) return [];
  const types = schemaTypes(ctx.schema);
  const findings: Finding[] = [];
  for (const comparison of attributeComparisons(doc)) {
    const { attribute, operator, node, subject, literal } = comparison;
    if (types.get(attribute) !== 'array' || (operator !== 'eq' && operator !== 'ne')) continue;
    const finding: Finding = {
      code: 'list-attribute-equality',
      severity: 'warning',
      span: node.span,
      data: { attribute, operator },
    };
    if (operator !== 'eq') {
      findings.push(finding);
      continue;
    }
    const text = `Arrays.contains(${sliceOf(doc, extentOf(subject))}, ${sliceOf(doc, extentOf(literal.node))})`;
    findings.push({
      ...finding,
      fix: oneFix('use-arrays-contains', { start: node.span[0], end: node.span[1], text }),
    });
  }
  return findings;
}

/** Whether a number literal's text, as written, is exactly its value's shortest spelling. */
function numberTextIsExact(text: string, value: number): boolean {
  return Number.isFinite(value) && text === String(value);
}

/**
 * `boolean-string-mismatch` and `number-string-mismatch`: a literal whose type
 * disagrees with the attribute's schema type, compared with `==` / `!=` (or,
 * for a number attribute, any comparison).
 *
 * Fixes are offered only when lossless: `"true"`/`"false"` unquote to the
 * keyword and the keyword quotes back; a string unquotes to a number only
 * when it is exactly that number's spelling (`"42"`, never `"042"`), and a
 * number quotes only when written in that spelling.
 *
 * @param doc - The document.
 * @param ctx - The lint context; needs `schema`.
 * @returns One finding per mismatched comparison.
 */
export function lintLiteralTypes(doc: RuleDoc, ctx: LintContext): Finding[] {
  if (!ctx.schema) return [];
  const types = schemaTypes(ctx.schema);
  const findings: Finding[] = [];
  for (const { attribute, operator, literal } of attributeComparisons(doc)) {
    const type = types.get(attribute);
    const equality = operator === 'eq' || operator === 'ne';
    const [start, end] = literal.node.span;

    if (type === 'boolean' && literal.kind === 'string' && equality) {
      if (literal.value !== 'true' && literal.value !== 'false') continue;
      findings.push({
        code: 'boolean-string-mismatch',
        severity: 'warning',
        span: literal.node.span,
        data: { attribute, attributeType: 'boolean', literal: literal.value },
        fix: oneFix('unquote-boolean', { start, end, text: literal.value }),
      });
    } else if (type === 'string' && literal.kind === 'boolean' && equality) {
      const keyword = literal.value ? 'true' : 'false';
      findings.push({
        code: 'boolean-string-mismatch',
        severity: 'warning',
        span: literal.node.span,
        data: { attribute, attributeType: 'string', literal: keyword },
        fix: oneFix('quote-boolean', { start, end, text: `"${keyword}"` }),
      });
    } else if ((type === 'number' || type === 'integer') && literal.kind === 'string') {
      const finding: Finding = {
        code: 'number-string-mismatch',
        severity: 'warning',
        span: literal.node.span,
        data: { attribute, attributeType: type },
      };
      const value = literal.value.trim() === '' ? NaN : Number(literal.value);
      findings.push(
        numberTextIsExact(literal.value, value)
          ? { ...finding, fix: oneFix('unquote-number', { start, end, text: literal.value }) }
          : finding,
      );
    } else if (type === 'string' && literal.kind === 'number' && equality) {
      const text = sliceOf(doc, literal.node.span);
      const finding: Finding = {
        code: 'number-string-mismatch',
        severity: 'warning',
        span: literal.node.span,
        data: { attribute, attributeType: 'string' },
      };
      findings.push(
        numberTextIsExact(text, literal.value)
          ? { ...finding, fix: oneFix('quote-number', { start, end, text: `"${text}"` }) }
          : finding,
      );
    }
  }
  return findings;
}
