/** Tests for the value picker's sections: typed text or number, fitting attributes, steps, Combine, Remove. */
import { describe, expect, it, vi } from 'vitest';
import type { SentenceValue } from '../../../../../shared/rules/builder/sentence/types';
import type { AttributeChoice } from './attributeChoices';
import { valueSections, type ValueHandlers, type ValueTarget } from './valueOptions';

const CHOICES: AttributeChoice[] = [
  { source: 'user', name: 'department', title: 'Department', type: 'text' },
  { source: 'user', name: 'employeeNumber', type: 'number' },
];
const ATTRIBUTE: SentenceValue = {
  kind: 'attribute',
  path: [0, 0],
  source: 'user',
  attribute: 'department',
  standing: 'known',
} as SentenceValue;
const handlers = (): ValueHandlers => ({
  onText: vi.fn(),
  onNumber: vi.fn(),
  onAttribute: vi.fn(),
  onStep: vi.fn(),
  onJoin: vi.fn(),
  onFallback: vi.fn(),
  onRemove: vi.fn(),
});
const target = (over: Partial<ValueTarget> = {}): ValueTarget => ({
  value: ATTRIBUTE,
  role: 'value',
  want: 'text',
  type: 'text',
  stepAt: [0, 0],
  combinable: true,
  ...over,
});
function sections(query: string, t: ValueTarget, h = handlers(), surface = 'groupRule' as const) {
  return Object.fromEntries(
    valueSections({ query, target: t, choices: CHOICES, offer: { surface }, handlers: h }).map(
      (s) => [s.id, s.options],
    ),
  );
}

describe('valueSections', () => {
  it('offers typed text on a value, and a number where a number is wanted', () => {
    expect(sections('Sales', target()).typed.map((o) => o.label)).toEqual(['Use “Sales” as text']);
    expect(sections('42', target({ want: 'number' })).typed.map((o) => o.label)).toEqual([
      'Use the number 42',
    ]);
    expect(sections('abc', target({ want: 'number' })).typed).toEqual([]);
  });

  it('offers no typed value on a subject', () => {
    expect(sections('Sales', target({ role: 'subject' })).typed).toEqual([]);
  });

  it('lists only the attributes of the wanted type, ticking the current one', () => {
    const { attributes } = sections('', target());
    expect(attributes.map((o) => o.meta)).toEqual(['user.department · text']);
    expect(attributes[0].checked).toBe(true);
    expect(sections('', target({ want: 'unknown' })).attributes).toHaveLength(2);
  });

  it('offers steps on an attribute, and only ones that take its type', () => {
    const { steps } = sections('', target());
    expect(steps.map((o) => o.label)).toContain('Lower case');
    expect(steps.map((o) => o.label)).not.toContain('Number of items');
    expect(sections('', target({ value: { kind: 'literal' } as SentenceValue })).steps).toEqual([]);
  });

  it('runs a step with its id', () => {
    const h = handlers();
    sections('', target(), h)
      .steps.find((o) => o.label === 'Lower case')
      ?.onSelect();
    expect(h.onStep).toHaveBeenCalledWith('lowerCase');
  });

  it('offers Combine on a combinable value only', () => {
    expect(sections('', target()).combine.map((o) => o.label)).toEqual([
      'Join with more text',
      'If not set, use another value',
    ]);
    expect(sections('', target({ combinable: false })).combine).toEqual([]);
    expect(sections('', target({ role: 'subject', combinable: false })).combine).toEqual([]);
  });

  it('offers Remove for a part or a fallback, worded for which', () => {
    const part = target({ removal: { kind: 'part', joined: [0], index: 1 } });
    const fallback = target({ removal: { kind: 'fallback', fallback: [0] } });
    expect(sections('', part).remove.map((o) => o.label)).toEqual(['Remove this part']);
    expect(sections('', fallback).remove.map((o) => o.label)).toEqual(['Remove the fallback']);
    expect(sections('', target()).remove).toEqual([]);
  });

  it('says appuser attributes are not offered, where the surface lacks them', () => {
    const [notOffered] = sections('', target())['not-offered'];
    expect(notOffered.disabledReason).toBe('Only in profile mappings.');
    expect(sections('', target(), handlers(), 'profileMapping' as never)['not-offered']).toEqual(
      [],
    );
  });
});
