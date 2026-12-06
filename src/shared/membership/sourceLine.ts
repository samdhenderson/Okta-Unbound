/**
 * @module shared/membership/sourceLine
 * @description What one membership can honestly say about how it was granted. It is the single
 * source of the sentence two surfaces show for the same evidence: the user-detail memberships
 * list (`GroupMembershipsList`) and the comparison's group diff row (`GroupSourceIndicator`).
 *
 * @remarks
 * - Caption and detail come back separately because the two surfaces compose them differently.
 *   The diff row needs one flat string that truncates as a unit, while the detail page renders
 *   the caption as its own element beside a disclosure.
 * - Four things it refuses to do: credit one rule when the classifier has only a candidate set
 *   (`attribution: 'ambiguous'`); collapse several attributed rules into one; turn a missing
 *   classification (`UNKNOWN`) into "added by hand"; and let a deduction wear the weight of a
 *   fact. {@link MembershipSourceLine.proven} comes from `isDeducedAttribution`.
 * - A membership carrying `provenance` is Okta's own record rather than the classifier's
 *   conclusion. That branch is checked first and is the only place `proven` is true without the
 *   classifier having proved anything.
 * - Rule and group names are end-user-controllable Okta data. Nothing here is logged, and both
 *   consumers render the result as escaped React text.
 *
 * @see docs/claims.md
 */
import { attributionNamesRules, isDeducedAttribution } from '../utils/membershipAnalysis';
import type { GroupMembership, MembershipAttribution, MembershipProvenance } from '../types';

/**
 * How a rule is introduced, by the evidence behind the attribution. The three
 * attributions get three distinct phrases, pinned by `GroupSourceIndicator.test.tsx`.
 */
const attributionCaption: Record<MembershipAttribution, string> = {
  exact: 'Added by Rule:',
  inferred: 'Added by rule:',
  ambiguous: 'Rule:',
};

/** One membership's explanation, split so each surface can compose it its own way. */
export interface MembershipSourceLine {
  /**
   * The phrase that introduces the source. For a rule-attributed membership this
   * is a label expecting a value ("Added by Rule:"); for every other case it is
   * the whole statement ("Added directly", "Managed by app").
   */
  caption: string;
  /**
   * What follows the caption: the attributed rule names and, when there is more
   * than one, how many. Empty when {@link caption} says everything.
   */
  detail: string;
  /** The fuller explanation, spelling out the evidence behind the line. */
  description: string;
  /**
   * True when the classification was proven from the data, false for a deduction
   * or an absent classification. A surface must not render these two the same
   * weight; it is free to choose *how* they differ.
   */
  proven: boolean;
}

/** Caption and detail joined: for a surface that renders one flat string. */
export function sourceLineLabel(line: MembershipSourceLine): string {
  return line.detail ? `${line.caption} ${line.detail}` : line.caption;
}

/**
 * The hover explanation for a rule-attributed line.
 *
 * @param namesRules - Whether the attribution licenses crediting the rules as the source.
 * @param deduced - Whether the classification was a deduction rather than a fact.
 */
function ruleDescription(namesRules: boolean, deduced: boolean): string {
  if (!namesRules) {
    return 'The classifier could not resolve which rule granted this membership, so everything listed is a candidate rather than the answer, and none of them is credited.';
  }
  if (deduced) {
    return 'Not every rule condition could be evaluated against this user. The rules listed are the source of this membership; Okta does not record which rule added a member.';
  }
  return 'Every rule listed provably matches this user. Okta does not record which rule added a member, so this is the classifier evaluating rule conditions, not an Okta assertion.';
}

/**
 * Okta's own answer about one membership, stated as the fact it is. The wording
 * names the source, so a reader holding both this and a hedged classifier line can
 * tell which wins. An **empty** rule list is Okta asserting a manual add, never
 * "no answer": see {@link module:shared/membership/provenance}.
 *
 * @param provenance - Okta's answer, as attached to the membership.
 * @returns The line, always `proven`: it is not the classifier's deduction.
 */
function oktaSourceLine(provenance: MembershipProvenance): MembershipSourceLine {
  if (provenance.rules.length === 0) {
    return {
      caption: 'Okta confirms: added directly',
      detail: '',
      description:
        "Okta's own record for this user and group names no rule managing the membership, so it was added by hand. This is Okta answering rather than the classifier evaluating rule conditions, and it is the answer where the two differ.",
      proven: true,
    };
  }

  const several = provenance.rules.length > 1 ? ` (${provenance.rules.length} rules)` : '';
  return {
    caption: 'Okta confirms: added by rule:',
    detail: `${provenance.rules.map((r) => r.name).join(', ')}${several}`,
    description:
      "Okta's own record for this user and group names the rule(s) managing the membership. This is Okta answering rather than the classifier evaluating rule conditions, and it is the answer where the two differ.",
    proven: true,
  };
}

/**
 * Explain one membership.
 *
 * Branch order matters twice: `provenance` first, because Okta's own answer
 * outranks anything the classifier concluded; then `UNKNOWN`, so a membership that
 * was never classified cannot fall through into a confident-sounding branch.
 */
export function membershipSourceLine(membership: GroupMembership): MembershipSourceLine {
  const { membershipType, rules, attribution, group, provenance } = membership;

  // Okta was asked about this exact membership and answered; nothing the
  // classifier deduced can outrank that.
  if (provenance) return oktaSourceLine(provenance);

  // A guess and a fact get different weights, from the shared table.
  const deduced = isDeducedAttribution(attribution);

  if (membershipType === 'UNKNOWN') {
    return {
      caption: 'Source not determined',
      detail: '',
      description:
        'This membership was never classified — the group rules it would be checked against could not be loaded. It is not a manual add and not a rule grant; the answer is missing.',
      proven: false,
    };
  }

  if (membershipType === 'DIRECT') {
    return {
      caption: 'Added directly',
      detail: '',
      description: deduced
        ? 'No rule was matched, though not every rule condition could be evaluated. The user was added to the group by hand.'
        : 'No active group rule explains this membership, so the user was added to the group by hand.',
      proven: !deduced,
    };
  }

  // RULE_BASED from here down.
  if (rules.length === 0) {
    if (group.type === 'APP_GROUP') {
      return {
        caption: 'Managed by app',
        detail: '',
        description:
          'This group is mastered by an application, which manages its own members. No group rule explains the membership.',
        proven: !deduced,
      };
    }
    return {
      caption: 'Rule-managed, rule not identified',
      detail: '',
      description:
        'The membership is rule-managed, but no rule is attributed to it, so the granting rule cannot be named here.',
      proven: false,
    };
  }

  // `attributionNamesRules` decides whether the listed rules may be credited as
  // the source. When false the same rules are still shown, but as candidates.
  const namesRules = attributionNamesRules(attribution);
  const several =
    rules.length > 1 ? ` (${rules.length} ${namesRules ? 'rules' : 'candidates, unresolved'})` : '';

  return {
    caption: attributionCaption[attribution],
    detail: `${rules.map((r) => r.name).join(', ')}${several}`,
    description: ruleDescription(namesRules, deduced),
    proven: !deduced,
  };
}
