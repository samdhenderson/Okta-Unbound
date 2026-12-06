/**
 * @module sidepanel/components/shared/RuleExpressionText
 * @description Rule-condition text with its group-id literals resolved to named badges:
 * `isMemberOfAnyGroup("00gFAKE1")` reads as the group, not an opaque id. Pure: no I/O, no
 * logging.
 *
 * @remarks
 * - It resolves nothing it was not given. Names come from the caller's `resolveGroupName`, and
 *   an id with no known name keeps its raw quoted form.
 * - The tokeniser does not guess which literal is a group id. It offers every string literal to
 *   the resolver and badges only what comes back named, which is why
 *   `user.department == "Engineering"` prints as itself.
 * - The type treatment is fixed. What varies is `tone`, `className` takes layout and spacing
 *   only, and there is no size prop.
 * - Expression text and group names are untrusted tenant data. The text is split, never parsed
 *   into markup: every piece renders as escaped React text and each badge takes its id and name
 *   as props, so no HTML is built from tenant input.
 *
 * @see docs/rule-builder.md
 */
import React, { useMemo } from 'react';
import EntityLink from './EntityLink';

/**
 * Turns a group id embedded in rule text into its display name, or `undefined`
 * when this view has no name for it. The same shape `ClauseGroupList` takes, so a
 * caller threads one resolver to both.
 */
export type GroupNameResolver = (groupId: string) => string | undefined;

/**
 * Which of two reading roles the expression is in: `default` for the condition the
 * surface is about, `subdued` for one printed under another it qualifies.
 */
export type RuleExpressionTone = 'default' | 'subdued';

/** Props for {@link RuleExpressionText}. */
export interface RuleExpressionTextProps {
  /**
   * The condition text to render: a clause's reconstructed `expressionText`.
   * Untrusted: rendered escaped, never logged.
   */
  text: string;
  /**
   * Names the group ids inside {@link text}. Omitted, or returning `undefined` for
   * an id, the literal keeps its raw quoted form.
   */
  resolveGroupName?: GroupNameResolver;
  /** The reading role. Defaults to `'default'`. */
  tone?: RuleExpressionTone;
  /**
   * Layout and spacing only (`min-w-0`, `flex-1`, a margin). Type size, family,
   * wrapping and colour are not overridable; pass {@link tone} instead.
   */
  className?: string;
}

/** One piece of tokenised expression text: verbatim source, or a named group. */
type ExpressionSegment =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'group'; readonly id: string; readonly name: string };

/** The fixed type treatment. `block` so the wrapping rules apply in every host. */
const BASE_CLASSES = 'block font-mono text-xs break-words whitespace-pre-wrap';

/** Colour per reading role; the only axis a host may pick. */
const toneClasses: Record<RuleExpressionTone, string> = {
  default: 'text-neutral-900',
  subdued: 'text-neutral-700',
};

/**
 * A single- or double-quoted string literal; the clause reconstruction preserves
 * Okta's own quoting, so both forms occur. An escaped quote is not handled, so
 * such a literal resolves to nothing and stays verbatim text.
 */
const QUOTED_LITERAL = /"([^"]*)"|'([^']*)'/g;

/**
 * Split expression text into verbatim runs and the group literals that resolved.
 *
 * @param text - The condition text (untrusted).
 * @param resolveGroupName - Name lookup; without one, the text is one segment.
 * @returns Segments in source order, covering the whole input exactly once.
 */
function segmentExpression(
  text: string,
  resolveGroupName?: GroupNameResolver,
): readonly ExpressionSegment[] {
  if (!resolveGroupName || text.length === 0) return [{ kind: 'text', text }];

  const segments: ExpressionSegment[] = [];
  let cursor = 0;

  for (const match of text.matchAll(QUOTED_LITERAL)) {
    const start = match.index;
    if (start === undefined) continue;
    const id = match[1] ?? match[2] ?? '';
    const name = resolveGroupName(id);
    // Unresolved literals are left in the verbatim run: the fallback is the raw
    // text, not a badge that would have to invent a label.
    if (name === undefined) continue;

    if (start > cursor) segments.push({ kind: 'text', text: text.slice(cursor, start) });
    segments.push({ kind: 'group', id, name });
    cursor = start + match[0].length;
  }

  if (cursor < text.length) segments.push({ kind: 'text', text: text.slice(cursor) });
  return segments;
}

/**
 * Condition text in mono, with every resolvable group id shown as a named badge
 * that opens the group and can copy the raw id.
 *
 * @example
 * ```tsx
 * <RuleExpressionText
 *   text={clause.expressionText}
 *   resolveGroupName={resolveGroupName}
 *   className="min-w-0"
 * />
 * ```
 *
 * @param props - See {@link RuleExpressionTextProps}.
 */
const RuleExpressionText: React.FC<RuleExpressionTextProps> = ({
  text,
  resolveGroupName,
  tone = 'default',
  className = '',
}) => {
  const segments = useMemo(
    () => segmentExpression(text, resolveGroupName),
    [text, resolveGroupName],
  );

  return (
    <code className={`${BASE_CLASSES} ${toneClasses[tone]} ${className}`.trim()}>
      {segments.map((segment, index) =>
        segment.kind === 'text' ? (
          <React.Fragment key={`text-${index}`}>{segment.text}</React.Fragment>
        ) : (
          <EntityLink
            key={`group-${index}`}
            type="group"
            id={segment.id}
            name={segment.name}
            copyId
            // The id is no longer on screen, and two groups in one condition can
            // share a display name, so the copy control names the id.
            copyIdLabel={`Copy group id ${segment.id}`}
            className="align-middle"
          />
        ),
      )}
    </code>
  );
};

export default RuleExpressionText;
