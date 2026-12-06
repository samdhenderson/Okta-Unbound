/**
 * @module sidepanel/components/groups/compare/groupComparisonCsv.test
 * @description The comparison's Download CSV.
 *
 * Retargeted from `GroupComparisonModal.test.tsx` when the modal became a pushed rung.
 * Its one case — a formula-injection group name is neutralised — now
 * runs against the pure builder the rung's Download CSV calls, which is where the
 * escaping happens; the rung's button wiring is asserted by the
 * `GroupComparisonResults` story.
 */
import { describe, it, expect } from 'vitest';
import { buildGroupComparisonCsv } from './groupComparisonCsv';
import { threeGroupResult, twoGroupResult } from './comparisonFixtures';
import type { GroupComparisonResult } from '../../../../shared/types';

const EVIL_NAME = '=HYPERLINK("http://evil","x")';

describe('buildGroupComparisonCsv', () => {
  it('neutralizes a formula-injection group name in the exported CSV', () => {
    const result: GroupComparisonResult = {
      ...twoGroupResult,
      groups: [{ ...twoGroupResult.groups[0], name: EVIL_NAME }, twoGroupResult.groups[1]],
    };
    const csv = buildGroupComparisonCsv(result);

    // The raw formula must NOT appear at the start of a cell.
    expect(csv).not.toMatch(/(^|\n)=HYPERLINK/);
    // It is neutralised with a leading apostrophe (then RFC-4180 quoted).
    expect(csv).toContain(`'=HYPERLINK`);
  });

  it('writes the totals and each group, with no pair rows for two groups', () => {
    const csv = buildGroupComparisonCsv(twoGroupResult);
    expect(csv).toContain('Total Unique Users,75');
    expect(csv).toContain('Users in ALL Groups,30');
    expect(csv).toContain('Engineering - Unique Only,30');
    expect(csv).not.toContain('- Shared');
  });

  it('writes each pair once for three groups, a zero included, because zero is the count', () => {
    const csv = buildGroupComparisonCsv(threeGroupResult);
    expect(csv).toContain('Engineering & Product - Shared,30');
    expect(csv).toContain('Engineering & Design - Shared,0');
    expect(csv).not.toContain('Product & Engineering - Shared');
  });

  it('leaves the pair rows out, never writes 0, when the result has no pair counts', () => {
    const csv = buildGroupComparisonCsv({ ...threeGroupResult, pairwiseOverlap: undefined });
    expect(csv).not.toContain('- Shared');
  });

  it('leaves out one pair the matrix lacks and keeps the rest', () => {
    const [a, b, c] = threeGroupResult.groups;
    const csv = buildGroupComparisonCsv({
      ...threeGroupResult,
      pairwiseOverlap: { [a.id]: { [b.id]: 30 }, [b.id]: { [a.id]: 30 } },
    });
    expect(csv).toContain(`${a.name} & ${b.name} - Shared,30`);
    expect(csv).not.toContain(`${a.name} & ${c.name} - Shared`);
    expect(csv).not.toContain(`${b.name} & ${c.name} - Shared`);
    expect(csv).not.toContain('undefined');
  });

  it("leaves out a group's unique-only row when the result has no list for it", () => {
    const [a, b] = twoGroupResult.groups;
    const csv = buildGroupComparisonCsv({
      ...twoGroupResult,
      uniqueMembers: { [a.id]: twoGroupResult.uniqueMembers[a.id] },
    });
    expect(csv).toContain(`${a.name} - Unique Only,`);
    expect(csv).not.toContain(`${b.name} - Unique Only`);
  });
});
