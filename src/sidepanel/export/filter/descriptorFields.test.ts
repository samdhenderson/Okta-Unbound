/**
 * @module sidepanel/export/filter/descriptorFields.test
 * @description Every filterable export, walked from the registry: each offered
 * operator carries a citation, `co` appears only where the endpoint's own
 * description allows it, enum values are non-empty, and every field/operator
 * pair compiles and parses back. A descriptor added later is covered without
 * editing this file.
 */
import { describe, it, expect, vi } from 'vitest';
import { buildRegistry } from '../registry';
import type { ExportApiDeps } from '../types.deps';
import type { FilterField } from '../types';
import { builderOperatorsFor } from './operators';
import { compileDraft, type FilterCondition } from './compile';
import { parseExpression } from './parse';
import {
  DEVICES_SEARCH_CONTAINS,
  GROUPS_SEARCH_CONTAINS,
  USERS_SEARCH_CONTAINS,
} from './citations';

const deps: ExportApiDeps = { searchGroups: vi.fn() };
const registry = buildRegistry(deps);

/** The fields of every builder-backed export, keyed by descriptor id. */
const builderExports = Object.values(registry).flatMap((descriptor) =>
  descriptor.filter.kind === 'search' || descriptor.filter.kind === 'filter'
    ? [[descriptor.id, descriptor.filter.fields] as const]
    : [],
);

/** The attributes the endpoint's own description allows `co` on. */
const CONTAINS_ALLOWED: Record<string, readonly string[]> = {
  [USERS_SEARCH_CONTAINS]: [
    'profile.firstName',
    'profile.lastName',
    'profile.email',
    'profile.login',
  ],
  [GROUPS_SEARCH_CONTAINS]: ['profile.name', 'profile.description'],
  [DEVICES_SEARCH_CONTAINS]: [
    'profile.displayName',
    'profile.serialNumber',
    'profile.imei',
    'profile.meid',
    'profile.udid',
    'profile.sid',
  ],
};

function sample(field: FilterField, op: FilterCondition['op']): string {
  if (op === 'olderThanDays' || op === 'withinDays') return '30';
  if (field.type === 'date') return '2026-01-15';
  if (field.type === 'number') return '7';
  if (field.values) return field.values[0].value;
  return 'Sample';
}

describe('builder-backed export descriptors', () => {
  it('include users, groups and devices', () => {
    expect(builderExports.map(([id]) => id)).toEqual(
      expect.arrayContaining(['users', 'groups', 'devices']),
    );
  });

  describe.each(builderExports)('%s', (_id, fields) => {
    it('declares at least one field, each with at least one cited operator', () => {
      expect(fields.length).toBeGreaterThan(0);
      for (const field of fields) {
        const cited = Object.entries(field.operators);
        expect(cited.length, field.path).toBeGreaterThan(0);
        for (const [, citation] of cited) {
          expect(citation, field.path).toMatch(/okta-management-openapi-spec/);
        }
      }
    });

    it('offers co only on an attribute the endpoint documents co for', () => {
      for (const field of fields) {
        const citation = field.operators.co;
        if (!citation) continue;
        expect(CONTAINS_ALLOWED[citation], field.path).toContain(field.path);
      }
    });

    it('lists values for every enum, and only declares unique paths', () => {
      for (const field of fields) {
        if (field.type === 'enum') expect(field.values?.length, field.path).toBeGreaterThan(0);
      }
      expect(new Set(fields.map((f) => f.path)).size).toBe(fields.length);
    });

    it('compiles and parses back every field and operator it offers', () => {
      const now = new Date('2026-11-25T00:00:00.000Z');
      for (const field of fields) {
        for (const op of builderOperatorsFor(field)) {
          const condition = { id: 'c1', path: field.path, op, value: sample(field, op) };
          const { expression, issues } = compileDraft(
            fields,
            { join: 'and', conditions: [condition] },
            now,
          );
          expect(issues, `${field.path} ${op}`).toEqual([]);
          const parsed = parseExpression(expression, fields);
          expect(parsed.kind, `${field.path} ${op}`).toBe('rows');
        }
      }
    });
  });

  it('withholds lastLogin from Users: it is not a documented search property', () => {
    const users = builderExports.find(([id]) => id === 'users')?.[1] ?? [];
    expect(users.map((f) => f.path)).not.toContain('lastLogin');
  });
});
