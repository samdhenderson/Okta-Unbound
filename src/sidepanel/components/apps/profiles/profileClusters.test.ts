/**
 * @module sidepanel/components/apps/profiles/profileClusters.test
 * @description Exact and near clustering of direct assignments: arrays as
 * sets, absent vs empty, mapped values clustering as "follows the mapping".
 */
import { describe, it, expect } from 'vitest';
import { exactClusters, nearClusters, signature } from './profileClusters';
import { assignment, attribute, mappedAttribute } from '@/test/factories/appProfiles';

const role = attribute('role');
const region = attribute('region');
const tags = attribute('tags', { valueType: 'array' });

describe('signature', () => {
  it('is independent of attribute order and array order', () => {
    const a = assignment('00uFAKE1', 'USER', { role: 'Admin', tags: ['x', 'y'] });
    const b = assignment('00uFAKE2', 'USER', { tags: ['y', 'x', 'x'], role: 'Admin' });
    expect(signature(a, [role, tags])).toBe(signature(b, [tags, role]));
  });

  it('keeps absent, empty string and empty array apart', () => {
    const absent = assignment('00uFAKE1', 'USER', {});
    const empty = assignment('00uFAKE2', 'USER', { role: '' });
    const emptyArray = assignment('00uFAKE3', 'USER', { tags: [] });
    expect(signature(absent, [role])).not.toBe(signature(empty, [role]));
    expect(signature(absent, [tags])).not.toBe(signature(emptyArray, [tags]));
  });
});

describe('exactClusters', () => {
  it('groups users with equal configurations, largest first', () => {
    const clusters = exactClusters(
      [
        assignment('00uFAKE1', 'USER', { role: 'Admin', region: 'EU' }),
        assignment('00uFAKE2', 'USER', { role: 'User', region: 'EU' }),
        assignment('00uFAKE3', 'USER', { role: 'User', region: 'EU' }),
      ],
      [role, region],
    );
    expect(clusters.map((cluster) => cluster.userIds)).toEqual([
      ['00uFAKE2', '00uFAKE3'],
      ['00uFAKE1'],
    ]);
    expect(clusters[0].cells.get('role')).toEqual({ kind: 'value', value: 'User' });
  });

  it('clusters a value that follows its mapping by the mapping, not by the value', () => {
    const email = mappedAttribute('email');
    const clusters = exactClusters(
      [
        assignment(
          '00uFAKE1',
          'USER',
          { email: 'a@example.com' },
          { email: { status: 'follows-mapping' } },
        ),
        assignment(
          '00uFAKE2',
          'USER',
          { email: 'b@example.com' },
          { email: { status: 'follows-mapping' } },
        ),
        assignment(
          '00uFAKE3',
          'USER',
          { email: 'c@example.com' },
          { email: { status: 'differs-from-mapping', pushStatus: 'PUSH' } },
        ),
      ],
      [email],
    );
    expect(clusters.map((cluster) => cluster.userIds)).toEqual([
      ['00uFAKE1', '00uFAKE2'],
      ['00uFAKE3'],
    ]);
    expect(clusters[0].cells.get('email')).toEqual({ kind: 'follows-mapping' });
  });
});

describe('nearClusters', () => {
  it('links clusters that differ on exactly one attribute, carrying each value', () => {
    const clusters = exactClusters(
      [
        assignment('00uFAKE1', 'USER', { role: 'Admin', region: 'EU' }),
        assignment('00uFAKE2', 'USER', { role: 'Admin', region: 'US' }),
        assignment('00uFAKE3', 'USER', { role: 'User', region: 'APAC' }),
      ],
      [role, region],
    );
    const near = nearClusters(clusters, [role, region]);
    expect(near).toHaveLength(1);
    expect(near[0].attribute).toBe('region');
    expect(near[0].members.map((member) => member.cell)).toEqual(
      expect.arrayContaining([
        { kind: 'value', value: 'EU' },
        { kind: 'value', value: 'US' },
      ]),
    );
  });

  it('never links clusters that differ on two attributes', () => {
    const clusters = exactClusters(
      [
        assignment('00uFAKE1', 'USER', { role: 'Admin', region: 'EU' }),
        assignment('00uFAKE2', 'USER', { role: 'User', region: 'US' }),
      ],
      [role, region],
    );
    expect(nearClusters(clusters, [role, region])).toEqual([]);
  });

  it('has nothing to say with a single compared attribute — every cluster differs on it', () => {
    const clusters = exactClusters(
      [
        assignment('00uFAKE1', 'USER', { role: 'Admin' }),
        assignment('00uFAKE2', 'USER', { role: 'User' }),
      ],
      [role],
    );
    expect(nearClusters(clusters, [role])).toEqual([]);
  });
});
