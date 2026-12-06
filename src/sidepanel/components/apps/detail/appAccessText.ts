/**
 * @module sidepanel/components/apps/detail/appAccessText
 * @description The Access pane's prose, rendered from
 * {@link module:sidepanel/components/apps/detail/appAccess}'s reason codes.
 *
 * @remarks
 * - Copy only: nothing here decides whether a check fired, so a sentence can be rewritten
 *   without moving a gate.
 * - Every sentence states a fact or names an absence. None hedges.
 * - Names and values are tenant data, returned as plain strings for React to escape.
 *
 * @see docs/claims.md
 */
import type { AccessFinding, FillTally, GroupFill, IndividualCheckState } from './appAccess';
import { pluralNoun } from '../../../../shared/utils/plural';
import { pagesFor } from '../../../../shared/scheduler/planEstimate';

/** How loudly a finding reads: a `warning` is a gap, a `note` is a fact worth knowing. */
export type FindingTone = 'warning' | 'note';

/** A finding as the pane draws it. */
export interface FindingText {
  /** One line naming what was found. */
  headline: string;
  /** What it means for the app, in one sentence. */
  detail: string;
  /** The mark it carries, always paired with its own words, never colour alone. */
  tone: FindingTone;
}

/** What a group the org snapshot does not hold is called; its id is shown beside it. */
export const UNKNOWN_GROUP_LABEL = 'A group not in the org snapshot';

/** A group's display name, or a named absence when the snapshot does not hold it. */
export function groupLabel(name: string | null): string {
  return name ?? UNKNOWN_GROUP_LABEL;
}

/**
 * An app attribute's value as text: a string as itself, an array joined, an
 * object as JSON. `""` stays visible as `""`, because it is a value, not an absence.
 */
export function attributeValueText(value: unknown): string {
  if (typeof value === 'string') return value === '' ? '""' : value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(attributeValueText).join(', ');
  return JSON.stringify(value) ?? '';
}

/** `1 person` / `3 people`, with grouping separators. */
function people(count: number): string {
  return `${count.toLocaleString()} ${count === 1 ? 'person' : 'people'}`;
}

/** `1 group` / `3 groups`, with grouping separators. */
function groups(count: number): string {
  return `${count.toLocaleString()} ${pluralNoun(count, 'group')}`;
}

/**
 * The sentence for one finding.
 *
 * @param finding - The reason code and what it names.
 * @param appLabel - The app's display label.
 */
export function findingText(finding: AccessFinding, appLabel: string): FindingText {
  switch (finding.code) {
    case 'empty-group': {
      const name = groupLabel(finding.groupName);
      return {
        headline: `${name} has no members`,
        detail: `It is assigned to ${appLabel}, but gives the app to nobody.`,
        tone: 'warning',
      };
    }
    case 'rules-not-active': {
      const name = groupLabel(finding.groupName);
      const [only] = finding.rules;
      const headline =
        finding.rules.length === 1
          ? `${name}'s only rule is ${only.status === 'INVALID' ? 'broken' : 'inactive'}`
          : `None of ${name}'s ${finding.rules.length} rules is active`;
      return {
        headline,
        detail: `No rule adds anyone to ${name} now. People already in it keep ${appLabel}.`,
        tone: 'warning',
      };
    }
    case 'filled-by-app': {
      const name = groupLabel(finding.groupName);
      const source = finding.appLabel ?? 'another app';
      return {
        headline: `${name} is filled by ${source}`,
        detail: `Who gets ${appLabel} through ${name} follows what ${source} imports.`,
        tone: 'note',
      };
    }
    case 'individual-alongside-groups':
      return {
        headline: `${people(finding.individualCount)} ${
          finding.individualCount === 1 ? 'is' : 'are'
        } assigned individually alongside ${groups(finding.groupCount)}`,
        detail: 'An individual assignment holds even when a group gives the same access.',
        tone: 'note',
      };
    case 'attribute-priority': {
      const winner = finding.setters.find((setter) => setter.groupId === finding.winnerGroupId);
      return {
        headline: `${finding.attribute} is set to different values by ${groups(
          finding.setters.length,
        )}`,
        detail: winner
          ? `For someone in more than one, ${groupLabel(winner.groupName)} wins: ${
              finding.attribute
            } = ${attributeValueText(winner.value)}, at priority ${winner.rank}.`
          : finding.setters.every((setter) => setter.rank !== null)
            ? 'More than one of these groups holds the highest priority, so the winning value is not named.'
            : 'Okta did not report a priority for every one of these groups, so the winning value is not named.',
        tone: 'note',
      };
    }
  }
}

/**
 * The line shown when no check fired. Before people are counted, it narrows to
 * the checks that ran rather than claiming the app is clean.
 *
 * @param appLabel - The app's display label.
 * @param groupCount - How many groups are assigned.
 * @param individualCheck - Where the one read-dependent check stands.
 */
export function noFindingsText(
  appLabel: string,
  groupCount: number,
  individualCheck: IndividualCheckState,
): string {
  if (individualCheck === 'pending') {
    return `No problems found in the ${groups(groupCount)} assigned to ${appLabel}. Individual assignments are checked once people are counted.`;
  }
  return `No problems found in how ${appLabel} is assigned.`;
}

/** "1 is" / "3 are": a clause's count and verb, agreeing. */
function countVerb(count: number): string {
  return `${count.toLocaleString()} ${count === 1 ? 'is' : 'are'}`;
}

/**
 * The summary sentence above the group tree: what fills the assigned groups. The
 * count itself is in the header, so it is not repeated here.
 *
 * @param tally - The model's fill tally.
 * @param appLabel - The app's display label.
 * @returns The sentence, or `''` when the tally holds no groups.
 * @example
 * "Of the groups assigned Acme CRM, 3 are filled by 4 rules, 1 has members added
 * directly, 1 is mastered by Active Directory, and 1 is filled by another app."
 */
export function summaryText(tally: FillTally, appLabel: string): string {
  const clauses: string[] = [];
  if (tally.ruleGroups > 0) {
    clauses.push(
      `${countVerb(tally.ruleGroups)} filled by ${tally.rules.toLocaleString()} ${pluralNoun(
        tally.rules,
        'rule',
      )}`,
    );
  }
  if (tally.direct > 0) {
    clauses.push(
      `${tally.direct.toLocaleString()} ${tally.direct === 1 ? 'has' : 'have'} members added directly`,
    );
  }
  if (tally.directory > 0)
    clauses.push(`${countVerb(tally.directory)} mastered by Active Directory`);
  if (tally.app > 0) {
    clauses.push(
      `${countVerb(tally.app)} filled by ${tally.app === 1 ? 'another app' : 'other apps'}`,
    );
  }
  if (tally.ownApp > 0) clauses.push(`${countVerb(tally.ownApp)} imported by ${appLabel} itself`);
  if (tally.builtIn > 0) clauses.push(`${countVerb(tally.builtIn)} Okta's built-in Everyone group`);
  if (tally.unknown > 0) clauses.push(`${countVerb(tally.unknown)} not in the org snapshot`);

  // The group count is the header's; the body says only what fills them.
  if (clauses.length === 0) return '';
  const joined =
    clauses.length === 1
      ? clauses[0]
      : `${clauses.slice(0, -1).join(', ')}, and ${clauses[clauses.length - 1]}`;
  return `Of the groups assigned ${appLabel}, ${joined}.`;
}

/**
 * What fills one group, as the tree's expanded row states it. `rules` returns
 * `null`: the row lists the rules themselves.
 *
 * @param fill - The group's fill.
 * @param appLabel - The app's display label, for an app group sourced from it.
 */
export function fillText(fill: GroupFill, appLabel: string): string | null {
  switch (fill.kind) {
    case 'rules':
      return null;
    case 'direct':
      return 'No rule adds members to this group. Its members are added directly.';
    case 'directory':
      return `Mastered by Active Directory (${fill.appLabel}), not editable here.`;
    case 'app':
      return fill.appLabel
        ? `Filled by ${fill.appLabel}: its members are imported by that app (chained provisioning).`
        : 'Filled by another app, which the org snapshot does not hold.';
    case 'own-app':
      return `Imported by ${appLabel} itself.`;
    case 'built-in':
      return "Okta's built-in Everyone group: every person in the org.";
    case 'unknown':
      return 'This group is not in the org snapshot, so its type, size and source are not shown.';
  }
}

/**
 * The cost of the walk, as pages.
 *
 * @param knownTotal - The assigned-user total when already known. `null` gives the cost per 200
 * people instead.
 */
export function countCostText(knownTotal: number | null): string {
  if (knownTotal === null) return 'Reads one page of assigned users per 200 people.';
  const pages = pagesFor(knownTotal);
  return `Reads ${pages.toLocaleString()} ${pluralNoun(pages, 'page')} of assigned users.`;
}
