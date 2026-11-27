/**
 * @module sidepanel/hooks/useExportFilter.test
 * @description The filter hook's contract with presets and the wire: the
 * expression is exactly what compiles (or what was typed by hand), a saved
 * preset's text reopens as rows when it parses and in Advanced, verbatim, when
 * it does not, and an unfinished row is reported rather than sent.
 */
import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useExportFilter } from './useExportFilter';
import type { FilterSupport } from '../export/types';
import { FILTER_FIELDS } from '@/test/factories/exportFilter';

const SEARCH: FilterSupport = {
  kind: 'search',
  placeholder: 'status eq "ACTIVE"',
  fields: FILTER_FIELDS,
};

const Q: FilterSupport = {
  kind: 'q',
  label: 'Name or label starts with',
  reach: 'Only the start of the name.',
  placeholder: 'salesforce',
  source: 'test citation',
};

function setup(filter: FilterSupport = SEARCH) {
  return renderHook(() => useExportFilter({ filter }));
}

describe('useExportFilter', () => {
  it('starts with no filter', () => {
    const { result } = setup();
    expect(result.current.expression).toBe('');
    expect(result.current.firstIssue).toBeNull();
  });

  it('adds a row on the first field and compiles it live', () => {
    const { result } = setup();
    act(() => result.current.addCondition());
    expect(result.current.draft.conditions).toHaveLength(1);
    expect(result.current.expression).toBe('status eq "ACTIVE"');

    const id = result.current.draft.conditions[0].id;
    act(() => result.current.updateCondition(id, { value: 'STAGED' }));
    expect(result.current.expression).toBe('status eq "STAGED"');
  });

  it('reports an unfinished row by its attribute and leaves it out of the expression', () => {
    const { result } = setup();
    act(() => result.current.addCondition());
    const id = result.current.draft.conditions[0].id;
    act(() => result.current.updateCondition(id, { path: 'profile.login', op: 'co', value: 'ad' }));
    expect(result.current.firstIssue).toEqual({ label: 'Login', issue: 'contains-too-short' });
    expect(result.current.expression).toBe('');
  });

  it('switches to the hand-typed text once Advanced is edited, and back again', () => {
    const { result } = setup();
    act(() => result.current.addCondition());
    act(() => result.current.setRawText('lastLogin lt "2026-01-01T00:00:00.000Z"'));
    expect(result.current.mode).toBe('raw');
    expect(result.current.handTyped).toBe(true);
    expect(result.current.expression).toBe('lastLogin lt "2026-01-01T00:00:00.000Z"');

    act(() => result.current.restoreConditions());
    expect(result.current.mode).toBe('builder');
    expect(result.current.expression).toBe('status eq "ACTIVE"');
  });

  it('reopens a preset that parses as rows', () => {
    const { result } = setup();
    act(() => result.current.load('status eq "ACTIVE" and profile.department eq "Sales"'));
    expect(result.current.mode).toBe('builder');
    expect(result.current.draft.conditions).toHaveLength(2);
    expect(result.current.expression).toBe('status eq "ACTIVE" and profile.department eq "Sales"');
  });

  it('reopens a preset it cannot represent in Advanced, verbatim, with the reason', () => {
    const { result } = setup();
    const stored = '(status eq "ACTIVE" or status eq "STAGED") and profile.department eq "Sales"';
    act(() => result.current.load(stored));
    expect(result.current.mode).toBe('raw');
    expect(result.current.refusal).toBe('syntax');
    expect(result.current.rawText).toBe(stored);
    expect(result.current.expression).toBe(stored);
  });

  it('sends a q value as typed, trimmed', () => {
    const { result } = setup(Q);
    act(() => result.current.setQText('  sales '));
    expect(result.current.expression).toBe('sales');
    act(() => result.current.load('work'));
    expect(result.current.expression).toBe('work');
  });

  it('reset clears every shape', () => {
    const { result } = setup();
    act(() => result.current.load('not a filter'));
    act(() => result.current.reset());
    expect(result.current.mode).toBe('builder');
    expect(result.current.expression).toBe('');
    expect(result.current.refusal).toBeNull();
  });
});
