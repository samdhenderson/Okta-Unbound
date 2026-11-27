/**
 * @module shared/appProfiles/appUserSchema.test
 * @description The app user schema and mapping normalisers, the comparable /
 * excluded split with its reason codes, and the per-user mapping check.
 */
import { describe, it, expect } from 'vitest';
import type { OktaUser } from '../types';
import {
  checkMappedValue,
  comparableAttributes,
  normalizeAppUserSchema,
  normalizeOktaToAppMapping,
  type AppUserSchemaAttribute,
  type ComparableAttribute,
  type OktaToAppMapping,
} from './appUserSchema';
import { oktaAppUserSchemaSchema, oktaProfileMappingSchema } from '../schemas/okta';
import { canonicalValue } from './profileValues';

const attr = (
  over: Partial<AppUserSchemaAttribute> & { name: string },
): AppUserSchemaAttribute => ({
  title: null,
  type: 'string',
  itemType: null,
  scope: 'NONE',
  union: false,
  ...over,
});

const mapping = (
  userTypeId: string,
  properties: Record<string, string>,
  pushStatus: 'PUSH' | 'DONT_PUSH' | null = 'PUSH',
): OktaToAppMapping => ({
  mappingId: `prmFAKE${userTypeId}`,
  userTypeId,
  properties: new Map(
    Object.entries(properties).map(([name, expression]) => [name, { expression, pushStatus }]),
  ),
});

const user = (profile: Record<string, unknown>): OktaUser =>
  ({
    id: '00uFAKE1',
    status: 'ACTIVE',
    profile: {
      login: 'user@example.com',
      email: 'user@example.com',
      firstName: 'Ada',
      lastName: 'Example',
      ...profile,
    },
  }) as OktaUser;

describe('normalizeAppUserSchema', () => {
  it('reads base and custom properties, scope (absent → NONE), union and items.type', () => {
    const parsed = oktaAppUserSchemaSchema.parse({
      definitions: {
        base: { properties: { userName: { title: 'Username', type: 'string', scope: 'SELF' } } },
        custom: {
          properties: {
            role: { type: 'string' },
            licenses: { type: 'array', items: { type: 'string' }, union: 'ENABLE', scope: 'NONE' },
          },
        },
      },
    });
    expect(normalizeAppUserSchema(parsed).attributes).toEqual([
      {
        name: 'userName',
        title: 'Username',
        type: 'string',
        itemType: null,
        scope: 'SELF',
        union: false,
      },
      { name: 'role', title: null, type: 'string', itemType: null, scope: 'NONE', union: false },
      {
        name: 'licenses',
        title: null,
        type: 'array',
        itemType: 'string',
        scope: 'NONE',
        union: true,
      },
    ]);
  });

  it('drops a malformed property rather than the schema', () => {
    const parsed = oktaAppUserSchemaSchema.parse({
      definitions: { custom: { properties: { good: { type: 'string' }, bad: 'not-an-object' } } },
    });
    expect(normalizeAppUserSchema(parsed).attributes.map((a) => a.name)).toEqual(['good']);
  });
});

describe('normalizeOktaToAppMapping', () => {
  it('keeps mapped properties with a recognised push status and skips nulled ones', () => {
    const parsed = oktaProfileMappingSchema.parse({
      id: 'prmFAKE1',
      source: { id: 'otyFAKE1', type: 'user' },
      target: { id: '0oaFAKE1', type: 'appuser' },
      properties: {
        email: { expression: 'user.email', pushStatus: 'PUSH' },
        role: { expression: 'user.title', pushStatus: 'SOMETHING_NEW' },
        gone: { expression: null, pushStatus: null },
      },
    });
    const normalized = normalizeOktaToAppMapping(parsed);
    expect(normalized?.userTypeId).toBe('otyFAKE1');
    expect([...(normalized?.properties ?? new Map()).entries()]).toEqual([
      ['email', { expression: 'user.email', pushStatus: 'PUSH' }],
      ['role', { expression: 'user.title', pushStatus: null }],
    ]);
  });

  it('is null for an App→Okta mapping (source is an app)', () => {
    const parsed = oktaProfileMappingSchema.parse({
      id: 'prmFAKE2',
      source: { id: '0oaFAKE1', type: 'appuser' },
      target: { id: 'otyFAKE1', type: 'user' },
      properties: {},
    });
    expect(normalizeOktaToAppMapping(parsed)).toBeNull();
  });
});

describe('comparableAttributes', () => {
  it('excludes only user-personal attributes for what they are, with a reason code', () => {
    const { included, excluded } = comparableAttributes(
      {
        attributes: [
          attr({ name: 'nickname', scope: 'SELF' }),
          attr({ name: 'role' }),
          attr({ name: 'odd', scope: 'SOMETHING' }),
        ],
      },
      [],
    );
    expect(included.map((a) => a.name)).toEqual(['role']);
    expect(excluded).toEqual([
      { name: 'nickname', title: null, reason: 'user-personal' },
      { name: 'odd', title: null, reason: 'unknown-scope' },
    ]);
  });

  it('excludes a type it does not model: object, reference array, no type', () => {
    const { included, excluded } = comparableAttributes(
      {
        attributes: [
          attr({ name: 'obj', type: 'object' }),
          attr({ name: 'refs', type: 'array', itemType: 'reference' }),
          attr({ name: 'untyped', type: null }),
          attr({ name: 'ints', type: 'array', itemType: 'integer' }),
          attr({ name: 'flag', type: 'boolean' }),
        ],
      },
      [],
    );
    expect(excluded.map((e) => [e.name, e.reason])).toEqual([
      ['obj', 'unsupported-type'],
      ['refs', 'unsupported-type'],
      ['untyped', 'unsupported-type'],
    ]);
    expect(included.map((a) => [a.name, a.valueType])).toEqual([
      ['ints', 'array'],
      ['flag', 'boolean'],
    ]);
  });

  it('includes a mapped attribute — a mapping is a default, not an exclusion', () => {
    const { included, excluded } = comparableAttributes({ attributes: [attr({ name: 'email' })] }, [
      mapping('otyFAKE1', { email: 'user.email' }),
    ]);
    expect(excluded).toEqual([]);
    expect(included[0].mapping?.byUserType.get('otyFAKE1')?.expression).toBe('user.email');
  });

  it('withholds a mapped attribute whose expression the evaluator cannot walk', () => {
    const { included, excluded } = comparableAttributes(
      { attributes: [attr({ name: 'manager' }), attr({ name: 'dept' })] },
      [
        mapping('otyFAKE1', {
          manager: 'getManagerUser("active_directory").email',
          dept: 'user.department',
        }),
      ],
    );
    expect(excluded).toEqual([
      { name: 'manager', title: null, reason: 'expression-not-evaluated' },
    ]);
    expect(included.map((a) => a.name)).toEqual(['dept']);
  });

  it('withholds when any one user type maps the attribute with an unevaluable expression', () => {
    const { excluded } = comparableAttributes({ attributes: [attr({ name: 'dept' })] }, [
      mapping('otyFAKE1', { dept: 'user.department' }),
      mapping('otyFAKE2', { dept: 'source.department' }),
    ]);
    expect(excluded.map((e) => e.reason)).toEqual(['expression-not-evaluated']);
  });

  it('sets union only on an array attribute', () => {
    const { included } = comparableAttributes(
      {
        attributes: [
          attr({ name: 'tags', type: 'array', itemType: 'string', union: true }),
          attr({ name: 'role', union: true }),
        ],
      },
      [],
    );
    expect(included.map((a) => [a.name, a.union])).toEqual([
      ['tags', true],
      ['role', false],
    ]);
  });
});

describe('checkMappedValue', () => {
  const mapped = (
    expression: string,
    valueType: ComparableAttribute['valueType'] = 'string',
    pushStatus: 'PUSH' | 'DONT_PUSH' | null = 'PUSH',
  ): ComparableAttribute => ({
    name: 'attr',
    title: null,
    valueType,
    union: false,
    mapping: { byUserType: new Map([['otyFAKE1', { expression, pushStatus }]]) },
  });
  const subject = (profile: Record<string, unknown>, userTypeId: string | null = 'otyFAKE1') => ({
    user: user(profile),
    userTypeId,
  });

  it('is unmapped for an attribute with no mapping', () => {
    const plain: ComparableAttribute = { ...mapped('user.x'), mapping: null };
    expect(checkMappedValue(plain, 'a', subject({}))).toEqual({ status: 'unmapped' });
  });

  it('follows the mapping when the stored value is what the expression yields', () => {
    expect(
      checkMappedValue(mapped('user.department'), 'Sales', subject({ department: 'Sales' })),
    ).toEqual({ status: 'follows-mapping' });
    expect(
      checkMappedValue(mapped('user.firstName + " " + user.lastName'), 'Ada Example', subject({})),
    ).toEqual({ status: 'follows-mapping' });
  });

  it('differs from the mapping when an override (or a create-only value) holds', () => {
    expect(
      checkMappedValue(
        mapped('user.department', 'string', 'DONT_PUSH'),
        'Ops',
        subject({ department: 'Sales' }),
      ),
    ).toEqual({ status: 'differs-from-mapping', pushStatus: 'DONT_PUSH' });
  });

  it('names the missing read when the Okta user or their type did not come back', () => {
    expect(checkMappedValue(mapped('user.department'), 'Sales', null)).toEqual({
      status: 'unchecked',
      cause: 'okta-profile-not-read',
    });
    expect(
      checkMappedValue(mapped('user.department'), 'Sales', subject({ department: 'Sales' }, null)),
    ).toEqual({ status: 'unchecked', cause: 'okta-profile-not-read' });
  });

  it('is unmapped for a user whose type maps nothing to the attribute', () => {
    expect(
      checkMappedValue(
        mapped('user.department'),
        'Sales',
        subject({ department: 'Sales' }, 'otyFAKE9'),
      ),
    ).toEqual({ status: 'unmapped' });
  });

  it('withholds a null result — Okta does not document whether null clears the value', () => {
    expect(checkMappedValue(mapped('user.costCenter'), null, subject({}))).toEqual({
      status: 'unchecked',
      cause: 'mapping-yields-null',
    });
  });

  it('withholds an expression that does not resolve, or resolves to another type', () => {
    expect(
      checkMappedValue(mapped('String.toUpperCase(user.level)'), 'X', subject({ level: 5 })),
    ).toEqual({ status: 'unchecked', cause: 'expression-not-evaluated' });
    expect(
      checkMappedValue(
        mapped('user.employeeNumber', 'integer'),
        42,
        subject({ employeeNumber: '42' }),
      ),
    ).toEqual({ status: 'unchecked', cause: 'expression-not-evaluated' });
  });

  it('compares an array mapping as a set', () => {
    expect(
      checkMappedValue(
        mapped('user.tags', 'array'),
        canonicalValue(['b', 'a']),
        subject({ tags: ['a', 'b', 'a'] }),
      ),
    ).toEqual({ status: 'follows-mapping' });
  });
});
