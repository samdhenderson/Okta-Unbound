import { describe, expect, it } from 'vitest';
import {
  checkRuleNodeSupport,
  GROUP_MEMBERSHIP_FUNCTIONS,
  parseRuleExpression,
  SUPPORTED_FUNCTIONS,
} from '../../ruleEvaluator';
import {
  acceptsArgCount,
  CATALOG_NAMES,
  catalogNameOf,
  evaluabilityOf,
  FUNCTION_CATALOG,
  CLASSIC_SOURCE_IDS,
  SOURCE_IDS,
  SURFACES,
  type CatalogEntry,
  type CatalogName,
  type SurfaceSpec,
} from './catalog';
import { GROUP_RULE_DIALECT } from './groupRule';

const entries = Object.entries(FUNCTION_CATALOG) as [CatalogName, CatalogEntry][];
const surfaces = Object.entries(SURFACES) as [string, SurfaceSpec][];

/** The most arguments any probe passes — past every fixed arity plus two variadic runs. */
const MAX_PROBED_ARGS = 7;

/**
 * Whether the evaluator's own grammar gate accepts `name` called with `count`
 * string-literal arguments, read off the `fn-arity` reason it reports. A group
 * context is declared so the membership functions reach their arity check.
 */
function evaluatorAcceptsArgCount(name: string, count: number): boolean {
  const args = Array.from({ length: count }, (_, i) => `"a${i}"`).join(', ');
  const parsed = parseRuleExpression(`${name}(${args})`);
  if (!parsed.ok) throw new Error(`probe for ${name} did not parse: ${parsed.reasonCode}`);
  const support = checkRuleNodeSupport(parsed.ast, { hasGroupContext: true });
  return support.supported || support.reasonCode !== 'fn-arity';
}

describe('FUNCTION_CATALOG arity', () => {
  it('pins a signature for every function the evaluator can answer', () => {
    const evaluable = [...SUPPORTED_FUNCTIONS.keys(), ...GROUP_MEMBERSHIP_FUNCTIONS];
    const unpinned = evaluable.filter((name) => {
      const key = catalogNameOf(name);
      return key !== name || FUNCTION_CATALOG[key].kind !== 'function';
    });
    expect(unpinned).toEqual([]);
  });

  it('agrees with the evaluator on every argument count, for every evaluable function', () => {
    for (const [name, entry] of entries) {
      if (entry.kind !== 'function' || evaluabilityOf(name) === 'never') continue;
      for (let count = 0; count <= MAX_PROBED_ARGS; count++) {
        expect({ name, count, accepts: acceptsArgCount(entry.params, count) }).toEqual({
          name,
          count,
          accepts: evaluatorAcceptsArgCount(name, count),
        });
      }
    }
  });

  it('pins the variadic shapes: stringSwitch pairs, …Any… and join one or more', () => {
    const { params: stringSwitch } = FUNCTION_CATALOG['String.stringSwitch'];
    expect([2, 3, 4, 5, 6].map((n) => acceptsArgCount(stringSwitch, n))).toEqual([
      true,
      false,
      true,
      false,
      true,
    ]);
    const { params: anyGroup } = FUNCTION_CATALOG.isMemberOfAnyGroup;
    expect([0, 1, 2, 3].map((n) => acceptsArgCount(anyGroup, n))).toEqual([
      false,
      true,
      true,
      true,
    ]);
    const { params: join } = FUNCTION_CATALOG['String.join'];
    expect([0, 1, 2, 3, 4, 5].map((n) => acceptsArgCount(join, n))).toEqual([
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
  });

  it('places variadic parameters last, and never with optional ones', () => {
    for (const [name, entry] of entries) {
      if (entry.kind !== 'function') continue;
      const firstVariadic = entry.params.findIndex((param) => 'variadic' in param);
      if (firstVariadic === -1) continue;
      const tail = entry.params.slice(firstVariadic);
      expect({ name, tailAllVariadic: tail.every((param) => 'variadic' in param) }).toEqual({
        name,
        tailAllVariadic: true,
      });
      expect({ name, optional: entry.params.some((param) => 'optional' in param) }).toEqual({
        name,
        optional: false,
      });
    }
  });

  it('declares every entry without pinned parameters unevaluable', () => {
    const declined = entries.filter(([, entry]) => entry.kind !== 'function').map(([n]) => n);
    expect(declined.filter((name) => evaluabilityOf(name) !== 'never')).toEqual([]);
  });
});

describe('catalogNameOf', () => {
  it('resolves exact names and namespace members', () => {
    expect(catalogNameOf('String.append')).toBe('String.append');
    expect(catalogNameOf('Time.now')).toBe('Time.*');
    expect(catalogNameOf('Convert.toInt')).toBe('Convert.*');
    expect(catalogNameOf('Instant.now')).toBe('Instant');
  });

  it('answers undefined for a name the catalog does not know', () => {
    expect(catalogNameOf('String.reverse')).toBeUndefined();
    expect(catalogNameOf('toString')).toBeUndefined();
  });
});

describe('SURFACES', () => {
  it('partitions the catalog into allowed and refused on every surface', () => {
    for (const [surface, spec] of surfaces) {
      const allowed = new Set<string>(spec.allowed);
      const refused = new Set<string>(Object.keys(spec.refused));
      expect({ surface, both: [...allowed].filter((name) => refused.has(name)) }).toEqual({
        surface,
        both: [],
      });
      expect({
        surface,
        neither: CATALOG_NAMES.filter((name) => !allowed.has(name) && !refused.has(name)),
      }).toEqual({ surface, neither: [] });
      expect({
        surface,
        outside: [...allowed, ...refused].filter((name) => catalogNameOf(name) !== name),
      }).toEqual({ surface, outside: [] });
    }
  });

  it('offers no source outside the declared source list', () => {
    const known = new Set<string>(SOURCE_IDS);
    for (const [surface, spec] of surfaces) {
      expect({ surface, unknown: spec.sources.filter((s) => !known.has(s)) }).toEqual({
        surface,
        unknown: [],
      });
      const offered = new Set<string>(spec.sources);
      expect({
        surface,
        stray: spec.internalProperties.filter((prop) => !offered.has(prop.source)),
      }).toEqual({ surface, stray: [] });
    }
  });

  it('keeps a group rule to user reads and a boolean result', () => {
    expect(SURFACES.groupRule.sources).toEqual(['user']);
    expect(SURFACES.groupRule.result).toBe('boolean');
  });

  it('refuses the group-claims-only Groups.* functions on both surfaces', () => {
    expect(catalogNameOf('Groups.startsWith')).toBe('Groups.*');
    expect(SURFACES.groupRule.refused['Groups.*']).toBe('group-claims-only');
    expect(SURFACES.profileMapping.refused['Groups.*']).toBe('group-claims-only');
  });

  it('pins the collection-returning Arrays functions, and refuses them on a group rule', () => {
    for (const name of ['Arrays.add', 'Arrays.remove', 'Arrays.clear', 'Arrays.flatten'] as const) {
      expect({ name, kind: FUNCTION_CATALOG[name].kind }).toEqual({ name, kind: 'function' });
      expect({ name, reason: SURFACES.groupRule.refused[name] }).toEqual({
        name,
        reason: 'returns-collection',
      });
    }
    const { params: flatten } = FUNCTION_CATALOG['Arrays.flatten'];
    expect([0, 1, 2, 3].map((n) => acceptsArgCount(flatten, n))).toEqual([false, true, true, true]);
    expect(acceptsArgCount(FUNCTION_CATALOG['Arrays.clear'].params, 1)).toBe(true);
  });

  it('declares the mapping surface over every classic source, producing a value', () => {
    expect([...SURFACES.profileMapping.sources].sort()).toEqual([...CLASSIC_SOURCE_IDS].sort());
    expect(SURFACES.profileMapping.result).toBe('value');
  });

  it('refuses on a group rule exactly what the group-rule dialect refuses', () => {
    const dialectRefused = Object.entries(GROUP_RULE_DIALECT.functions)
      .filter(([, fn]) => fn.role === 'refused')
      .map(([name]) => name);
    expect(dialectRefused).toEqual(Object.keys(SURFACES.groupRule.refused));
  });
});
