/** Tests for the add picker's sections: what is offered, filtered, and withheld with a reason. */
import { describe, expect, it, vi } from 'vitest';
import type { AttributeChoice } from './attributeChoices';
import { addSections, groupSearchText, type AddHandlers } from './addOptions';

const CHOICES: AttributeChoice[] = [
  { source: 'user', name: 'department', title: 'Department', type: 'text' },
  { source: 'user', name: 'roles', type: 'list' },
];
const handlers = (): AddHandlers => ({
  onAttribute: vi.fn(),
  onGroup: vi.fn(),
  onGroupName: vi.fn(),
  onTest: vi.fn(),
  onNoneOf: vi.fn(),
});
const build = (query: string, groups?: Parameters<typeof addSections>[0]['groups']) =>
  addSections({
    query,
    choices: CHOICES,
    offer: { surface: 'groupRule' },
    groups,
    handlers: handlers(),
  });
const section = (query: string, id: string, groups?: Parameters<typeof build>[1]) =>
  build(query, groups).find((s) => s.id === id)?.options ?? [];

describe('addSections', () => {
  it('lists every attribute with its path, and filters by key, path or label', () => {
    expect(section('', 'attributes').map((o) => o.meta)).toEqual(['user.department', 'user.roles']);
    expect(section('DEPART', 'attributes').map((o) => o.label)).toEqual(['Department']);
    expect(section('zzz', 'attributes')).toEqual([]);
  });

  it('offers the name tests only while typing, quoting what was typed', () => {
    expect(section('', 'group-name')).toEqual([]);
    expect(section('Sales', 'group-name').map((o) => o.label)).toEqual([
      'Member of a group whose name starts with “Sales”',
      'Member of a group whose name contains “Sales”',
      'Member of a group whose name is “Sales”',
    ]);
  });

  it('lists the search’s hits as groups once it has answered, and not before', () => {
    const hits = [{ id: '00gFAKE0000000000001', name: 'Sales', type: 'OKTA_GROUP' }];
    expect(section('', 'groups', { status: 'searching' })).toEqual([]);
    expect(section('', 'groups', { status: 'done', hits }).map((o) => o.label)).toEqual(['Sales']);
  });

  it('runs a test option with its operator', () => {
    const h = handlers();
    const sections = addSections({
      query: '',
      choices: CHOICES,
      offer: { surface: 'groupRule' },
      handlers: h,
    });
    sections
      .find((s) => s.id === 'tests')
      ?.options.find((o) => o.label === 'Text contains…')
      ?.onSelect();
    expect(h.onTest).toHaveBeenCalledWith('contains');
  });

  it('never lists a test whose function is pending verification', () => {
    expect(section('', 'tests').map((o) => o.label)).not.toContain('Text ends with…');
  });

  it('keeps time functions and app-user attributes visible but disabled, with why', () => {
    const notOffered = section('', 'not-offered');
    expect(notOffered.map((o) => o.label)).toEqual([
      'Time functions',
      'App user attributes (appuser.*)',
    ]);
    expect(notOffered.every((o) => typeof o.disabledReason === 'string')).toBe(true);
  });

  it('says where the group search stands', () => {
    expect(groupSearchText({ status: 'searching' })).toBe('Searching groups…');
    expect(groupSearchText({ status: 'failed' })).toMatch(/did not answer/);
    expect(groupSearchText({ status: 'idle' })).toBeNull();
    expect(groupSearchText(undefined)).toBeNull();
  });
});
