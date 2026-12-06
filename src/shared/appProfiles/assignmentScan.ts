/**
 * @module shared/appProfiles/assignmentScan
 * @description The data an assignment-profile scan reads, reduced to what the analysis needs,
 * and what it costs to read it.
 *
 * @remarks
 * - A scan keeps, per assignment, **only** the user id, the assignment scope, the comparable
 *   attribute values and each mapped value's check. It never keeps the full app profile or the
 *   Okta user it was checked against.
 * - A **direct** assignment also keeps the four strings that name its person
 *   ({@link ScannedPerson}): the Profiles pane lists who would move, and a membership write is
 *   audited against a name and an email.
 * - Per assigned group the scan keeps its id, priority and the values its assignment sets. Per
 *   membership walk it keeps the member ids.
 * - Scan data is held in the in-memory entity cache only.
 * - Pure: no I/O, no React.
 */

import { pagesFor } from '../scheduler/planEstimate';
import { canonicalValue, type CanonicalValue } from './profileValues';
import {
  checkMappedValue,
  type ComparableAttribute,
  type ComparableAttributeSet,
  type MappingCheck,
  type MappingSubject,
} from './appUserSchema';

/**
 * Most `/api/v1/apps` requests a scan sends per rolling minute. The org-wide
 * apps budget is 100 a minute with the warning at 90; 40 leaves room for
 * everything else before the warning.
 */
export const ASSIGNMENT_SCAN_PACE_PER_MINUTE = 40;

/**
 * What the paced part of a scan costs: the input to the before-scan cost
 * sentence. **Pages and pace, never a duration**: a duration is a forecast of
 * other traffic, which the panel does not know.
 */
export interface AssignmentScanCost {
  /** `/apps/{id}/users` pages: one per 200 assignments, at least one. */
  readonly userPages: number;
  /** `/apps/{id}/groups` pages: one per 200 group assignments, at least one. */
  readonly groupPages: number;
  /** The two together: every `/api/v1/apps` request the scan sends. */
  readonly appsRequests: number;
  /** {@link ASSIGNMENT_SCAN_PACE_PER_MINUTE}. */
  readonly pacePerMinute: number;
}

/**
 * The paced cost of scanning an app with these assignment totals. The
 * membership walks (`/api/v1/groups`, one per assigned group) are not in it:
 * they are counted once the group assignments are read.
 *
 * @param counts - The app's user and group assignment totals.
 */
export function assignmentScanCost(counts: {
  readonly users: number;
  readonly groups: number;
}): AssignmentScanCost {
  const userPages = pagesFor(counts.users);
  const groupPages = pagesFor(counts.groups);
  return {
    userPages,
    groupPages,
    appsRequests: userPages + groupPages,
    pacePerMinute: ASSIGNMENT_SCAN_PACE_PER_MINUTE,
  };
}

/**
 * A profile's own value for a key, never one inherited from `Object.prototype`
 * when Okta names an attribute `constructor` or `__proto__`.
 */
function ownValue(profile: Record<string, unknown> | undefined, key: string): unknown {
  return profile && Object.prototype.hasOwnProperty.call(profile, key) ? profile[key] : undefined;
}

/** How an app user holds the app: a direct assignment, or through a group. */
export type AssignmentScope = 'USER' | 'GROUP';

/**
 * The four strings that name a directly assigned person, which are what the
 * Profiles pane lists and what a membership write's audit entry records.
 * Nothing else of the Okta user is kept. **PII**: rendered, never logged.
 */
export interface ScannedPerson {
  readonly login: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
}

/** One app assignment, reduced. */
export interface ScannedAssignment {
  readonly userId: string;
  /** Okta prefers `USER`: a direct user may also reach the app through a group. */
  readonly scope: AssignmentScope;
  /** Canonical value per comparable attribute; `null` is absent. **PII.** */
  readonly values: ReadonlyMap<string, CanonicalValue>;
  /** Per **mapped** comparable attribute, whether the value follows the mapping. */
  readonly mapping: ReadonlyMap<string, MappingCheck>;
  /**
   * Who this is, for a `USER`-scope assignment whose Okta user was embedded;
   * `null` for every `GROUP`-scope one (nothing lists them) and when Okta sent
   * no user.
   */
  readonly person: ScannedPerson | null;
}

/** One group assignment, reduced. */
export interface ScannedAppGroup {
  readonly groupId: string;
  /** Okta's priority (lower is higher); `null` when Okta sent none. */
  readonly priority: number | null;
  /** The comparable attributes this assignment **sets**; a `null` is not kept. */
  readonly values: ReadonlyMap<string, CanonicalValue>;
}

/** Everything one completed scan read, reduced. */
export interface AssignmentScanData {
  readonly appId: string;
  /** The comparable/excluded split the scan was read against. */
  readonly attributes: ComparableAttributeSet;
  /** Every assignment with a recognised scope. */
  readonly assignments: readonly ScannedAssignment[];
  /** Assignments Okta sent with no recognised `scope`: left out, counted. */
  readonly unscopedCount: number;
  /** Every group assignment. */
  readonly appGroups: readonly ScannedAppGroup[];
  /** Assigned group id → the ids of its members **who are assigned the app**. */
  readonly memberships: ReadonlyMap<string, readonly string[]>;
  /** Epoch millis the scan finished. */
  readonly scannedAt: number;
}

/**
 * Reduce one app-user row.
 *
 * @param row - The validated row (`id`, `scope`, `profile`).
 * @param attributes - The comparable attributes.
 * @param subject - The row's Okta user, for the mapping checks; `null` when
 * not read.
 * @returns The reduced assignment, or `null` for a scope that is neither
 * `USER` nor `GROUP`.
 */
export function reduceAppUser(
  row: { readonly id: string; readonly scope?: string; readonly profile?: Record<string, unknown> },
  attributes: readonly ComparableAttribute[],
  subject: MappingSubject | null,
): ScannedAssignment | null {
  if (row.scope !== 'USER' && row.scope !== 'GROUP') return null;
  const values = new Map<string, CanonicalValue>();
  const mapping = new Map<string, MappingCheck>();
  for (const attribute of attributes) {
    const value = canonicalValue(ownValue(row.profile, attribute.name));
    values.set(attribute.name, value);
    if (attribute.mapping) mapping.set(attribute.name, checkMappedValue(attribute, value, subject));
  }
  const profile = subject?.user.profile;
  const person: ScannedPerson | null =
    row.scope === 'USER' && profile
      ? {
          login: profile.login,
          firstName: profile.firstName,
          lastName: profile.lastName,
          email: profile.email,
        }
      : null;
  return { userId: row.id, scope: row.scope, values, mapping, person };
}

/** Reduce one app-group row to the comparable values it sets. */
export function reduceAppGroup(
  row: {
    readonly id: string;
    readonly priority?: number;
    readonly profile?: Record<string, unknown>;
  },
  attributes: readonly ComparableAttribute[],
): ScannedAppGroup {
  const values = new Map<string, CanonicalValue>();
  for (const attribute of attributes) {
    const value = canonicalValue(ownValue(row.profile, attribute.name));
    if (value !== null) values.set(attribute.name, value);
  }
  return {
    groupId: row.id,
    priority: typeof row.priority === 'number' ? row.priority : null,
    values,
  };
}

/**
 * The four steps a scan reports, in run order: the preflight's schema and
 * mappings reads, then the two paced apps walks, then the member walks.
 */
export type AssignmentScanStep =
  'schema-and-mappings' | 'user-assignments' | 'group-assignments' | 'memberships';

/**
 * Where a running scan stands. `done`/`total` count pages for the two apps
 * walks and groups for the membership step; `total` is `null` until known.
 */
export interface AssignmentScanProgress {
  readonly step: AssignmentScanStep;
  readonly done: number;
  readonly total: number | null;
}
