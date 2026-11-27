/**
 * @module sidepanel/components/groups/compare/comparisonFixtures
 * @description Fake comparison results shared by the comparison rung's stories and
 * tests. Ids and names are placeholders, never a real org's.
 */
import type { GroupComparisonResult, GroupSummary } from '../../../../shared/types';

/** A group row for the comparison's operands. */
export const comparedGroup = (id: string, name: string, memberCount: number): GroupSummary => ({
  id,
  name,
  type: 'OKTA_GROUP',
  memberCount,
  hasRules: false,
  ruleCount: 0,
});

/** Two groups, 30 people shared. */
export const twoGroupResult: GroupComparisonResult = {
  groups: [
    { id: '00gFAKEeng', name: 'Engineering', memberCount: 60 },
    { id: '00gFAKEprod', name: 'Product', memberCount: 45 },
  ],
  intersection: Array.from({ length: 30 }, (_, i) => `00uFAKEboth${i}`),
  uniqueMembers: {
    '00gFAKEeng': Array.from({ length: 30 }, (_, i) => `00uFAKEeng${i}`),
    '00gFAKEprod': Array.from({ length: 15 }, (_, i) => `00uFAKEprod${i}`),
  },
  pairwiseOverlap: { '00gFAKEeng': { '00gFAKEprod': 30 }, '00gFAKEprod': { '00gFAKEeng': 30 } },
  totalUniqueUsers: 75,
};

/** Three groups, nobody in all three — the matrix carries the answer. */
export const threeGroupResult: GroupComparisonResult = {
  groups: [...twoGroupResult.groups, { id: '00gFAKEdes', name: 'Design', memberCount: 20 }],
  intersection: [],
  uniqueMembers: {
    '00gFAKEeng': Array.from({ length: 30 }, (_, i) => `00uFAKEeng${i}`),
    '00gFAKEprod': [],
    '00gFAKEdes': Array.from({ length: 5 }, (_, i) => `00uFAKEdes${i}`),
  },
  pairwiseOverlap: {
    '00gFAKEeng': { '00gFAKEprod': 30, '00gFAKEdes': 0 },
    '00gFAKEprod': { '00gFAKEeng': 30, '00gFAKEdes': 15 },
    '00gFAKEdes': { '00gFAKEeng': 0, '00gFAKEprod': 15 },
  },
  totalUniqueUsers: 80,
};
