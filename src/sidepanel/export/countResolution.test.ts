/**
 * Unit tests for whether a snapshot count may be published.
 *
 * The subject is **the zero trap**. `count === 0` means three different things —
 * a genuinely empty org, a read that has not happened, and a read that failed —
 * and only the first may be shown as "0", so every branch gets a case.
 */
import { describe, it, expect } from 'vitest';
import {
  figureStatus,
  resolveCount,
  resolveReportCount,
  subCountStatus,
  type FigureSource,
  type NamedSource,
} from './countResolution';

const WALK_AT = 1_800_000_000_000;

/** A finished, populated read — the only shape that produces a number. */
const source = (over: Partial<FigureSource> = {}): FigureSource => ({
  isReading: false,
  complete: true,
  lastFullWalkAt: WALK_AT,
  count: 42,
  error: null,
  ...over,
});

/** A named collection, for the count resolvers. */
const named = (over: Partial<FigureSource> = {}, noun = 'groups'): NamedSource => ({
  source: source(over),
  noun,
});

describe('figureStatus', () => {
  it('is ok only when a walk actually finished', () => {
    expect(figureStatus(source())).toBe('ok');
  });

  it('is reading while the first read is in flight', () => {
    // A skeleton, never a `0`: the count is unknown, not zero.
    expect(figureStatus(source({ isReading: true, count: 0 }))).toBe('reading');
  });

  it('is partial when rows exist but the walk did not finish', () => {
    expect(figureStatus(source({ complete: false }))).toBe('partial');
  });

  it('is unavailable when nothing has ever been read', () => {
    expect(figureStatus(source({ complete: false, lastFullWalkAt: null, count: 0 }))).toBe(
      'unavailable',
    );
  });

  it('does not trust `complete` on its own', () => {
    // A collection flagged complete with no walk stamp behind it has not been
    // walked; believing the flag alone reintroduces the zero trap.
    expect(figureStatus(source({ lastFullWalkAt: null, count: 0 }))).toBe('unavailable');
  });

  it('reports a genuinely empty org as ok, so a real zero is still an answer', () => {
    // The mirror-image error: hiding a loaded zero is as wrong as inventing one.
    expect(figureStatus(source({ count: 0 }))).toBe('ok');
  });
});

describe('subCountStatus', () => {
  it('inherits the counted collection when nothing gates it', () => {
    expect(subCountStatus(source(), [])).toBe('ok');
    expect(subCountStatus(source({ complete: false }), [])).toBe('partial');
  });

  it('lets a partial COUNTED collection through as a floor', () => {
    // "At least 31 empty groups" out of an interrupted group walk is true: the
    // pages that never arrived can only add more.
    expect(subCountStatus(source({ complete: false }), [source()])).toBe('partial');
  });

  it('suppresses the count when a GATE walk did not finish', () => {
    // "Groups no rule feeds" subtracts the rules that were read, so a rule list
    // missing half its pages reports every group those rules fed as unfed. That
    // is a wrong number, not a floor.
    expect(subCountStatus(source(), [source({ complete: false })])).toBe('unavailable');
    expect(
      subCountStatus(source(), [source({ complete: false, lastFullWalkAt: null, count: 0 })]),
    ).toBe('unavailable');
  });

  it('reads as reading while either side is still loading', () => {
    expect(subCountStatus(source({ isReading: true }), [source()])).toBe('reading');
    expect(subCountStatus(source(), [source({ isReading: true })])).toBe('reading');
  });

  it('treats a FLOOR like the counted collection, not like a gate', () => {
    // "App access no rule maintains" draws its population from the app-group
    // assignments, so an unfinished walk shortens the answer without corrupting
    // it: a floor, not the suppression a gate produces.
    expect(subCountStatus(source(), [source()], [source({ complete: false })])).toBe('partial');
    expect(subCountStatus(source(), [source()], [source()])).toBe('ok');
  });

  it('still suppresses when a floor was never read at all', () => {
    // A floor may be short but not absent: with nothing read there is no
    // population to have drawn from.
    expect(
      subCountStatus(source(), [], [source({ complete: false, lastFullWalkAt: null, count: 0 })]),
    ).toBe('unavailable');
  });

  it('reads as reading while a floor is still loading', () => {
    expect(subCountStatus(source(), [], [source({ isReading: true })])).toBe('reading');
  });
});

describe('resolveCount', () => {
  const base = { counted: named({ count: 214 }), count: 31 };

  it('carries its number and what it is out of', () => {
    expect(resolveCount(base)).toMatchObject({ status: 'ok', value: 31, note: 'of 214 groups' });
  });

  it('agrees with its denominator when there is exactly one of them', () => {
    // I-024: the only sentence whose noun follows a count read "of 1
    // applications" on any org with a single app.
    const one = resolveCount({ counted: named({ count: 1 }, 'applications'), count: 1 });
    expect(one.note).toBe('of 1 application');
  });

  it('keeps the plural at zero, and localises a four-figure denominator', () => {
    expect(resolveCount({ ...base, counted: named({ count: 0 }, 'applications') }).note).toBe(
      'of 0 applications',
    );
    const many = resolveCount({ ...base, counted: named({ count: 1204 }) }).note;
    expect(many).toMatch(/^of 1\D?204 groups$/);
  });

  it('takes a stated singular over the derived one, for a noun derivation would mangle', () => {
    const irregular = resolveCount({
      counted: { ...named({ count: 1 }, 'authentication policies'), singular: 'auth policy' },
      count: 1,
    });
    expect(irregular.note).toBe('of 1 auth policy');
  });

  it('leaves the three count-free sentences plural, whatever the count', () => {
    // These speak about the collection, not a number, and carry a plural verb:
    // pluralising on the count would produce "Needs group rule, which have not
    // been read."
    const single = { count: 1 } as const;
    expect(resolveCount({ ...base, counted: named({ ...single, complete: false }) }).note).toBe(
      'At least — the last read of groups did not finish.',
    );
    expect(
      resolveCount({ ...base, gates: [named({ ...single, complete: false }, 'group rules')] }).note,
    ).toBe('Needs group rules, which have not been read.');
    expect(
      resolveCount({
        ...base,
        // Zero rows and no walk is the *never read* shape.
        counted: named({ count: 0, complete: false, lastFullWalkAt: null }),
      }).note,
    ).toBe('Groups have not been read yet.');
  });

  it('marks a floor when the counted walk did not finish', () => {
    const floor = resolveCount({ ...base, counted: named({ count: 214, complete: false }) });
    expect(floor).toMatchObject({ status: 'partial', value: 31 });
    expect(floor.note).toBe('At least — the last read of groups did not finish.');
  });

  it('withholds the number rather than shipping a wrong one, and names the gap', () => {
    const suppressed = resolveCount({
      ...base,
      gates: [named({ complete: false }, 'group rules')],
      count: 214,
    });
    expect(suppressed.value).toBeNull();
    expect(suppressed.note).toBe('Needs group rules, which have not been read.');
  });

  it('never publishes 0 as a stand-in for unknown, whatever the subtraction produced', () => {
    for (const count of [0, 31]) {
      const suppressed = resolveCount({
        ...base,
        gates: [named({ complete: false, lastFullWalkAt: null, count: 0 }, 'group rules')],
        count,
      });
      expect(suppressed.status).toBe('unavailable');
      expect(suppressed.value).toBeNull();
      expect(suppressed.value).not.toBe(0);
      expect(suppressed.note).toBe('Needs group rules, which have not been read.');
    }
  });

  it('names its own collection when that is what is missing', () => {
    const suppressed = resolveCount({
      ...base,
      counted: named({ complete: false, lastFullWalkAt: null, count: 0 }),
    });
    expect(suppressed.value).toBeNull();
    expect(suppressed.note).toBe('Groups have not been read yet.');
  });

  it('says a refused read was refused, for its own collection and for a gate', () => {
    for (const status of [401, 403]) {
      const own = resolveCount({
        ...base,
        counted: named({ complete: false, lastFullWalkAt: null, count: 0, status }, 'group rules'),
      });
      expect(own).toMatchObject({ status: 'unavailable', value: null });
      expect(own.note).toBe('You are not allowed to read group rules.');

      const gated = resolveCount({
        ...base,
        gates: [named({ complete: false, lastFullWalkAt: null, count: 0, status }, 'group rules')],
      });
      expect(gated.note).toBe('Needs group rules, which you are not allowed to read.');
    }
  });

  it('keeps the not-read sentence for a failure that is not a refusal', () => {
    const throttled = resolveCount({
      ...base,
      counted: named({ complete: false, lastFullWalkAt: null, count: 0, status: 429 }),
    });
    expect(throttled.note).toBe('Groups have not been read yet.');
  });

  it('shows no note while reading — the skeleton is the message', () => {
    const reading = resolveCount({ ...base, counted: named({ isReading: true }) });
    expect(reading).toMatchObject({ status: 'reading', value: null, note: undefined });
  });

  it('names the collection that actually fell short, which may be a floor', () => {
    const floor = resolveCount({
      ...base,
      floors: [named({ complete: false }, 'app group assignments')],
    });
    expect(floor).toMatchObject({ status: 'partial', value: 31 });
    expect(floor.note).toBe('At least — the last read of app group assignments did not finish.');
  });
});

describe('resolveReportCount with a failed precondition', () => {
  const base = { counted: named({ count: 214 }), count: 2 };

  it('withholds the number when a precondition failed', () => {
    // Every collection read cleanly, and the report still may not state a
    // number because the walk it measures from is missing.
    const note = 'Needs a complete read of your groups, which has not finished yet.';
    expect(resolveReportCount(base, note)).toMatchObject({
      status: 'unavailable',
      value: null,
      note,
    });
  });

  it('downgrades a floor-shortened count too, rather than serving it as partial', () => {
    const resolved = resolveReportCount(
      { ...base, floors: [named({ complete: false }, 'app group assignments')] },
      'No anchor.',
    );
    expect(resolved).toMatchObject({ status: 'unavailable', value: null, note: 'No anchor.' });
  });

  it('leaves a collection failure saying which collection, not which precondition', () => {
    // Both are true; only one names a read the admin can go and fix directly.
    const resolved = resolveReportCount(
      {
        ...base,
        gates: [named({ complete: false, lastFullWalkAt: null, count: 0 }, 'group rules')],
      },
      'No anchor.',
    );
    expect(resolved.note).toBe('Needs group rules, which have not been read.');
    expect(resolved.value).toBeNull();
  });

  it('shows a skeleton rather than a failure while a collection is still reading', () => {
    const resolved = resolveReportCount(
      { ...base, counted: named({ isReading: true }) },
      'No anchor.',
    );
    expect(resolved).toMatchObject({ status: 'reading', value: null, note: undefined });
  });

  it('passes the collections’ verdict through when there is no precondition', () => {
    expect(resolveReportCount(base)).toEqual(resolveCount(base));
  });
});
