/**
 * Unit tests for the rule that a suggested question carries only what is
 * established.
 *
 * The subject is **no guessing**: a concierge card fills only the page entity,
 * and a Then chip fills only what its answer showed or what the reader tapped.
 * The counterpart — who to compare with, which app to check — stays empty, and
 * the cursor lands on it. Asserted over every answer variant in
 * `everyAnswer`, so a new branch is covered by adding its fixture.
 */
import { describe, it, expect } from 'vitest';
import { conciergeCards } from './concierge';
import { thenChips, type AskPrefill } from './then';
import { nextEmptySlot } from './grammar';
import { isEntityRef, sameValue, type EntityRef, type SlotValue } from './slots';
import type { AskAnswer } from './answers';
import { deptEng, engineering, everyAnswer, joe, jon, salesforce } from '../../test/factories/ask';

/** Every value a prefill carries. */
const valuesOf = (p: AskPrefill): SlotValue[] =>
  Object.values(p.slots).filter((v): v is SlotValue => v !== undefined);

/** The values a chip from `answer` may carry, with `tapped` if any. */
const allowed = (answer: AskAnswer, tapped?: SlotValue): SlotValue[] => [
  ...answer.established,
  ...('predicate' in answer ? [answer.predicate] : []),
  ...(tapped ? [tapped] : []),
];

describe('conciergeCards', () => {
  it.each([engineering, joe, salesforce])('fills only the page entity on a $kind page', (page) => {
    const cards = conciergeCards(page);
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      if (card.kind === 'pin') {
        expect(card.entity).toEqual(page);
        continue;
      }
      // The page reaches a card through a slot or through the picker's scope —
      // and nothing else reaches it at all.
      const scoped = card.ask.scope
        ? [card.ask.scope.kind === 'predicate-from-user' ? card.ask.scope.user : card.ask.scope.app]
        : [];
      expect([...valuesOf(card.ask), ...scoped]).toEqual([page]);
    }
  });

  it('lands every question on its first empty required slot', () => {
    for (const page of [engineering, joe, salesforce]) {
      for (const card of conciergeCards(page)) {
        if (card.kind !== 'ask') continue;
        expect(card.ask.activeSlot).toBe(nextEmptySlot(card.ask.verb, card.ask.slots));
      }
    }
  });

  it('asks the one complete question a group page allows, ready to run', () => {
    const [compose, build] = conciergeCards(engineering);
    expect(compose).toEqual({
      kind: 'ask',
      ask: { verb: 'compose', slots: { grp: engineering }, activeSlot: null },
    });
    // The predicate is the reader's to choose.
    expect(build).toEqual({
      kind: 'ask',
      ask: { verb: 'build', slots: { grp: engineering }, activeSlot: 'pred' },
    });
  });

  it('leaves the counterpart open on a user page', () => {
    const [access, compare] = conciergeCards(joe);
    expect(access).toEqual({
      kind: 'ask',
      ask: { verb: 'access', slots: { u1: joe }, activeSlot: 'tgt' },
    });
    expect(compare).toEqual({
      kind: 'ask',
      ask: { verb: 'compare', slots: { u1: joe }, activeSlot: 'u2' },
    });
  });

  it('offers nothing for a page with no entity a verb can take', () => {
    expect(conciergeCards(null)).toEqual([]);
  });
});

describe('thenChips', () => {
  it.each(everyAnswer.map((answer, i) => [`${answer.verb} #${i}`, answer] as const))(
    'carries only established values for %s',
    (_, answer) => {
      for (const chip of thenChips(answer)) {
        for (const value of valuesOf(chip)) {
          expect(allowed(answer).some((ok) => sameValue(ok, value))).toBe(true);
        }
        expect(chip.activeSlot).toBe(nextEmptySlot(chip.verb, chip.slots));
      }
    },
  );

  it('offers nothing after an answer that stopped short', () => {
    for (const answer of everyAnswer.filter((a) => a.completeness !== 'complete')) {
      expect(thenChips(answer)).toEqual([]);
    }
  });

  it("asks why B can't reach the app when the comparison showed it, with both filled", () => {
    const [first] = thenChips(everyAnswer[0]);
    expect(first).toEqual({
      verb: 'access',
      slots: { u1: jon, tgt: salesforce },
      activeSlot: null,
    });
  });

  it('proposes no breakdown from Compose until the reader taps a value', () => {
    const compose = everyAnswer.find((a) => a.verb === 'compose' && a.completeness === 'complete')!;
    expect(thenChips(compose).some((chip) => chip.verb === 'find')).toBe(false);
    const tapped = thenChips(compose, deptEng);
    expect(tapped[0]).toEqual({ verb: 'find', slots: { pred: deptEng }, activeSlot: null });
  });

  it('ignores a tap on an attribute the answer did not report', () => {
    const compose = everyAnswer.find((a) => a.verb === 'compose' && a.completeness === 'complete')!;
    const stray = { attr: 'costCenter', op: 'eq', value: '42' } as const;
    for (const chip of thenChips(compose, stray)) {
      expect(valuesOf(chip).some((v) => sameValue(v, stray))).toBe(false);
    }
  });

  it('ignores a tap on a user the Find answer did not list', () => {
    const find = everyAnswer.find((a) => a.verb === 'find' && a.completeness === 'complete')!;
    const chips = thenChips(find, jon);
    expect(chips.flatMap(valuesOf).filter(isEntityRef)).not.toContainEqual(jon);
    expect(thenChips(find, joe)).toContainEqual({
      verb: 'compare',
      slots: { u1: joe },
      activeSlot: 'u2',
    });
  });

  it('never fills a counterpart user it was not shown', () => {
    // The mockup's "Compare Joe with Jon" — Jon came from nowhere the answer showed.
    const access = everyAnswer.find((a) => a.verb === 'access' && a.outcome.kind === 'yes')!;
    for (const chip of thenChips(access)) {
      if (chip.verb === 'compare') expect(chip.slots.u2 as EntityRef | undefined).toBeUndefined();
    }
  });
});
