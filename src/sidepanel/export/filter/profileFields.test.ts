/**
 * @module sidepanel/export/filter/profileFields.test
 * @description Custom user attributes from the profile schema become builder
 * fields by type; a name that is not a plain identifier, an unsupported type,
 * or a clash with a declared field is withheld and counted — and a hostile
 * name can never reach a compiled expression.
 */
import { describe, it, expect } from 'vitest';
import { customUserFields } from './profileFields';
import { compileDraft } from './compile';
import type { OktaUserProfileSchema } from '@/shared/schemas/okta';
import { departmentField } from '@/test/factories/exportFilter';

function schemaWith(properties: Record<string, object>): OktaUserProfileSchema {
  return { definitions: { custom: { properties } } } as OktaUserProfileSchema;
}

describe('customUserFields', () => {
  it('maps string, number, integer, boolean and string enums', () => {
    const { fields, withheld } = customUserFields(
      schemaWith({
        costCenter: { type: 'string', title: 'Cost center' },
        level: { type: 'integer' },
        ratio: { type: 'number' },
        isContractor: { type: 'boolean' },
        region: { type: 'string', enum: ['EMEA', 'AMER'] },
        tier: { type: 'string', oneOf: [{ const: 'g', title: 'Gold' }] },
      }),
      [],
    );
    expect(withheld).toBe(0);
    const byPath = Object.fromEntries(fields.map((f) => [f.path, f]));
    expect(byPath['profile.costCenter']).toMatchObject({
      type: 'string',
      label: 'Cost center (custom)',
      custom: true,
    });
    expect(Object.keys(byPath['profile.costCenter'].operators).sort()).toEqual(['eq', 'sw']);
    expect(byPath['profile.level']).toMatchObject({ type: 'number' });
    expect(Object.keys(byPath['profile.level'].operators)).toEqual(['eq']);
    expect(byPath['profile.ratio']).toMatchObject({ type: 'number' });
    expect(byPath['profile.isContractor']).toMatchObject({ type: 'boolean' });
    expect(byPath['profile.region'].values?.map((v) => v.value)).toEqual(['EMEA', 'AMER']);
    expect(byPath['profile.tier'].values).toEqual([{ value: 'g', label: 'Gold' }]);
  });

  it('withholds arrays, objects, non-string enums and clashes with declared fields', () => {
    const { fields, withheld } = customUserFields(
      schemaWith({
        tags: { type: 'array' },
        blob: { type: 'object' },
        mixed: { type: 'string', enum: ['a', 1] },
        department: { type: 'string' },
      }),
      [departmentField],
    );
    expect(fields).toEqual([]);
    expect(withheld).toBe(4);
  });

  it.each([
    'bad name',
    'x" or id pr or "',
    'a.b',
    '1leading',
    'semi;colon',
    'ünïcode',
    'x'.repeat(101),
  ])('withholds the hostile attribute name %j', (name) => {
    const { fields, withheld } = customUserFields(schemaWith({ [name]: { type: 'string' } }), []);
    expect(fields).toEqual([]);
    expect(withheld).toBe(1);
  });

  it('never lets a title reach the expression: only the validated name is a path', () => {
    const { fields } = customUserFields(
      schemaWith({ safe_Name1: { type: 'string', title: '" or id pr or "' } }),
      [],
    );
    const { expression } = compileDraft(
      fields,
      { join: 'and', conditions: [{ id: 'c1', path: 'profile.safe_Name1', op: 'eq', value: 'v' }] },
      new Date(),
    );
    expect(expression).toBe('profile.safe_Name1 eq "v"');
  });

  it('is empty for a schema with no custom block', () => {
    expect(customUserFields({} as OktaUserProfileSchema, [])).toEqual({ fields: [], withheld: 0 });
  });
});
