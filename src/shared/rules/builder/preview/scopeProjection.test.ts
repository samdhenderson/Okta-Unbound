/**
 * scopeProjection: a projected member keeps identity plus the attributes the
 * condition reads, and an edit reading a dropped attribute is named as missing
 * rather than evaluated as unset. Fakes only.
 */
import { describe, expect, it } from 'vitest';
import { evaluateParsedRule, parseRuleExpression } from '../../../ruleEvaluator';
import type { OktaUser } from '../../../types';
import { conditionReads, heldMember, missingReads, projectionFor } from './scopeProjection';

const ast = (source: string) => {
  const parsed = parseRuleExpression(source);
  if (!parsed.ok) throw new Error('fixture does not parse');
  return parsed.ast;
};

const member = {
  id: '00uFAKE0000000000001',
  status: 'ACTIVE',
  lastLogin: '2026-09-01T00:00:00.000Z',
  credentials: { provider: { type: 'OKTA', name: 'OKTA' } },
  managedBy: { rules: [{ id: '0prFAKE0000000000001', name: 'Fake rule' }] },
  profile: {
    login: 'ada@example.com',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Example',
    department: 'Engineering',
    costCenter: 'CC-1',
    title: 'Engineer',
  },
} satisfies OktaUser;

describe('heldMember type (I-058)', () => {
  const typed = { ...member, type: { id: 'otyFAKE0000000000001' } } as OktaUser;

  it('keeps type.id in both modes, so the custom-type count can read it', () => {
    expect(heldMember(typed, null)).toMatchObject({ type: { id: 'otyFAKE0000000000001' } });
    expect(heldMember(typed, projectionFor(new Set(['department'])))).toMatchObject({
      type: { id: 'otyFAKE0000000000001' },
    });
  });

  it('adds no type to a member that has none', () => {
    expect(heldMember(member, null)).not.toHaveProperty('type');
  });
});

describe('conditionReads', () => {
  it('collects every attribute, dotted or computed, under any function or connective', () => {
    const reads = conditionReads(
      ast(
        'String.startsWith(user.department, "Eng") && (user["cost center"] == "1" || !user.title)',
      ),
    );
    expect([...reads].sort()).toEqual(['cost center', 'department', 'title']);
  });
});

describe('heldMember', () => {
  it('keeps the whole profile and the readable top-level fields, never credentials', () => {
    const held = heldMember(member, null);
    expect(held.profile).toEqual(member.profile);
    expect(held.lastLogin).toBe(member.lastLogin);
    expect(held).not.toHaveProperty('credentials');
    expect(held).not.toHaveProperty('managedBy');
  });

  it('projects to identity plus the attributes the condition reads', () => {
    const kept = projectionFor(conditionReads(ast('user.department == "Engineering"')));
    expect(heldMember(member, kept).profile).toEqual({
      login: 'ada@example.com',
      email: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Example',
      department: 'Engineering',
    });
  });

  it('decides the condition it was projected for exactly as the whole member does', () => {
    const condition = ast('user.department == "Engineering" && user.lastLogin != null');
    const kept = projectionFor(conditionReads(condition));
    expect(evaluateParsedRule(condition, { user: heldMember(member, kept) })).toEqual(
      evaluateParsedRule(condition, { user: member }),
    );
  });
});

describe('missingReads', () => {
  const kept = projectionFor(conditionReads(ast('user.department == "Engineering"')));

  it('names an attribute the edit reads that the projection dropped', () => {
    expect(missingReads(ast('user.costCenter == "CC-1"'), kept)).toEqual(['costCenter']);
  });

  it('is empty for identity fields, top-level fields, and kept reads', () => {
    expect(
      missingReads(
        ast('user.login == "x" && user.status == "ACTIVE" && user.department == "y"'),
        kept,
      ),
    ).toEqual([]);
  });

  it('is empty for whole profiles', () => {
    expect(missingReads(ast('user.costCenter == "CC-1"'), null)).toEqual([]);
  });

  it('keeps what an earlier projection of the group kept', () => {
    const widened = projectionFor(conditionReads(ast('user.costCenter == "1"')), kept);
    expect(missingReads(ast('user.department == "x" && user.costCenter == "1"'), widened)).toEqual(
      [],
    );
  });
});
