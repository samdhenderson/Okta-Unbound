/**
 * Unit tests for the fold headline rule: which event leads, what the headline counts, and
 * what the subtitle says. Folds are built by hand so each rule is tested alone.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems, type StoryBasis } from '../activityItems';
import type { ActivityViewpoint } from '../activitySentences';
import { sentenceText } from '../activitySentences';
import { ALEX, fakeEvent, JORDAN } from './digest.fixtures';
import {
  foldHeadline,
  foldSubtitle,
  headlineRefused,
  foldSummary,
  STORY_BASIS_LABEL,
  type StoryEntry,
} from './foldHeadline';

const FINANCE = { id: '00gFAKEfin', type: 'UserGroup', displayName: 'Finance – AP' };
const SALES = { id: '00gFAKEsales', type: 'UserGroup', displayName: 'Sales' };
const SYSTEM = { id: '0oaFAKEsys', type: 'SystemPrincipal', displayName: 'Okta System' };
const PRIYA = { id: '00uFAKEpriya', type: 'User', displayName: 'Priya Natarajan' };

type Raw = Record<string, unknown>;

/** A fold of `events` (newest first) seen from `viewpoint`. */
function fold(
  events: Raw[],
  viewpoint: ActivityViewpoint = 'group',
  basis: StoryBasis = 'request',
): StoryEntry {
  const items = toActivityItems(events.map(fakeEvent), { viewpoint, subjectId: FINANCE.id });
  return { type: 'story', id: items[0].id, basis, items };
}

const at = (minute: number) => `2026-12-03T10:${String(minute).padStart(2, '0')}:00.000Z`;

const add = (minute: number, over: Raw = {}): Raw => ({
  published: at(minute),
  eventType: 'group.user_membership.add',
  actor: JORDAN,
  outcome: { result: 'SUCCESS' },
  target: [{ ...ALEX, id: `00uFAKE${minute}` }, FINANCE],
  ...over,
});
const refusedAdd = (minute: number, over: Raw = {}): Raw =>
  add(minute, { outcome: { result: 'DENY', reason: 'Insufficient permissions' }, ...over });
const grant = (minute: number, over: Raw = {}): Raw => ({
  published: at(minute),
  eventType: 'user.account.privilege.grant',
  actor: JORDAN,
  target: [PRIYA],
  debugContext: { debugData: { privilegeGranted: 'Group administrator' } },
  ...over,
});
const text = (story: StoryEntry, viewpoint: ActivityViewpoint = 'group') =>
  sentenceText(foldHeadline(story, viewpoint).sentence);

describe('foldHeadline: the order of the rule', () => {
  it('leads with a refused tier-1 event buried deep inside the fold', () => {
    const events = [
      ...Array.from({ length: 30 }, (_, i) => add(59 - i)),
      grant(20, { outcome: { result: 'FAILURE' } }),
      ...Array.from({ length: 10 }, (_, i) => add(19 - i)),
    ];
    const headline = foldHeadline(fold(events, 'user'), 'user');
    expect(headline.lead).toBe('refused-tier1');
    expect(sentenceText(headline.sentence)).toBe('Granting Group administrator, and 40 more');
    expect(headline.leadItem.eventType).toBe('user.account.privilege.grant');
    expect(headline.notable).toBe(false);
  });

  it('prefers the newest refused tier-1 event when there are several', () => {
    const headline = foldHeadline(
      fold(
        [
          grant(30, { outcome: { result: 'FAILURE' }, debugContext: undefined }),
          grant(20, { outcome: { result: 'FAILURE' } }),
        ],
        'user',
      ),
      'user',
    );
    expect(sentenceText(headline.sentence)).toBe('Granting an admin role, and 1 more');
  });

  it('leads with a landed tier-1 event over a count of the rest', () => {
    const events = [add(5), add(4), grant(3), add(2), add(1)];
    const story = fold(events, 'actor');
    const headline = foldHeadline(story, 'actor');
    expect(headline.lead).toBe('tier1');
    expect(headline.notable).toBe(true);
    expect(sentenceText(headline.sentence)).toBe(
      'Granted Group administrator to Priya Natarajan, and 4 more',
    );
    expect(headline.leadItem.id).toBe(story.items[2].id);
    expect(headline.leadItem.eventType).toBe('user.account.privilege.grant');
  });

  it('leads with a refused tier-1 event over a landed tier-1 one', () => {
    const headline = foldHeadline(
      fold([grant(5), grant(4, { outcome: { result: 'FAILURE' } })], 'user'),
      'user',
    );
    expect(headline.lead).toBe('refused-tier1');
    expect(headline.notable).toBe(false);
  });

  it('does not read three refused adds as "3 people added"', () => {
    const story = fold([refusedAdd(3), refusedAdd(2), refusedAdd(1)], 'group', 'repeat');
    const headline = foldHeadline(story, 'group');
    expect(headline.lead).toBe('refused-count');
    expect(sentenceText(headline.sentence)).toBe('Adding 3 people refused');
    expect(text(story)).not.toMatch(/added/);
  });

  it('counts the most-refused type, ties going to the newest', () => {
    const remove = (minute: number) =>
      refusedAdd(minute, { eventType: 'group.user_membership.remove' });
    expect(text(fold([add(5), remove(4), refusedAdd(3), refusedAdd(2), add(1)]))).toBe(
      'Adding 2 people refused',
    );
    const tie = fold([refusedAdd(4), remove(3), refusedAdd(2), remove(1)]);
    expect(text(tie)).toBe('Adding 2 people refused');
    expect(text(fold([remove(4), refusedAdd(3), remove(2), refusedAdd(1)]))).toBe(
      'Removing 2 people refused',
    );
    expect(foldHeadline(tie, 'group').leadItem.id).toBe(tie.items[0].id);
  });

  it('counts the dominant landed type when there is nothing refused or tier 1', () => {
    const story = fold([add(4), add(3), add(2)], 'group', 'rule');
    const headline = foldHeadline(story, 'group');
    expect(headline.lead).toBe('landed-count');
    expect(sentenceText(headline.sentence)).toBe('3 people added');
    expect(headline.leadItem.id).toBe(story.items[0].id);
    expect(headline.notable).toBe(false);
  });

  it('reads "N changes in one request" or "one import job" for mixed types', () => {
    const mixed = [add(4), { ...add(3), eventType: 'group.user_membership.remove' }];
    const request = foldHeadline(fold(mixed, 'group', 'request'), 'group');
    expect(request.lead).toBe('mixed');
    expect(sentenceText(request.sentence)).toBe('2 changes in one request');
    expect(text(fold(mixed, 'group', 'import'))).toBe('2 changes in one import job');
  });

  it('keeps the sync line for Okta profile refreshes', () => {
    const update = (minute: number) => ({
      published: at(minute),
      eventType: 'user.account.update_profile',
      actor: SYSTEM,
      target: [ALEX],
    });
    expect(text(fold([update(3), update(2), update(1)], 'user', 'sync'), 'user')).toBe(
      'Profile updated by Okta 3 times',
    );
  });
});

describe('foldHeadline: a count of people counts people', () => {
  it('does not say 3 people for one person added three times', () => {
    const again = (minute: number) => add(minute, { target: [ALEX, FINANCE] });
    const story = fold([again(3), again(2), again(1)], 'group', 'repeat');
    expect(text(story)).toBe('Alex Rivera added 3 times');
  });

  it('still says 3 people for three different people', () => {
    expect(text(fold([add(3), add(2), add(1)], 'group', 'repeat'))).toBe('3 people added');
  });

  it('does the same for a refused count and from the user and actor viewpoints', () => {
    const again = (minute: number) => refusedAdd(minute, { target: [ALEX, FINANCE] });
    expect(text(fold([again(3), again(2)], 'group', 'repeat'))).toBe(
      'Adding Alex Rivera refused 2 times',
    );
    expect(text(fold([add(3), add(2)], 'user', 'repeat'), 'user')).toBe(
      'Added to Finance – AP 2 times',
    );
  });
});

describe('foldHeadline: an event with no outcome', () => {
  it('is not counted as landed', () => {
    const bare = (minute: number) => add(minute, { outcome: undefined });
    expect(text(fold([bare(3), bare(2), bare(1)], 'group', 'rule'))).toBe(
      '3 changes in one rule on one day',
    );
  });
});

describe('headlineRefused and the subtitle count of other refusals', () => {
  it('reads a refusal from the lead, not from a refused member', () => {
    const led = fold([grant(5), grant(4, { target: [PRIYA] }), refusedAdd(3)], 'user');
    expect(headlineRefused(foldHeadline(led, 'user'))).toBe(false);
    expect(foldSubtitle(foldSummary(led, 'user'))).toContain('1 refused');
    const refusedLead = fold([grant(5, { outcome: { result: 'FAILURE' } }), add(4)], 'user');
    expect(headlineRefused(foldHeadline(refusedLead, 'user'))).toBe(true);
  });

  it('a refusal lead still counts the other refused events', () => {
    const story = fold(
      [grant(6, { outcome: { result: 'FAILURE' } }), refusedAdd(5), refusedAdd(4), add(3)],
      'user',
    );
    expect(foldSubtitle(foldSummary(story, 'user'))).toBe(
      'Same request · 4 events read · 2 more refused',
    );
  });

  it('a refused lead with no other refusals adds nothing', () => {
    const story = fold([grant(5, { outcome: { result: 'FAILURE' } }), add(4)], 'user');
    expect(foldSubtitle(foldSummary(story, 'user'))).not.toMatch(/refused/);
  });

  it('does not repeat a count the headline already states', () => {
    const story = fold([add(3), add(2), add(1)], 'group', 'rule');
    expect(text(story)).toBe('3 people added');
    expect(foldSubtitle(foldSummary(story, 'group'))).toBe('Same rule, same day');
  });
});

describe('foldHeadline: the strict-majority boundary', () => {
  const remove = (minute: number) => ({
    ...add(minute),
    eventType: 'group.user_membership.remove',
  });

  it('names a type holding more than half of the landed events', () => {
    expect(text(fold([add(5), add(4), add(3), remove(2), remove(1)]))).toBe('3 people added');
  });

  it('does not name a type holding exactly half', () => {
    expect(text(fold([add(4), add(3), remove(2), remove(1)]))).toBe('4 changes in one request');
  });
});

describe('foldHeadline: the actor viewpoint names only an entity every event shares', () => {
  it('names the shared group', () => {
    expect(text(fold([add(3), add(2), add(1)], 'actor'), 'actor')).toBe(
      'Added 3 people to Finance – AP',
    );
  });

  it('counts only the events that share the group a count sentence names', () => {
    const elsewhere = add(2, { target: [ALEX, SALES] });
    const story = fold([add(4), add(3), elsewhere, add(1)], 'actor');
    expect(text(story, 'actor')).toBe('Added 3 people to Finance – AP');
  });
});

describe('foldSummary', () => {
  it('lists the refused members first, then the newest', () => {
    const story = fold([add(5), refusedAdd(4), add(3), refusedAdd(2), add(1)]);
    const { members } = foldSummary(story, 'group');
    expect(members.map((item) => item.id)).toEqual([
      story.items[1].id,
      story.items[3].id,
      story.items[0].id,
      story.items[2].id,
      story.items[4].id,
    ]);
  });

  it('shares a reason only when every refused member gives the same one', () => {
    const same = foldSummary(fold([refusedAdd(3), refusedAdd(2), add(1)]), 'group');
    expect(same.sharedReason).toBe('Insufficient permissions');
    const other = refusedAdd(2, { outcome: { result: 'DENY', reason: 'Policy' } });
    expect(foldSummary(fold([refusedAdd(3), other, add(1)]), 'group').sharedReason).toBeNull();
    const none = refusedAdd(2, { outcome: { result: 'DENY' } });
    expect(foldSummary(fold([refusedAdd(3), none]), 'group').sharedReason).toBeNull();
    expect(foldSummary(fold([add(2), add(1)]), 'group').sharedReason).toBeNull();
  });

  it('counts events read and refused, and the lowest tier', () => {
    const summary = foldSummary(fold([add(4), refusedAdd(3), add(2)]), 'group');
    expect(summary).toMatchObject({ eventsRead: 3, refused: 1, minTier: 1 });
    expect(foldSummary(fold([add(2), add(1)]), 'group')).toMatchObject({ refused: 0, minTier: 2 });
  });

  it('says the actor is shared only when every member has the same one', () => {
    expect(foldSummary(fold([add(3), add(2)]), 'group').sharedActor).toBe(true);
    const other = add(2, { actor: { ...JORDAN, id: '00uFAKEother' } });
    expect(foldSummary(fold([add(3), other]), 'group').sharedActor).toBe(false);
  });

  it('labels each basis with the key its events share', () => {
    expect(STORY_BASIS_LABEL).toEqual({
      request: 'Same request',
      import: 'Same import job',
      rule: 'Same rule, same day',
      sync: 'Okta, same day',
      repeat: 'Repeated, same day',
    });
    expect(foldSummary(fold([add(2), add(1)], 'group', 'rule'), 'group').basisLabel).toBe(
      'Same rule, same day',
    );
  });
});

describe('foldSubtitle: worked examples', () => {
  it('a refused count lead states the reason and not a second refused count', () => {
    const events = [
      ...Array.from({ length: 38 }, (_, i) => add(59 - i)),
      refusedAdd(20),
      refusedAdd(19),
    ];
    const story = fold(events, 'group', 'rule');
    expect(text(story)).toBe('Adding 2 people refused');
    expect(foldSubtitle(foldSummary(story, 'group'))).toBe(
      'Same rule, same day · 40 events read · Reason: Insufficient permissions',
    );
  });

  it('a landed tier-1 lead adds the refused count and the shared actor', () => {
    const landed = foldSummary(fold([grant(5), grant(4), add(3), refusedAdd(2)], 'actor'), 'actor');
    expect(foldSubtitle(landed, 'Jordan Lee')).toBe(
      'Same request · Jordan Lee · 4 events read · 1 refused · Reason: Insufficient permissions',
    );
  });

  it('a request with a role grant reads as a lead of one and 1 more', () => {
    const story = fold([grant(5), grant(4, { target: [PRIYA] })], 'user');
    expect(foldSubtitle(foldSummary(story, 'user'))).toBe('Same request · 2 events read');
  });

  it('a repeated refusal says the reason', () => {
    const signIn = (minute: number) => ({
      published: at(minute),
      eventType: 'user.session.start',
      actor: PRIYA,
      outcome: { result: 'FAILURE', reason: 'INVALID_CREDENTIALS' },
    });
    const story = fold([6, 5, 4, 3, 2, 1].map(signIn), 'actor', 'repeat');
    expect(text(story, 'actor')).toBe('Signing in refused 6 times');
    expect(foldSubtitle(foldSummary(story, 'actor'))).toBe(
      'Repeated, same day · Reason: INVALID_CREDENTIALS',
    );
  });
});

describe('what a fold never says', () => {
  it('uses no causal word in any headline or label', () => {
    const stories = [
      fold([grant(3), add(2), add(1)], 'actor'),
      fold([refusedAdd(3), refusedAdd(2), refusedAdd(1)]),
      fold([add(3), { ...add(2), eventType: 'group.user_membership.remove' }]),
    ];
    const words = stories.flatMap((story) => [
      text(story),
      foldSubtitle(foldSummary(story, 'group'), 'Jordan Lee'),
    ]);
    for (const word of [...words, ...Object.values(STORY_BASIS_LABEL)]) {
      expect(word).not.toMatch(/because|caused|triggered|led to/i);
    }
  });

  it('decides from outcome and tier, never from a human string', () => {
    const story = fold([add(3, { displayMessage: 'Add user to group' }), add(2), add(1)]);
    const garbled = fold([
      add(3, { displayMessage: 'something else entirely' }),
      add(2, { displayMessage: 'x' }),
      add(1),
    ]);
    expect(text(story)).toBe(text(garbled));
  });
});
