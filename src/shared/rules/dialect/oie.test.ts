/**
 * @module shared/rules/dialect/oie.test
 * @description Pins the Identity Engine spelling table against the catalog and
 * the `appSignIn` surface: every method names a catalog meaning whose subject
 * fits the receiver, every context attribute is typed, and the classic surfaces
 * never offer an Identity-Engine-only meaning.
 */

import { describe, expect, it } from 'vitest';
import { FUNCTION_CATALOG, OIE_CONTEXT_SOURCE_IDS, SURFACES, type CatalogName } from './catalog';
import { OIE_CONTEXT_ATTRIBUTES, OIE_METHODS, oieContextAttributeType, oieMethodOf } from './oie';

/** The first parameter's type of a pinned catalog function. */
function subjectType(name: CatalogName): string | undefined {
  const entry = FUNCTION_CATALOG[name];
  return entry.kind === 'function' ? entry.params[0]?.type : undefined;
}

describe('OIE_METHODS', () => {
  it('names a catalog meaning whose subject is the receiver kind, for every method', () => {
    const mismatched: string[] = [];
    for (const [method, { text, list }] of Object.entries(OIE_METHODS)) {
      if (text && FUNCTION_CATALOG[text].kind === 'function' && subjectType(text) !== 'string') {
        mismatched.push(`${method} → ${text}`);
      }
      if (list && subjectType(list) !== 'array' && subjectType(list) !== 'any') {
        mismatched.push(`${method} → ${list}`);
      }
    }
    expect(mismatched).toEqual([]);
  });

  it('reads contains by its receiver: text contains, a list includes', () => {
    expect(OIE_METHODS.contains).toEqual({
      text: 'String.stringContains',
      list: 'Arrays.contains',
    });
  });

  it('writes back the method each offered meaning is read from', () => {
    const unspelled = SURFACES.appSignIn.allowed.filter(
      (name) => !name.startsWith('isMemberOf') && oieMethodOf(name) === undefined,
    );
    expect(unspelled).toEqual([]);
  });
});

describe('OIE_CONTEXT_ATTRIBUTES', () => {
  it('types the attributes the reference documents', () => {
    expect(oieContextAttributeType('security', 'risk.level')).toBe('string');
    expect(oieContextAttributeType('security', 'behaviors')).toBe('array');
    expect(oieContextAttributeType('device', 'profile.managed')).toBe('boolean');
    expect(oieContextAttributeType('session', 'amr')).toBe('array');
  });

  it('reads a vendor signal and a custom device profile property untyped, nothing else unlisted', () => {
    expect(oieContextAttributeType('device', 'provider.zta.overall')).toBe('unknown');
    expect(oieContextAttributeType('device', 'provider.')).toBeUndefined();
    expect(oieContextAttributeType('security', 'risk.score')).toBeUndefined();
    // Okta: device.profile.$profile_property includes custom-defined properties.
    expect(oieContextAttributeType('device', 'profile.colour')).toBe('unknown');
    expect(oieContextAttributeType('device', 'profile.managed')).toBe('boolean');
    expect(oieContextAttributeType('device', 'assurance.colour')).toBeUndefined();
  });

  it('declares a table for every context source', () => {
    expect(Object.keys(OIE_CONTEXT_ATTRIBUTES).sort()).toEqual([...OIE_CONTEXT_SOURCE_IDS].sort());
  });
});

describe('the appSignIn surface', () => {
  it('is Identity Engine EL over the user and the request context, producing a boolean', () => {
    expect(SURFACES.appSignIn.dialect).toBe('oie');
    expect(SURFACES.appSignIn.sources).toEqual(['user', 'security', 'device', 'session']);
    expect(SURFACES.appSignIn.result).toBe('boolean');
  });

  it('reads the user top-level properties as members', () => {
    expect(SURFACES.appSignIn.internalProperties.map((p) => [p.name, p.form])).toEqual([
      ['id', 'member'],
      ['status', 'member'],
      ['created', 'member'],
      ['lastUpdated', 'member'],
      ['passwordChanged', 'member'],
      ['lastLogin', 'member'],
    ]);
  });

  it('refuses, without offering, what the Identity Engine reference does not list', () => {
    for (const name of [
      'String.startsWith',
      'String.endsWith',
      'String.stringSwitch',
      'String.append',
      'String.join',
      'Arrays.get',
      'Arrays.toCsvString',
    ] as const) {
      expect({ name, reason: SURFACES.appSignIn.refused[name] }).toEqual({
        name,
        reason: 'not-in-oie-reference',
      });
    }
  });

  it('never offers an Identity-Engine-only meaning on a classic surface', () => {
    for (const surface of ['groupRule', 'profileMapping'] as const) {
      expect(SURFACES[surface].refused['Version.greaterThan']).toBe('oie-only');
      expect(SURFACES[surface].refused['Version.lessThan']).toBe('oie-only');
      expect(SURFACES[surface].sources).not.toContain('device');
    }
  });
});
