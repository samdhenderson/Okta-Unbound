/** Tests for the add picker's sections: what is offered, filtered, and withheld with a reason. */
import { describe, expect, it, vi } from 'vitest';
import type { AttributeChoice } from './attributeChoices';
import { addSections, groupSearchText, type AddHandlers } from './addOptions';
import type { AddTab } from './sentenceLabels';

const CHOICES: AttributeChoice[] = [
  { source: 'user', name: 'department', title: 'Department', type: 'text' },
  { source: 'user', name: 'roles', type: 'list' },
];
const handlers = (): AddHandlers => ({
  onAttribute: vi.fn(),
  onGroup: vi.fn(),
  onGroupName: vi.fn(),
  onTest: vi.fn(),
  onMode: vi.fn(),
  onNoneOf: vi.fn(),
});
const build = (
  query: string,
  groups?: Parameters<typeof addSections>[0]['groups'],
  tab: AddTab = 'attributes',
) =>
  addSections({
    query,
    choices: CHOICES,
    offer: { surface: 'groupRule' },
    groups,
    tab,
    mode: null,
    handlers: handlers(),
  });
/** The tab each section lives on, so a read with no query looks where a user would. */
const TAB_OF: Record<string, AddTab> = {
  attributes: 'attributes',
  groups: 'groups',
  'group-name': 'groups',
  'membership-kinds': 'groups',
  tests: 'tests',
  structure: 'structure',
};
const section = (query: string, id: string, groups?: Parameters<typeof build>[1]) =>
  build(query, groups, TAB_OF[id]).find((s) => s.id === id)?.options ?? [];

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
      tab: 'tests',
      mode: null,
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
    const notOffered = build('', undefined, 'tests')
      .concat(build('', undefined, 'attributes'))
      .filter((s) => s.id.startsWith('not-offered'))
      .flatMap((s) => s.options);
    expect(notOffered.map((o) => o.label).sort()).toEqual([
      'App user attributes (appuser.*)',
      'Time functions',
    ]);
    expect(notOffered.every((o) => typeof o.disabledReason === 'string')).toBe(true);
  });

  it('shows only the active tab’s sections while browsing, and every tab’s once typed', () => {
    const ids = (query: string, tab: AddTab) =>
      build(query, undefined, tab)
        .filter((s) => s.options.length > 0)
        .map((s) => s.id);
    expect(ids('', 'structure')).toEqual(['structure']);
    expect(ids('', 'attributes')).not.toContain('tests');
    expect(ids('Sales', 'structure')).toContain('group-name');
  });

  it('lists the membership kinds on the Groups tab, the group pick disabled with why when no search is wired', () => {
    const kinds = section('', 'membership-kinds');
    expect(kinds.map((o) => o.label)).toEqual([
      'A group chosen from the org…',
      'A group whose name starts with…',
      'A group whose name contains…',
      'A group whose name is…',
    ]);
    expect(kinds[0]?.disabledReason).toMatch(/Connect to an Okta tab/);
    expect(kinds.slice(1).every((o) => o.disabledReason === undefined)).toBe(true);
    expect(section('', 'membership-kinds', { status: 'idle' })[0]?.disabledReason).toBeUndefined();
    expect(section('Sales', 'membership-kinds')).toEqual([]);
  });

  it('runs a kind option with its membership kind', () => {
    const h = handlers();
    const sections = addSections({
      query: '',
      choices: CHOICES,
      offer: { surface: 'groupRule' },
      tab: 'groups',
      mode: null,
      handlers: h,
    });
    sections
      .find((s) => s.id === 'membership-kinds')
      ?.options.find((o) => o.id === 'kind-nameContains')
      ?.onSelect();
    expect(h.onMode).toHaveBeenCalledWith('nameContains');
  });

  it('with a name kind chosen, offers only that kind for what is typed', () => {
    const h = handlers();
    const input = {
      choices: CHOICES,
      offer: { surface: 'groupRule' as const },
      tab: 'groups' as const,
    };
    expect(
      addSections({ ...input, query: '', mode: 'nameStartsWith', handlers: h })[0]?.options,
    ).toEqual([]);
    const [only] = addSections({ ...input, query: 'Eng', mode: 'nameStartsWith', handlers: h });
    expect(only?.options.map((o) => o.label)).toEqual([
      'Member of a group whose name starts with “Eng”',
    ]);
    only?.options[0]?.onSelect();
    expect(h.onGroupName).toHaveBeenCalledWith('nameStartsWith', 'Eng');
  });

  it('says where the group search stands', () => {
    expect(groupSearchText({ status: 'searching' })).toBe('Searching groups…');
    expect(groupSearchText({ status: 'failed' })).toMatch(/did not answer/);
    expect(groupSearchText({ status: 'idle' })).toBeNull();
    expect(groupSearchText(undefined)).toBeNull();
  });
});
