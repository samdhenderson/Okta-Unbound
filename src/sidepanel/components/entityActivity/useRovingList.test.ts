import { describe, expect, it } from 'vitest';
import { rovingAction, type RovingRow } from './useRovingList';

const rows: RovingRow[] = [
  { id: 'a', kind: 'event' },
  { id: 'f', kind: 'fold', open: false },
  { id: 'g', kind: 'fold', open: true },
  { id: 'g/1', kind: 'member', parent: 'g' },
  { id: 'b', kind: 'event' },
];

describe('rovingAction', () => {
  it('moves with the arrows and j/k, and stops at the ends', () => {
    expect(rovingAction('ArrowDown', rows, 0)).toEqual({ type: 'move', id: 'f' });
    expect(rovingAction('j', rows, 0)).toEqual({ type: 'move', id: 'f' });
    expect(rovingAction('ArrowUp', rows, 1)).toEqual({ type: 'move', id: 'a' });
    expect(rovingAction('k', rows, 1)).toEqual({ type: 'move', id: 'a' });
    expect(rovingAction('ArrowUp', rows, 0)).toBeNull();
    expect(rovingAction('ArrowDown', rows, 4)).toBeNull();
  });

  it('goes to the first and last row', () => {
    expect(rovingAction('Home', rows, 3)).toEqual({ type: 'move', id: 'a' });
    expect(rovingAction('End', rows, 3)).toEqual({ type: 'move', id: 'b' });
  });

  it('opens a closed fold with right and closes an open one with left', () => {
    expect(rovingAction('ArrowRight', rows, 1)).toEqual({ type: 'expand', id: 'f' });
    expect(rovingAction('ArrowRight', rows, 2)).toBeNull();
    expect(rovingAction('ArrowLeft', rows, 2)).toEqual({ type: 'collapse', id: 'g' });
    expect(rovingAction('ArrowLeft', rows, 1)).toBeNull();
  });

  it('sends left from a member back to its fold, and ignores right on an event', () => {
    expect(rovingAction('ArrowLeft', rows, 3)).toEqual({ type: 'move', id: 'g' });
    expect(rovingAction('ArrowRight', rows, 0)).toBeNull();
  });

  it('leaves Enter and other keys to the button', () => {
    expect(rovingAction('Enter', rows, 0)).toBeNull();
    expect(rovingAction('x', rows, 0)).toBeNull();
  });
});
