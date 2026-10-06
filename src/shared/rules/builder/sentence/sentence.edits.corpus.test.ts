/**
 * Corpus property for the sentence lens's value, step, delete, ignore-case
 * and drag intents, over every parseable fixture of the rule corpus (the
 * harness is `test/factories/sentenceCorpus`; the row and group intents are
 * `sentence.corpus.test`):
 *
 * - (b) each result re-projects to what the intent promised — a step added
 *   is the chain's last step, a step removed shortens the chain, a deleted
 *   row's rows are gone, a dropped row is still there;
 * - (c) every patch lies inside the row or group the intent edits;
 * - (d) the result parses, and a row dropped elsewhere in its own group
 *   keeps every fixture user's verdict.
 */
import { describe, expect, it, vi } from 'vitest';

// The evaluator logs a reason code per unevaluable answer; the corpus earns thousands.
vi.mock('../../../utils/logger', () => ({
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

import { leafCount } from '../../../../test/factories/sentence';
import {
  checkIntent,
  expectSameVerdict,
  region,
  rowsOf,
  sentenceCases,
  type AcceptedCounts,
} from '../../../../test/factories/sentenceCorpus';
import { allPlaced, findRow } from './editKit';
import { relocateRow } from './moveIntents';
import { deleteRow, setIgnoreCase } from './rowIntents';
import { addStep, removeStep } from './stepIntents';
import { summarizeRow } from './summary';
import type { SentenceValue } from './types';

const ctx = { surface: 'groupRule' } as const;
const cases = sentenceCases();
const accepted: AcceptedCounts = new Map();

/** Every chain inside a value, the value itself included. */
function chainsIn(value: SentenceValue): Extract<SentenceValue, { kind: 'chain' }>[] {
  return value.kind === 'chain' ? [value, ...chainsIn(value.base)] : [];
}

describe('sentence lens — value, delete and drag intents over the corpus', () => {
  it('(b, c) addStep makes lower case the last step of the subject, inside the row', () => {
    for (const c of cases) {
      for (const { item, parent } of rowsOf(c.sentence)) {
        if (item.kind !== 'condition') continue;
        // A condition alone under a `!` whose operator the step resets to `is`
        // re-reads with the `!` as `isNot`, one level up.
        const lone = parent?.mode === 'none' && parent.container === undefined ? parent : undefined;
        const done = checkIntent(
          accepted,
          'addStep',
          c,
          addStep(c.doc, ctx, item.subject.path, 'lowerCase'),
          region(c.tree, item.path),
        );
        if (!done) continue;
        const own = findRow(done.sentence, item.path)?.item;
        const row =
          own?.kind === 'condition' ? own : lone && findRow(done.sentence, lone.path)?.item;
        if (row?.kind !== 'condition') throw new Error(`${c.source} -> ${done.text}`);
        expect(row.subject, `${c.source} -> ${done.text}`).toMatchObject({ kind: 'chain' });
        if (row.subject.kind === 'chain') {
          expect(row.subject.steps[row.subject.steps.length - 1].id).toBe('lowerCase');
        }
      }
    }
  });

  it('(b, c) removeStep takes one step off a chain, inside the row', () => {
    for (const c of cases) {
      for (const { item } of rowsOf(c.sentence)) {
        if (item.kind !== 'condition') continue;
        for (const chain of chainsIn(item.subject)) {
          for (const step of chain.steps) {
            const done = checkIntent(
              accepted,
              'removeStep',
              c,
              removeStep(c.doc, ctx, step.path),
              region(c.tree, item.path),
            );
            if (!done) continue;
            const row = findRow(done.sentence, item.path)?.item;
            const steps =
              row?.kind === 'condition' && row.subject.kind === 'chain'
                ? row.subject.steps.length
                : 0;
            expect(steps, `${c.source} -> ${done.text}`).toBe(
              item.subject.kind === 'chain' ? item.subject.steps.length - 1 : 0,
            );
          }
        }
      }
    }
  });

  it('(b, c) setIgnoreCase re-reads with ignore case as asked, inside the row', () => {
    for (const c of cases) {
      for (const { item } of rowsOf(c.sentence)) {
        if (item.kind !== 'condition' || item.ignoreCase === undefined) continue;
        const on = item.ignoreCase === 'off';
        const done = checkIntent(
          accepted,
          'setIgnoreCase',
          c,
          setIgnoreCase(c.doc, ctx, item.path, on),
          region(c.tree, item.path),
        );
        if (!done) continue;
        expect(
          findRow(done.sentence, item.path)?.item,
          `${c.source} -> ${done.text}`,
        ).toMatchObject({
          kind: 'condition',
          ignoreCase: on ? 'on' : 'off',
        });
      }
    }
  });

  it('(b, c) deleteRow removes the row and only it', () => {
    for (const c of cases) {
      for (const { item } of rowsOf(c.sentence)) {
        const done = checkIntent(
          accepted,
          'deleteRow',
          c,
          deleteRow(c.doc, ctx, item.path),
          region(c.tree, []),
        );
        if (!done) continue;
        expect(leafCount(done.sentence), `${c.source} -> ${done.text}`).toBe(
          leafCount(c.sentence) - leafCount(item),
        );
      }
    }
  });

  it('(b, c, d) a drop anywhere keeps every row; a drop within the row’s own group keeps every verdict', () => {
    for (const c of cases) {
      const groups = allPlaced(c.sentence).flatMap(({ item }) =>
        item.kind === 'group' ? [item] : [],
      );
      for (const { item, parent } of rowsOf(c.sentence)) {
        for (const group of groups) {
          for (let index = 0; index <= group.children.length; index++) {
            const result = relocateRow(c.doc, ctx, item.path, group.path, index);
            const done = checkIntent(accepted, 'relocateRow', c, result, region(c.tree, []));
            if (!done) continue;
            const where = `${c.source} -> ${done.text}`;
            expect(leafCount(done.sentence), where).toBe(leafCount(c.sentence));
            const still = rowsOf(done.sentence).some(
              (placed) =>
                JSON.stringify(summarizeRow(placed.item)) === JSON.stringify(summarizeRow(item)),
            );
            expect(still, where).toBe(true);
            if (parent && group === parent && group.container !== undefined) {
              const within = region(c.tree, group.container);
              expect(
                result.ok &&
                  result.patches.every((p) => p.start >= within[0] && p.end <= within[1]),
              ).toBe(true);
              expectSameVerdict(c, done.text, 'relocate within a group');
              accepted.set('relocateWithin', (accepted.get('relocateWithin') ?? 0) + 1);
            }
          }
        }
      }
    }
  });

  it('ran every intent over the corpus', () => {
    for (const name of [
      'addStep',
      'removeStep',
      'setIgnoreCase',
      'deleteRow',
      'relocateRow',
      'relocateWithin',
    ]) {
      expect(accepted.get(name) ?? 0, name).toBeGreaterThan(5);
    }
  });
});
