/**
 * @module sidepanel/components/apps/profiles/profilesText
 * @description Every sentence the Profiles pane says, each derived from a code.
 *
 * @remarks
 * - Nothing here decides anything: a reason code, a step or a value comes in and a sentence
 *   goes out, so copy can be rewritten without moving a gate.
 * - It states counts and paces only, never a duration, which would be a forecast of other
 *   traffic the panel does not know.
 * - Values are PII: rendered, never logged.
 *
 * @see docs/claims.md
 */
import { pluralize } from '@/shared/utils/plural';
import type {
  AttributeExclusionReason,
  ComparableAttributeSet,
  MappingUncheckedCause,
} from '@/shared/appProfiles/appUserSchema';
import {
  ASSIGNMENT_SCAN_PACE_PER_MINUTE,
  type AssignmentScanCost,
  type AssignmentScanProgress,
  type AssignmentScanStep,
} from '@/shared/appProfiles/assignmentScan';
import { isCanonicalArray, type CanonicalValue } from '@/shared/appProfiles/profileValues';
import type { AssignmentScanPreflightRead } from '../../../hooks/useOktaApi/appProfileOperations';
import type {
  AlignmentWithheldReason,
  ComparisonUnknownCause,
  GroupSide,
  MappingSplit,
} from './assignmentProfiles';
import type { ClusterCell } from './profileClusters';

/** The one sentence above the offer: what a scan finds. */
export function offerSentence(appLabel: string): string {
  return `Finds the people assigned ${appLabel} individually whose app profile a group already gives them, or would give them if they joined one group.`;
}

/**
 * The offer's cost line: pages and pace, then the membership walks, then that
 * nothing is written.
 *
 * @param cost - The paced cost, or `null` when the counts could not be read; the line then says
 *   so.
 */
export function scanCostText(cost: AssignmentScanCost | null): string {
  const tail = 'then the members of each assigned group. Nothing is written to Okta.';
  if (!cost) {
    return `Reads the assignments at ${ASSIGNMENT_SCAN_PACE_PER_MINUTE} pages a minute (their count could not be read), ${tail}`;
  }
  return `Reads ${pluralize(cost.appsRequests, 'page')} at ${cost.pacePerMinute} a minute, ${tail}`;
}

/** An attribute's display name: its title, else its key. */
export function attributeTitle(attributes: ComparableAttributeSet, name: string): string {
  const found =
    attributes.included.find((attribute) => attribute.name === name) ??
    attributes.excluded.find((attribute) => attribute.name === name);
  return found?.title ?? name;
}

/** Why an attribute is left out of the comparison, as prose. */
export function exclusionText(reason: AttributeExclusionReason): string {
  switch (reason) {
    case 'user-personal':
      return 'Personal to each user, so no group can hold it.';
    case 'unknown-scope':
      return 'Okta reports a scope this panel does not recognise, so whether a group can hold it is not known.';
    case 'unsupported-type':
      return 'Its type is not one this comparison models.';
    case 'expression-not-evaluated':
      return 'Its mapping uses an expression this panel cannot evaluate, so whether a value follows it cannot be told.';
  }
}

/**
 * Whether the pane may say "nothing to scan". That is stated only when **every** attribute is
 * personal to the user; any other exclusion leaves the reason on screen instead.
 *
 * @param attributes - The preflight's split.
 */
export function everyAttributePersonal(attributes: ComparableAttributeSet): boolean {
  return (
    attributes.included.length === 0 &&
    attributes.excluded.length > 0 &&
    attributes.excluded.every((attribute) => attribute.reason === 'user-personal')
  );
}

/** One mapped attribute's split over the direct users, once read. */
export function mappingSplitText(split: MappingSplit): string {
  const parts = [`${split.followsMapping.toLocaleString()} follow the mapping`];
  parts.push(`${split.differsFromMapping.toLocaleString()} differ from it`);
  if (split.unchecked > 0) parts.push(`${split.unchecked.toLocaleString()} could not be checked`);
  if (split.unmapped > 0)
    parts.push(`${split.unmapped.toLocaleString()} have no mapping for their user type`);
  return `Mapped: ${parts.join(', ')}.`;
}

/** Why the preflight's read failed, naming the read. */
export function prepareFailedText(read: AssignmentScanPreflightRead): string {
  return read === 'app-user-schema'
    ? "The app's user schema could not be read, so what to compare is not known."
    : "The app's profile mappings could not be read, so what to compare is not known.";
}

/** The step names, in run order. */
export const SCAN_STEPS: readonly AssignmentScanStep[] = [
  'schema-and-mappings',
  'user-assignments',
  'group-assignments',
  'memberships',
];

/**
 * A step's line, with its count when it is the one running.
 *
 * @param step - Which step.
 * @param progress - Where the scan stands, or `null` before the first report.
 */
export function stepLabel(
  step: AssignmentScanStep,
  progress: AssignmentScanProgress | null,
): string {
  const live = progress?.step === step ? progress : null;
  const of = (noun: string) =>
    live
      ? ` — ${live.done.toLocaleString()}${live.total === null ? '' : ` of ${pluralize(live.total, noun)}`}`
      : '';
  switch (step) {
    case 'schema-and-mappings':
      return 'Schema and mappings';
    case 'user-assignments':
      return `User assignments${of('page')}`;
    case 'group-assignments':
      return `Group assignments${of('page')}`;
    case 'memberships':
      return `Group memberships${of('group')}`;
  }
}

/** Why a scan stopped short, naming the step. */
export function scanFailedText(step: AssignmentScanStep): string {
  const what: Record<AssignmentScanStep, string> = {
    'schema-and-mappings': 'reading what to compare',
    'user-assignments': 'reading the user assignments',
    'group-assignments': 'reading the group assignments',
    memberships: "reading the assigned groups' members",
  };
  return `The scan failed while ${what[step]}. A partial read can't support a match, so nothing is shown.`;
}

/** The stopped scan's sentence. */
export const SCAN_STOPPED_TEXT =
  "Scan stopped. A partial read can't support a match, so nothing is shown.";

/**
 * How long ago a scan finished, in whole minutes.
 *
 * @param scannedAt - Epoch millis the scan finished.
 * @param now - Epoch millis now.
 */
export function scannedAgo(scannedAt: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - scannedAt) / 60_000));
  if (minutes === 0) return 'Scanned just now';
  if (minutes < 60) return `Scanned ${minutes} min ago`;
  return `Scanned ${pluralize(Math.floor(minutes / 60), 'hour')} ago`;
}

/** Why every group-alignment verdict is withheld, as prose. */
export function withheldText(reason: AlignmentWithheldReason): string {
  switch (reason.code) {
    case 'self-check-disagreed':
      return `How the assigned groups combine did not match what Okta holds for ${pluralize(reason.disagreements, 'group-assigned user')}, so no one is matched to a group. The configurations below are as read.`;
    case 'no-group-evidence':
      return 'No one holds this app through a group, so how its groups combine cannot be checked against Okta, and no one is matched to a group. The configurations below are as read.';
  }
}

/** Why one attribute could not be compared for a user, as prose. */
export function unknownCauseText(cause: ComparisonUnknownCause | MappingUncheckedCause): string {
  switch (cause) {
    case 'priority-unknown':
      return 'two groups set different values and Okta reported no priority to order them';
    case 'okta-profile-not-read':
      return 'their Okta profile did not come back with the assignment';
    case 'expression-not-evaluated':
      return 'their mapping could not be evaluated for them';
    case 'mapping-yields-null':
      return 'their mapping yields no value for them';
  }
}

/** A canonical value as text. Absent is said, never shown as blank. */
export function valueText(value: CanonicalValue): string {
  if (value === null) return 'no value';
  if (isCanonicalArray(value)) return value.length === 0 ? 'an empty list' : value.join(', ');
  if (typeof value === 'object') return value.json;
  if (value === '') return 'an empty string';
  return String(value);
}

/** What a group set gives, for a diff line. */
export function groupSideText(side: GroupSide): string {
  return side.kind === 'mapping-default' ? 'their mapped value' : valueText(side.value);
}

/** One cluster cell as text. */
export function cellText(cell: ClusterCell): string {
  return cell.kind === 'follows-mapping' ? 'follows the mapping' : valueText(cell.value);
}
