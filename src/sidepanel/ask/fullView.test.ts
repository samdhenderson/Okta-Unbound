/**
 * Tests for where a Compose answer's "Full view" lands: the group's ranking in
 * full, or — once the reader tapped a value — its roster narrowed to that value.
 */
import { describe, expect, it } from 'vitest';
import { deptEng, engineering, everyAnswer } from '../../test/factories/ask';
import { fullViewOf } from './fullView';

const compose = everyAnswer.find(
  (answer) => answer.verb === 'compose' && answer.completeness === 'complete',
);
if (!compose) throw new Error('fixture: no complete Compose answer');

describe('fullViewOf — compose', () => {
  it('opens the group’s Insights when nothing was tapped', () => {
    expect(fullViewOf(compose)).toEqual({ type: 'group', id: engineering.id, pane: 'insights' });
  });

  it('opens the group’s Members narrowed to the tapped value', () => {
    expect(fullViewOf(compose, deptEng)).toEqual({
      type: 'group',
      id: engineering.id,
      pane: 'members',
      memberFilter: {
        dimension: 'department',
        value: 'Engineering',
        label: 'Department: Engineering',
      },
    });
  });
});
