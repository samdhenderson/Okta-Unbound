/**
 * @module sidepanel/export/exportBlock.test
 * @description Each block code is produced by exactly its own cause, and the
 * first cause in fixing order wins when several apply.
 */
import { describe, it, expect } from 'vitest';
import { exportBlockOf, type ExportBlockInput } from './exportBlock';

const READY: ExportBlockInput = {
  hasConnectedTab: true,
  contextReady: true,
  firstIssue: null,
  filterRejected: false,
  filterChecking: false,
  enabledColumnCount: 3,
  snapshot: 'ready',
};

describe('exportBlockOf', () => {
  it('is null when nothing blocks the export', () => {
    expect(exportBlockOf(READY)).toBeNull();
  });

  it.each([
    [{ hasConnectedTab: false }, { code: 'no-tab' }],
    [{ contextReady: false }, { code: 'no-context' }],
    [
      { firstIssue: { label: 'Department', issue: 'empty-value' as const } },
      { code: 'filter-incomplete', label: 'Department', issue: 'empty-value' },
    ],
    [{ filterRejected: true }, { code: 'filter-rejected' }],
    [{ filterChecking: true }, { code: 'filter-checking' }],
    [{ enabledColumnCount: 0 }, { code: 'no-columns' }],
    [{ snapshot: 'reading' as const }, { code: 'snapshot-reading' }],
    [{ snapshot: 'unavailable' as const }, { code: 'snapshot-unavailable' }],
  ])('%o alone blocks with %o', (patch, block) => {
    expect(exportBlockOf({ ...READY, ...patch })).toEqual(block);
  });

  it('reports the first cause in fixing order when several apply', () => {
    const everything: ExportBlockInput = {
      hasConnectedTab: false,
      contextReady: false,
      firstIssue: { label: 'Login', issue: 'contains-too-short' },
      filterRejected: true,
      filterChecking: true,
      enabledColumnCount: 0,
      snapshot: 'reading',
    };
    expect(exportBlockOf(everything)?.code).toBe('no-tab');
    expect(exportBlockOf({ ...everything, hasConnectedTab: true })?.code).toBe('no-context');
    expect(exportBlockOf({ ...everything, hasConnectedTab: true, contextReady: true })?.code).toBe(
      'filter-incomplete',
    );
    expect(exportBlockOf({ ...READY, filterRejected: true, enabledColumnCount: 0 })?.code).toBe(
      'filter-rejected',
    );
  });
});
