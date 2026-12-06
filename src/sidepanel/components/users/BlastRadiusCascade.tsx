/**
 * @module sidepanel/components/users/BlastRadiusCascade
 * @description The body of a blast-radius cascade disclosure: the rules that read a group this
 * edit moves, and what each of those rules assigns.
 *
 * @remarks
 * - One component serves both Blast Radius row types. A group row passes the single group it is
 *   about, a rule row passes each affected group it assigns into, so the copy has one source.
 * - Every line is a fact about the rule inventory's text, and none claims the rule will fire.
 *   The footer says so once rather than hedging each line.
 * - The trigger carries no tally, and a group with no cascade renders nothing. The scan
 *   under-reports by design (a negated connective and a declined regex pattern both yield no
 *   group references), so a count or an emptiness claim would assert a completeness the engine
 *   cannot back.
 * - Rule and group names are untrusted tenant data, rendered through React's escaping only.
 *   This module logs nothing.
 *
 * @see docs/claims.md
 */

import React from 'react';
import Badge from '../shared/Badge';
import { isPatternMatch, type CascadeLine } from './cascadeLines';
import type { CascadeDirection } from '../../../shared/membership/blastRadiusTypes';

/** One affected group, and the rules that read it. */
export interface CascadeGroupBlock {
  /** The affected group's Okta id, used as the React key. */
  readonly groupId: string;
  /** Its display name, for the per-block caption. **Untrusted.** */
  readonly groupName: string;
  /** The rules that read it. Never empty. */
  readonly lines: readonly CascadeLine[];
}

/** Props for {@link BlastRadiusCascade}. */
export interface BlastRadiusCascadeProps {
  /**
   * One entry per affected group. A group row passes exactly one; a rule row
   * passes one per affected group it assigns into.
   *
   * With more than one, each block gains a caption naming its group. With
   * exactly one, the trigger that opened the panel already named it, so the
   * caption would be the duplication this component exists to avoid.
   */
  groups: readonly CascadeGroupBlock[];
}

/**
 * How each direction reads on a badge.
 *
 * The badge text asserts something about the rule's condition, never about what
 * the rule will do: `Toward matching` says this edit answers the question the
 * clause asks, not that the answer carries the rule.
 */
const directionPresentation: Record<CascadeDirection, { label: string; title: string }> = {
  'toward-match': {
    label: 'Toward matching',
    title: 'This edit satisfies the membership test this rule makes of this group.',
  },
  'away-from-match': {
    label: 'Away from matching',
    title: 'This edit stops satisfying the membership test this rule makes of this group.',
  },
  undetermined: {
    label: 'Uses it both ways',
    title:
      'This rule tests membership of this group in both directions, so this edit does not turn it one way.',
  },
};

/** One rule's line: its name, which way the edit turns it, and what it assigns. */
const CascadeRuleLine: React.FC<{ line: CascadeLine }> = ({ line }) => {
  const direction = directionPresentation[line.direction];

  return (
    <li className="flex min-w-0 flex-col gap-0.5">
      <span className="flex min-w-0 flex-wrap items-center gap-(--sp-inline)">
        <span className="min-w-0 text-xs font-medium break-words text-neutral-900">
          {line.ruleName}
        </span>
        <Badge variant="neutral" title={direction.title}>
          {direction.label}
        </Badge>
      </span>
      {line.targetGroupNames.length > 0 && (
        <span className="text-xs break-words text-neutral-600">
          <span className="font-medium">Assigns: </span>
          {line.targetGroupNames.join(', ')}
        </span>
      )}
      {/*
        Only for a pattern match. With a literal id or name the link to the group
        above is self-evident; with a prefix, substring or regex it is not, and the
        pattern itself is already on screen in the rule's own condition.
      */}
      {isPatternMatch(line) && (
        <span className="text-xs text-neutral-500">Matched by name pattern.</span>
      )}
    </li>
  );
};

/**
 * The rules that read the affected group(s) a disclosure was opened for.
 *
 * @param props - See {@link BlastRadiusCascadeProps}.
 */
const BlastRadiusCascade: React.FC<BlastRadiusCascadeProps> = ({ groups }) => {
  if (groups.length === 0) return null;
  const captioned = groups.length > 1;

  return (
    <div className="flex flex-col gap-(--sp-rung)">
      {groups.map((block) => (
        <div key={block.groupId} className="flex min-w-0 flex-col gap-1">
          {captioned && (
            <span className="text-xs font-medium break-words text-neutral-900">
              {block.groupName}
            </span>
          )}
          <ul className="flex flex-col gap-2">
            {block.lines.map((line) => (
              <CascadeRuleLine key={line.ruleId} line={line} />
            ))}
          </ul>
        </div>
      ))}
      {/* The named absence, stated once for the whole panel rather than per line. */}
      <p className="text-xs text-neutral-600">
        Whether these rules flip is not predicted &mdash; prediction stops at one hop.
      </p>
    </div>
  );
};

export default BlastRadiusCascade;
