/**
 * @module test/factories/appProfiles
 * @description Builders for reduced scan data in the assignment-profile
 * analysis tests.
 *
 * @remarks
 * - Every id is a fake placeholder, such as `0oaFAKE1`.
 */
import type { ComparableAttribute, MappingCheck } from '@/shared/appProfiles/appUserSchema';
import type {
  AssignmentScanData,
  ScannedAppGroup,
  ScannedAssignment,
} from '@/shared/appProfiles/assignmentScan';
import { canonicalValue } from '@/shared/appProfiles/profileValues';

/** A comparable attribute; a scalar string by default. */
export function attribute(
  name: string,
  over: Partial<Omit<ComparableAttribute, 'name'>> = {},
): ComparableAttribute {
  return { name, title: null, valueType: 'string', union: false, mapping: null, ...over };
}

/** A mapped attribute (one user type, `PUSH`). */
export function mappedAttribute(name: string, expression = `user.${name}`): ComparableAttribute {
  return attribute(name, {
    mapping: { byUserType: new Map([['otyFAKE1', { expression, pushStatus: 'PUSH' }]]) },
  });
}

/** One reduced assignment. */
export function assignment(
  userId: string,
  scope: 'USER' | 'GROUP',
  values: Record<string, unknown>,
  mapping: Record<string, MappingCheck> = {},
): ScannedAssignment {
  return {
    userId,
    scope,
    values: new Map(Object.entries(values).map(([name, raw]) => [name, canonicalValue(raw)])),
    mapping: new Map(Object.entries(mapping)),
    person:
      scope === 'USER'
        ? {
            login: `${userId}@example.com`,
            firstName: 'Fake',
            lastName: userId,
            email: `${userId}@example.com`,
          }
        : null,
  };
}

/** One reduced group assignment; a `null`/absent value is not set. */
export function appGroup(
  groupId: string,
  priority: number | null,
  values: Record<string, unknown>,
): ScannedAppGroup {
  return {
    groupId,
    priority,
    values: new Map(
      Object.entries(values)
        .map(([name, raw]) => [name, canonicalValue(raw)] as const)
        .filter(([, value]) => value !== null),
    ),
  };
}

/** A completed scan. */
export function scanData(input: {
  attributes: ComparableAttribute[];
  assignments: ScannedAssignment[];
  appGroups?: ScannedAppGroup[];
  memberships?: Record<string, string[]>;
}): AssignmentScanData {
  return {
    appId: '0oaFAKE1',
    attributes: { included: input.attributes, excluded: [] },
    assignments: input.assignments,
    unscopedCount: 0,
    appGroups: input.appGroups ?? [],
    memberships: new Map(Object.entries(input.memberships ?? {})),
    scannedAt: 0,
  };
}
